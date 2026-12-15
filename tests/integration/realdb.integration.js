// Real-MongoDB integration tests for the highest-risk queries (starts ET-029).
// Needs a LOCAL replica-set MongoDB (transactions):  MONGO_TEST_URI=mongodb://127.0.0.1:27999/?replicaSet=rs0
// Refuses to run against anything that is not localhost. Uses a throwaway database and drops it afterwards.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('real-DB integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri; // satisfies env validation; never the real database
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { Types } = mongoose;
const { Booking } = require('../../src/models/Booking.model');
const { Slot } = require('../../src/models/Slot.model');
const { Payout } = require('../../src/models/Payout.model');
const { Otp } = require('../../src/models/Otp.model');
const otp = require('../../src/services/otp.service');
const { createBooking } = require('../../src/services/booking.service');
const { calculatePayouts } = require('../../src/controllers/admin/payouts.controller');
const { executeDisbursement } = require('../../src/controllers/admin/disbursements.controller');
const owner = require('../../src/controllers/owner/payouts.controller');

const dbName = `eturf_it_${Date.now()}`;
const col = (n) => mongoose.connection.collection(n);
const oid = () => new Types.ObjectId();
const call = (h, req) => new Promise((resolve, reject) => {
  h({ body: {}, user: { _id: oid() }, ...req }, { status() { return this; }, json(v) { resolve(v.data); return this; } }, reject);
});

test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

test('OTP: concurrent wrong guesses are capped at 5 attempts, then even the right code fails', async () => {
  const target = { email: 'cap@example.test' };
  const code = await otp.issueOtp(target, 0);
  const wrong = code === '000000' ? '111111' : '000000';
  const results = await Promise.allSettled(Array.from({ length: 25 }, () => otp.verifyAndConsumeOtp(target, wrong)));
  assert.ok(results.every((r) => r.status === 'rejected'));
  assert.equal(await Otp.countDocuments(target), 0, 'record must be deleted after hitting the cap');
  await assert.rejects(otp.verifyAndConsumeOtp(target, code));
});

