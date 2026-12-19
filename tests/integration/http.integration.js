// HTTP-level tests (supertest) against the real Express app + a real local MongoDB (ET-029).
// Same safety rules as realdb.integration.js: needs MONGO_TEST_URI on localhost, throwaway database.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('http integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri;
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.VERCEL = '1'; // app.ts: do not listen, connect to the real DB or start cron jobs on import

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { app } = require('../../src/app');
const otp = require('../../src/services/otp.service');
const { dhakaDateStr, addDaysToDateStr } = require('../../src/utils/dhakaTime');

const dbName = `eturf_http_${Date.now()}`;
const col = (n) => mongoose.connection.collection(n);
const oid = () => new mongoose.Types.ObjectId();
const { issueSession } = require('../../src/services/session.service');
// A real server-side session + access token (tokens without a live session are rejected).
const tokenFor = async (userId, role, opts = {}) => (await issueSession({ _id: userId, role, email: `${userId}@x.test` }, opts)).token;
const auth = (t) => ({ Authorization: `Bearer ${t}` });

test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

async function seedOwnerWithSlot() {
  const ownerId = oid(); const venueId = oid(); const pitchId = oid(); const slotId = oid();
  await col('users').insertOne({ _id: ownerId, name: 'Owner', role: 'owner', status: 'active', email: `${ownerId}@x.test`, referralCode: String(ownerId) });
  await col('venues').insertOne({ _id: venueId, ownerId, name: 'Alpha Turf', address: 'x', status: 'active', isApproved: true });
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P1' });
  await col('slots').insertOne({ _id: slotId, pitchId, venueId, date: addDaysToDateStr(dhakaDateStr(), 10), startTime: '10:00', endTime: '11:00', price: 1000, status: 'available' });
  return { ownerId, venueId, pitchId, slotId, token: await tokenFor(ownerId, 'owner') };
}
async function loginPlayer(email) {
  const code = await otp.issueOtp({ email }, 0);
  const res = await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: code, targetApp: 'player' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { token: res.body.data.token, userId: res.body.data.user._id };
}

test('health check answers 200 and reveals nothing else; readiness answers 200 while the database is reachable', async () => {
  const res = await request(app).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok' });
  const ready = await request(app).get('/health/ready');
  assert.equal(ready.status, 200);
  assert.deepEqual(ready.body, { status: 'ok' });
  assert.match(ready.headers['x-request-id'], /^[0-9a-f-]{36}$/);
});

test('protected routes refuse missing, malformed and forged tokens', async () => {
  assert.equal((await request(app).get('/api/v1/bookings')).status, 401);
  assert.equal((await request(app).get('/api/v1/bookings').set(auth('not-a-token'))).status, 401);
  const forged = jwt.sign({ userId: String(oid()), role: 'admin' }, 'some-other-secret');
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(forged))).status, 401);
  const unknownUser = await tokenFor(oid(), 'player');
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(unknownUser))).status, 401);
});

test('a player token cannot use owner routes (403)', async () => {
  const { token } = await loginPlayer('roles@example.test');
  const res = await request(app).get('/api/v1/owner/slots').set(auth(token));
  assert.equal(res.status, 403);
});

test('login by email code: wrong code is refused, the right code works once, the same code cannot be replayed', async () => {
  const email = 'login@example.test';
  const code = await otp.issueOtp({ email }, 0);
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal((await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: wrong, targetApp: 'player' })).status, 400);
  const ok = await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: code, targetApp: 'player' });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.data.token);
  assert.equal(ok.body.data.isNewUser, true);
  assert.equal((await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: code, targetApp: 'player' })).status, 400);
});

test('input validation: malformed booking and OTP bodies answer 400 with details', async () => {
  const { token } = await loginPlayer('validate@example.test');
  const bad = await request(app).post('/api/v1/bookings').set(auth(token)).send({ slotId: 123, paymentMethod: 'bitcoin' });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.data?.details);
  assert.equal((await request(app).post('/api/v1/auth/verify-otp').send({ email: 'not-an-email', otp: '12' })).status, 400);
});

