// ET-107: admin review of owner applications. Approving is one transaction (claim + venue + role), an approved
// application can no longer be rejected or sent back, and review notes are validated. Real app + real local MongoDB.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('owner applications integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri;
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.TOTP_ENCRYPTION_KEY = require('crypto').randomBytes(32).toString('hex');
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

const dbName = `eturf_ownerapps_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (n) => mongoose.connection.collection(n);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

let admin, adminToken, playerToken;
async function mkUser(role) {
  const _id = oid();
  await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  return { _id, email: `${_id}@x.test` };
}
test.before(async () => {
  admin = await mkUser('admin');
  adminToken = (await issueSession({ _id: admin._id, role: 'admin', email: admin.email }, { deviceId: 'a', refreshable: false, amr: ['otp', 'totp'] })).token;
  const p = await mkUser('player');
  playerToken = (await issueSession({ _id: p._id, role: 'player', email: p.email }, { deviceId: 'p', refreshable: false, amr: ['otp'] })).token;
});

// each application belongs to a fresh player who is not an owner yet
async function mkApplication(status = 'pending') {
  const user = await mkUser('player');
  const _id = oid();
  await col('ownerapplications').insertOne({
    _id, ownerId: user._id, ownerName: 'Rafi', ownerPhone: '01712345678', nidName: 'Rafi', nidNumber: '1234567890',
    nidFrontPhoto: 'https://x.test/f.jpg', nidBackPhoto: 'https://x.test/b.jpg', groundName: 'Alpha Turf', turfType: 'football',
    dimensions: '40x20', address: 'Zindabazar', addressDetails: { city: 'Sylhet' }, status, taxDocuments: [], submittedAt: new Date(),
    createdAt: new Date(), updatedAt: new Date(),
  });
  return { _id, userId: user._id };
}
const put = (id, action, body, token = adminToken) => request(app).put(`/api/v1/admin/owner-applications/${id}/${action}`).set(auth(token)).send(body);
const venuesFor = (userId) => col('venues').countDocuments({ ownerId: userId });
const roleOf = async (userId) => (await col('users').findOne({ _id: userId })).role;

test('approve creates exactly one venue, promotes the user to owner and stores the note', async () => {
  const a = await mkApplication();
  const res = await put(a._id, 'approve', { adminNote: '  Documents look fine.  ' });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.application.status, 'approved');
  assert.equal(res.body.data.application.adminNote, 'Documents look fine.');
  assert.ok(res.body.data.venue);
  assert.equal(await venuesFor(a.userId), 1);
  assert.equal(await roleOf(a.userId), 'owner');
  const venue = await col('venues').findOne({ ownerId: a.userId });
  assert.equal(venue.status, 'pending');
  assert.equal(venue.isApproved, false);
});

test('approving twice is a 409 and does not create a second venue', async () => {
  const a = await mkApplication();
  assert.equal((await put(a._id, 'approve', {})).status, 200);
  const again = await put(a._id, 'approve', {});
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'ALREADY_APPROVED');
  assert.equal(await venuesFor(a.userId), 1);
});

test('two admins approving at the same moment create one venue and one of them gets 409', async () => {
  const a = await mkApplication();
  const [r1, r2, r3] = await Promise.all([put(a._id, 'approve', {}), put(a._id, 'approve', {}), put(a._id, 'approve', {})]);
  const codes = [r1.status, r2.status, r3.status].sort();
  assert.equal(codes.filter((c) => c === 200).length, 1, codes.join());
  assert.equal(codes.filter((c) => c === 409).length, 2, codes.join());
  assert.equal(await venuesFor(a.userId), 1);
});

test('a failed venue write rolls the whole approval back', async () => {
  const a = await mkApplication();
  const { Venue } = require('../../src/models/Venue.model');
  const original = Venue.create;
  Venue.create = async () => { throw new Error('boom'); };
  let res;
  try { res = await put(a._id, 'approve', {}); } finally { Venue.create = original; }
  assert.ok(res.status >= 500, `status ${res.status}`);
  const row = await col('ownerapplications').findOne({ _id: a._id });
  assert.equal(row.status, 'pending');
  assert.equal(row.createdVenueId, undefined);
  assert.equal(await roleOf(a.userId), 'player');
  assert.equal(await venuesFor(a.userId), 0);
  // and it can still be approved afterwards
  assert.equal((await put(a._id, 'approve', {})).status, 200);
});

test('a failure on the last step (promoting the user) also undoes the claim and the new venue', async () => {
  const a = await mkApplication();
  const { User } = require('../../src/models/User.model');
  const original = User.findByIdAndUpdate;
  let seenOptions;
  User.findByIdAndUpdate = (...args) => { seenOptions = args[2]; throw new Error('boom'); };
  let res;
  try { res = await put(a._id, 'approve', {}); } finally { User.findByIdAndUpdate = original; }
  assert.ok(res.status >= 500, `status ${res.status}`);
  const row = await col('ownerapplications').findOne({ _id: a._id });
  assert.equal(row.status, 'pending');
  assert.equal(row.createdVenueId, undefined);
  assert.equal(await venuesFor(a.userId), 0);
  assert.equal(await roleOf(a.userId), 'player');
  // the role update must run inside the same transaction, otherwise a later failure could not undo it
  assert.ok(seenOptions && seenOptions.session, 'the role update was not given the transaction session');
});

test('an approved application cannot be rejected or sent back for changes', async () => {
  const a = await mkApplication();
  assert.equal((await put(a._id, 'approve', {})).status, 200);
  for (const action of ['reject', 'request-modifications']) {
    const res = await put(a._id, action, { adminNote: 'Changed my mind.' });
    assert.equal(res.status, 409, action);
    assert.equal(res.body.code, 'ALREADY_APPROVED', action);
  }
  const row = await col('ownerapplications').findOne({ _id: a._id });
  assert.equal(row.status, 'approved');
  assert.equal(await roleOf(a.userId), 'owner');
});

test('reject and request-changes need a note of 3 to 500 characters', async () => {
  const a = await mkApplication();
  for (const action of ['reject', 'request-modifications']) {
    for (const bad of [undefined, '', '  ', 'no', '  ab  ', 'x'.repeat(501)]) {
      const res = await put(a._id, action, bad === undefined ? {} : { adminNote: bad });
      assert.equal(res.status, 400, `${action} ${JSON.stringify(bad)?.slice(0, 20)}`);
    }
  }
  assert.equal((await col('ownerapplications').findOne({ _id: a._id })).status, 'pending');
  const ok = await put(a._id, 'reject', { adminNote: 'x'.repeat(500) });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.application.status, 'rejected');
});

test('request-changes moves the application back for edits and it can still be approved later', async () => {
  const a = await mkApplication();
  const res = await put(a._id, 'request-modifications', { adminNote: 'NID photo is blurry.' });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.application.status, 'modifications_requested');
  assert.equal(res.body.data.application.adminNote, 'NID photo is blurry.');
  assert.equal(await roleOf(a.userId), 'player');
  assert.equal((await put(a._id, 'approve', {})).status, 200);
});

test('a rejected application can still be approved after review', async () => {
  const a = await mkApplication();
  assert.equal((await put(a._id, 'reject', { adminNote: 'Missing documents.' })).status, 200);
  assert.equal(await roleOf(a.userId), 'player');
  assert.equal((await put(a._id, 'approve', {})).status, 200);
  assert.equal(await roleOf(a.userId), 'owner');
});

test('unknown application ids are 404 for every action', async () => {
  const missing = oid();
  assert.equal((await put(missing, 'approve', {})).status, 404);
  assert.equal((await put(missing, 'reject', { adminNote: 'nope nope' })).status, 404);
  assert.equal((await put(missing, 'request-modifications', { adminNote: 'nope nope' })).status, 404);
});

test('players get 403 on every review action', async () => {
  const a = await mkApplication();
  for (const [action, body] of [['approve', {}], ['reject', { adminNote: 'nope nope' }], ['request-modifications', { adminNote: 'nope nope' }]]) {
    assert.equal((await put(a._id, action, body, playerToken)).status, 403, action);
  }
  assert.equal((await col('ownerapplications').findOne({ _id: a._id })).status, 'pending');
});

test('the list filters by status and search, newest first, and reports the total', async () => {
  const a = await mkApplication('pending');
  const b = await mkApplication('rejected');
  const res = await request(app).get('/api/v1/admin/owner-applications?status=pending&limit=100').set(auth(adminToken));
  assert.equal(res.status, 200);
  const ids = res.body.data.applications.map((x) => String(x._id));
  assert.ok(ids.includes(String(a._id)));
  assert.ok(!ids.includes(String(b._id)));
  assert.equal(res.body.data.total, ids.length);
  const found = await request(app).get('/api/v1/admin/owner-applications?search=Alpha&status=rejected&limit=100').set(auth(adminToken));
  assert.ok(found.body.data.applications.some((x) => String(x._id) === String(b._id)));
});