test('OTP: a correct code can be consumed exactly once under concurrency', async () => {
  const target = { email: 'once@example.test' };
  const code = await otp.issueOtp(target, 0);
  const results = await Promise.allSettled(Array.from({ length: 10 }, () => otp.verifyAndConsumeOtp(target, code)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
});

test('OTP: the plaintext code is never stored', async () => {
  const target = { email: 'hash@example.test' };
  const code = await otp.issueOtp(target, 0);
  const doc = await col('otps').findOne(target);
  assert.notEqual(doc.otp, code);
  assert.match(doc.otp, /^[0-9a-f]{64}$/);
});

async function seedVenue({ withMethod = true } = {}) {
  const ownerId = oid(); const venueId = oid();
  await col('users').insertOne({ _id: ownerId, name: 'Owner', role: 'owner', email: `${ownerId}@x.test`, referralCode: String(ownerId) });
  await col('venues').insertOne({ _id: venueId, ownerId, name: 'Alpha Turf', address: 'x', status: 'active', isApproved: true });
  if (withMethod) await col('payoutmethods').insertOne({ ownerId, type: 'bkash', mfsPhone: '01811111111', isDefault: true, isActive: true, verificationStatus: 'verified' });
  return { ownerId, venueId };
}
const bookingDoc = (venueId, o = {}) => ({
  _id: oid(), bookingRef: `BK-${oid()}`, playerId: oid(), venueId, venueName: 'Alpha Turf', venueAddress: 'x', pitchName: 'P1',
  date: '2026-07-10', startTime: '10:00', endTime: '11:00', totalAmount: 1000, platformFee: 100, ownerPayout: 900, discountAmount: 0,
  status: 'completed', paymentStatus: 'paid', paymentMethod: 'bkash', isManual: false, hasReview: false, ...o,
});

test('payouts: concurrent calculate runs settle every booking exactly once, to the venue owner', async () => {
  const { ownerId, venueId } = await seedVenue();
  const docs = Array.from({ length: 12 }, () => bookingDoc(venueId));
  await col('bookings').insertMany(docs);
  await col('bookings').insertOne(bookingDoc(venueId, { paymentMethod: 'cash' }));
  const body = { startDate: '2026-07-01', endDate: '2026-07-31' };
  await Promise.all([call(calculatePayouts, { body }), call(calculatePayouts, { body }), call(calculatePayouts, { body })]);
  const payouts = await Payout.find({ ownerId }).lean();
  assert.ok(payouts.length >= 1);
  assert.equal(payouts.reduce((s, p) => s + p.netPayoutAmount, 0), 12 * 900, 'every booking counted once');
  assert.equal(payouts.reduce((s, p) => s + p.totalBookings, 0), 12);
  const settled = await col('bookings').find({ venueId, payoutId: { $exists: true } }).toArray();
  assert.equal(settled.length, 12);
  assert.equal(await col('bookings').countDocuments({ venueId, paymentMethod: 'cash', payoutId: { $exists: false } }), 1);
  const again = await call(calculatePayouts, { body });
  assert.equal(again.generatedPayouts, 0);
});

test('owner balance and payout requests use the real aggregate and cannot overdraw', async () => {
  const { ownerId, venueId } = await seedVenue();
  await col('bookings').insertMany([bookingDoc(venueId), bookingDoc(venueId), bookingDoc(venueId, { status: 'confirmed' })]);
  const bal = await call(owner.getPayoutBalance, { user: { _id: ownerId } });
  assert.equal(bal.availableBalance, 1800);
  const reqs = await Promise.allSettled([
    call(owner.requestPayout, { user: { _id: ownerId }, body: { amount: 1500, destination: '01811111111' } }),
    call(owner.requestPayout, { user: { _id: ownerId }, body: { amount: 1500, destination: '01811111111' } }),
  ]);
  assert.equal(reqs.filter((r) => r.status === 'fulfilled').length, 1, 'only one of two overlapping requests may succeed');
  assert.equal((await call(owner.getPayoutBalance, { user: { _id: ownerId } })).availableBalance, 300);
  await assert.rejects(call(owner.requestPayout, { user: { _id: ownerId }, body: { amount: 1000, destination: '01999999999' } }));
});

test('disbursement: two concurrent executions settle a queued payout once', async () => {
  const p = oid();
  await col('payouts').insertOne({ _id: p, payoutRef: `PAY-${p}`, ownerId: oid(), ownerName: 'O', venueName: 'V', period: 'x', totalBookings: 1, grossBookingValue: 1, platformCommission: 0, netPayoutAmount: 900, payoutMethod: { type: 'bkash', accountNumber: '018' }, status: 'queued' });
  const mk = (ref) => call(executeDisbursement, { body: { payments: [{ payoutId: String(p), transactionRef: ref }], disbursementGateway: 'manual' } });
  const r = await Promise.allSettled([mk('REF-AAAA'), mk('REF-BBBB')]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal((await col('payouts').findOne({ _id: p })).status, 'disbursed');
  assert.equal(await col('disbursements').countDocuments({ payoutIds: p }), 1);
});

test('booking: two players racing for one slot, exactly one wins (real transaction)', async () => {
  const { ownerId, venueId } = await seedVenue({ withMethod: false });
  const pitchId = oid(); const slotId = oid();
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P1' });
  await col('slots').insertOne({ _id: slotId, pitchId, venueId, date: '2026-12-30', startTime: '10:00', endTime: '11:00', price: 1000, status: 'available' });
  const results = await Promise.allSettled([
    createBooking({ playerId: oid(), slotId: String(slotId), paymentMethod: 'bkash' }),
    createBooking({ playerId: oid(), slotId: String(slotId), paymentMethod: 'bkash' }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(results.map((r) => r.reason?.message)));
  const loser = results.find((r) => r.status === 'rejected');
  assert.ok(loser.reason.statusCode === 409, 'loser must get a 409 Conflict, got: ' + (loser.reason.statusCode ?? loser.reason.name) + ' ' + loser.reason.message);
  assert.equal(await Booking.countDocuments({ slotId }), 1);
  const slot = await Slot.findById(slotId).lean();
  assert.equal(slot.status, 'reserved');
  const b = await Booking.findOne({ slotId }).lean();
  assert.equal(b.platformFee + b.ownerPayout, b.totalAmount);
  assert.equal(String(ownerId).length, 24);
});
