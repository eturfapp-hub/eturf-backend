// ET-038: input fuzzing. Every route registered under /api/v1 (found by introspecting Express, so a new route is
// covered automatically) is called, as the role that may use it, with hostile params, bodies and query strings.
// The contract: bad input is answered with a 4xx. Never a 5xx, never a stack trace, never prototype pollution.
// Field names are harvested from the source (body.x, destructured bodies, zod keys) so new fields are fuzzed too.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('input fuzzing', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
process.env.RATE_LIMIT_GLOBAL_MAX = '10000000'; // thousands of requests

require('ts-node').register({ transpileOnly: true });
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');
const { dhakaDateStr, addDaysToDateStr } = require('../../src/utils/dhakaTime');

const dbName = `eturf_fuzz_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (n) => mongoose.connection.collection(n);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

// ---- routes -----------------------------------------------------------------------------------
function mountPath(layer) {
  if (layer.regexp.fast_slash) return '';
  return layer.regexp.source.replace(/^\^/, '').replace(/\\\/\?\(\?=\\\/\|\$\)$/, '').replace(/\\\//g, '/');
}
function enumerateRoutes() {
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
// FUZZ_ONLY=<regex> limits the run to matching routes (e.g. FUZZ_ONLY=owner/slots) while investigating a failure.
const ONLY = process.env.FUZZ_ONLY ? new RegExp(process.env.FUZZ_ONLY) : null;
const ALL_ROUTES = enumerateRoutes();
const ROUTES = ONLY ? ALL_ROUTES.filter((r) => ONLY.test(r.path)) : ALL_ROUTES;
const SLOW_MS = 5000; // a handler that works for seconds on one hostile request is a denial-of-service lever
const rel = (r) => r.path.replace('/api/v1/', '');
const WRITE = ['POST', 'PUT', 'PATCH', 'DELETE'];
// Logging out or signing out everywhere is allowed to end the fuzzing identity's own session.
const SKIP = (r) => /^auth\/(logout|logout-all)/.test(rel(r)) || /sessions|devices/.test(rel(r)) && r.method === 'DELETE';

// ---- field names harvested from the source ----------------------------------------------------------
function walkFiles(dir, acc = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walkFiles(p, acc); else if (p.endsWith('.ts')) acc.push(p);
  }
  return acc;
}
const KEYS = (() => {
  const keys = new Set(['name', 'email', 'phone', 'amount', 'date', 'status', 'reason', 'limit', 'page', 'search', 'q', 'city', 'sort', 'type', 'lat', 'lng', 'otp', 'code']);
  for (const f of [...walkFiles(path.join(__dirname, '../../src/controllers')), ...walkFiles(path.join(__dirname, '../../src/schemas')), ...walkFiles(path.join(__dirname, '../../src/utils'))]) {
    const t = fs.readFileSync(f, 'utf8');
    for (const m of t.matchAll(/\b(?:body|query|params)\.([a-zA-Z_]\w*)/g)) keys.add(m[1]);
    for (const m of t.matchAll(/const\s*\{([^}]+)\}\s*=\s*(?:req\.)?(?:body|query|params)\b/g)) {
      for (const k of m[1].split(',')) { const n = k.split(':')[0].split('=')[0].trim(); if (/^[a-zA-Z_]\w*$/.test(n)) keys.add(n); }
    }
    for (const m of t.matchAll(/^\s{2,8}([a-zA-Z_]\w*):\s*(?:z|\w+Schema|\w+)\.(?:string|number|boolean|enum|array|object|coerce|literal|union|record|date|nativeEnum)\b/gm)) keys.add(m[1]);
  }
  return [...keys];
})();

// ---- hostile values ---------------------------------------------------------------------------------
const HOSTILE = {
  hugeString: 'A'.repeat(20000),
  longString: 'x'.repeat(300),
  regexBomb: '(a+)+$',
  notAnId: 'not-an-id',
  badDate: '2026-13-45',
  emptyString: '',
  nullValue: null,
  negative: -1,
  hugeNumber: 1e308,
  zero: 0,
  bool: true,
  emptyArray: [],
  numberArray: [1, 2, 3],
  nestedObject: { a: { b: 1 } },
  htmlScript: '<script>alert(1)</script>',
  nulByte: 'a\u0000b',
  unicode: '😀'.repeat(200),
  opKey: { $gt: '' },
};
const bodyWith = (value) => Object.fromEntries(KEYS.map((k) => [k, value]));
// A URL is limited to ~16 KB by Node's HTTP parser, so the fields go out in groups and long values are cut.
const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const qs = (value, keys = KEYS) => {
  const parts = [];
  for (const k of keys) {
    const vals = Array.isArray(value) ? value : [value];
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) parts.push(`${k}[${Object.keys(value)[0]}]=${encodeURIComponent(Object.values(value)[0])}`);
    else for (const v of vals) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v === null ? '' : String(v))}`);
  }
  return parts.join('&');
};

