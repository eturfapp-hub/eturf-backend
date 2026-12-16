// D-22 / ET-015 / D-06: online payment by bKash or Nagad with admin confirmation, owner-chosen full or half payment
// with eTurf's commission collected first, and eTurf-funded coupons. Runs against a real replica set.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('payments integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
const request = require('supertest');
const { createBooking, confirmPayment, cancelBooking } = require('../../src/services/booking.service');
const expiry = require('../../src/jobs/payment-expiry.job');
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');
const { computePaymentPlan, payoutDue, collectedOnline } = require('../../src/utils/paymentPlan');
const { dhakaDateStr, addDaysToDateStr } = require('../../src/utils/dhakaTime');

const dbName = `eturf_payments_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

const FUTURE = () => addDaysToDateStr(dhakaDateStr(), 14);
const setPay = (patch = {}) => col('platformconfigs').updateOne({}, { $set: { paymentBkashNumber: '01712345678', paymentNagadNumber: '01812345678', ...patch } }, { upsert: true });

async function seedUser(role, extra = {}) {
  const _id = oid();
  await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id), totalBookings: 0, ...extra });
  return _id;
}
// No email: the receipt mailer is skipped, so nothing leaves the machine.
async function seedPlayer() {
  const _id = oid();
  await col('users').insertOne({ _id, name: 'Player', role: 'player', status: 'active', referralCode: String(_id), totalBookings: 0 });
  return _id;
}
async function seedVenue({ ownerId, policy, slots = 1, price = 1000, startHour = 8 } = {}) {
  ownerId ??= await seedUser('owner');
  const venueId = oid(); const pitchId = oid();
  await col('venues').insertOne({ _id: venueId, ownerId, name: 'Arena', address: 'Dhaka', status: 'active', isApproved: true, ...(policy ? { paymentPolicy: policy } : {}) });
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P1', isActive: true });
  const slotIds = [];
  for (let i = 0; i < slots; i++) {
    const _id = oid(); slotIds.push(_id); const h = startHour + i;
    await col('slots').insertOne({ _id, pitchId, venueId, date: FUTURE(), startTime: `${String(h).padStart(2, '0')}:00`, endTime: `${String(h + 1).padStart(2, '0')}:00`, price, status: 'available' });
  }
  return { ownerId, venueId, pitchId, slotIds };
}
async function coupon(extra = {}) {
  const code = `C${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
  await col('promotions').insertOne({ _id: oid(), code, scope: 'global', type: 'fixed', discount: 100, maxUses: 0, usedCount: 0, isActive: true, ...extra });
  return code;
}
const tokenFor = async (id, role) => (await issueSession({ _id: id, role, email: `${id}@x.test` })).token;
const adminAuth = async () => {
  const _id = await seedUser('admin');
  return { Authorization: `Bearer ${(await issueSession({ _id, role: 'admin', email: `${_id}@x.test` }, { refreshable: false, amr: ['otp', 'totp'] })).token}` };
};
const bearer = async (id, role) => ({ Authorization: `Bearer ${await tokenFor(id, role)}` });
const book = (playerId, slotId, extra = {}) => createBooking({ playerId, slotId: String(slotId), paymentMethod: 'bkash', ...extra });
const slotOf = (id) => col('slots').findOne({ _id: id });
const bookingOf = (id) => col('bookings').findOne({ _id: new mongoose.Types.ObjectId(String(id)) });
const post = (path, h, body) => request(app).post(`/api/v1${path}`).set(h).send(body);
const put = (path, h, body) => request(app).put(`/api/v1${path}`).set(h).send(body);

