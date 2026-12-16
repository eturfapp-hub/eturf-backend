// ET-069: booking integrity. Double booking, coupon limits, payment expiry, duplicate/concurrent payment
// confirmation and cancellation, venue state, and day-boundary edges, all against a real MongoDB.
// (Gateway callback ordering is not covered: there is no gateway yet, ET-032/ET-015.)
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('booking integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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

const dbName = `eturf_booking_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

const FUTURE = () => addDaysToDateStr(dhakaDateStr(), 14);

async function seedOwner() {
  const _id = oid();
  await col('users').insertOne({ _id, name: 'Owner', role: 'owner', status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  return _id;
}
async function seedPlayer() {
  const _id = oid();
  // No email: the receipt mailer is skipped, so nothing leaves the machine.
  await col('users').insertOne({ _id, name: 'Player', role: 'player', status: 'active', referralCode: String(_id), totalBookings: 0 });
  return _id;
}
/** One venue + pitch, with `n` one-hour slots on the given date (distinct start times). */
async function seedVenue({ ownerId, status = 'active', isApproved = true, slots = 1, price = 1000, date = FUTURE(), startHour = 8 } = {}) {
  ownerId ??= await seedOwner();
  const venueId = oid(); const pitchId = oid();
  await col('venues').insertOne({ _id: venueId, ownerId, name: 'Arena', address: 'Dhaka', status, isApproved });
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P1', isActive: true });
  const slotIds = [];
  for (let i = 0; i < slots; i++) {
    const _id = oid(); slotIds.push(_id);
    const h = startHour + i;
    await col('slots').insertOne({ _id, pitchId, venueId, date, startTime: `${String(h).padStart(2, '0')}:00`, endTime: `${String(h + 1).padStart(2, '0')}:00`, price, status: 'available' });
  }
  return { ownerId, venueId, pitchId, slotIds };
}
async function coupon(extra = {}) {
  const code = `C${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
  const _id = oid();
  await col('promotions').insertOne({ _id, code, scope: 'global', type: 'fixed', discount: 100, maxUses: 0, usedCount: 0, isActive: true, ...extra });
  return { _id, code };
}
const book = (playerId, slotId, extra = {}) => createBooking({ playerId, slotId: String(slotId), paymentMethod: 'bkash', ...extra });
const used = async (id) => (await col('promotions').findOne({ _id: id })).usedCount;
const slotStatus = async (id) => (await col('slots').findOne({ _id: id })).status;
const notes = (userId, type) => col('notifications').countDocuments({ userId, type });

// ─── double booking ─────────────────────────────────────────────────────────
test('double booking: 6 players racing for one slot, exactly one wins and the rest get a clean 409', async () => {
  const v = await seedVenue();
  const results = await Promise.allSettled(Array.from({ length: 6 }, async () => book(await seedPlayer(), v.slotIds[0])));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  for (const r of results.filter((x) => x.status === 'rejected')) assert.equal(r.reason.statusCode, 409, r.reason.message);
  assert.equal(await Booking.countDocuments({ slotId: v.slotIds[0] }), 1);
  assert.equal(await slotStatus(v.slotIds[0]), 'reserved');
});

test('double booking: a slot that is reserved, booked or blocked cannot be booked again', async () => {
  const v = await seedVenue({ slots: 3 });
  await col('slots').updateOne({ _id: v.slotIds[0] }, { $set: { status: 'reserved' } });
  await col('slots').updateOne({ _id: v.slotIds[1] }, { $set: { status: 'booked' } });
  await col('slots').updateOne({ _id: v.slotIds[2] }, { $set: { status: 'inactive' } });
  for (const id of v.slotIds) {
    await assert.rejects(book(await seedPlayer(), id), (e) => e.statusCode === 409 && e.code === 'SLOT_NOT_AVAILABLE');
  }
  assert.equal(await Booking.countDocuments({ venueId: v.venueId }), 0);
});

test('a player cannot book a slot at a venue that is suspended, inactive, pending, rejected or unapproved', async () => {
  for (const [status, isApproved] of [['suspended', true], ['inactive', true], ['pending', false], ['rejected', false], ['active', false]]) {
    const v = await seedVenue({ status, isApproved });
    await assert.rejects(book(await seedPlayer(), v.slotIds[0]), (e) => [403, 404, 409].includes(e.statusCode), `${status}/${isApproved} must be refused`);
    assert.equal(await Booking.countDocuments({ venueId: v.venueId }), 0, `${status}/${isApproved}`);
    assert.equal(await slotStatus(v.slotIds[0]), 'available', `${status}/${isApproved} slot must stay available`);
  }
});

test('a deactivated pitch cannot be booked', async () => {
  const v = await seedVenue();
  await col('pitches').updateOne({ _id: v.pitchId }, { $set: { isActive: false } });
  await assert.rejects(book(await seedPlayer(), v.slotIds[0]), (e) => [403, 404, 409].includes(e.statusCode));
  assert.equal(await Booking.countDocuments({ venueId: v.venueId }), 0);
});

// ─── coupon limits ──────────────────────────────────────────────────────────
test('coupon limit: a single-use coupon is given to exactly one of many racing players, losers keep no reservation', async () => {
  const v = await seedVenue({ slots: 5 });
  const c = await coupon({ maxUses: 1 });
  const results = await Promise.allSettled(v.slotIds.map(async (s) => book(await seedPlayer(), s, { couponCode: c.code })));
  const won = results.filter((r) => r.status === 'fulfilled');
  assert.equal(won.length, 1, JSON.stringify(results.map((r) => r.reason?.code ?? 'ok')));
  assert.equal(await used(c._id), 1);
  assert.equal(won[0].value.discountAmount, 100);
  for (const r of results.filter((x) => x.status === 'rejected')) assert.equal(r.reason.code, 'COUPON_EXHAUSTED');
  const reserved = await col('slots').countDocuments({ venueId: v.venueId, status: 'reserved' });
  assert.equal(reserved, 1, 'a failed coupon must roll the slot reservation back');
});

test('coupon rules: expired, inactive, wrong-scope and unknown codes are refused and leave the slot free', async () => {
  const v = await seedVenue({ slots: 1 });
  const otherOwner = await seedOwner();
  const cases = [
    [await coupon({ expiresAt: new Date(Date.now() - 60_000) }), 'COUPON_EXPIRED'],
    [await coupon({ isActive: false }), 'COUPON_INVALID'],
    [await coupon({ scope: 'owner', ownerId: otherOwner }), 'COUPON_OUT_OF_SCOPE'],
    [await coupon({ scope: 'venue', venueId: oid() }), 'COUPON_OUT_OF_SCOPE'],
    [{ code: 'NOPE-NOPE' }, 'COUPON_INVALID'],
  ];
  for (const [c, code] of cases) {
    await assert.rejects(book(await seedPlayer(), v.slotIds[0], { couponCode: c.code }), (e) => e.code === code, code);
    assert.equal(await slotStatus(v.slotIds[0]), 'available', code);
  }
  assert.equal(await Booking.countDocuments({ venueId: v.venueId }), 0);
});

test('coupon discount is capped at the price and the money parts still add up', async () => {
  const v = await seedVenue({ price: 500 });
  // An owner's coupon comes off the owner's price, so it may take the whole price (an eTurf coupon is capped at the commission, see payments.integration).
  const c = await coupon({ type: 'fixed', discount: 5000, scope: 'owner', ownerId: v.ownerId });
  const b = await book(await seedPlayer(), v.slotIds[0], { couponCode: c.code });
  assert.equal(b.totalAmount, 0);
  assert.equal(b.discountAmount, 500);
  assert.equal(b.platformFee + b.ownerPayout, b.totalAmount);
});

test('coupon use is given back when the booking is cancelled, so abandoned bookings cannot exhaust a coupon', async () => {
  const v = await seedVenue({ slots: 2 });
  const c = await coupon({ maxUses: 1 });
  const p1 = await seedPlayer();
  const b1 = await book(p1, v.slotIds[0], { couponCode: c.code });
  assert.equal(await used(c._id), 1);
  await cancelBooking(String(b1._id), p1);
  assert.equal(await used(c._id), 0, 'the cancelled booking must release its coupon use');
  const b2 = await book(await seedPlayer(), v.slotIds[1], { couponCode: c.code });
  assert.equal(b2.discountAmount, 100, 'the coupon is usable again');
  assert.equal(await used(c._id), 1);
});

test('coupon use is returned only once however often the booking is cancelled', async () => {
  const v = await seedVenue();
  const c = await coupon({ maxUses: 5, usedCount: 2 });
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0], { couponCode: c.code });
  assert.equal(await used(c._id), 3);
  const r = await Promise.allSettled([cancelBooking(String(b._id), p), cancelBooking(String(b._id), p), cancelBooking(String(b._id), p)]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(await used(c._id), 2, 'returned exactly once');
});

