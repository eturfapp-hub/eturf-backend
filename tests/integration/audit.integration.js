// ET-046: audit trail. EVERY admin mutation route (enumerated from Express itself) must create exactly one entry.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('audit integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri;
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.TOTP_ENCRYPTION_KEY = require('crypto').randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.VERCEL = '1';
process.env.RATE_LIMIT_GLOBAL_MAX = '1000000';

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { app } = require('../../src/app');
const { AuditLog } = require('../../src/models/AuditLog.model');
const { issueSession } = require('../../src/services/session.service');

const dbName = `eturf_audit_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

function mountPath(layer) {
  if (layer.regexp.fast_slash) return '';
  return layer.regexp.source.replace(/^\^/, '').replace(/\\\/\?\(\?=\\\/\|\$\)$/, '').replace(/\\\//g, '/');
}
function routes() {
  const out = [];
  const walk = (stack, prefix) => {
    for (const l of stack) {
      if (l.route) for (const m of Object.keys(l.route.methods)) out.push({ method: m.toUpperCase(), path: prefix + l.route.path });
      else if (l.name === 'router' && l.handle.stack) walk(l.handle.stack, prefix + mountPath(l));
    }
  };
  walk(app._router.stack, '');
  return out.filter((r) => r.path.startsWith('/api/v1/'));
}
const ALL = routes();
const MUTATING = (r) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method);
const normalize = (p) => p.replace(/:[A-Za-z]+(\([^)]*\))?\??/g, ':id').replace(/\/+$/, '');
const fill = (p) => p.replace(/:[A-Za-z]+(\([^)]*\))?\??/g, () => String(oid()));

async function mkUser(role, extra = {}) {
  const _id = oid();
  await col('users').insertOne({ _id, name: `${role} Person`, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id), ...extra });
  return _id;
}
const sessionToken = async (id, role, opts = {}) => (await issueSession({ _id: id, role, email: `${id}@x.test` }, opts)).token;
const adminToken = (id) => sessionToken(id, 'admin', { refreshable: false, amr: ['otp', 'totp'] });
const send = (r, token, body = {}) => {
  const req = request(app)[r.method.toLowerCase()](fill(r.path));
  if (token) req.set('Authorization', `Bearer ${token}`);
  return req.send(body);
};

test('every admin mutation route writes exactly one audit entry, durably (visible as soon as the response arrives)', async () => {
  const adminRoutes = ALL.filter((r) => r.path.startsWith('/api/v1/admin/') && MUTATING(r));
  assert.ok(adminRoutes.length >= 30, `only ${adminRoutes.length} admin mutation routes found`);
  const admin = await mkUser('admin');
  const problems = [];
  for (const r of adminRoutes) {
    const before = await AuditLog.countDocuments();
    const res = await send(r, await adminToken(admin));
    const entries = await AuditLog.find().sort({ timestamp: -1 }).skip(0).limit(1).lean();
    const after = await AuditLog.countDocuments();
    const expected = `${r.method} ${normalize(r.path)}`;
    if (after - before !== 1) problems.push(`${expected} -> ${res.status}: ${after - before} entries`);
    else if (entries[0].action !== expected) problems.push(`${expected}: logged as "${entries[0].action}"`);
    else if (String(entries[0].actor._id) !== String(admin) || entries[0].actor.role !== 'admin' || !entries[0].actor.email) problems.push(`${expected}: bad actor snapshot`);
    else if (entries[0].metadata.statusCode !== res.status) problems.push(`${expected}: logged status ${entries[0].metadata.statusCode} != ${res.status}`);
  }
  assert.deepEqual(problems, [], `${problems.length} admin mutation route(s) are not audited correctly:\n  ${problems.join('\n  ')}`);
});

test('reads, unauthenticated calls, forged tokens and non-admins on admin routes create no entries', async () => {
  const admin = await mkUser('admin'); const player = await mkUser('player');
  const count = () => AuditLog.countDocuments();
  const before = await count();
  for (const r of ALL.filter((x) => x.path.startsWith('/api/v1/admin/') && x.method === 'GET').slice(0, 8)) await send(r, await adminToken(admin));
  const mut = ALL.filter((x) => x.path.startsWith('/api/v1/admin/') && MUTATING(x)).slice(0, 6);
  for (const r of mut) await send(r, null);
  for (const r of mut) await send(r, 'not.a.jwt');
  for (const r of mut) assert.equal((await send(r, await sessionToken(player, 'player'))).status, 403);
  assert.equal(await count(), before, 'nothing may be logged for these');
});

test('outcome is recorded: success vs rejected; ids and target are extracted; secrets are redacted and account numbers masked', async () => {
  const admin = await mkUser('admin'); const target = oid();
  const res = await request(app).put(`/api/v1/admin/users/${target}/block`).set(auth(await adminToken(admin))).send({ status: 'blocked', reason: 'fraud', password: 'hunter2', token: 'abc', accountNumber: '1234567890123' });
  assert.ok(res.status >= 400, 'unknown user is rejected');
  const e = await AuditLog.findOne({ action: 'PUT /api/v1/admin/users/:id/block' }).sort({ timestamp: -1 }).lean();
  assert.equal(e.targetResource, `users:${target}`);
  assert.equal(e.metadata.outcome, 'rejected');
  assert.deepEqual(e.metadata.ids, [String(target)]);
  assert.equal(e.metadata.body.reason, 'fraud');
  assert.equal(e.metadata.body.password, '[redacted]');
  assert.equal(e.metadata.body.token, '[redacted]');
  assert.equal(e.metadata.body.accountNumber, '****0123');
  assert.ok(!JSON.stringify(e).includes('hunter2') && !JSON.stringify(e).includes('1234567890123'));
  assert.ok(e.ipAddress && e.ipAddress !== 'unknown');
});

test('money and access actions by owners and players are audited too', async () => {
  const owner = await mkUser('owner'); const player = await mkUser('player');
  const ot = await sessionToken(owner, 'owner'); const pt = await sessionToken(player, 'player');
  await request(app).post('/api/v1/owner/payouts/bank').set(auth(ot)).send({ bankName: 'B', accountNumber: '9988776655', accountHolderName: 'Owner' });
  await request(app).post('/api/v1/owner/payouts/request').set(auth(ot)).send({ amount: 1000, destination: 'x' });
  await request(app).post('/api/v1/owner/staff').set(auth(ot)).send({ email: 'staff@example.test', name: 'Staffer', permissions: [] });
  await request(app).post('/api/v1/bookings').set(auth(pt)).send({});
  const logs = await AuditLog.find({ 'actor._id': { $in: [owner, player] } }).sort({ timestamp: 1 }).lean();
  assert.deepEqual(logs.map((l) => l.action), ['POST /api/v1/owner/payouts/bank', 'POST /api/v1/owner/payouts/request', 'POST /api/v1/owner/staff', 'POST /api/v1/bookings']);
  assert.deepEqual(logs.map((l) => l.actor.role), ['owner', 'owner', 'owner', 'player']);
  assert.equal(logs[0].metadata.body.accountNumber, '****6655', 'bank details are masked in the log');
});

test('a failing audit write never breaks the request (fail-open) and is reported', async () => {
  const admin = await mkUser('admin');
  const { setLogSink } = require('../../src/utils/logger');
  const original = AuditLog.create; const errors = [];
  AuditLog.create = async () => { throw new Error('audit store down'); };
  process.env.LOG_LEVEL = 'error'; process.env.LOG_FORMAT = 'json';
  const restoreSink = setLogSink((line) => errors.push(line));
  try {
    const r = ALL.find((x) => x.method === 'PUT' && x.path.startsWith('/api/v1/admin/users/') && x.path.endsWith('/block'));
    const res = await send(r, await adminToken(admin), { status: 'blocked' });
    assert.ok([200, 400, 404].includes(res.status), String(res.status));
  } finally { AuditLog.create = original; restoreSink(); delete process.env.LOG_LEVEL; delete process.env.LOG_FORMAT; }
  assert.ok(errors.some((e) => e.includes('audit log entry could not be written') && e.includes('audit store down')));
});

test('the audit-log listing itself still works and filters by action and actor', async () => {
  const admin = await mkUser('admin');
  await send({ method: 'PUT', path: '/api/v1/admin/users/:id/block' }, await adminToken(admin), { status: 'blocked' });
  const res = await request(app).get('/api/v1/admin/audit-logs').query({ actorId: String(admin), action: 'users' }).set(auth(await adminToken(admin)));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.logs.length >= 1 && res.body.data.logs.every((l) => String(l.actor._id) === String(admin)));
});
