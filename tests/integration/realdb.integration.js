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
  assert.equal(err.code, 'ADMIN_2FA_REQUIRED');
  const otpOnly = jwt.sign({ userId: String(a._id), role: 'admin', amr: ['otp'] }, process.env.JWT_SECRET, { expiresIn: '1h' });
  assert.equal((await mw(otpOnly)).code, 'ADMIN_2FA_REQUIRED');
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