test('player journey over HTTP: book a slot, a second player loses (409), cannot cancel it (404), the owner cannot be impersonated', async () => {
  await col('platformconfigs').updateOne({}, { $set: { paymentBkashNumber: '01712345678' } }, { upsert: true });
  const s = await seedOwnerWithSlot();
  const a = await loginPlayer('player-a@example.test');
  const b = await loginPlayer('player-b@example.test');

  const booked = await request(app).post('/api/v1/bookings').set(auth(a.token)).send({ slotId: String(s.slotId), paymentMethod: 'bkash' });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const bookingId = booked.body.data.booking._id ?? booked.body.data.booking.bookingId;

  const loser = await request(app).post('/api/v1/bookings').set(auth(b.token)).send({ slotId: String(s.slotId), paymentMethod: 'bkash' });
  assert.equal(loser.status, 409);
  assert.equal(loser.body.code, 'SLOT_NOT_AVAILABLE');

  const steal = await request(app).put(`/api/v1/bookings/${bookingId}/cancel`).set(auth(b.token)).send({});
  assert.equal(steal.status, 404);
  assert.equal((await mongoose.connection.collection('bookings').findOne({ _id: new mongoose.Types.ObjectId(bookingId) })).status, 'pending_payment');

  const mine = await request(app).get('/api/v1/bookings').set(auth(a.token));
  assert.equal(mine.status, 200);
  assert.equal(mine.body.data.bookings.length, 1);
  const theirs = await request(app).get('/api/v1/bookings').set(auth(b.token));
  assert.equal(theirs.body.data.bookings.length, 0);
});

test('owners can only touch their own venue slots over HTTP (foreign slot answers 404, nothing changes)', async () => {
  const mine = await seedOwnerWithSlot();
  const other = await seedOwnerWithSlot();
  const res = await request(app).put(`/api/v1/owner/slots/${other.slotId}`).set(auth(mine.token)).send({ price: 1 });
  assert.equal(res.status, 404);
  assert.equal((await col('slots').findOne({ _id: other.slotId })).price, 1000);
  const own = await request(app).put(`/api/v1/owner/slots/${mine.slotId}`).set(auth(mine.token)).send({ price: 1200 });
  assert.equal(own.status, 200, JSON.stringify(own.body));
  assert.equal((await col('slots').findOne({ _id: mine.slotId })).price, 1200);
});

test('an admin token without the second factor is refused with ADMIN_2FA_REQUIRED', async () => {
  const adminId = oid();
  await col('users').insertOne({ _id: adminId, name: 'A', role: 'admin', status: 'active', email: `${adminId}@x.test`, referralCode: String(adminId) });
  const res = await request(app).get('/api/v1/admin/dashboard').set(auth(await tokenFor(adminId, 'admin', { refreshable: false, amr: ['otp'] })));
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'ADMIN_2FA_REQUIRED');
});

// ─── ET-103: admin panel sign-in (targetApp 'admin') ─────────────────────────────
test("admin panel: an email code is only issued to an existing admin, and the answer is the same either way", async () => {
  const stranger = `stranger-${Date.now()}@x.test`;
  const playerEmail = `player-${Date.now()}@x.test`;
  await col('users').insertOne({ _id: oid(), name: 'P', role: 'player', status: 'active', email: playerEmail, referralCode: String(oid()) });
  const before = await col('otps').countDocuments({});
  const a = await request(app).post('/api/v1/auth/send-otp').send({ email: stranger, targetApp: 'admin' });
  const b = await request(app).post('/api/v1/auth/send-otp').send({ email: playerEmail, targetApp: 'admin' });
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.deepEqual(a.body.data, b.body.data);
  assert.equal(await col('otps').countDocuments({}), before, 'no code may be created for a non-admin');
});

