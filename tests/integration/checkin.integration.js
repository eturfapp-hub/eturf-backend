// ET-086: staff and owner check-in of today's bookings.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('checkin integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri;
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.VERCEL = '1';
process.env.RATE_LIMIT_GLOBAL_MAX = '1000000';

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { Booking } = require('../../src/models/Booking.model');
const { Slot } = require('../../src/models/Slot.model');
const { Promotion } = require('../../src/models/Promotion.model');
const { User } = require('../../src/models/User.model');
const { createBooking, confirmPayment, cancelBooking } = require('../../src/services/booking.service');
const expiry = require('../../src/jobs/payment-expiry.job');
const request = require('supertest');
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');
const { dhakaDateStr, addDaysToDateStr } = require('../../src/utils/dhakaTime');

const dbName = `eturf_checkin_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

const FUTURE = () => addDaysToDateStr(dhakaDateStr(), 14);

const tok = async (_id, role) => ({ Authorization: `Bearer ${(await issueSession({ _id, role, email: `${_id}@x.test` })).token}` });
async function user(role) { const _id = oid(); await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id), createdAt: new Date() }); return { _id, h: await tok(_id, role) }; }
async function venue(ownerId) { const _id = oid(); await col('venues').insertOne({ _id, ownerId, name: 'Arena', address: 'Dhaka', status: 'active', isApproved: true }); return _id; }
async function booking(venueId, extra = {}) {
  const _id = oid();
  await col('bookings').insertOne({ _id, bookingRef: `BK-${_id}`, playerId: oid(), venueId, venueName: 'Arena', venueAddress: 'x', pitchName: 'P1', date: dhakaDateStr(), startTime: '18:00', endTime: '19:00', totalAmount: 1000, platformFee: 150, ownerPayout: 850, taxesFees: 0, discountAmount: 0, status: 'confirmed', paymentStatus: 'paid', paymentMethod: 'cash', isManual: false, hasReview: false, createdAt: new Date(), updatedAt: new Date(), ...extra });
  return _id;
}
const assign = (staffId, ownerId, venueId, permissions = []) => col('staffassignments').insertOne({ _id: oid(), venueId, staffId, ownerId, status: 'active', permissions });
const checkIn = (u, id) => request(app).post(`/api/v1/owner/bookings/${id}/check-in`).set(u.h || {});

test('an owner checks in a confirmed booking for today; nothing else about it changes', async () => {
  const owner = await user('owner'); const v = await venue(owner._id); const id = await booking(v);
  const res = await checkIn(owner, id);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const b = await col('bookings').findOne({ _id: id });
  assert.ok(b.checkedInAt); assert.equal(String(b.checkedInBy), String(owner._id));
  assert.deepEqual([b.status, b.paymentStatus, b.totalAmount, b.ownerPayout], ['confirmed', 'paid', 1000, 850], 'status and money untouched');
});

test('staff assigned to the venue can check in; money fields are hidden without view_financials', async () => {
  const owner = await user('owner'); const v = await venue(owner._id);
  const plain = await user('staff'); await assign(plain._id, owner._id, v, ['manage_profile']);
  const rich = await user('staff'); await assign(rich._id, owner._id, v, ['view_financials']);
  const r1 = await checkIn(plain, await booking(v));
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.equal(r1.body.data.booking.ownerPayout, undefined); assert.equal(r1.body.data.booking.platformFee, undefined);
  const r2 = await checkIn(rich, await booking(v));
  assert.equal(r2.status, 200); assert.equal(r2.body.data.booking.ownerPayout, 850);
});

test('people with no access are refused (404, 403 or 401), and nothing is recorded', async () => {
  const owner = await user('owner'); const other = await user('owner'); const v = await venue(owner._id); const id = await booking(v);
  const stranger = await user('staff'); const elsewhere = await venue(other._id); await assign(stranger._id, other._id, elsewhere, []);
  const player = await user('player');
  assert.equal((await checkIn(other, id)).status, 404, 'another owner');
  assert.equal((await checkIn(stranger, id)).status, 403, 'staff of a different venue');
  assert.equal((await checkIn(player, id)).status, 403, 'a player');
  assert.equal((await request(app).post(`/api/v1/owner/bookings/${id}/check-in`)).status, 401);
  assert.equal((await checkIn(owner, 'not-an-id')).status, 404);
  assert.equal((await col('bookings').findOne({ _id: id })).checkedInAt, undefined);
  const revoked = await user('staff'); await col('staffassignments').insertOne({ _id: oid(), venueId: v, staffId: revoked._id, ownerId: owner._id, status: 'revoked', permissions: [] });
  assert.equal((await checkIn(revoked, id)).status, 403, 'staff whose assignment ended');
});

test('only a confirmed, real booking on its own day, and only once', async () => {
  const owner = await user('owner'); const v = await venue(owner._id);
  const tomorrow = addDaysToDateStr(dhakaDateStr(), 1); const yesterday = addDaysToDateStr(dhakaDateStr(), -1);
  const expect = async (extra, status, code) => { const id = await booking(v, extra); const r = await checkIn(owner, id); assert.equal(r.status, status, JSON.stringify(extra) + JSON.stringify(r.body)); if (code) assert.equal(r.body.code, code); assert.equal((await col('bookings').findOne({ _id: id })).checkedInAt, undefined); };
  await expect({ status: 'pending_payment', paymentStatus: 'unpaid' }, 409, 'NOT_CONFIRMED');
  await expect({ status: 'cancelled' }, 409, 'NOT_CONFIRMED');
  await expect({ status: 'completed' }, 409, 'NOT_CONFIRMED');
  await expect({ date: tomorrow }, 409, 'NOT_TODAY');
  await expect({ date: yesterday }, 409, 'NOT_TODAY');
  await expect({ category: 'maintenance' }, 400);
  const id = await booking(v);
  assert.equal((await checkIn(owner, id)).status, 200);
  const again = await checkIn(owner, id);
  assert.equal(again.status, 409); assert.equal(again.body.code, 'ALREADY_CHECKED_IN');
});

test('six simultaneous check-ins record exactly one', async () => {
  const owner = await user('owner'); const v = await venue(owner._id); const id = await booking(v);
  const staff = []; for (let i = 0; i < 5; i++) { const s = await user('staff'); await assign(s._id, owner._id, v, []); staff.push(s); }
  const res = await Promise.all([checkIn(owner, id), ...staff.map((s) => checkIn(s, id))]);
  assert.equal(res.filter((r) => r.status === 200).length, 1);
  assert.equal(res.filter((r) => r.status === 409).length, 5);
  assert.equal((await col('bookings').findOne({ _id: id })).checkedInAt instanceof Date, true);
});