// ─── payment confirmation ───────────────────────────────────────────────────
test('payment: a double tap (parallel confirms) confirms once, counts once and notifies once', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  const r = await Promise.allSettled([1, 2, 3, 4].map(() => confirmPayment(String(b._id), p, 'REF-1')));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1, JSON.stringify(r.map((x) => x.reason?.code ?? 'ok')));
  for (const x of r.filter((y) => y.status === 'rejected')) assert.equal(x.reason.statusCode, 409);
  assert.equal((await col('users').findOne({ _id: p })).totalBookings, 1, 'totalBookings must be bumped once');
  await new Promise((res) => setTimeout(res, 150));
  assert.equal(await notes(p, 'booking_confirmed'), 1, 'one confirmation notification');
  const saved = await Booking.findById(b._id).lean();
  assert.equal(saved.status, 'confirmed');
  assert.equal(saved.paymentStatus, 'paid');
  assert.equal(await slotStatus(v.slotIds[0]), 'booked');
});

test('payment: confirming again later is a 409 and changes nothing', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  await confirmPayment(String(b._id), p, 'REF-A');
  await assert.rejects(confirmPayment(String(b._id), p, 'REF-B'), (e) => e.statusCode === 409);
  assert.equal((await Booking.findById(b._id).lean()).paymentRef, 'REF-A', 'a second confirm must not overwrite the payment reference');
  assert.equal((await col('users').findOne({ _id: p })).totalBookings, 1);
});

