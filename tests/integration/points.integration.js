// ET-084: spending points on a booking. The discount comes out of the platform commission; the owner is paid the same.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('points integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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

const dbName = `eturf_points_${Date.now()}`;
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

// ─── fixtures for this file ────────────────────────────────────
const ownerToken = async (id) => (await issueSession({ _id: id, role: 'owner', email: `${id}@x.test` })).token;
const setStatus = async (ownerId, bookingId, status) =>
  request(app).put(`/api/v1/owner/bookings/${bookingId}/status`).set({ Authorization: `Bearer ${await ownerToken(ownerId)}` }).send({ status });
const adminToken = async () => {
  const _id = oid();
  await col('users').insertOne({ _id, name: 'Admin', role: 'admin', status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  return (await issueSession({ _id, role: 'admin', email: `${_id}@x.test` }, { refreshable: false, amr: ['otp', 'totp'] })).token;
};
const playerToken = async (id) => (await issueSession({ _id: id, role: 'player', email: `${id}@x.test` })).token;
const setRules = (rules) => col('platformconfigs').updateOne({}, { $set: { pointsRedemptionEnabled: rules.enabled, pointsTakaValue: rules.value ?? 1, pointsMaxPercentPerBooking: rules.percent ?? 20, commissionRate: 0.15, paymentExpiryMinutes: 15 } }, { upsert: true });
const withPoints = async (n) => { const id = await seedPlayer(); await col('users').updateOne({ _id: id }, { $set: { totalPoints: n } }); return id; };
const pts = async (id) => (await col('users').findOne({ _id: id })).totalPoints;

test('off by default: asking to use points is refused, and a normal booking is unchanged', async () => {
  await col('platformconfigs').deleteMany({});
  const v = await seedVenue({ price: 1000 });
  const p = await withPoints(500);
  await assert.rejects(book(p, v.slotIds[0], { usePoints: true }), (e) => e.statusCode === 409 && e.code === 'POINTS_DISABLED');
  assert.equal(await pts(p), 500, 'nothing was spent');
  assert.equal(await slotStatus(v.slotIds[0]), 'available', 'the refused booking did not hold the slot');
  const b = await book(p, v.slotIds[0]);
  assert.equal(b.totalAmount, 1000); assert.equal(b.pointsUsed, 0);
});

test('on: the player pays less, the owner is paid the same, the platform commission covers it', async () => {
  await setRules({ enabled: true, value: 1, percent: 20 });
  const v = await seedVenue({ price: 1000 });
  const p = await withPoints(500);
  const b = await book(p, v.slotIds[0], { usePoints: true });
  // commission 15% of 1000 = 150, the 20% cap would allow 200, so the commission is the limit.
  assert.equal(b.pointsUsed, 150); assert.equal(b.pointsDiscount, 150);
  assert.equal(b.totalAmount, 850); assert.equal(b.ownerPayout, 850); assert.equal(b.platformFee, 0);
  assert.equal(b.totalAmount, b.ownerPayout + b.platformFee, 'total = owner + platform still holds');
  assert.equal(await pts(p), 350);
  const h = await col('pointhistories').findOne({ userId: p, type: 'redemption' });
  assert.equal(h.amount, -150); assert.equal(String(h.bookingId), String(b._id));
});

test('the value per point and the percent cap are respected, and a coupon applies first', async () => {
  await setRules({ enabled: true, value: 2, percent: 10 });
  const v = await seedVenue({ price: 1000, slots: 2 });
  const p = await withPoints(1000);
  const a = await book(p, v.slotIds[0], { usePoints: true });
  assert.equal(a.pointsDiscount, 100, '10% of 1000 is the limit'); assert.equal(a.pointsUsed, 50, '2 taka per point');
  assert.equal(a.ownerPayout, 850, 'owner share is unchanged');
  await setRules({ enabled: true, value: 1, percent: 100 });
  const c = await coupon({ discount: 100, scope: 'owner', ownerId: v.ownerId });
  const b = await book(p, v.slotIds[1], { usePoints: true, couponCode: c.code });
  // price after the coupon is 900; commission 15% = 135 is the limit; the owner gets 900 - 135 = 765.
  assert.equal(b.discountAmount, 100); assert.equal(b.pointsDiscount, 135); assert.equal(b.totalAmount, 765); assert.equal(b.ownerPayout, 765); assert.equal(b.platformFee, 0);
});

test('a player with few points spends what they have; with none, the booking still works at full price', async () => {
  await setRules({ enabled: true });
  const v = await seedVenue({ price: 1000, slots: 2 });
  const few = await withPoints(40);
  const a = await book(few, v.slotIds[0], { usePoints: true });
  assert.equal(a.pointsUsed, 40); assert.equal(a.totalAmount, 960); assert.equal(a.platformFee, 110); assert.equal(a.ownerPayout, 850);
  assert.equal(await pts(few), 0);
  const none = await withPoints(0);
  const b = await book(none, v.slotIds[1], { usePoints: true });
  assert.equal(b.pointsUsed, 0); assert.equal(b.totalAmount, 1000);
  assert.equal(await col('pointhistories').countDocuments({ userId: none }), 0);
});

test('two bookings racing for the same points: the points are spent once, the balance never goes negative', async () => {
  await setRules({ enabled: true });
  const v = await seedVenue({ price: 1000, slots: 2 });
  const p = await withPoints(150);
  const r = await Promise.allSettled([book(p, v.slotIds[0], { usePoints: true }), book(p, v.slotIds[1], { usePoints: true })]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 2, 'both bookings succeed, only one gets the discount');
  const bookings = r.map((x) => x.value);
  assert.equal(bookings.filter((b) => b.pointsUsed === 150).length, 1);
  assert.equal(bookings.reduce((s, b) => s + b.pointsUsed, 0), 150);
  assert.equal(await pts(p), 0);
  assert.equal(await col('pointhistories').countDocuments({ userId: p, type: 'redemption' }), 1);
});

test('points come back when the booking ends: player cancel, owner cancel and payment expiry, once each', async () => {
  await setRules({ enabled: true });
  const v = await seedVenue({ price: 1000, slots: 3 });
  const p = await withPoints(600);
  const a = await book(p, v.slotIds[0], { usePoints: true });
  const b = await book(p, v.slotIds[1], { usePoints: true });
  const c = await book(p, v.slotIds[2], { usePoints: true });
  assert.equal(await pts(p), 600 - 450);

  await cancelBooking(String(a._id), p, 'changed my mind');
  assert.equal(await pts(p), 600 - 300);
  await assert.rejects(cancelBooking(String(a._id), p, 'again'), (e) => e.statusCode === 409);
  assert.equal(await pts(p), 600 - 300, 'a second cancel gives nothing back');

  const res = await setStatus(v.ownerId, b._id, 'cancelled');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(await pts(p), 600 - 150);
  await setStatus(v.ownerId, b._id, 'cancelled');
  assert.equal(await pts(p), 600 - 150, 'cancelling an already cancelled booking gives nothing back');

  await col('bookings').updateOne({ _id: c._id }, { $set: { paymentExpiry: new Date(Date.now() - 60_000) } });
  await expiry.expirePendingBookings();
  assert.equal(await pts(p), 600, 'expiry returns the last 150');
  assert.equal(await expiry.expirePendingBookings(), 0);
  assert.equal(await pts(p), 600);
  assert.equal(await col('pointhistories').countDocuments({ userId: p, type: 'redemption_return' }), 3);
});

test('a booking that used no points returns nothing when cancelled', async () => {
  await setRules({ enabled: true });
  const v = await seedVenue({ price: 1000 });
  const p = await withPoints(80);
  const b = await book(p, v.slotIds[0]);
  await cancelBooking(String(b._id), p);
  assert.equal(await pts(p), 80);
  assert.equal(await col('pointhistories').countDocuments({ userId: p }), 0);
});

test('the preview shows exactly what the booking will charge', async () => {
  await setRules({ enabled: true, value: 1, percent: 20 });
  const p = await withPoints(500);
  const res = await request(app).get('/api/v1/profile/points-redemption?price=1000').set({ Authorization: `Bearer ${await playerToken(p)}` });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const d = res.body.data;
  assert.deepEqual([d.enabled, d.availablePoints, d.pointsUsed, d.discount, d.payable], [true, 500, 150, 150, 850]);
  const v = await seedVenue({ price: 1000 });
  const b = await book(p, v.slotIds[0], { usePoints: true });
  assert.equal(b.totalAmount, d.payable);
  assert.equal((await request(app).get('/api/v1/profile/points-redemption?price=abc').set({ Authorization: `Bearer ${await playerToken(p)}` })).status, 400);
  assert.equal((await request(app).get('/api/v1/profile/points-redemption?price=1000')).status, 401);
});

test('spending points does not lower the player\'s tier (tiers count points ever earned)', async () => {
  await setRules({ enabled: true });
  const p = await withPoints(700);
  await col('users').updateOne({ _id: p }, { $set: { totalBookings: 40 } });
  await col('pointhistories').insertOne({ userId: p, amount: 700, type: 'booking_reward', description: 'earned', createdBy: p, createdAt: new Date() });
  await col('users').updateOne({ _id: p }, { $set: { totalPoints: 100 } });
  const res = await request(app).get('/api/v1/profile/milestones').set({ Authorization: `Bearer ${await playerToken(p)}` });
  assert.equal(res.body.data.points, 100); assert.equal(res.body.data.earnedPoints, 700);
  assert.equal(res.body.data.currentTier.tier, 'Platinum', '40 bookings and 700 earned points, even though 100 are left');
});

test('only an admin sets the rules, and bad values are refused', async () => {
  await col('platformconfigs').deleteMany({});
  const admin = { Authorization: `Bearer ${await adminToken()}` };
  const p = await withPoints(0);
  const player = { Authorization: `Bearer ${await playerToken(p)}` };
  const put = (h, body) => request(app).put('/api/v1/admin/platform-config/points-redemption').set(h).send(body);
  assert.equal((await put(player, { enabled: true, takaPerPoint: 1, maxPercentPerBooking: 20 })).status, 403);
  assert.equal((await request(app).put('/api/v1/admin/platform-config/points-redemption').send({})).status, 401);
  for (const bad of [{ enabled: true, takaPerPoint: 0, maxPercentPerBooking: 20 }, { enabled: true, takaPerPoint: 1.5, maxPercentPerBooking: 20 }, { enabled: true, takaPerPoint: 1, maxPercentPerBooking: 101 }, { enabled: 'yes', takaPerPoint: 1, maxPercentPerBooking: 20 }]) {
    assert.equal((await put(admin, bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await request(app).get('/api/v1/admin/platform-config/points-redemption').set(admin)).body.data.rules.enabled, false, 'still off after refused values');
  const ok = await put(admin, { enabled: true, takaPerPoint: 2, maxPercentPerBooking: 15 });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.data.rules, { enabled: true, takaPerPoint: 2, maxPercentPerBooking: 15 });
  const cfg = await col('platformconfigs').findOne({});
  assert.equal(cfg.pointsRedemptionEnabled, true); assert.equal(cfg.pointsTakaValue, 2);
});