test('the payment plan: full is all online, half is about half, and the online part never drops below the commission', () => {
  assert.deepEqual(computePaymentPlan({ totalAmount: 1000, platformFee: 150, policy: 'full' }), { depositAmount: 1000, balanceDue: 0 });
  assert.deepEqual(computePaymentPlan({ totalAmount: 1000, platformFee: 150, policy: 'half' }), { depositAmount: 500, balanceDue: 500 });
  assert.deepEqual(computePaymentPlan({ totalAmount: 999, platformFee: 150, policy: 'half' }), { depositAmount: 500, balanceDue: 499 }, 'odd totals round the online part up');
  // Commission first: when the commission is more than half the price, the online part is the commission.
  assert.deepEqual(computePaymentPlan({ totalAmount: 1000, platformFee: 700, policy: 'half' }), { depositAmount: 700, balanceDue: 300 });
  assert.deepEqual(computePaymentPlan({ totalAmount: 100, platformFee: 400, policy: 'half' }), { depositAmount: 100, balanceDue: 0 }, 'never more than the price');
  assert.deepEqual(computePaymentPlan({ totalAmount: 0, platformFee: 0, policy: 'half' }), { depositAmount: 0, balanceDue: 0 });
  assert.equal(payoutDue({ ownerPayout: 850, balanceDue: 500 }), 350);
  assert.equal(collectedOnline({ totalAmount: 1000 }), 1000, 'older bookings: the whole price was online');
});

test('players pay online only: cash and card are refused, and a method with no number set up is not offered', async () => {
  await col('platformconfigs').deleteMany({});
  const v = await seedVenue();
  const p = await seedPlayer(); const h = await bearer(p, 'player');
  for (const method of ['cash', 'card']) {
    assert.equal((await post('/bookings', h, { slotId: String(v.slotIds[0]), paymentMethod: method })).status, 400, method);
  }
  assert.equal((await slotOf(v.slotIds[0])).status, 'available');

  const none = await post('/bookings', h, { slotId: String(v.slotIds[0]), paymentMethod: 'bkash' });
  assert.equal(none.status, 409); assert.equal(none.body.code, 'PAYMENT_NOT_CONFIGURED');
  assert.equal((await slotOf(v.slotIds[0])).status, 'available', 'a booking nobody can pay was never made');
  assert.deepEqual((await request(app).get('/api/v1/bookings/payment-instructions').set(h)).body.data.methods, []);

  await setPay({ paymentNagadNumber: '' });
  const instr = (await request(app).get('/api/v1/bookings/payment-instructions').set(h)).body.data;
  assert.deepEqual(instr.methods.map((m) => m.method), ['bkash'], 'only methods with a number are listed');
  assert.equal((await post('/bookings', h, { slotId: String(v.slotIds[0]), paymentMethod: 'nagad' })).body.code, 'PAYMENT_NOT_CONFIGURED');
  const ok = await post('/bookings', h, { slotId: String(v.slotIds[0]), paymentMethod: 'bkash' });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  await assert.rejects(createBooking({ playerId: p, slotId: String(v.slotIds[0]), paymentMethod: 'cash' }), (e) => e.code === 'PAYMENT_METHOD_UNAVAILABLE', 'the service refuses cash too');
});

test('an owner-chosen full or half payment: the deposit always covers the commission and the parts add up', async () => {
  await setPay();
  const full = await seedVenue({ price: 1000 });
  const half = await seedVenue({ policy: 'half', price: 1000, slots: 2 });
  const f = await book(await seedPlayer(), full.slotIds[0]);
  assert.equal(f.paymentPolicy, 'full'); assert.equal(f.depositAmount, 1000); assert.equal(f.balanceDue, 0);

  const h1 = await book(await seedPlayer(), half.slotIds[0]);
  assert.equal(h1.paymentPolicy, 'half'); assert.equal(h1.depositAmount, 500); assert.equal(h1.balanceDue, 500);
  assert.equal(h1.platformFee, 150); assert.equal(h1.ownerPayout, 850);
  assert.ok(h1.depositAmount >= h1.platformFee, 'the online payment covers the commission');
  assert.equal(h1.depositAmount - h1.platformFee + h1.balanceDue, h1.ownerPayout, 'eTurf pays the venue its online share; the venue takes the cash itself');

  // A points discount lowers the commission, and the deposit follows the lower total.
  await col('platformconfigs').updateOne({}, { $set: { pointsRedemptionEnabled: true, pointsTakaValue: 1, pointsMaxPercentPerBooking: 100 } });
  const rich = await seedPlayer(); await col('users').updateOne({ _id: rich }, { $set: { totalPoints: 1000 } });
  const h2 = await book(rich, half.slotIds[1], { usePoints: true });
  assert.equal(h2.pointsDiscount, 150); assert.equal(h2.totalAmount, 850); assert.equal(h2.platformFee, 0); assert.equal(h2.ownerPayout, 850);
  assert.equal(h2.depositAmount, 425); assert.equal(h2.balanceDue, 425);
  assert.equal(h2.depositAmount - h2.platformFee + h2.balanceDue, h2.ownerPayout);
  await col('platformconfigs').updateOne({}, { $set: { pointsRedemptionEnabled: false } });
});