test('payment: only the booking\'s own player can confirm it', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  await assert.rejects(confirmPayment(String(b._id), await seedPlayer(), 'X'), (e) => e.statusCode === 404);
  assert.equal((await Booking.findById(b._id).lean()).status, 'pending_payment');
});

test('payment after the window closed is refused, and the booking is not confirmed', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  await col('bookings').updateOne({ _id: b._id }, { $set: { paymentExpiry: new Date(Date.now() - 1000) } });
  await assert.rejects(confirmPayment(String(b._id), p, 'LATE'), (e) => e.statusCode === 409 && e.code === 'PAYMENT_EXPIRED');
  const saved = await Booking.findById(b._id).lean();
  assert.equal(saved.status, 'pending_payment');
  assert.equal(saved.paymentStatus, 'unpaid');
  assert.equal(await slotStatus(v.slotIds[0]), 'reserved');
});

test('payment is refused, and nothing changes, when the slot is no longer held for that booking', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  const other = oid();
  await col('slots').updateOne({ _id: v.slotIds[0] }, { $set: { bookingId: other } }); // e.g. data repaired by hand
  await assert.rejects(confirmPayment(String(b._id), p, 'X'), (e) => e.statusCode === 409 && e.code === 'SLOT_NOT_HELD');
  assert.equal((await Booking.findById(b._id).lean()).status, 'pending_payment');
  assert.equal((await col('users').findOne({ _id: p })).totalBookings, 0);
  assert.equal(String((await col('slots').findOne({ _id: v.slotIds[0] })).bookingId), String(other));
});

test('cancel never frees a slot that is held by a different booking', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  const other = oid();
  await col('slots').updateOne({ _id: v.slotIds[0] }, { $set: { bookingId: other } });
  await cancelBooking(String(b._id), p);
  const slot = await col('slots').findOne({ _id: v.slotIds[0] });
  assert.equal(slot.status, 'reserved', 'the other booking keeps its slot');
  assert.equal(String(slot.bookingId), String(other));
});

test('payment on a booking cancelled in the meantime is refused', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  await cancelBooking(String(b._id), p);
  await assert.rejects(confirmPayment(String(b._id), p, 'R'), (e) => e.statusCode === 409);
  assert.equal(await slotStatus(v.slotIds[0]), 'available');
});

test('payment racing a cancel: the booking ends in exactly one coherent state, never confirmed with a free slot', async () => {
  for (let i = 0; i < 12; i++) {
    const v = await seedVenue();
    const p = await seedPlayer();
    const b = await book(p, v.slotIds[0]);
    await Promise.allSettled([confirmPayment(String(b._id), p, `R${i}`), cancelBooking(String(b._id), p)]);
    const saved = await Booking.findById(b._id).lean();
    const slot = await slotStatus(v.slotIds[0]);
    if (saved.status === 'confirmed') assert.equal(slot, 'booked', `run ${i}: a confirmed booking must hold its slot`);
    else { assert.equal(saved.status, 'cancelled', `run ${i}`); assert.equal(slot, 'available', `run ${i}: a cancelled booking must free its slot`); }
  }
});