// ---- world (so requests reach real handler code, not just "not found") ------------------------------------
const w = {};
async function mkUser(role, extra = {}) {
  const _id = oid();
  await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id), ...extra });
  return _id;
}
test.before(async () => {
  w.player = await mkUser('player'); w.owner = await mkUser('owner'); w.staff = await mkUser('staff'); w.admin = await mkUser('admin');
  w.other = await mkUser('player');
  const date = addDaysToDateStr(dhakaDateStr(), 7);
  w.venueId = oid(); w.pitchId = oid(); w.slotId = oid(); w.bookingId = oid(); w.couponId = oid(); w.reviewId = oid();
  await col('venues').insertOne({ _id: w.venueId, ownerId: w.owner, name: 'Arena', address: 'Dhaka', city: 'Dhaka', status: 'active', isApproved: true, rating: 4, location: { type: 'Point', coordinates: [90.4, 23.8] } });
  await col('pitches').insertOne({ _id: w.pitchId, venueId: w.venueId, name: 'P1', isActive: true });
  await col('slots').insertOne({ _id: w.slotId, pitchId: w.pitchId, venueId: w.venueId, date, startTime: '08:00', endTime: '09:00', price: 1000, status: 'available' });
  await col('bookings').insertOne({ _id: w.bookingId, bookingId: 'BK-F1', playerId: w.player, venueId: w.venueId, pitchId: w.pitchId, slotId: w.slotId, ownerId: w.owner, date, startTime: '08:00', endTime: '09:00', status: 'pending', paymentStatus: 'unpaid', totalAmount: 1000, platformFee: 100, ownerEarning: 900, createdAt: new Date() });
  await col('promotions').insertOne({ _id: w.couponId, code: 'FUZZ10', scope: 'global', type: 'fixed', discount: 100, maxUses: 0, usedCount: 0, isActive: true });
  await col('staffassignments').insertOne({ _id: oid(), venueId: w.venueId, staffId: w.staff, ownerId: w.owner, status: 'active', permissions: ['manage_profile', 'view_financials'] });
  w.tok = {
    player: (await issueSession({ _id: w.player, role: 'player', email: 'p@x.test' })).token,
    owner: (await issueSession({ _id: w.owner, role: 'owner', email: 'o@x.test' })).token,
    staff: (await issueSession({ _id: w.staff, role: 'staff', email: 's@x.test' })).token,
    admin: (await issueSession({ _id: w.admin, role: 'admin', email: 'a@x.test' }, { refreshable: false, amr: ['otp', 'totp'] })).token,
  };
});

const PARAM_FIXTURES = () => ({
  venueId: w.venueId, pitchId: w.pitchId, slotId: w.slotId, bookingId: w.bookingId, couponId: w.couponId,
  userId: w.other, staffId: w.staff, id: w.venueId, reviewId: w.reviewId,
});
const PUBLIC = [/^auth\//, /^venues(\/|$)/, /^ads\/?$/, /^profile\/offers$/];
const identities = (r) => {
  const p = rel(r);
  if (PUBLIC.some((x) => x.test(p))) return [['anon', null]];
  if (p.startsWith('admin/')) return [['admin', w.tok.admin]];
  if (p.startsWith('owner/') && !p.startsWith('owner/onboarding')) return [['owner', w.tok.owner], ['staff', w.tok.staff]];
  return [['player', w.tok.player]];
};
const fillWith = (r, mode) => r.path.replace(/:([A-Za-z]+)(\([^)]*\))?\??/g, (_, name) => {
  if (mode === 'junk') return 'not-an-id';
  if (mode === 'random') return String(oid());
  if (mode === 'long') return 'z'.repeat(2000);
  if (mode === 'encoded') return '%24gt%00..%2f..%2fetc';
  return String(PARAM_FIXTURES()[name] ?? oid());
});

