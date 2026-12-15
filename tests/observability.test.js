// ET-024 / ET-028: logging never leaks secrets or personal data, every request is traceable, unexpected errors reach the log
// and the monitoring hook, the readiness probe hides detail, and a database that cannot run transactions is refused.
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/unused';
process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('hex');
process.env.TOTP_ENCRYPTION_KEY = require('node:crypto').randomBytes(32).toString('hex');
process.env.CLOUDINARY_CLOUD_NAME ??= 'x';
process.env.CLOUDINARY_API_KEY ??= 'x';
process.env.CLOUDINARY_API_SECRET ??= 'x';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
require('ts-node').register({ transpileOnly: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const { logger, sanitize, setLogSink, maskEmail, maskPhone } = require('../src/utils/logger');
const { captureException, setErrorReporter } = require('../src/utils/monitoring');
const { requestLogger } = require('../src/middleware/requestLogger');
const { errorHandler } = require('../src/middleware/errorHandler');
const { supportsTransactions, assertTransactionsSupported, REPLICA_SET_REQUIRED_MESSAGE } = require('../src/config/database');

function capture(level = 'debug') {
  const lines = [];
  process.env.LOG_LEVEL = level;
  process.env.LOG_FORMAT = 'json';
  const restore = setLogSink((line, lvl) => lines.push({ line, level: lvl, json: JSON.parse(line) }));
  return { lines, done: () => { restore(); delete process.env.LOG_LEVEL; delete process.env.LOG_FORMAT; } };
}

// ---- logger ------------------------------------------------------------------------------------------------------
test('sensitive keys are redacted at any depth, in arrays and in nested objects', () => {
  const out = sanitize({
    otp: '123456', code: '654321', token: 'abc', refreshToken: 'r', password: 'p', Authorization: 'Bearer x',
    nested: { challengeToken: 'c', deeper: [{ accountNumber: '1234567890', ok: 'fine' }] }, pushToken: 'fcm', mfsPhone: '01712345678',
  });
  const text = JSON.stringify(out);
  for (const leaked of ['123456', '654321', 'Bearer x', '1234567890', '01712345678', 'fcm']) assert.ok(!text.includes(leaked), `${leaked} leaked`);
  assert.equal(out.nested.deeper[0].ok, 'fine');
  assert.equal(out.otp, '[redacted]');
});

test('emails and phone numbers are masked, ids and plain values are kept', () => {
  assert.equal(maskEmail('player@example.com'), 'p***@example.com');
  assert.equal(maskEmail('not-an-email'), '[masked]');
  assert.match(maskPhone('+8801712345689'), /^\+8801\*+89$/);
  const out = sanitize({ email: 'player@example.com', phone: '+8801712345689', userId: '507f1f77bcf86cd799439011', n: 3 });
  assert.equal(out.email, 'p***@example.com');
  assert.ok(!JSON.stringify(out).includes('player@example.com'));
  assert.ok(!JSON.stringify(out).includes('17123456'));
  assert.equal(out.userId, '507f1f77bcf86cd799439011');
  assert.equal(out.n, 3);
});

test('errors are reduced to name, message, code and stack: attached requests, headers and documents never reach the log', () => {
  const err = new Error('boom');
  err.code = 11000;
  err.config = { headers: { Authorization: 'Bearer secret-token' } };
  err.request = { body: { otp: '999999' } };
  const out = sanitize({ err });
  assert.deepEqual(Object.keys(out.err).sort(), ['code', 'message', 'name', 'stack']);
  assert.ok(!JSON.stringify(out).includes('secret-token'));
  assert.ok(!JSON.stringify(out).includes('999999'));
});

test('circular and prototype-polluting objects are handled, and long strings are truncated', () => {
  const a = { name: 'a' }; a.self = a;
  assert.equal(sanitize(a).self, '[circular]');
  const evil = JSON.parse('{"__proto__": {"polluted": true}, "x": 1}');
  const out = sanitize(evil);
  assert.equal(out.x, 1);
  assert.equal({}.polluted, undefined);
  assert.ok(sanitize({ s: 'z'.repeat(10000) }).s.length < 2100);
});

test('log level threshold is honoured, output is one JSON line per entry, and secrets in context never appear in it', () => {
  const c = capture('warn');
  try {
    logger.info('hidden');
    logger.warn('shown', { otp: '424242', email: 'a@b.com', requestId: 'r1' });
    logger.error('also shown', new Error('x'));
    assert.equal(c.lines.length, 2);
    assert.equal(c.lines[0].json.level, 'warn');
    assert.equal(c.lines[0].json.msg, 'shown');
    assert.ok(!c.lines[0].line.includes('424242') && !c.lines[0].line.includes('a@b.com'));
    assert.equal(c.lines[1].json.err.message, 'x');
    assert.ok(!c.lines[0].line.includes('\n'));
  } finally { c.done(); }
});

// ---- monitoring hook ---------------------------------------------------------------------------------------------
test('captureException passes sanitized context to the reporter, and a failing reporter never throws', () => {
  const seen = [];
  setErrorReporter((err, ctx) => seen.push({ err, ctx }));
  captureException(new Error('e1'), { token: 'tok', route: '/x' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].ctx.token, '[redacted]');
  assert.equal(seen[0].ctx.route, '/x');
  const c = capture();
  try {
    setErrorReporter(() => { throw new Error('reporter down'); });
    assert.doesNotThrow(() => captureException(new Error('e2')));
    assert.ok(c.lines.some((l) => l.json.msg === 'error reporter failed'));
  } finally { c.done(); setErrorReporter(null); }
  assert.doesNotThrow(() => captureException(new Error('no reporter')));
});

// ---- request logging + error handler ----------------------------------------------------------------------------
function miniApp() {
  const app = express();
  app.use(requestLogger);
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/items/:id', (req, res) => res.json({ id: req.params.id }));
  app.get('/boom', () => { const e = new Error('database exploded: password=hunter2'); e.stack = 'Error: x\n    at secretFunction (C:/srv/app/secret.ts:1:1)'; throw e; });
  app.use(errorHandler);
  return app;
}

test('every response carries a request id; a safe incoming id is kept and an unsafe one is replaced', async () => {
  const app = miniApp();
  const a = await request(app).get('/items/1');
  assert.match(a.headers['x-request-id'], /^[0-9a-f-]{36}$/);
  const b = await request(app).get('/items/1').set('X-Request-Id', 'client-trace-12345');
  assert.equal(b.headers['x-request-id'], 'client-trace-12345');
  for (const bad of ['short', 'has space in it 12345', 'x'.repeat(200), 'a\tb-12345678']) {
    const r = await request(app).get('/items/1').set('X-Request-Id', bad);
    assert.notEqual(r.headers['x-request-id'], bad);
    assert.match(r.headers['x-request-id'], /^[0-9a-f-]{36}$/);
  }
});

test('access log: route pattern only, no query string, no raw ids, health probes are not logged', async () => {
  const c = capture('info');
  try {
    const app = miniApp();
    await request(app).get('/items/507f1f77bcf86cd799439011?otp=123456&token=abc');
    await request(app).get('/nope?secret=1');
    await request(app).get('/health');
    const reqLines = c.lines.filter((l) => l.json.msg === 'request');
    assert.equal(reqLines.length, 2, 'health probe not logged');
    assert.equal(reqLines[0].json.route, '/items/:id');
    assert.equal(reqLines[1].json.route, '(unmatched)');
    const text = reqLines.map((l) => l.line).join('\n');
    for (const leaked of ['123456', 'token=abc', 'secret=1', '507f1f77bcf86cd799439011']) assert.ok(!text.includes(leaked), `${leaked} leaked into the access log`);
    assert.ok(reqLines.every((l) => typeof l.json.durationMs === 'number' && l.json.status && l.json.requestId));
  } finally { c.done(); }
});

test('an unexpected error: generic 500, detail only in the log and the monitoring hook, with the same request id', async () => {
  const c = capture('info');
  const reported = [];
  setErrorReporter((err, ctx) => reported.push({ err, ctx }));
  try {
    const res = await request(miniApp()).get('/boom');
    assert.equal(res.status, 500);
    assert.deepEqual(res.body.message, 'Internal server error');
    assert.ok(!JSON.stringify(res.body).includes('hunter2') && !JSON.stringify(res.body).includes('secretFunction'));
    const handler = c.lines.filter((l) => l.json.msg === 'unhandled error');
    assert.equal(handler.length, 1);
    assert.equal(handler[0].json.requestId, res.headers['x-request-id']);
    assert.equal(handler[0].json.route, '/boom');
    assert.equal(reported.length, 1);
    assert.equal(reported[0].ctx.requestId, res.headers['x-request-id']);
    const access = c.lines.find((l) => l.json.msg === 'request failed');
    assert.equal(access.json.status, 500);
  } finally { c.done(); setErrorReporter(null); }
});

// ---- readiness ---------------------------------------------------------------------------------------------------
test('GET /health stays a plain liveness answer and /health/ready is 503 without a database, with no detail', async () => {
  const { app } = require('../src/app');
  const live = await request(app).get('/health');
  assert.equal(live.status, 200);
  assert.deepEqual(live.body, { status: 'ok' });
  const ready = await request(app).get('/health/ready');
  assert.equal(ready.status, 503);
  assert.deepEqual(ready.body, { status: 'unavailable' });
});

// ---- ET-024: transactions need a replica set ----------------------------------------------------------------------
test('replica sets and sharded clusters support transactions; a standalone server does not', () => {
  assert.equal(supportsTransactions({ setName: 'rs0' }), true);
  assert.equal(supportsTransactions({ msg: 'isdbgrid' }), true);
  assert.equal(supportsTransactions({}), false);
  assert.equal(supportsTransactions({ isWritablePrimary: true }), false);
});

test('production refuses a standalone database with a clear message; development only warns', async () => {
  await assert.rejects(() => assertTransactionsSupported(async () => ({}), 'production'), (e) => e.message === REPLICA_SET_REQUIRED_MESSAGE && /replica set/.test(e.message));
  const c = capture('warn');
  try {
    await assertTransactionsSupported(async () => ({}), 'development');
    assert.ok(c.lines.some((l) => /replica set/.test(l.json.msg)), 'warned');
    await assertTransactionsSupported(async () => ({ setName: 'rs0' }), 'production');
    await assertTransactionsSupported(async () => ({ msg: 'isdbgrid' }), 'production');
  } finally { c.done(); }
});