test('admin panel: a valid code for a non-admin never signs in and never creates an account', async () => {
  const email = `nobody-${Date.now()}@x.test`;
  const code = await otp.issueOtp({ email }, 0);
  const res = await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: code, targetApp: 'admin' });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'OTP_INVALID');
  assert.equal(res.body.data?.token, undefined);
  assert.equal(await col('users').countDocuments({ email }), 0, 'no player account may be created by the admin panel');

  const playerEmail = `existing-${Date.now()}@x.test`;
  await col('users').insertOne({ _id: oid(), name: 'P', role: 'player', status: 'active', email: playerEmail, referralCode: String(oid()) });
  const code2 = await otp.issueOtp({ email: playerEmail }, 0);
  const res2 = await request(app).post('/api/v1/auth/verify-otp').send({ email: playerEmail, otp: code2, targetApp: 'admin' });
  assert.equal(res2.status, 400);
  assert.equal(res2.body.code, 'OTP_INVALID');
  assert.equal(res2.body.data?.token, undefined);
});

test('admin panel: a real admin passes the guard and reaches the second-factor step (never a plain session)', async () => {
  const email = `adm-${Date.now()}@x.test`;
  await col('users').insertOne({ _id: oid(), name: 'A', role: 'admin', status: 'active', email, referralCode: String(oid()) });
  const code = await otp.issueOtp({ email }, 0);
  const res = await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: code, targetApp: 'admin' });
  assert.notEqual(res.status, 400, 'an admin must not be rejected as OTP_INVALID');
  assert.equal(res.body.data?.token, undefined, 'a code alone must never yield a session for an admin');
});

// ─── ET-038: input hardening ─────────────────────────────────────────────────
test('ET-038: Mongo operator injection in query string or body is rejected (400)', async () => {
  assert.equal((await request(app).get('/api/v1/venues?city[$ne]=x')).status, 400);
  assert.equal((await request(app).get('/api/v1/venues?status[$ne]=x&limit=5')).status, 400);
  assert.equal((await request(app).post('/api/v1/auth/verify-otp').send({ email: { $ne: null }, otp: '123456' })).status, 400);
  const { token } = await loginPlayer('inject@example.test');
  assert.equal((await request(app).post('/api/v1/bookings').set(auth(token)).send({ slotId: { $gt: '' }, paymentMethod: 'bkash' })).status, 400);
});

test('ET-038: search text is matched literally, so regex metacharacters cannot cause ReDoS or odd matches', async () => {
  const ownerId = oid();
  await col('users').insertOne({ _id: ownerId, name: 'O', role: 'owner', status: 'active', email: `${ownerId}@x.test`, referralCode: String(ownerId) });
  const literal = oid(); const plain = oid();
  const mk = (_id, city) => ({ _id, ownerId, name: 'V', address: 'x', city, status: 'active', isApproved: true, location: { type: 'Point', coordinates: [90, 23] } });
  await col('venues').insertMany([mk(literal, '(a+)+$ Dhaka'), mk(plain, 'Dhaka')]);

  const started = Date.now();
  const evil = await request(app).get('/api/v1/venues').query({ city: '(a+)+$' });
  assert.equal(evil.status, 200, JSON.stringify(evil.body));
  assert.deepEqual(evil.body.data.venues.map((v) => String(v._id)), [String(literal)]); // literal match only
  const catastrophic = await request(app).get('/api/v1/venues').query({ city: `${'a'.repeat(40)}!(a+)+$` });
  assert.equal(catastrophic.status, 200);
  assert.ok(Date.now() - started < 3000, 'pattern must not trigger catastrophic backtracking');
  // "." must not act as a wildcard
  const dot = await request(app).get('/api/v1/venues').query({ city: 'D.aka' });
  assert.equal(dot.body.data.venues.length, 0);
});

