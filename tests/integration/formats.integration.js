// ET-058: malformed identity/payout values are refused by the server, and refused values are never stored.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('formats integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');

const dbName = `eturf_formats_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

async function owner() {
  const _id = oid();
  await col('users').insertOne({ _id, name: 'Owner Person', role: 'owner', status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  const { token } = await issueSession({ _id, role: 'owner', email: `${_id}@x.test` });
  return { _id, token };
}

test('bank account: bad values are 400 and nothing is stored; a good one is stored exactly as sent', async () => {
  const o = await owner();
  const good = { bankName: 'Dutch-Bangla Bank', accountHolderName: 'Tanvir Ahmed', accountNumber: '1071200034928', routingNumber: '125271829' };
  const post = (b) => request(app).post('/api/v1/owner/payouts/bank').set(auth(o.token)).send(b);

  for (const patch of [
    { accountNumber: '12345' }, { accountNumber: '1071 2000 3492' }, { accountNumber: 'ABCDEF1234' }, { accountNumber: { $gt: '' } },
    { routingNumber: '1252718' }, { accountHolderName: '1234' }, { accountHolderName: '<b>x</b>' }, { accountHolderName: '$(whoami)' },
  ]) {
    const res = await post({ ...good, ...patch });
    assert.equal(res.status, 400, JSON.stringify(patch));
  }
  assert.equal(await col('payoutmethods').countDocuments({ ownerId: o._id }), 0, 'rejected input must not be stored');

  const res = await post(good);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const m = await col('payoutmethods').findOne({ ownerId: o._id });
  assert.equal(m.accountNumber, '1071200034928');
  assert.equal(m.routingNumber, '125271829');
  assert.equal(m.accountHolderName, 'Tanvir Ahmed');

  // Editing goes through the same rules.
  const edit = await request(app).put(`/api/v1/owner/payouts/bank/${m._id}`).set(auth(o.token)).send({ accountNumber: '12 34' });
  assert.equal(edit.status, 400);
  assert.equal((await col('payoutmethods').findOne({ _id: m._id })).accountNumber, '1071200034928');
});

test('MFS wallet: only a local Bangladeshi mobile number is accepted', async () => {
  const o = await owner();
  const post = (b) => request(app).post('/api/v1/owner/payouts/mfs').set(auth(o.token)).send(b);
  for (const mfsPhone of ['1234567890123', '+8801712345678', '01212345678', '017', 'not-a-number', '']) {
    assert.equal((await post({ type: 'bkash', mfsPhone })).status, 400, mfsPhone);
  }
  assert.equal(await col('payoutmethods').countDocuments({ ownerId: o._id }), 0);
  const res = await post({ type: 'bkash', mfsPhone: '01712345678' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal((await col('payoutmethods').findOne({ ownerId: o._id })).mfsPhone, '01712345678');
});

test('staff invite: name and optional phone are checked', async () => {
  const o = await owner();
  const post = (b) => request(app).post('/api/v1/owner/staff').set(auth(o.token)).send({ permissions: [], ...b });
  assert.equal((await post({ email: 'a@example.test', name: 'Staff 123' })).status, 400);
  assert.equal((await post({ email: 'a@example.test', name: 'Staffer', phone: '12345' })).status, 400);
  assert.equal((await post({ email: 'a@example.test', name: '<script>' })).status, 400);
  assert.equal(await col('users').countDocuments({ email: 'a@example.test' }), 0);
  const ok = await post({ email: 'b@example.test', name: 'Staffer One', phone: '+8801712345678' });
  assert.ok([200, 201].includes(ok.status), `${ok.status} ${JSON.stringify(ok.body)}`);
});
