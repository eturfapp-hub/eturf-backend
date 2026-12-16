// ET-027: money is stored and moved as whole taka, on the real app + a real local MongoDB.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('money integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
process.env.RATE_LIMIT_GLOBAL_MAX = '100000';

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');
const { runEt027Migration } = require('../../src/scripts/migrateEt027Money');
const { Booking } = require('../../src/models/Booking.model');
const { Slot } = require('../../src/models/Slot.model');
const { Pitch } = require('../../src/models/Pitch.model');
const { Promotion } = require('../../src/models/Promotion.model');

const dbName = `eturf_money_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (n) => mongoose.connection.collection(n);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

async function mkUser(role) {
  const _id = oid();
  await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  return { _id, email: `${_id}@x.test` };
}
const tokenFor = async (u, role) => (await issueSession({ _id: u._id, role, email: u.email })).token;
const errorPaths = async (doc) => { try { await doc.validate(); return []; } catch (e) { return Object.keys(e.errors ?? {}); } };

// ---------------------------------------------------------------------------------------------
test('models refuse fractional and negative amounts, and accept whole ones', async () => {
  const bad = new Booking({ totalAmount: 100.5, platformFee: 15.2, ownerPayout: 85.3, discountAmount: 0.1 });
  const paths = await errorPaths(bad);
  for (const p of ['totalAmount', 'platformFee', 'ownerPayout', 'discountAmount']) assert.ok(paths.includes(p), `${p} accepted a bad amount`);
  assert.ok((await errorPaths(new Slot({ price: 99.9 }))).includes('price'));
  assert.ok((await errorPaths(new Slot({ price: -5 }))).includes('price'));
  assert.ok((await errorPaths(new Pitch({ defaultDayRate: 10.5 }))).includes('defaultDayRate'));
  const good = new Booking({ totalAmount: 1000, platformFee: 150, ownerPayout: 850, discountAmount: 0 });
  const goodPaths = await errorPaths(good);
  for (const p of ['totalAmount', 'platformFee', 'ownerPayout', 'discountAmount']) assert.ok(!goodPaths.includes(p), `${p} rejected a whole amount`);
});

test('a fixed coupon must be a whole number of taka; a percentage may have decimals', async () => {
  const base = { code: 'MONEYT', title: 't', type: 'fixed', scope: 'global', isActive: true };
  assert.ok((await errorPaths(new Promotion({ ...base, discount: 10.5 }))).includes('discount'));
  assert.ok(!(await errorPaths(new Promotion({ ...base, discount: 10 }))).includes('discount'));
  assert.ok(!(await errorPaths(new Promotion({ ...base, type: 'percentage', discount: 12.5 }))).includes('discount'));
});

test('API rejects decimal, negative and absurd amounts before anything is stored', async () => {
  const owner = await mkUser('owner'); const t = await tokenFor(owner, 'owner');
  const venueId = oid(); const pitchId = oid();
  await col('venues').insertOne({ _id: venueId, ownerId: owner._id, name: 'V', address: 'x', status: 'active', isApproved: true });
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P' });
  const slot = { pitchId: String(pitchId), venueId: String(venueId), date: '2099-02-01', startTime: '10:00', endTime: '11:00' };

  for (const price of [2500.5, -1, 0, 99999999999]) {
    const res = await request(app).post('/api/v1/owner/slots').set(auth(t)).send({ ...slot, price });
    assert.equal(res.status, 400, `price ${price} -> ${res.status}`);
  }
  assert.equal(await col('slots').countDocuments({ venueId }), 0, 'a bad price created a slot');
  const ok = await request(app).post('/api/v1/owner/slots').set(auth(t)).send({ ...slot, price: 2500 });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));

  const upd = await request(app).put(`/api/v1/owner/slots/${ok.body.data.slot._id}`).set(auth(t)).send({ price: 1999.99 });
  assert.equal(upd.status, 400);

  const fixed = await request(app).post('/api/v1/owner/coupons').set(auth(t)).send({ scope: 'owner', code: 'FIXEDDEC', title: 't', type: 'fixed', discount: 10.5 });
  assert.equal(fixed.status, 400, JSON.stringify(fixed.body));
});

test('every booking splits into whole-taka fee + owner share that add up to the total, with and without a percentage coupon', async () => {
  const owner = await mkUser('owner');
  const venueId = oid(); const pitchId = oid();
  await col('venues').insertOne({ _id: venueId, ownerId: owner._id, name: 'Split', address: 'x', status: 'active', isApproved: true, isActive: true });
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P', isActive: true });
  await Promotion.create({ code: 'PCT125', title: 't', type: 'percentage', discount: 12.5, scope: 'global', isActive: true, isPublic: true });

  await col('platformconfigs').updateOne({}, { $set: { paymentBkashNumber: '01712345678' } }, { upsert: true });
  const prices = [999, 1001, 1003, 1010, 1234, 2501, 3333];
  let n = 0;
  for (const price of prices) {
    for (const coupon of [undefined, 'PCT125']) {
      const player = await mkUser('player'); const pt = await tokenFor(player, 'player');
      const slotId = oid(); n += 1;
      await col('slots').insertOne({ _id: slotId, pitchId, venueId, date: '2099-03-01', startTime: `${String(6 + (n % 15)).padStart(2, '0')}:00`, endTime: '23:59', price, status: 'available' });
      const res = await request(app).post('/api/v1/bookings').set(auth(pt)).send({ slotId: String(slotId), paymentMethod: 'bkash', ...(coupon ? { couponCode: coupon } : {}) });
      assert.equal(res.status, 201, `${price}/${coupon}: ${JSON.stringify(res.body)}`);
      const b = res.body.data.booking;
      for (const f of ['totalAmount', 'platformFee', 'ownerPayout', 'discountAmount']) assert.ok(Number.isInteger(b[f]), `${price}/${coupon}: ${f}=${b[f]} is not whole taka`);
      assert.equal(b.platformFee + b.ownerPayout, b.totalAmount, `${price}/${coupon}: parts do not add up`);
      assert.equal(b.totalAmount, price - b.discountAmount);
      if (coupon) assert.equal(b.discountAmount, Math.round((price * 12.5) / 100));
    }
  }
});

// ---------------------------------------------------------------------------------------------
test('migration: dry run reports, --apply rounds half-up, bad data blocks --apply, nothing is removed', async () => {
  await Promise.all(['bookings', 'slots', 'venues', 'refunds'].map((c) => col(c).deleteMany({})));
  await col('slots').insertMany([
    { _id: oid(), pitchId: oid(), date: '2099-04-01', startTime: '10:00', price: 1000.5 },
    { _id: oid(), pitchId: oid(), date: '2099-04-01', startTime: '11:00', price: 2500.49 },
    { _id: oid(), pitchId: oid(), date: '2099-04-01', startTime: '12:00', price: 1000 },
  ]);
  await col('bookings').insertMany([
    { _id: oid(), bookingRef: 'MIG-1', totalAmount: 1000.5, platformFee: 150.15, ownerPayout: 850.35, status: 'completed' },
    { _id: oid(), bookingRef: 'MIG-2', totalAmount: 1000, platformFee: 150, ownerPayout: 850, status: 'completed' },
  ]);

  const dry = await runEt027Migration(false);
  assert.equal(dry.applied, false);
  assert.deepEqual(dry.fractional.find((x) => x.collection === 'slots' && x.field === 'price'), { collection: 'slots', field: 'price', count: 2 });
  assert.equal(await col('slots').countDocuments({ price: 1000.5 }), 1, 'dry run changed data');

  const done = await runEt027Migration(true);
  assert.equal(done.applied, true);
  assert.equal(await col('slots').countDocuments(), 3, 'a document was removed');
  const prices = (await col('slots').find().toArray()).map((s) => s.price).sort((a, b) => a - b);
  assert.deepEqual(prices, [1000, 1001, 2500], '1000.5 -> 1001 (half-up), 2500.49 -> 2500');
  const b = await col('bookings').findOne({ totalAmount: 1001 });
  assert.equal(b.platformFee, 150); assert.equal(b.ownerPayout, 850);
  assert.equal(done.bookingsWhosePartsDoNotAddUp, 1, 'rounded booking 150 + 850 != 1001 must be listed for review');

  assert.equal((await runEt027Migration(true)).fixed, 0, 'second run must be a no-op');

  await col('slots').insertOne({ _id: oid(), pitchId: oid(), date: '2099-04-01', startTime: '13:00', price: -50 });
  const report = await runEt027Migration(false);
  assert.deepEqual(report.negativeOrHuge, [{ collection: 'slots', field: 'price', count: 1 }]);
  await assert.rejects(() => runEt027Migration(true), /resolved by hand/);
  assert.equal(await col('slots').countDocuments({ price: -50 }), 1, 'a negative amount was silently changed');
});
