// ET-017/ET-018 (owner side): real balance, capped requests, verified destinations, no invented data.
process.env.MONGODB_URI ??= 'mongodb://localhost:27017/test';
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { Types } = mongoose;
const { Booking } = require('../src/models/Booking.model');
const { Venue } = require('../src/models/Venue.model');
const { User } = require('../src/models/User.model');
const { PayoutMethod } = require('../src/models/PayoutMethod.model');
const { Payout } = require('../src/models/Payout.model');
const c = require('../src/controllers/owner/payouts.controller');

const owner = new Types.ObjectId();
const arr = (v) => ({ lean: async () => v, select() { return this; }, distinct: async () => [new Types.ObjectId()] });

// An aggregate result that also accepts .session(): the balance is now computed inside a transaction.
const aggr = (v) => { const p = Promise.resolve(v); p.session = () => p; return p; };

function setup({ eligible = 0, payouts = [], methods = [] }) {
  const created = [];
  // The payout request runs in a real transaction (proven against MongoDB in tests/integration/realdb.integration.js);
  // here the transaction is a pass-through so the handler's own rules can be checked with stubs.
  mongoose.startSession = async () => ({ withTransaction: async (fn) => fn(), endSession: async () => {} });
  User.collection.updateOne = async () => ({});
  Venue.find = () => ({ session() { return this; }, distinct: async () => [new Types.ObjectId()], select() { return this; }, lean: async () => [{ name: 'Alpha' }] });
  Booking.aggregate = () => aggr(eligible ? [{ _id: null, total: eligible }] : []);
  Payout.find = (f = {}) => ({ sort() { return this; }, select() { return this; }, lean: async () => [...payouts, ...created].filter((p) => !f.status || p.status === f.status) });
  // totals are now summed in the database: emulate the $group by status over the same fixtures
  Payout.aggregate = () => aggr((() => { const m = new Map(); for (const p of [...payouts, ...created]) m.set(p.status, (m.get(p.status) ?? 0) + p.netPayoutAmount); return [...m].map(([_id, total]) => ({ _id, total })); })());
  Payout.create = async (d) => { const doc = { ...(Array.isArray(d) ? d[0] : d), _id: new Types.ObjectId(), createdAt: new Date() }; created.push(doc); return Array.isArray(d) ? [doc] : doc; };
  Payout.deleteOne = async ({ _id }) => { const i = created.findIndex((x) => x._id === _id); if (i >= 0) created.splice(i, 1); };
  PayoutMethod.find = () => arr(methods);
  PayoutMethod.findOne = () => arr(methods[0]);
  User.findById = () => arr({ name: 'Owner', phone: undefined });
  return created;
}
const call = (h, req) => new Promise((resolve, reject) => {
  h({ user: { _id: owner }, body: {}, ...req }, { status() { return this; }, json(v) { resolve(v.data); return this; } }, reject);
});
const verified = { type: 'bkash', mfsPhone: '01833333333', isActive: true, verificationStatus: 'verified', settlementCycle: 'Weekly' };

test('balance with no bookings is zero (no invented 125,000 fallback)', async () => {
  setup({ eligible: 0 });
  const r = await call(c.getPayoutBalance, {});
  assert.equal(r.availableBalance, 0);
});

test('balance = unsettled ownerPayout minus pending requests; settled/processing reported separately', async () => {
  setup({ eligible: 5000, payouts: [{ status: 'unpaid', netPayoutAmount: 1000 }, { status: 'queued', netPayoutAmount: 700 }, { status: 'disbursed', netPayoutAmount: 2000 }] });
  const r = await call(c.getPayoutBalance, {});
  assert.equal(r.availableBalance, 4000);
  assert.equal(r.totalSettled, 2000);
  assert.equal(r.totalProcessing, 1700);
});

test('schedule exposes no invented terms', async () => {
  setup({ methods: [verified] });
  const r = await call(c.getPayoutSchedule, {});
  assert.equal(r.schedule, 'Weekly');
  assert.equal(r.nextPayout, null);
  assert.equal(r.processingDays, null);
});

test('request within balance to a verified method succeeds; destination copied from our records', async () => {
  const created = setup({ eligible: 3000, methods: [verified] });
  const r = await call(c.requestPayout, { body: { amount: 1000, destination: '01833333333' } });
  assert.equal(r.transaction.status, 'pending');
  assert.equal(created.length, 1);
  assert.equal(created[0].status, 'unpaid');
  assert.equal(created[0].ownerPhone, undefined);
});

test('request above available balance is refused', async () => {
  const created = setup({ eligible: 600, methods: [verified] });
  await assert.rejects(call(c.requestPayout, { body: { amount: 1000, destination: '01833333333' } }), (e) => e.statusCode === 409);
  assert.equal(created.length, 0);
});

test('cannot pay out to an arbitrary or unverified destination', async () => {
  setup({ eligible: 5000, methods: [verified] });
  await assert.rejects(call(c.requestPayout, { body: { amount: 1000, destination: '01999999999' } }), (e) => e.statusCode === 400);
  setup({ eligible: 5000, methods: [] });
  await assert.rejects(call(c.requestPayout, { body: { amount: 1000, destination: '01833333333' } }), (e) => e.statusCode === 400);
});

test('amount must be a whole number >= minimum', async () => {
  setup({ eligible: 5000, methods: [verified] });
  await assert.rejects(call(c.requestPayout, { body: { amount: 100, destination: '01833333333' } }));
  await assert.rejects(call(c.requestPayout, { body: { amount: 1000.5, destination: '01833333333' } }));
});
