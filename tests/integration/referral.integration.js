// ET-047 (D-12: earn-only, abuse-limited): referral rewards are paid once, capped, only from an active real referrer,
// and the ledger and the cached total always agree. Real MongoDB.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('referral integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri;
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
const { rewardReferralOnFirstBooking } = require('../../src/services/booking.service');

const dbName = `eturf_referral_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (n) => mongoose.connection.collection(n);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

async function mkUser(extra = {}) {
  const _id = oid();
  await col('users').insertOne({ _id, name: 'u', role: 'player', status: 'active', email: `${_id}@x.test`, referralCode: String(_id), totalPoints: 0, ...extra });
  return _id;
}
async function mkReferral(referrer, referee, status = 'pending') {
  const _id = oid();
  await col('referrals').insertOne({ _id, referrerUid: referrer, refereeUid: referee, code: 'C', status, rewardAmount: 20, createdAt: new Date(), updatedAt: new Date() });
  await col('users').updateOne({ _id: referee }, { $set: { referredBy: referrer } });
  return _id;
}
const setConfig = async (patch) => { await col('platformconfigs').deleteMany({}); await col('platformconfigs').insertOne({ referralRewardBDT: 20, ...patch }); };
const points = async (id) => (await col('users').findOne({ _id: id })).totalPoints;
const ledger = async (id) => (await col('pointhistories').find({ userId: id }).toArray()).reduce((s, r) => s + r.amount, 0);

test.beforeEach(async () => { await setConfig({}); });

test('a confirmed first booking pays the referrer once: referral, ledger and cached total agree', async () => {
  const a = await mkUser(); const b = await mkUser();
  const ref = await mkReferral(a, b);
  assert.equal(await rewardReferralOnFirstBooking(b, oid()), 'rewarded');
  assert.equal((await col('referrals').findOne({ _id: ref })).status, 'rewarded');
  assert.equal(await points(a), 20);
  assert.equal(await ledger(a), 20);
  assert.equal(await col('pointhistories').countDocuments({ referralId: ref, type: 'referral_reward' }), 1);
  assert.equal(await rewardReferralOnFirstBooking(b, oid()), 'skipped', 'a later booking pays nothing');
  assert.equal(await points(a), 20);
});

test('simultaneous confirmations pay exactly once', async () => {
  const a = await mkUser(); const b = await mkUser();
  const ref = await mkReferral(a, b);
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => rewardReferralOnFirstBooking(b, oid())));
  assert.equal(results.filter((r) => r.status === 'fulfilled' && r.value === 'rewarded').length, 1);
  assert.equal(await col('pointhistories').countDocuments({ referralId: ref }), 1);
  assert.equal(await points(a), 20);
  assert.equal(await ledger(a), 20);
});

test('a referrer can earn at most the configured number of rewards; the rest are invalidated', async () => {
  await setConfig({ referralMaxRewardsPerReferrer: 2 });
  const a = await mkUser();
  const referees = [];
  for (let i = 0; i < 4; i++) { const r = await mkUser(); await mkReferral(a, r); referees.push(r); }
  const out = [];
  for (const r of referees) out.push(await rewardReferralOnFirstBooking(r, oid()));
  assert.deepEqual(out, ['rewarded', 'rewarded', 'skipped', 'skipped']);
  assert.equal(await points(a), 40);
  assert.equal(await ledger(a), 40);
  assert.equal(await col('referrals').countDocuments({ referrerUid: a, status: 'invalidated' }), 2);
  await setConfig({ referralMaxRewardsPerReferrer: 0 });
  const extra = await mkUser(); await mkReferral(a, extra);
  assert.equal(await rewardReferralOnFirstBooking(extra, oid()), 'rewarded', '0 means no limit');
});

test('no reward for a blocked or missing referrer, or a self-referral', async () => {
  const blocked = await mkUser({ status: 'blocked' }); const b = await mkUser();
  const ref = await mkReferral(blocked, b);
  assert.equal(await rewardReferralOnFirstBooking(b, oid()), 'skipped');
  assert.equal((await col('referrals').findOne({ _id: ref })).status, 'pending');
  assert.equal(await points(blocked), 0);

  const ghost = oid(); const c = await mkUser();
  await mkReferral(ghost, c);
  assert.equal(await rewardReferralOnFirstBooking(c, oid()), 'skipped');

  const self = await mkUser();
  await col('users').updateOne({ _id: self }, { $set: { referredBy: self } });
  await col('referrals').insertOne({ _id: oid(), referrerUid: self, refereeUid: self, code: 'C', status: 'pending', rewardAmount: 20 });
  assert.equal(await rewardReferralOnFirstBooking(self, oid()), 'skipped');
  assert.equal(await points(self), 0);
});

test('if the ledger write fails nothing is applied (referral stays pending, total unchanged), and the database refuses a second payout', async () => {
  const a = await mkUser(); const b = await mkUser();
  const ref = await mkReferral(a, b);
  // an earlier payout for this referral already exists (for example from a crashed run), then it is flipped back to pending
  await col('pointhistories').insertOne({ _id: oid(), userId: a, amount: 20, type: 'referral_reward', description: 'x', referralId: ref, createdBy: b, createdAt: new Date() });
  await assert.rejects(rewardReferralOnFirstBooking(b, oid()));
  assert.equal((await col('referrals').findOne({ _id: ref })).status, 'pending', 'the flip was rolled back');
  assert.equal(await points(a), 0, 'the cached total was not touched');
  assert.equal(await col('pointhistories').countDocuments({ referralId: ref }), 1);
});