const STACK = /\bat\s+[^\n]*\((?:[A-Za-z]:)?[^)\n]*\.(?:ts|js):\d+:\d+\)|node_modules|MongoServerError|CastError|stack/;
const problems = [];
let sent = 0;
// One listening server for the whole run: supertest would otherwise open (and tear down) one per request, and thousands of
// short-lived sockets make Windows reset connections, which would look like server faults.
const server = app.listen(0);
test.after(() => new Promise((resolve) => server.close(resolve)));
async function hit(r, [who, token], mode, kind, send) {
  const url = fillWith(r, mode);
  const build = () => {
    let req = request(server)[r.method.toLowerCase()](url + (send.query ? `?${send.query}` : ''));
    if (token) req = req.set('Authorization', `Bearer ${token}`);
    if (WRITE.includes(r.method)) req = req.set('Content-Type', 'application/json').send(send.rawBody ?? JSON.stringify(send.body ?? {}));
    return req;
  };
  let res;
  const t0 = Date.now();
  try {
    try { res = await build(); } catch (e) {
      // A dropped or timed-out socket on a busy machine is not a server verdict: try once more before calling it a failure.
      if (!/ECONNRESET|ETIMEDOUT|socket hang up/.test(String(e.code ?? '') + e.message)) throw e;
      res = await build();
    }
  } catch (e) { problems.push(`${who} ${r.method} ${r.path} [${mode}/${kind}] -> request failed: ${e.message}`); return; }
  sent++;
  const text = res.text ?? '';
  if (Date.now() - t0 > SLOW_MS) problems.push(`${who} ${r.method} ${r.path} [${mode}/${kind}] -> took ${Date.now() - t0} ms`);
  // 503 SMS_NOT_CONFIGURED is the documented, honest answer while no SMS provider exists; it is not a server fault.
  const unavailableByDesign = res.status === 503 && /SMS_NOT_CONFIGURED/.test(text);
  if (res.status >= 500 && !unavailableByDesign) problems.push(`${who} ${r.method} ${r.path} [${mode}/${kind}] -> ${res.status} ${text.slice(0, 120)}`);
  else if (res.status >= 400 && STACK.test(text)) problems.push(`${who} ${r.method} ${r.path} [${mode}/${kind}] -> ${res.status} leaks internals: ${text.slice(0, 120)}`);
}

test(`sanity: found the API (${ROUTES.length} routes) and ${KEYS.length} field names to fuzz`, () => {
  assert.ok(ALL_ROUTES.length > 150, 'route enumeration is broken');
  assert.ok(KEYS.length > 80, `only ${KEYS.length} field names harvested`);
  for (const k of ['slotId', 'paymentMethod', 'couponCode', 'amount']) assert.ok(KEYS.includes(k), `${k} should have been harvested`);
});

test('every route answers hostile path parameters with a 4xx, never a 5xx', { timeout: 600000 }, async () => {
  for (const r of ROUTES.filter((x) => x.path.includes(':') && !SKIP(x))) {
    for (const id of identities(r)) for (const mode of ['junk', 'long', 'encoded', 'random']) await hit(r, id, mode, 'params', {});
  }
  assert.deepEqual(problems.splice(0), [], 'path-parameter problems');
});

test('every route answers hostile bodies with a 4xx, never a 5xx', { timeout: 1800000 }, async () => {
  for (const r of ROUTES.filter((x) => WRITE.includes(x.method) && !SKIP(x))) {
    for (const id of identities(r)) {
      for (const [kind, value] of Object.entries(HOSTILE)) await hit(r, id, 'fixture', `body:${kind}`, { body: bodyWith(value) });
      await hit(r, id, 'fixture', 'body:array', { body: [] });
      await hit(r, id, 'fixture', 'body:string', { rawBody: '"just a string"' });
      await hit(r, id, 'fixture', 'body:broken-json', { rawBody: '{"a":' });
      await hit(r, id, 'fixture', 'body:proto', { rawBody: '{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}}}' });
    }
  }
  assert.deepEqual(problems.splice(0), [], 'body problems');
});

test('every route answers hostile query strings with a 4xx or a normal answer, never a 5xx', { timeout: 1800000 }, async () => {
  for (const r of ROUTES.filter((x) => !SKIP(x))) {
    for (const id of identities(r)) {
      for (const [kind, value] of Object.entries(HOSTILE)) {
        const long = typeof value === 'string' && value.length > 40;
        const v = typeof value === 'string' ? value.slice(0, long ? 300 : 40) : value;
        for (const keys of chunks(KEYS, long ? 20 : 70)) await hit(r, id, 'fixture', `query:${kind}`, { query: qs(v, keys) });
      }
      await hit(r, id, 'fixture', 'query:repeated', { query: `${KEYS.slice(0, 30).map((k) => `${k}=1&${k}=2&${k}[]=3`).join('&')}` });
    }
  }
  assert.deepEqual(problems.splice(0), [], 'query problems');
});

test('nothing polluted Object.prototype, and the fuzzing really sent thousands of requests', () => {
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.ok(ONLY || sent > 2500, `only ${sent} requests were sent`);
});

// ---- behaviour of the defects this fuzzing found (valid input must still work) ---------------------------------
const call = (method, url, token) => {
  const q = request(server)[method](url);
  return token ? q.set('Authorization', `Bearer ${token}`) : q;
};