test('ET-038: page and limit are clamped; garbage falls back to defaults instead of 500', async () => {
  const big = await request(app).get('/api/v1/venues?limit=100000&page=1');
  assert.equal(big.status, 200);
  assert.equal(big.body.data.limit, 100);
  const neg = await request(app).get('/api/v1/venues?limit=-5&page=-3');
  assert.equal(neg.status, 200);
  assert.equal(neg.body.data.limit, 1);
  assert.equal(neg.body.data.page, 1);
  const junk = await request(app).get('/api/v1/venues?limit=abc&page=xyz');
  assert.equal(junk.status, 200);
  assert.equal(junk.body.data.limit, 20);
  const repeated = await request(app).get('/api/v1/venues?limit=5&limit=7');
  assert.equal(repeated.body.data.limit, 7);
});

test('ET-038: owner booking search with a hostile pattern is safe', async () => {
  const s = await seedOwnerWithSlot();
  const res = await request(app).get('/api/v1/owner/bookings').query({ search: '(a+)+$' }).set(auth(s.token));
  assert.equal(res.status, 200, JSON.stringify(res.body));
});

// ---------------------------------------------------------------------------------------------
// ET-037: server-side sessions, refresh-token rotation, revocation
// ---------------------------------------------------------------------------------------------
async function loginFull(email) {
  const code = await otp.issueOtp({ email }, 0);
  const res = await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: code, targetApp: 'player' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.data;
}
const { Session } = require('../../src/models/Session.model');

test('ET-037: login returns a short-lived access token plus a refresh token, and only a hash is stored', async () => {
  const d = await loginFull('sess1@example.test');
  assert.ok(d.token && d.refreshToken && d.expiresIn === 3600);
  const [sid, secret] = d.refreshToken.split('.');
  const row = await col('sessions').findOne({ _id: new mongoose.Types.ObjectId(sid) });
  assert.ok(row && row.refreshHash && row.refreshHash !== secret, 'refresh secret must not be stored in clear');
  assert.equal(JSON.stringify(row).includes(secret), false);
});

test('ET-037: refresh rotates the token; replaying the old one is a race first, theft later (kills the session)', async () => {
  const d = await loginFull('sess2@example.test');
  const r1 = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: d.refreshToken });
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.notEqual(r1.body.data.refreshToken, d.refreshToken);
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(r1.body.data.token))).status, 200);
  // immediate replay of the old token: treated as a client race, session survives
  const race = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: d.refreshToken });
  assert.equal(race.status, 401);
  assert.equal(race.body.code, 'REFRESH_RACE');
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(r1.body.data.token))).status, 200);
  // replay after the race window: the whole session is revoked, including the newest tokens
  const sid = d.refreshToken.split('.')[0];
  await Session.updateOne({ _id: sid }, { $set: { rotatedAt: new Date(Date.now() - 60_000) } });
  const reuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: d.refreshToken });
  assert.equal(reuse.status, 401);
  assert.equal(reuse.body.code, 'REFRESH_REUSED');
  const dead = await request(app).get('/api/v1/bookings').set(auth(r1.body.data.token));
  assert.equal(dead.status, 401);
  assert.equal(dead.body.code, 'SESSION_REVOKED');
  assert.equal((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: r1.body.data.refreshToken })).status, 401);
});

test('ET-037: logout kills the access token and the refresh token immediately', async () => {
  const d = await loginFull('sess3@example.test');
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(d.token))).status, 200);
  assert.equal((await request(app).post('/api/v1/auth/logout').set(auth(d.token))).status, 200);
  const after = await request(app).get('/api/v1/bookings').set(auth(d.token));
  assert.equal(after.status, 401);
  assert.equal(after.body.code, 'SESSION_REVOKED');
  assert.equal((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: d.refreshToken })).status, 401);
});

