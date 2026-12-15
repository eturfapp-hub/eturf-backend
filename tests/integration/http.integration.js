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
const tokenFor = (userId, role) => jwt.sign({ userId: String(userId), role }, process.env.JWT_SECRET, { expiresIn: '1h' });
const auth = (t) => ({ Authorization: `Bearer ${t}` });

test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

async function seedOwnerWithSlot() {
  const ownerId = oid(); const venueId = oid(); const pitchId = oid(); const slotId = oid();
  await col('users').insertOne({ _id: ownerId, name: 'Owner', role: 'owner', status: 'active', email: `${ownerId}@x.test`, referralCode: String(ownerId) });
  await col('venues').insertOne({ _id: venueId, ownerId, name: 'Alpha Turf', address: 'x', status: 'active', isApproved: true });
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P1' });
  await col('slots').insertOne({ _id: slotId, pitchId, venueId, date: addDaysToDateStr(dhakaDateStr(), 10), startTime: '10:00', endTime: '11:00', price: 1000, status: 'available' });
  return { ownerId, venueId, pitchId, slotId, token: tokenFor(ownerId, 'owner') };
}
async function loginPlayer(email) {
  const code = await otp.issueOtp({ email }, 0);
  const res = await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: code, targetApp: 'player' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { token: res.body.data.token, userId: res.body.data.user._id };
}

test('health check answers 200', async () => {
  const res = await request(app).get('/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('protected routes refuse missing, malformed and forged tokens', async () => {
  assert.equal((await request(app).get('/api/v1/bookings')).status, 401);
  assert.equal((await request(app).get('/api/v1/bookings').set(auth('not-a-token'))).status, 401);
  const forged = jwt.sign({ userId: String(oid()), role: 'admin' }, 'some-other-secret');
  assert.equal((await request(app).get('/api/v1/bookings').set(auth(forged))).status, 401);
  const unknownUser = tokenFor(oid(), 'player');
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
  const res = await request(app).get('/api/v1/admin/dashboard').set(auth(tokenFor(adminId, 'admin')));
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'ADMIN_2FA_REQUIRED');
});
