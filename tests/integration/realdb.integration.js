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
process.env.TOTP_ENCRYPTION_KEY = require('crypto').randomBytes(32).toString('hex');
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
const jwt = require('jsonwebtoken');
const totp = require('../../src/services/totp.service');
const { verifyOtp } = require('../../src/controllers/auth.controller');
const { verifyAuthToken } = require('../../src/middleware/auth');
const adminAuth = require('../../src/services/adminAuth.service');
const { createUserAdmin } = require('../../src/controllers/admin/users.controller');
const { createManualBooking } = require('../../src/controllers/owner/bookings.controller');
const { markNotificationRead } = require('../../src/controllers/player/profile.controller');
const { getVenueSlots } = require('../../src/controllers/player/venues.controller');
const { Referral } = require('../../src/models/Referral.model');
const { Promotion } = require('../../src/models/Promotion.model');
const { Review } = require('../../src/models/Review.model');
const { User } = require('../../src/models/User.model');
const { runEt026Migration } = require('../../src/scripts/migrateEt026Indexes');
const { dhakaDateStr, dhakaTimeStr, addDaysToDateStr, upcomingSlotFilter } = require('../../src/utils/dhakaTime');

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

test('owner payout requests: many overlapping requests can never add up to more than the balance', async () => {
  for (let round = 0; round < 12; round++) {
    const { ownerId, venueId } = await seedVenue();
    await col('bookings').insertMany([bookingDoc(venueId), bookingDoc(venueId), bookingDoc(venueId, { status: 'confirmed' })]);
    assert.equal((await call(owner.getPayoutBalance, { user: { _id: ownerId } })).availableBalance, 1800);
    const attempts = await Promise.allSettled(
      Array.from({ length: 6 }, () => call(owner.requestPayout, { user: { _id: ownerId }, body: { amount: 500, destination: '01811111111' } }))
    );
    const ok = attempts.filter((r) => r.status === 'fulfilled').length;
    const stored = await col('payouts').find({ ownerId, status: 'unpaid' }).toArray();
    assert.equal(stored.length, ok, `round ${round}: stored requests must equal accepted requests`);
    assert.ok(stored.reduce((s, p) => s + p.netPayoutAmount, 0) <= 1800, `round ${round}: overdrawn`);
    assert.equal(ok, 3, `round ${round}: exactly 3 x 500 fit into 1800 (got ${ok})`);
    for (const r of attempts.filter((x) => x.status === 'rejected')) assert.equal(r.reason.statusCode, 409, `round ${round}: a loser must get 409, got ${r.reason.statusCode ?? r.reason.message}`);
  }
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

// ET-017: marking payouts disbursed and writing the disbursement record are one transaction.
const mkPayout = async (status = 'queued', amount = 900) => {
  const _id = oid();
  await col('payouts').insertOne({ _id, payoutRef: `PAY-${_id}`, ownerId: oid(), ownerName: 'O', venueName: 'V', period: 'x', totalBookings: 1, grossBookingValue: amount, platformCommission: 0, netPayoutAmount: amount, payoutMethod: { type: 'bkash', accountNumber: '01800000018' }, status });
  return _id;
};
const disburse = (items) => call(executeDisbursement, { body: { payments: items.map(([id, ref]) => ({ payoutId: String(id), transactionRef: ref })), disbursementGateway: 'manual' } });

test('disbursement: if the record cannot be written, no payout is left marked as disbursed (rollback)', async () => {
  const { Disbursement } = require('../../src/models/Disbursement.model');
  const a = await mkPayout(); const b = await mkPayout();
  const real = Disbursement.create; Disbursement.create = async () => { throw new Error('disk full'); };
  try { await assert.rejects(disburse([[a, 'REF-ROLL-A'], [b, 'REF-ROLL-B']]), /disk full/); } finally { Disbursement.create = real; }
  for (const id of [a, b]) {
    const p = await col('payouts').findOne({ _id: id });
    assert.equal(p.status, 'queued', 'rolled back to queued'); assert.equal(p.disbursedAt, undefined);
  }
  assert.equal(await col('disbursements').countDocuments({ payoutIds: { $in: [a, b] } }), 0);
  const again = await disburse([[a, 'REF-ROLL-A2']]);
  assert.equal(again.executedCount, 1, 'and they can be disbursed afterwards');
});

test('disbursement: a record written just before a failure disappears with the payouts (it shares the transaction)', async () => {
  const { Disbursement } = require('../../src/models/Disbursement.model');
  const a = await mkPayout();
  const real = Disbursement.create;
  Disbursement.create = async (...args) => { await real.apply(Disbursement, args); throw new Error('crash after write'); };
  try { await assert.rejects(disburse([[a, 'REF-ATOM-1']]), /crash after write/); } finally { Disbursement.create = real; }
  assert.equal((await col('payouts').findOne({ _id: a })).status, 'queued');
  assert.equal(await col('disbursements').countDocuments({ payoutIds: a }), 0, 'no orphan disbursement record');
});

test('disbursement: a batch settles the queued payouts, reports the rest, and the totals match', async () => {
  const q1 = await mkPayout('queued', 700); const q2 = await mkPayout('queued', 300); const done = await mkPayout('disbursed', 500);
  const r = await disburse([[q1, 'REF-MIX-1'], [done, 'REF-MIX-2'], [q2, 'REF-MIX-3']]);
  assert.equal(r.executedCount, 2); assert.equal(r.totalDisbursedAmount, 1000);
  assert.deepEqual(r.rejected.map((x) => x.payoutId), [String(done)]);
  assert.deepEqual(r.transactionVouchers.map((v) => v.trxId).sort(), ['REF-MIX-1', 'REF-MIX-3']);
  const row = await col('disbursements').findOne({ payoutIds: q1 });
  assert.equal(row.executedCount, 2); assert.equal(row.payoutIds.length, 2, 'the rejected payout is not in the record');
});

test('disbursement: a batch where nothing is queued is refused (409) and writes nothing', async () => {
  const done = await mkPayout('disbursed'); const before = await col('disbursements').countDocuments();
  await assert.rejects(disburse([[done, 'REF-NONE-1']]), (e) => e.statusCode === 409);
  assert.equal(await col('disbursements').countDocuments(), before);
});

test('booking: two players racing for one slot, exactly one wins (real transaction)', async () => {
  const { ownerId, venueId } = await seedVenue({ withMethod: false });
  const pitchId = oid(); const slotId = oid();
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P1' });
  await col('slots').insertOne({ _id: slotId, pitchId, venueId, date: addDaysToDateStr(dhakaDateStr(), 30), startTime: '10:00', endTime: '11:00', price: 1000, status: 'available' });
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

// ─── ET-025 / ET-091 / ET-026 ───────────────────────────────────────────────
async function seedPitchSlot({ date, startTime = '10:00', status = 'available' } = {}) {
  const { ownerId, venueId } = await seedVenue({ withMethod: false });
  const pitchId = oid(); const slotId = oid();
  const endTime = String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0') + ':00';
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P1' });
  await col('slots').insertOne({ _id: slotId, pitchId, venueId, date: date ?? addDaysToDateStr(dhakaDateStr(), 20), startTime, endTime, price: 1000, status });
  return { ownerId, venueId, pitchId, slotId };
}
const manual = (s, o = {}) => call(createManualBooking, {
  user: { _id: s.ownerId, role: 'owner' },
  body: { pitchId: String(s.pitchId), venueId: String(s.venueId), category: 'walk-in', teamName: 'T', date: o.date ?? addDaysToDateStr(dhakaDateStr(), 20), startTime: o.startTime ?? '10:00', endTime: o.endTime ?? '11:00', rate: 1000, paymentStatus: 'paid', phone: '01711111111' },
});

test('ET-025: a slot that already started (Dhaka time) cannot be booked', async () => {
  const s = await seedPitchSlot({ date: addDaysToDateStr(dhakaDateStr(), -1), startTime: '10:00' });
  await assert.rejects(createBooking({ playerId: oid(), slotId: String(s.slotId), paymentMethod: 'bkash' }), (e) => e.statusCode === 409 && e.code === 'SLOT_IN_PAST');
  assert.equal((await Slot.findById(s.slotId).lean()).status, 'available');
  assert.equal(await Booking.countDocuments({ slotId: s.slotId }), 0);
});

test('ET-025: the player slot list shows started slots as unavailable, future ones as available', async () => {
  const past = await seedPitchSlot({ date: addDaysToDateStr(dhakaDateStr(), -1) });
  const future = await seedPitchSlot();
  const list = async (s, date) => (await call(getVenueSlots, { query: { pitchId: String(s.pitchId), date } })).slots;
  assert.equal((await list(past, addDaysToDateStr(dhakaDateStr(), -1)))[0].status, 'inactive');
  assert.equal((await list(future, addDaysToDateStr(dhakaDateStr(), 20)))[0].status, 'available');
});

test('ET-025: upcomingSlotFilter excludes earlier slots today and past dates in a real query', async () => {
  const { venueId, pitchId } = await seedPitchSlot();
  const today = dhakaDateStr();
  const mk = (date, startTime) => ({ _id: oid(), pitchId, venueId, date, startTime, endTime: '23:59', price: 1, status: 'available' });
  const docs = [mk(addDaysToDateStr(today, -1), '23:00'), mk(today, '00:00'), mk(today, '23:59'), mk(addDaysToDateStr(today, 1), '00:00')];
  await col('slots').insertMany(docs);
  const now = new Date();
  const f = await Slot.find({ venueId, ...upcomingSlotFilter(now) }).lean();
  const keys = f.map((s) => s.date + ' ' + s.startTime);
  assert.ok(!keys.includes(addDaysToDateStr(today, -1) + ' 23:00'));
  assert.ok(keys.includes(addDaysToDateStr(today, 1) + ' 00:00'));
  if (dhakaTimeStr(now) < '23:59') assert.ok(keys.includes(today + ' 23:59'));
  assert.ok(!keys.includes(today + ' 00:00') || dhakaTimeStr(now) < '00:00', 'a slot that started earlier today must be excluded');
});

test('ET-091: a manual booking cannot be placed on an owner-deactivated (blocked) slot', async () => {
  const s = await seedPitchSlot({ status: 'inactive' });
  await assert.rejects(manual(s), (e) => e.statusCode === 409 && e.code === 'SLOT_OCCUPIED');
  assert.equal(await Booking.countDocuments({ venueId: s.venueId }), 0);
  assert.equal((await Slot.findById(s.slotId).lean()).status, 'inactive');
});

test('ET-091: a manual booking on an available slot succeeds and takes the slot', async () => {
  const s = await seedPitchSlot();
  const { booking } = await manual(s);
  assert.equal(booking.status, 'confirmed');
  const slot = await Slot.findById(s.slotId).lean();
  assert.equal(slot.status, 'booked');
  assert.equal(String(slot.bookingId), String(booking._id));
});

test('ET-091: manual booking and a player racing for the same slot, exactly one wins, no overwrite', async () => {
  const s = await seedPitchSlot();
  const results = await Promise.allSettled([manual(s), createBooking({ playerId: oid(), slotId: String(s.slotId), paymentMethod: 'bkash' })]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(results.map((r) => r.reason?.message)));
  assert.equal(results.find((r) => r.status === 'rejected').reason.statusCode, 409);
  assert.equal(await Booking.countDocuments({ venueId: s.venueId }), 1);
});

test('ET-091: a failed manual booking leaves nothing behind (transaction rolls back)', async () => {
  const s = await seedPitchSlot();
  // second hour is blocked, first is free -> whole request must fail and the first hour must stay available
  await col('slots').insertOne({ pitchId: s.pitchId, venueId: s.venueId, date: addDaysToDateStr(dhakaDateStr(), 20), startTime: '11:00', endTime: '12:00', price: 1, status: 'inactive' });
  await assert.rejects(manual(s, { startTime: '10:00', endTime: '12:00' }), (e) => e.code === 'SLOT_OCCUPIED');
  assert.equal((await Slot.findById(s.slotId).lean()).status, 'available');
  assert.equal(await Booking.countDocuments({ venueId: s.venueId }), 0);
});

test('ET-026: indexes exist and the queries use them', async () => {
  const names = async (c) => (await col(c).indexes()).map((i) => i.name);
  assert.ok((await names('bookings')).includes('venueId_1_date_1'));
  assert.ok((await names('bookings')).includes('playerId_1_createdAt_-1'));
  assert.ok((await names('bookings')).includes('slotId_active_unique'));
  assert.ok((await names('payouts')).includes('ownerId_1_status_1'));
  assert.ok((await names('reviews')).includes('venueId_1_createdAt_-1'));
  const plan = await Booking.find({ venueId: oid(), date: '2026-01-01' }).explain('queryPlanner');
  assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /IXSCAN/);
  const plan2 = await Review.find({ venueId: oid() }).sort({ createdAt: -1 }).explain('queryPlanner');
  assert.match(JSON.stringify(plan2.queryPlanner.winningPlan), /IXSCAN/);
  assert.doesNotMatch(JSON.stringify(plan2.queryPlanner.winningPlan), /SORT/); // index provides the order
});

test('ET-026: two live bookings cannot share a slot, but a cancelled one does not block rebooking', async () => {
  const { venueId } = await seedVenue({ withMethod: false });
  const slotId = oid();
  await col('bookings').insertOne(bookingDoc(venueId, { slotId, status: 'cancelled' }));
  await col('bookings').insertOne(bookingDoc(venueId, { slotId, status: 'confirmed' }));
  await assert.rejects(col('bookings').insertOne(bookingDoc(venueId, { slotId, status: 'pending_payment' })), (e) => e.code === 11000);
  await col('bookings').insertOne(bookingDoc(venueId, { status: 'confirmed' })); // no slotId: unconstrained
  await col('bookings').insertOne(bookingDoc(venueId, { status: 'confirmed' }));
});

test('ET-026: a user can only be referred once; referral code uniqueness ignores users without one', async () => {
  const refereeUid = oid();
  await Referral.create({ referrerUid: oid(), refereeUid, code: 'AAA' });
  await assert.rejects(Referral.create({ referrerUid: oid(), refereeUid, code: 'BBB' }), (e) => e.code === 11000);
  await col('users').insertOne({ _id: oid(), name: 'a', role: 'player', email: 'nocode1@x.test' });
  await col('users').insertOne({ _id: oid(), name: 'b', role: 'player', email: 'nocode2@x.test' }); // two users with no code
  await assert.rejects(col('users').insertOne({ _id: oid(), name: 'c', role: 'player', email: 'dup@x.test', referralCode: 'SAME' }).then(() => col('users').insertOne({ _id: oid(), name: 'd', role: 'player', email: 'dup2@x.test', referralCode: 'SAME' })), (e) => e.code === 11000);
});

test('ET-026: coupon codes are stored uppercase and discounts are range-checked', async () => {
  const p = await Promotion.create({ code: '  welcome10 ', title: 't', discount: 10, type: 'percentage', scope: 'global' });
  assert.equal(p.code, 'WELCOME10');
  await assert.rejects(Promotion.create({ code: 'BIG', title: 't', discount: 150, type: 'percentage', scope: 'global' }), /discount/);
  await assert.rejects(Promotion.create({ code: 'ZERO', title: 't', discount: 0, type: 'fixed', scope: 'global' }), /discount/);
  await assert.rejects(Promotion.create({ code: 'NEG', title: 't', discount: -5, type: 'fixed', scope: 'global' }), /discount/);
  const fixed = await Promotion.create({ code: 'FIVEHUNDRED', title: 't', discount: 500, type: 'fixed', scope: 'global' });
  assert.equal(fixed.discount, 500);
  await assert.rejects(Promotion.create({ code: 'welcome10', title: 't', discount: 5, type: 'fixed', scope: 'global' }), (e) => e.code === 11000); // case-insensitive duplicate
  p.discount = 101; await assert.rejects(p.save(), /discount/);
});

test('ET-026 migration: dry run reports problems, --apply refuses while data conflicts exist, then fixes', async () => {
  // legacy-shaped data written straight to the collections (bypassing the model rules)
  await col('promotions').insertOne({ code: 'legacylow', title: 't', discount: 20, type: 'percentage', scope: 'global', isActive: true, usedCount: 0, maxUses: 0 });
  await col('promotions').insertOne({ code: 'BADPCT', title: 't', discount: 250, type: 'percentage', scope: 'global', isActive: true, usedCount: 0, maxUses: 0 });
  const dry = await runEt026Migration(false);
  assert.equal(dry.applied, false);
  assert.ok(dry.promotionCodesToUppercase >= 1);
  assert.ok(dry.invalidPromotionDiscounts.some((x) => x.code === 'BADPCT'));
  assert.equal((await col('promotions').findOne({ code: 'legacylow' })) !== null, true, 'dry run must not change data');

  await col('promotions').insertOne({ code: 'WELCOME10 ', title: 't', discount: 1, type: 'fixed', scope: 'global' }); // collides with WELCOME10 after trim+upper
  await assert.rejects(runEt026Migration(true), /resolved by hand/);
  await col('promotions').deleteOne({ code: 'WELCOME10 ' });

  const done = await runEt026Migration(true);
  assert.equal(done.applied, true);
  assert.ok(await col('promotions').findOne({ code: 'LEGACYLOW' }));
  assert.equal(await col('promotions').findOne({ code: 'legacylow' }), null);
});

test("ET-093: a player can mark their own notification read, and nobody else's", async () => {
  const me = oid(); const other = oid();
  const mk = (userId) => ({ _id: oid(), userId, type: 'booking', title: 't', message: 'm', isRead: false });
  const mine = mk(me); const theirs = mk(other);
  await col('notifications').insertMany([mine, theirs]);
  await call(markNotificationRead, { user: { _id: me }, params: { id: String(mine._id) } });
  assert.equal((await col('notifications').findOne({ _id: mine._id })).isRead, true);
  await assert.rejects(call(markNotificationRead, { user: { _id: me }, params: { id: String(theirs._id) } }), (e) => e.statusCode === 404);
  assert.equal((await col('notifications').findOne({ _id: theirs._id })).isRead, false);
});

// ─── ET-013: admin second factor ────────────────────────────────────────────
async function seedAdmin({ enrolled = true } = {}) {
  const _id = oid(); const secret = totp.generateTotpSecret(); const email = `admin-${_id}@x.test`;
  await col('users').insertOne({
    _id, name: 'Admin', role: 'admin', email, status: 'active', referralCode: String(_id),
    ...(enrolled ? { adminTotp: { secretEnc: totp.encryptTotpSecret(secret), enrolledAt: new Date(), lastUsedStep: 0, failedAttempts: 0 } } : {}),
  });
  return { _id, secret, email };
}
const startChallenge = (a) => adminAuth.startAdminChallenge({ _id: a._id });
const nowStepCode = (secret, offset = 0) => totp.totpCode(secret, totp.totpStep() + offset);
const mw = (token) => new Promise((resolve) => verifyAuthToken({ headers: { authorization: `Bearer ${token}` } }, {}, (err) => resolve(err)));
const WRONG = (secret) => { const ok = nowStepCode(secret); return ok === '000000' ? '111111' : '000000'; };

test('admin: the email code alone never yields a session (returns a challenge, no token)', async () => {
  const a = await seedAdmin();
  const code = await otp.issueOtp({ email: a.email }, 0);
  const res = await new Promise((resolve, reject) => verifyOtp({ body: { email: a.email, otp: code } }, { json(v) { resolve(v.data); return this; } }, reject));
  assert.equal(res.requiresTotp, true);
  assert.ok(res.challengeToken);
  assert.equal(res.token, undefined);
  assert.equal(res.user, undefined);
});

test('admin: not enrolled -> refused with a clear reason (fail closed)', async () => {
  const a = await seedAdmin({ enrolled: false });
  await assert.rejects(startChallenge(a), (e) => e.statusCode === 403 && e.code === 'ADMIN_2FA_NOT_ENROLLED');
});

test('admin: correct authenticator code gives an 8h session marked amr totp, accepted by the middleware', async () => {
  const a = await seedAdmin();
  const { challengeToken } = await startChallenge(a);
  const { token, user } = await adminAuth.completeAdminTotpLogin(challengeToken, nowStepCode(a.secret));
  const decoded = jwt.decode(token);
  assert.deepEqual(decoded.amr, ['otp', 'totp']);
  assert.ok(decoded.exp - decoded.iat <= 8 * 3600 + 5);
  assert.equal(user.adminTotp, undefined, 'secret must never be returned');
  assert.equal(await mw(token), undefined, 'middleware accepts a 2FA admin session');
});

test('admin: legacy / single-factor admin tokens are rejected by the middleware', async () => {
  const a = await seedAdmin();
  const legacy = jwt.sign({ userId: String(a._id), role: 'admin', email: a.email }, process.env.JWT_SECRET, { expiresIn: '30d' });
  const err = await mw(legacy);
  assert.equal(err.statusCode, 401);
  assert.equal(err.code, 'TOKEN_INVALID'); // no server-side session: every pre-session token is dead
  const otpOnly = jwt.sign({ userId: String(a._id), role: 'admin', amr: ['otp'] }, process.env.JWT_SECRET, { expiresIn: '1h' });
  assert.equal((await mw(otpOnly)).code, 'TOKEN_INVALID');
  // A real session that never passed the authenticator step is still refused for admins.
  const otpOnlySession = (await require('../../src/services/session.service').issueSession({ _id: a._id, role: 'admin', email: a.email }, { refreshable: false, amr: ['otp'] })).token;
  assert.equal((await mw(otpOnlySession)).code, 'ADMIN_2FA_REQUIRED');
});

test('admin: a challenge token can never be used as a session', async () => {
  const a = await seedAdmin();
  const { challengeToken } = await startChallenge(a);
  const err = await mw(challengeToken);
  assert.equal(err.statusCode, 401);
});

test('admin: the same code cannot be replayed (even in parallel)', async () => {
  const a = await seedAdmin();
  const { challengeToken } = await startChallenge(a);
  const code = nowStepCode(a.secret);
  const r = await Promise.allSettled([adminAuth.completeAdminTotpLogin(challengeToken, code), adminAuth.completeAdminTotpLogin(challengeToken, code), adminAuth.completeAdminTotpLogin(challengeToken, code)]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1, 'exactly one of three identical requests may succeed');
  await assert.rejects(adminAuth.completeAdminTotpLogin(challengeToken, code), (e) => e.statusCode === 401);
});

test('admin: parallel brute force is capped, the account locks, and even the right code is refused while locked', async () => {
  const a = await seedAdmin();
  const { challengeToken } = await startChallenge(a);
  const wrong = WRONG(a.secret);
  const results = await Promise.allSettled(Array.from({ length: 30 }, () => adminAuth.completeAdminTotpLogin(challengeToken, wrong)));
  assert.ok(results.every((r) => r.status === 'rejected'));
  await assert.rejects(adminAuth.completeAdminTotpLogin(challengeToken, nowStepCode(a.secret)), (e) => e.statusCode === 429 && e.code === 'ADMIN_2FA_LOCKED');
  const stored = await col('users').findOne({ _id: a._id });
  assert.ok(stored.adminTotp.lockedUntil > new Date(), 'lock persisted');
});

test('admin: expired, forged and wrong-purpose challenges are refused', async () => {
  const a = await seedAdmin();
  const expired = jwt.sign({ purpose: 'admin-2fa', uid: String(a._id) }, process.env.JWT_SECRET, { expiresIn: -10 });
  await assert.rejects(adminAuth.completeAdminTotpLogin(expired, nowStepCode(a.secret)), (e) => e.statusCode === 401);
  const forged = jwt.sign({ purpose: 'admin-2fa', uid: String(a._id) }, 'not-the-server-secret-not-the-server-secret', { expiresIn: 60 });
  await assert.rejects(adminAuth.completeAdminTotpLogin(forged, nowStepCode(a.secret)), (e) => e.statusCode === 401);
  const session = jwt.sign({ userId: String(a._id), role: 'admin', amr: ['otp', 'totp'] }, process.env.JWT_SECRET, { expiresIn: 60 });
  await assert.rejects(adminAuth.completeAdminTotpLogin(session, nowStepCode(a.secret)), (e) => e.statusCode === 401, 'a session token is not a challenge');
});

test('admin: blocked admins cannot complete sign-in', async () => {
  const a = await seedAdmin();
  const { challengeToken } = await startChallenge(a);
  await col('users').updateOne({ _id: a._id }, { $set: { status: 'blocked' } });
  await assert.rejects(adminAuth.completeAdminTotpLogin(challengeToken, nowStepCode(a.secret)), (e) => e.statusCode === 401);
});

test('admin: TOTP secret is stored encrypted and is excluded from normal queries', async () => {
  const a = await seedAdmin();
  const raw = await col('users').findOne({ _id: a._id });
  assert.ok(!JSON.stringify(raw).includes(a.secret), 'plaintext secret must not be stored');
  const { User } = require('../../src/models/User.model');
  const viaModel = await User.findById(a._id).lean();
  assert.equal(viaModel.adminTotp, undefined);
});

test('admin: the API cannot create an admin account', async () => {
  const email = `m-${oid()}@x.test`;
  const err = await new Promise((resolve) => createUserAdmin({ body: { name: 'Mallory', email, role: 'admin' } }, { status() { return this; }, json() { resolve(null); return this; } }, resolve));
  assert.ok(err, 'request must be rejected');
  assert.equal(await col('users').countDocuments({ email }), 0, 'no account may be created');
  const ok = await new Promise((resolve) => createUserAdmin({ body: { name: 'Pat Player', email: `p-${oid()}@x.test`, role: 'player' } }, { status() { return this; }, json(v) { resolve(v); return this; } }, (e) => resolve({ error: e })));
  assert.ok(!ok.error, 'creating a normal user still works');
});