// ─── cancellation ───────────────────────────────────────────────────────────
test('cancel: a stale second cancel cannot free a slot that someone else has since booked', async () => {
  const v = await seedVenue();
  const p1 = await seedPlayer(); const p2 = await seedPlayer();
  const b1 = await book(p1, v.slotIds[0]);
  await cancelBooking(String(b1._id), p1);
  const b2 = await book(p2, v.slotIds[0]);
  await assert.rejects(cancelBooking(String(b1._id), p1), (e) => e.statusCode === 409);
  assert.equal(await slotStatus(v.slotIds[0]), 'reserved');
  assert.equal(String((await Slot.findById(v.slotIds[0]).lean()).bookingId), String(b2._id));
});

test('cancel: parallel cancels of a confirmed booking cancel once and notify once', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  await confirmPayment(String(b._id), p, 'R');
  const r = await Promise.allSettled([1, 2, 3].map(() => cancelBooking(String(b._id), p)));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  await new Promise((res) => setTimeout(res, 150));
  assert.equal(await notes(p, 'booking_cancelled'), 1);
  assert.equal(await slotStatus(v.slotIds[0]), 'available');
});

// ─── expiry ─────────────────────────────────────────────────────────────────
test('expiry: unpaid bookings past their window are cancelled by the system, the slot and coupon are released', async () => {
  await expiry.expirePendingBookings(); // earlier tests leave expired unpaid bookings behind; start from a clean sweep
  const v = await seedVenue({ slots: 3 });
  const c = await coupon({ maxUses: 3 });
  const [pa, pb, pc] = [await seedPlayer(), await seedPlayer(), await seedPlayer()];
  const stale = await book(pa, v.slotIds[0], { couponCode: c.code });
  const fresh = await book(pb, v.slotIds[1]);
  const paid = await book(pc, v.slotIds[2]);
  await confirmPayment(String(paid._id), pc, 'PAID');
  await col('bookings').updateMany({ _id: { $in: [stale._id, paid._id] } }, { $set: { paymentExpiry: new Date(Date.now() - 60_000) } });

  const released = await expiry.expirePendingBookings();
  assert.equal(released, 1);
  const s = await Booking.findById(stale._id).lean();
  assert.equal(s.status, 'cancelled');
  assert.equal(s.cancelledBy, 'system');
  assert.equal(await slotStatus(v.slotIds[0]), 'available');
  assert.equal(await used(c._id), 0, 'the abandoned booking releases its coupon use');
  assert.equal((await Booking.findById(fresh._id).lean()).status, 'pending_payment', 'not yet expired: untouched');
  assert.equal(await slotStatus(v.slotIds[1]), 'reserved');
  const keep = await Booking.findById(paid._id).lean();
  assert.equal(keep.status, 'confirmed', 'a paid booking is never expired, even though its old window is in the past');
  assert.equal(await slotStatus(v.slotIds[2]), 'booked');
  assert.equal(await expiry.expirePendingBookings(), 0, 'running again is a no-op');
});

test('expiry: a booking confirmed after the job listed it is not cancelled and its slot is not released', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  await confirmPayment(String(b._id), p, 'RACE');
  await col('bookings').updateOne({ _id: b._id }, { $set: { paymentExpiry: new Date(Date.now() - 60_000) } });
  assert.equal(await expiry.releaseExpiredBooking(String(b._id)), false);
  assert.equal((await Booking.findById(b._id).lean()).status, 'confirmed');
  assert.equal(await slotStatus(v.slotIds[0]), 'booked');
});

test('expiry: two overlapping job runs release a booking and notify once', async () => {
  const v = await seedVenue();
  const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  await col('bookings').updateOne({ _id: b._id }, { $set: { paymentExpiry: new Date(Date.now() - 60_000) } });
  const total = (await Promise.all([expiry.expirePendingBookings(), expiry.expirePendingBookings()])).reduce((a, n) => a + n, 0);
  assert.equal(total, 1);
  await new Promise((res) => setTimeout(res, 150));
  assert.equal(await notes(p, 'payment_expiry'), 1);
});

test('expiry: a released slot can be booked again straight away', async () => {
  const v = await seedVenue();
  const b = await book(await seedPlayer(), v.slotIds[0]);
  await col('bookings').updateOne({ _id: b._id }, { $set: { paymentExpiry: new Date(Date.now() - 60_000) } });
  await expiry.expirePendingBookings();
  const again = await book(await seedPlayer(), v.slotIds[0]);
  assert.equal(again.status, 'pending_payment');
  assert.equal(await Booking.countDocuments({ slotId: v.slotIds[0], status: { $in: ['pending_payment', 'confirmed'] } }), 1);
});

