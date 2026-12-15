// ET-030: the shared (MongoDB) rate-limit store and proxy-aware keying, on a real local MongoDB.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('rate-limit integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri;
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const request = require('supertest');
const rateLimit = require('express-rate-limit');
const { MongoRateLimitStore } = require('../../src/utils/mongoRateLimitStore');
const { userOrIpKey } = require('../../src/middleware/rateLimiters');

const dbName = `eturf_rl_${Date.now()}`;
test.before(async () => { await mongoose.connect(uri, { dbName }); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

// A tiny app = one "API instance". Each instance builds its OWN limiter + store object, like separate servers would.
function instance({ trustProxy, name = 'rl-test', max = 3, windowMs = 60_000, keyGenerator } = {}) {
  const app = express();
  if (trustProxy !== undefined) app.set('trust proxy', trustProxy);
  const limiter = rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, store: new MongoRateLimitStore(name), keyGenerator });
  app.get('/ping', (req, res, next) => { if (req.query.u) req.user = { _id: String(req.query.u) }; next(); }, limiter, (_req, res) => res.json({ ok: true }));
  return app;
}
const hit = (app, ip) => { const r = request(app).get('/ping'); return ip ? r.set('X-Forwarded-For', ip) : r; };

test('counters are shared between instances: 3 per window in total, not 3 per instance', async () => {
  const a = instance({ name: 'shared' }); const b = instance({ name: 'shared' });
  const codes = [];
  for (const app of [a, b, a, b, a, b]) codes.push((await hit(app)).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429, 429]);
});

test('limiters with different names never share a bucket', async () => {
  const one = instance({ name: 'bucket-one', max: 1 }); const two = instance({ name: 'bucket-two', max: 1 });
  assert.equal((await hit(one)).status, 200);
  assert.equal((await hit(one)).status, 429);
  assert.equal((await hit(two)).status, 200);
});

test('behind a trusted proxy, clients are keyed by X-Forwarded-For (not all lumped on the proxy IP)', async () => {
  const app = instance({ trustProxy: 1, name: 'proxy-on', max: 2 });
  assert.equal((await hit(app, '203.0.113.1')).status, 200);
  assert.equal((await hit(app, '203.0.113.1')).status, 200);
  assert.equal((await hit(app, '203.0.113.1')).status, 429);
  assert.equal((await hit(app, '203.0.113.2')).status, 200, 'a different client is unaffected');
});

test('without trust proxy a spoofed X-Forwarded-For cannot dodge the limit', async () => {
  const app = instance({ name: 'proxy-off', max: 2 });
  const codes = [];
  for (const ip of ['198.51.100.1', '198.51.100.2', '198.51.100.3', '198.51.100.4']) codes.push((await hit(app, ip)).status);
  assert.deepEqual(codes, [200, 200, 429, 429]);
});

test('the window resets after windowMs', async () => {
  const app = instance({ name: 'window', max: 1, windowMs: 400 });
  assert.equal((await hit(app)).status, 200);
  assert.equal((await hit(app)).status, 429);
  await new Promise((r) => setTimeout(r, 550));
  assert.equal((await hit(app)).status, 200);
});

test('per-user keying: two users behind one IP have separate budgets; the same user is limited everywhere', async () => {
  const app = instance({ name: 'per-user', max: 1, keyGenerator: userOrIpKey });
  const get = (u) => request(app).get('/ping').query({ u });
  assert.equal((await get('alice')).status, 200);
  assert.equal((await get('alice')).status, 429);
  assert.equal((await get('bob')).status, 200);
});

test('parallel requests are counted exactly (atomic increment): 20 at once with max 5 => 5 pass', async () => {
  const app = instance({ name: 'parallel', max: 5 });
  const res = await Promise.all(Array.from({ length: 20 }, () => hit(app)));
  assert.equal(res.filter((r) => r.status === 200).length, 5);
  assert.equal(res.filter((r) => r.status === 429).length, 15);
});

test('fails open when MongoDB is unreachable (login must not lock everyone out)', async () => {
  const store = new MongoRateLimitStore('broken');
  store.init({ windowMs: 1000 });
  store.coll = () => { throw new Error('mongo down'); };
  const origError = console.error; console.error = () => {};
  try { const r = await store.increment('k'); assert.equal(r.totalHits, 1); } finally { console.error = origError; }
});

test('TTL index exists and stale rows are replaced by a fresh window', async () => {
  const store = new MongoRateLimitStore('ttl'); store.init({ windowMs: 60_000 });
  await store.increment('x');
  await new Promise((r) => setTimeout(r, 150));
  const idx = await mongoose.connection.collection('ratelimits').indexes();
  assert.ok(idx.some((i) => i.name === 'resetAt_ttl' && i.expireAfterSeconds === 60));
  await mongoose.connection.collection('ratelimits').updateOne({ _id: 'ttl:x' }, { $set: { resetAt: new Date(Date.now() - 1000), count: 99 } });
  assert.equal((await store.increment('x')).totalHits, 1);
});