test('ET-037: forged, alg-confused and step-up tokens are refused; malformed refresh tokens are 400/401', async () => {
  const d = await loginFull('sess4@example.test');
  const claims = jwt.decode(d.token);
  const hs512 = jwt.sign({ userId: claims.userId, role: claims.role, sid: claims.sid }, process.env.JWT_SECRET, { algorithm: 'HS512' });
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(hs512))).status, 401);
  const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ userId: claims.userId, role: 'admin', sid: claims.sid })).toString('base64url')}.`;
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(none))).status, 401);
  const stepUp = jwt.sign({ purpose: 'admin-2fa', uid: claims.userId, userId: claims.userId, role: 'player', sid: claims.sid }, process.env.JWT_SECRET, { expiresIn: 60 });
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(stepUp))).status, 401);
  const expired = jwt.sign({ userId: claims.userId, role: 'player', sid: claims.sid }, process.env.JWT_SECRET, { expiresIn: -5 });
  const exp = await request(app).get('/api/v1/bookings').set(auth(expired));
  assert.equal(exp.status, 401);
  assert.equal(exp.body.code, 'TOKEN_EXPIRED');
  assert.equal((await request(app).post('/api/v1/auth/refresh').send({})).status, 400);
  assert.equal((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: 'x'.repeat(40) })).status, 401);
  assert.equal((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: `${claims.sid}.${'y'.repeat(43)}` })).status, 401);
});

test('ET-037: a blocked user cannot refresh and the session is revoked', async () => {
  const d = await loginFull('sess5@example.test');
  await col('users').updateOne({ email: 'sess5@example.test' }, { $set: { status: 'blocked' } });
  const res = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: d.refreshToken });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'ACCOUNT_INACTIVE');
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(d.token))).status, 401);
});

test('ET-037: owner "sign out all devices" revokes every session of that user, not other users', async () => {
  const s = await seedOwnerWithSlot();
  const second = await tokenFor(s.ownerId, 'owner');
  const other = await seedOwnerWithSlot();
  assert.equal((await request(app).post('/api/v1/owner/security/devices/revoke-all').set(auth(s.token))).status, 200);
  assert.equal((await request(app).get('/api/v1/owner/security/devices').set(auth(s.token))).status, 401);
  assert.equal((await request(app).get('/api/v1/owner/security/devices').set(auth(second))).status, 401);
  assert.equal((await request(app).get('/api/v1/owner/security/devices').set(auth(other.token))).status, 200);
});

// ---------------------------------------------------------------------------------------------
// ET-030 / ET-031: headers, CORS, per-route limiters on the real app
// ---------------------------------------------------------------------------------------------
test('ET-031: every response carries a strict CSP; browser origins outside the allow-list get no CORS headers', async () => {
  const res = await request(app).get('/health');
  assert.match(res.headers['content-security-policy'], /default-src 'none'/);
  assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
  const evil = await request(app).options('/api/v1/venues').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
  assert.equal(evil.headers['access-control-allow-origin'], undefined);
  const evilGet = await request(app).get('/health').set('Origin', 'https://evil.example');
  assert.equal(evilGet.status, 200); // not a 500: the browser, not the server, enforces CORS
  assert.equal(evilGet.headers['access-control-allow-origin'], undefined);
  const ok = await request(app).get('/health').set('Origin', 'http://localhost:3000');
  assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:3000');
});

test('ET-031: docs page pins the Scalar bundle with an integrity hash and its own CSP', async () => {
  const res = await request(app).get('/docs');
  assert.equal(res.status, 200);
  assert.match(res.text, /@scalar\/api-reference@\d+\.\d+\.\d+\/dist\/browser\/standalone\.js/);
  assert.match(res.text, /integrity="sha384-/);
  assert.match(res.headers['content-security-policy'], /cdn\.jsdelivr\.net/);
});

test('ET-030: booking creation is limited per signed-in user (10/min) and users are limited separately', async () => {
  const a = await loginPlayer('rl-a@example.test'); const b = await loginPlayer('rl-b@example.test');
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await request(app).post('/api/v1/bookings').set(auth(a.token)).send({})).status);
  assert.equal(codes.filter((c) => c === 429).length, 1, JSON.stringify(codes));
  assert.equal(codes[10], 429);
  assert.notEqual((await request(app).post('/api/v1/bookings').set(auth(b.token)).send({})).status, 429);
});