// ─── owner cancels through the status endpoint ──────────────────────────────
const ownerToken = async (id) => (await issueSession({ _id: id, role: 'owner', email: `${id}@x.test` })).token;
const setStatus = async (ownerId, bookingId, status) =>
  request(app).put(`/api/v1/owner/bookings/${bookingId}/status`).set({ Authorization: `Bearer ${await ownerToken(ownerId)}` }).send({ status });

test('owner cancel frees only that booking\'s slot, never another pitch\'s booking at the same time', async () => {
  const a = await seedVenue();
  // a second pitch at the SAME venue, same date and hour
  const pitchB = oid(); const slotB = oid();
  await col('pitches').insertOne({ _id: pitchB, venueId: a.venueId, name: 'P2', isActive: true });
  await col('slots').insertOne({ _id: slotB, pitchId: pitchB, venueId: a.venueId, date: FUTURE(), startTime: '08:00', endTime: '09:00', price: 1000, status: 'available' });
  const p1 = await seedPlayer(); const p2 = await seedPlayer();
  const b1 = await book(p1, a.slotIds[0]); const b2 = await book(p2, slotB);
  await confirmPayment(String(b1._id), p1, 'R1'); await confirmPayment(String(b2._id), p2, 'R2');

  const res = await setStatus(a.ownerId, b1._id, 'cancelled');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(await slotStatus(a.slotIds[0]), 'available', 'the cancelled booking frees its own slot');
  assert.equal(await slotStatus(slotB), 'booked', 'the other pitch\'s paid booking must keep its slot');
  assert.equal((await Booking.findById(b2._id).lean()).status, 'confirmed');
});

test('owner cancel returns the coupon use, once, and cannot be repeated or undone', async () => {
  const v = await seedVenue();
  const c = await coupon({ maxUses: 3, usedCount: 1 });
  const b = await book(await seedPlayer(), v.slotIds[0], { couponCode: c.code });
  assert.equal(await used(c._id), 2);
  assert.equal((await setStatus(v.ownerId, b._id, 'cancelled')).status, 200);
  assert.equal(await used(c._id), 1);
  assert.equal((await setStatus(v.ownerId, b._id, 'cancelled')).status, 409);
  assert.equal((await setStatus(v.ownerId, b._id, 'confirmed')).status, 409);
  assert.equal(await used(c._id), 1, 'repeats must not return it again');
});

test('owner cancel frees the slot and booking state together, or neither (parallel cancels)', async () => {
  const v = await seedVenue();
  const c = await coupon({ maxUses: 3, usedCount: 0 });
  const b = await book(await seedPlayer(), v.slotIds[0], { couponCode: c.code });
  const r = await Promise.all([1, 2, 3].map(() => setStatus(v.ownerId, b._id, 'cancelled')));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409]);
  assert.equal(await used(c._id), 0);
  assert.equal(await slotStatus(v.slotIds[0]), 'available');
});

// ─── day-boundary edges (Dhaka time) ────────────────────────────────────────
test('edges: late yesterday has started; 00:00 tomorrow has not', async () => {
  const past = await seedVenue({ date: addDaysToDateStr(dhakaDateStr(), -1), startHour: 23 });
  await assert.rejects(book(await seedPlayer(), past.slotIds[0]), (e) => e.code === 'SLOT_IN_PAST');
  const tomorrow = await seedVenue({ date: addDaysToDateStr(dhakaDateStr(), 1), startHour: 0 });
  const b = await book(await seedPlayer(), tomorrow.slotIds[0]);
  assert.equal(b.startTime, '00:00');
  assert.equal(b.date, addDaysToDateStr(dhakaDateStr(), 1));
});

test('edges: a slot that spans midnight keeps its start date and money parts', async () => {
  const v = await seedVenue({ date: FUTURE(), startHour: 23, price: 1500 });
  await col('slots').updateOne({ _id: v.slotIds[0] }, { $set: { endTime: '00:00' } });
  const b = await book(await seedPlayer(), v.slotIds[0]);
  assert.equal(b.date, FUTURE());
  assert.equal(b.startTime, '23:00');
  assert.equal(b.endTime, '00:00');
  assert.equal(b.platformFee + b.ownerPayout, b.totalAmount);
});

test('edges: payment expiry is an absolute instant, independent of the day boundary', async () => {
  const v = await seedVenue();
  const b = await book(await seedPlayer(), v.slotIds[0]);
  const mins = (b.paymentExpiry.getTime() - Date.now()) / 60_000;
  assert.ok(mins > 0 && mins <= 15.1, `expiry should be ~15 minutes ahead, got ${mins}`);
});