test('blocking a user works, is repeatable, never overwrites the other side, and refuses bad ids', async () => {
  // Own users and sessions: the route fuzzing above may sign out or change the shared identities.
  const me = await mkUser('player'); const them = await mkUser('player');
  const w2 = { player: me, other: them, tok: { player: (await issueSession({ _id: me, role: 'player', email: 'm@x.test' })).token } };
  const first = await call('post', `/api/v1/friends/block/${w2.other}`, w2.tok.player);
  assert.equal(first.status, 200, first.text);
  assert.equal(first.body.data.friendship.status, 'blocked');
  assert.equal(String(first.body.data.friendship.blockedBy), String(w2.player));
  const again = await call('post', `/api/v1/friends/block/${w2.other}`, w2.tok.player);
  assert.equal(again.status, 200);
  assert.equal(again.body.data.friendship._id, first.body.data.friendship._id, 'same relationship, not a duplicate');
  assert.equal(await col('friendships').countDocuments({ participants: { $all: [w2.player, w2.other] } }), 1);
  // The other player blocks back: the original block stays as it was.
  const otherTok = (await issueSession({ _id: w2.other, role: 'player', email: 'x@x.test' })).token;
  const back = await call('post', `/api/v1/friends/block/${w2.player}`, otherTok);
  assert.equal(back.status, 200);
  assert.equal(String((await col('friendships').findOne({ participants: { $all: [w2.player, w2.other] } })).blockedBy), String(w2.player));
  assert.equal((await call('post', `/api/v1/friends/block/${w2.player}`, w2.tok.player)).status, 400, 'cannot block yourself');
  assert.equal((await call('post', '/api/v1/friends/block/not-an-id', w2.tok.player)).status, 404);
  assert.equal((await call('post', `/api/v1/friends/block/${oid()}`, w2.tok.player)).status, 404, 'unknown user');
});

test('an existing friendship becomes blocked in place', async () => {
  const a = await mkUser('player'); const b = await mkUser('player');
  const ids = [a, b].sort((x, y) => String(x).localeCompare(String(y)));
  const fid = oid();
  await col('friendships').insertOne({ _id: fid, participants: ids, requestedBy: a, status: 'accepted' });
  const tok = (await issueSession({ _id: a, role: 'player', email: 'a@x.test' })).token;
  const res = await call('post', `/api/v1/friends/block/${b}`, tok);
  assert.equal(res.status, 200, res.text);
  const doc = await col('friendships').findOne({ _id: fid });
  assert.deepEqual([doc.status, String(doc.blockedBy)], ['blocked', String(a)]);
});

test('venue list: real filters work, nonsense is a 400, empty values mean "not given"', async () => {
  // Its own venue: the route fuzzing above may have changed the shared one.
  const ownVenue = oid();
  await col('venues').insertOne({ _id: ownVenue, ownerId: w.owner, name: 'Nearby Arena', address: 'Dhaka', city: 'Dhaka', status: 'active', isApproved: true, rating: 4, location: { type: 'Point', coordinates: [90.4, 23.8] } });
  const ok = await call('get', '/api/v1/venues?city=Dhaka&lat=23.8&lng=90.4&radius=10&limit=5&sort=rating');
  assert.equal(ok.status, 200, ok.text);
  assert.ok(ok.body.data.venues.some((v) => String(v._id) === String(ownVenue)), 'the nearby venue is listed');
  assert.equal(ok.body.data.limit, 5);
  assert.equal((await call('get', '/api/v1/venues?lat=&lng=&radius=&minRating=&date=&time=')).status, 200, 'empty means not given');
  for (const bad of ['lat=abc&lng=90&radius=5', 'lat=95&lng=90&radius=5', 'lat=23&lng=200&radius=5', 'lat=23&lng=90&radius=-1', 'lat=23&lng=90&radius=100000', 'minRating=9', 'date=2026-13-45', 'date=tomorrow', 'time=7pm']) {
    assert.equal((await call('get', `/api/v1/venues?${bad}`)).status, 400, bad);
  }
  assert.equal((await call('get', '/api/v1/venues?limit=1000')).body.data.limit, 100, 'limit is clamped, not refused');
  assert.equal((await call('get', '/api/v1/venues?sort=__proto__')).status, 200, 'unknown sort falls back to the default');
});

test('a NUL byte anywhere in the input is a 400 (it used to be a 500 on search)', async () => {
  assert.equal((await call('get', '/api/v1/venues?city=a%00b')).status, 400);
  assert.equal((await call('get', '/api/v1/admin/users?search=a%00b', w.tok.admin)).status, 400);
  assert.equal((await call('post', '/api/v1/auth/send-otp').send({ email: 'a\u0000b@x.test' })).status, 400);
});