test('only the owner chooses how players pay for a venue, and only full or half', async () => {
  const v = await seedVenue();
  const ownerH = await bearer(v.ownerId, 'owner');
  assert.equal((await put(`/owner/grounds/${v.venueId}`, ownerH, { paymentPolicy: 'quarter' })).status, 400);
  assert.equal((await col('venues').findOne({ _id: v.venueId })).paymentPolicy, undefined);
  const res = await put(`/owner/grounds/${v.venueId}`, ownerH, { paymentPolicy: 'half' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal((await col('venues').findOne({ _id: v.venueId })).paymentPolicy, 'half');

  // Staff who may edit the profile still cannot change how money is collected.
  const staff = await seedUser('staff');
  await col('staffassignments').insertOne({ _id: oid(), staffId: staff, venueId: v.venueId, invitedBy: v.ownerId, status: 'active', permissions: ['manage_profile'] });
  const staffH = await bearer(staff, 'staff');
  const denied = await put(`/owner/grounds/${v.venueId}`, staffH, { paymentPolicy: 'full' });
  assert.equal(denied.status, 403); assert.equal(denied.body.code, 'OWNER_ONLY');
  assert.equal((await col('venues').findOne({ _id: v.venueId })).paymentPolicy, 'half', 'unchanged');
  assert.equal((await put(`/owner/grounds/${v.venueId}`, staffH, { description: 'new text' })).status, 200, 'staff can still edit the profile');
});

test('sending a transaction ID does not confirm the booking, and one ID cannot back two bookings', async () => {
  await setPay();
  const v = await seedVenue({ slots: 2 });
  const a = await seedPlayer(); const b = await seedPlayer();
  const ha = await bearer(a, 'player'); const hb = await bearer(b, 'player');
  const ba = await book(a, v.slotIds[0]); const bb = await book(b, v.slotIds[1]);

  for (const bad of [{}, { trxId: '' }, { trxId: 'abc' }, { trxId: 'has space 123' }, { trxId: 'x'.repeat(21) }, { paymentRef: 'DUMMY-1700000000000' }]) {
    assert.equal((await post(`/bookings/${ba._id}/pay`, ha, bad)).status, 400, JSON.stringify(bad));
  }
  let row = await bookingOf(ba._id);
  assert.equal(row.paymentStatus, 'unpaid'); assert.equal(row.status, 'pending_payment');

  const before = Date.now();
  const sent = await post(`/bookings/${ba._id}/pay`, ha, { trxId: ' 8n7a6d5ee7 ' });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  row = await bookingOf(ba._id);
  assert.equal(row.status, 'pending_payment', 'not confirmed by the player');
  assert.equal(row.paymentStatus, 'submitted'); assert.equal(row.trxId, '8N7A6D5EE7', 'trimmed and upper-cased');
  assert.equal((await slotOf(v.slotIds[0])).status, 'reserved', 'the slot stays held while it is checked');
  assert.ok(row.paymentExpiry.getTime() > before + 23 * 3600 * 1000, 'held for the review window, not the short payment timer');
  assert.ok((await slotOf(v.slotIds[0])).reservedUntil.getTime() > before + 23 * 3600 * 1000);

  assert.equal((await post(`/bookings/${ba._id}/pay`, ha, { trxId: '8N7A6D5EE7' })).status, 200, 'the same request twice is fine');
  const other = await post(`/bookings/${ba._id}/pay`, ha, { trxId: 'ZZZZZZ9999' });
  assert.equal(other.status, 409); assert.equal(other.body.code, 'ALREADY_SUBMITTED');
  const reuse = await post(`/bookings/${bb._id}/pay`, hb, { trxId: '8N7A6D5EE7' });
  assert.equal(reuse.status, 409); assert.equal(reuse.body.code, 'TRX_ID_USED');
  assert.equal((await bookingOf(bb._id)).paymentStatus, 'unpaid');
  assert.equal((await post(`/bookings/${ba._id}/pay`, hb, { trxId: 'QQQQQQ1111' })).status, 404, "another player cannot pay for someone else's booking");
});

test('an admin confirms a submitted payment: the booking is confirmed, the slot booked, and only admins can do it', async () => {
  await setPay();
  const v = await seedVenue();
  const p = await seedPlayer(); const hp = await bearer(p, 'player');
  const b = await book(p, v.slotIds[0]);
  await post(`/bookings/${b._id}/pay`, hp, { trxId: 'CONFIRM001' });
  const admin = await adminAuth();

  const list = await request(app).get('/api/v1/admin/payment-reviews').set(admin);
  assert.equal(list.status, 200);
  const item = list.body.data.reviews.find((r) => String(r.bookingId) === String(b._id));
  assert.ok(item, 'the submitted payment is in the queue');
  assert.equal(item.trxId, 'CONFIRM001'); assert.equal(item.amountToVerify, 1000); assert.equal(item.paymentMethod, 'bkash');

  assert.equal((await put(`/admin/payment-reviews/${b._id}/resolve`, hp, { action: 'confirm' })).status, 403, 'a player cannot confirm');
  assert.equal((await put(`/admin/payment-reviews/${b._id}/resolve`, await bearer(v.ownerId, 'owner'), { action: 'confirm' })).status, 403, 'an owner cannot confirm');
  assert.equal((await request(app).put(`/api/v1/admin/payment-reviews/${b._id}/resolve`).send({ action: 'confirm' })).status, 401);
  assert.equal((await bookingOf(b._id)).status, 'pending_payment', 'nothing changed');

  assert.equal((await put('/admin/payment-reviews/not-an-id/resolve', admin, { action: 'confirm' })).status, 404);
  assert.equal((await put(`/admin/payment-reviews/${b._id}/resolve`, admin, { action: 'maybe' })).status, 400);
  const ok = await put(`/admin/payment-reviews/${b._id}/resolve`, admin, { action: 'confirm' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const row = await bookingOf(b._id);
  assert.equal(row.status, 'confirmed'); assert.equal(row.paymentStatus, 'paid');
  assert.equal((await slotOf(v.slotIds[0])).status, 'booked');
  assert.equal((await col('users').findOne({ _id: p })).totalBookings, 1);
  assert.equal((await put(`/admin/payment-reviews/${b._id}/resolve`, admin, { action: 'confirm' })).status, 409, 'cannot confirm twice');
  const after = await request(app).get('/api/v1/admin/payment-reviews').set(admin);
  assert.ok(!after.body.data.reviews.some((r) => String(r.bookingId) === String(b._id)), 'it left the queue');
  const unsent = await book(await seedPlayer(), (await seedVenue()).slotIds[0]);
  const none = await put(`/admin/payment-reviews/${unsent._id}/resolve`, admin, { action: 'confirm' });
  assert.equal(none.status, 409); assert.equal(none.body.code, 'NOT_SUBMITTED', 'a booking nobody paid for cannot be confirmed');
});

test('an admin rejects a payment: the player is told why, the ID is freed, and they get a short window to resend', async () => {
  await setPay();
  const v = await seedVenue({ slots: 2 });
  const p = await seedPlayer(); const q = await seedPlayer();
  const hp = await bearer(p, 'player');
  const b = await book(p, v.slotIds[0]); const c = await book(q, v.slotIds[1]);
  await post(`/bookings/${b._id}/pay`, hp, { trxId: 'MISTYPED01' });
  const admin = await adminAuth();

  assert.equal((await put(`/admin/payment-reviews/${b._id}/resolve`, admin, { action: 'reject' })).status, 400, 'a reason is required');
  assert.equal((await put(`/admin/payment-reviews/${b._id}/resolve`, admin, { action: 'reject', note: 'x' })).status, 400);
  const t0 = Date.now();
  const res = await put(`/admin/payment-reviews/${b._id}/resolve`, admin, { action: 'reject', note: 'No payment found with that ID.' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const row = await bookingOf(b._id);
  assert.equal(row.paymentStatus, 'unpaid'); assert.equal(row.status, 'pending_payment');
  assert.equal(row.trxId, undefined); assert.equal(row.paymentRef, undefined); assert.equal(row.paymentNote, 'No payment found with that ID.');
  assert.ok(row.paymentExpiry.getTime() < t0 + 60 * 60 * 1000, 'back on the short payment timer');
  assert.equal((await slotOf(v.slotIds[0])).status, 'reserved');
  const note = await col('notifications').findOne({ userId: p, title: 'Payment not verified' });
  assert.ok(note && /No payment found/.test(note.body), 'the player is told the reason');
  assert.equal((await put(`/admin/payment-reviews/${b._id}/resolve`, admin, { action: 'reject', note: 'again please' })).status, 409, 'nothing left to reject');

  // The freed ID can be used again (by this player's correction, or any other booking), and the booking can be paid properly.
  assert.equal((await post(`/bookings/${c._id}/pay`, await bearer(q, 'player'), { trxId: 'MISTYPED01' })).status, 200);
  assert.equal((await post(`/bookings/${b._id}/pay`, hp, { trxId: 'CORRECT002' })).status, 200);
  assert.equal((await bookingOf(b._id)).paymentNote, undefined, 'the old reason is cleared on resubmit');
});

test('a player cannot cancel while their payment is being checked; an admin can, and the slot is freed', async () => {
  await setPay();
  const v = await seedVenue();
  const p = await seedPlayer(); const hp = await bearer(p, 'player');
  const b = await book(p, v.slotIds[0]);
  await post(`/bookings/${b._id}/pay`, hp, { trxId: 'CANCEL0001' });
  const denied = await put(`/bookings/${b._id}/cancel`, hp, {});
  assert.equal(denied.status, 409); assert.equal(denied.body.code, 'PAYMENT_UNDER_REVIEW');
  assert.equal((await bookingOf(b._id)).status, 'pending_payment');
  await cancelBooking(String(b._id), oid(), 'support', { asAdmin: true });
  const row = await bookingOf(b._id);
  assert.equal(row.status, 'cancelled'); assert.equal(row.paymentStatus, 'unpaid');
  assert.equal((await slotOf(v.slotIds[0])).status, 'available');
});

test('a payment nobody checks within the review window is released, and the player is told to contact support', async () => {
  await setPay();
  const v = await seedVenue({ slots: 2 });
  const p = await seedPlayer(); const hp = await bearer(p, 'player');
  const b = await book(p, v.slotIds[0]);
  await post(`/bookings/${b._id}/pay`, hp, { trxId: 'STALE00001' });
  const fresh = await book(await seedPlayer(), v.slotIds[1]);
  assert.equal(await expiry.expirePendingBookings(), 0, 'still inside the review window: nothing is released');

  await col('bookings').updateOne({ _id: b._id }, { $set: { paymentExpiry: new Date(Date.now() - 1000) } });
  assert.ok((await expiry.expirePendingBookings()) >= 1);
  const row = await bookingOf(b._id);
  assert.equal(row.status, 'cancelled'); assert.equal(row.paymentStatus, 'unpaid');
  assert.equal((await slotOf(v.slotIds[0])).status, 'available');
  const note = await col('notifications').findOne({ userId: p, type: 'payment_expiry' });
  assert.ok(/could not be verified/.test(note.body) && /STALE00001/.test(note.body), note.body);
  assert.equal((await bookingOf(fresh._id)).status, 'pending_payment', 'other bookings are untouched');
});

test('payouts: eTurf pays a half-payment venue only what it collected online; the cash the venue took itself is not owed', async () => {
  await setPay();
  const owner = await seedUser('owner');
  await col('payoutmethods').insertOne({ ownerId: owner, type: 'bkash', mfsPhone: '01811111111', isDefault: true, isActive: true, verificationStatus: 'verified' });
  const half = await seedVenue({ ownerId: owner, policy: 'half', price: 1000 });
  const full = await seedVenue({ ownerId: owner, price: 1000, startHour: 12 });
  const p1 = await seedPlayer(); const p2 = await seedPlayer();
  const bh = await book(p1, half.slotIds[0]); const bf = await book(p2, full.slotIds[0]);
  await confirmPayment(String(bh._id), p1, 'HALFREF001'); await confirmPayment(String(bf._id), p2, 'FULLREF001');
  await col('bookings').updateMany({ _id: { $in: [bh._id, bf._id] } }, { $set: { status: 'completed' } });

  const ownerH = await bearer(owner, 'owner');
  const bal = await request(app).get('/api/v1/owner/payouts/balance').set(ownerH);
  // half: 850 - 500 cash = 350 owed; full: 850 owed.
  assert.equal(bal.body.data.availableBalance, 350 + 850);

  const admin = await adminAuth();
  const date = FUTURE();
  const calc = await post('/admin/payouts/calculate', admin, { startDate: date, endDate: date });
  assert.equal(calc.status, 201, JSON.stringify(calc.body));
  assert.equal(calc.body.data.generatedPayouts, 1);
  const payout = await col('payouts').findOne({ ownerId: owner });
  assert.equal(payout.netPayoutAmount, 1200);
  assert.equal(payout.grossBookingValue, 500 + 1000, 'what eTurf collected online: the deposit and the full price');
  assert.equal(payout.platformCommission, 300);
  assert.equal(payout.grossBookingValue - payout.platformCommission, payout.netPayoutAmount, 'collected = commission + payout');
});

test('coupons eTurf creates come out of eTurf\'s commission: the owner is paid as if there were no coupon', async () => {
  await setPay();
  const v = await seedVenue({ slots: 4, price: 1000 });
  const mk = (slot, code) => book(oid(), slot, code ? { couponCode: code } : {});
  const small = await mk(v.slotIds[0], await coupon({ discount: 100 }));
  assert.equal(small.discountAmount, 100); assert.equal(small.totalAmount, 900);
  assert.equal(small.ownerPayout, 850, 'the owner is paid the full share'); assert.equal(small.platformFee, 50);
  assert.equal(small.platformFee + small.ownerPayout, small.totalAmount);

  const huge = await mk(v.slotIds[1], await coupon({ discount: 5000 }));
  assert.equal(huge.discountAmount, 150, 'capped at the commission, never more than eTurf earns');
  assert.equal(huge.totalAmount, 850); assert.equal(huge.platformFee, 0); assert.equal(huge.ownerPayout, 850);

  const pct = await mk(v.slotIds[2], await coupon({ type: 'percentage', discount: 50 }));
  assert.equal(pct.discountAmount, 150); assert.equal(pct.ownerPayout, 850);

  const own = await mk(v.slotIds[3], await coupon({ discount: 100, scope: 'owner', ownerId: v.ownerId }));
  assert.equal(own.discountAmount, 100); assert.equal(own.ownerPayout, 765, "an owner's own coupon still comes off the owner's price");
  assert.equal(own.platformFee, 135);

  // The preview the app shows matches what is charged.
  const p = await seedPlayer();
  const slot = await seedVenue({ price: 1000 });
  const prev = await post('/bookings/validate-coupon', await bearer(p, 'player'), { slotId: String(slot.slotIds[0]), code: await coupon({ discount: 5000 }) });
  assert.equal(prev.status, 200, JSON.stringify(prev.body)); assert.equal(prev.body.data.discountAmount, 150); assert.equal(prev.body.data.finalAmount, 850);
});

test('an eTurf coupon and points share the same commission: together they never cost more than eTurf earns', async () => {
  await setPay();
  await col('platformconfigs').updateOne({}, { $set: { pointsRedemptionEnabled: true, pointsTakaValue: 1, pointsMaxPercentPerBooking: 100 } });
  const v = await seedVenue({ price: 1000 });
  const p = await seedPlayer(); await col('users').updateOne({ _id: p }, { $set: { totalPoints: 1000 } });
  const b = await book(p, v.slotIds[0], { usePoints: true, couponCode: await coupon({ discount: 100 }) });
  assert.equal(b.discountAmount, 100); assert.equal(b.pointsDiscount, 50, 'only the 50 left of the 150 commission');
  assert.equal(b.totalAmount, 850); assert.equal(b.platformFee, 0); assert.equal(b.ownerPayout, 850);
  assert.equal(b.platformFee + b.ownerPayout, b.totalAmount);
  await col('platformconfigs').updateOne({}, { $set: { pointsRedemptionEnabled: false } });
});

test('admin payment settings: numbers are validated, only admins can change them, and both empty switches online booking off', async () => {
  await col('platformconfigs').deleteMany({});
  const admin = await adminAuth();
  const player = await bearer(await seedPlayer(), 'player');
  assert.equal((await put('/admin/platform-config/payment-settings', player, { bkashNumber: '01712345678', nagadNumber: '' })).status, 403);
  assert.equal((await request(app).get('/api/v1/admin/platform-config/payment-settings')).status, 401);
  for (const bad of [{ bkashNumber: '12345', nagadNumber: '' }, { bkashNumber: '01712345678', nagadNumber: 'abc' }, { bkashNumber: '01712345678', nagadNumber: '', reviewHours: 0 }, { bkashNumber: '01712345678', nagadNumber: '', instructions: 'x'.repeat(301) }]) {
    assert.equal((await put('/admin/platform-config/payment-settings', admin, bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  const ok = await put('/admin/platform-config/payment-settings', admin, { bkashNumber: '01712345678', nagadNumber: '', instructions: 'Use Send Money.', reviewHours: 12 });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.data.settings, { bkashNumber: '01712345678', nagadNumber: '', instructions: 'Use Send Money.', reviewHours: 12 });
  const got = await request(app).get('/api/v1/admin/platform-config/payment-settings').set(admin);
  assert.equal(got.body.data.settings.reviewHours, 12);
  const instr = (await request(app).get('/api/v1/bookings/payment-instructions').set(player)).body.data;
  assert.deepEqual(instr.methods, [{ method: 'bkash', label: 'bKash', number: '01712345678' }]);
  assert.equal(instr.reviewHours, 12); assert.equal(instr.instructions, 'Use Send Money.');

  // The review window the admin set is the one a submission gets.
  const v = await seedVenue(); const p = await seedPlayer();
  const b = await book(p, v.slotIds[0]);
  const t0 = Date.now();
  await post(`/bookings/${b._id}/pay`, await bearer(p, 'player'), { trxId: 'WINDOW0001' });
  const win = (await bookingOf(b._id)).paymentExpiry.getTime() - t0;
  assert.ok(win > 11.9 * 3600 * 1000 && win < 12.1 * 3600 * 1000, `window was ${win / 3600000}h`);
});
