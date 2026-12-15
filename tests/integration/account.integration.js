// ET-040: account-change safety, on the real app + a real local MongoDB.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('account integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
const otp = require('../../src/services/otp.service');
const { emailService } = require('../../src/services/email.service');
// No SMTP in tests: capture the code that WOULD have been emailed to each address.
const sentCodes = {};
emailService.sendVerificationOtp = async (email, code) => { sentCodes[email] = code; return true; };
const { issueSession } = require('../../src/services/session.service');

const dbName = `eturf_acct_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (n) => mongoose.connection.collection(n);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

async function mkUser(role, extra = {}) {
  const _id = oid();
  await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id), ...extra });
  return { _id, email: extra.email ?? `${_id}@x.test` };
}
const sessionFor = async (u, role) => issueSession({ _id: u._id, role, email: u.email });
const tokenFor = async (u, role) => (await sessionFor(u, role)).token;
async function loginEmail(email) {
  const code = await otp.issueOtp({ email }, 0);
  const res = await request(app).post('/api/v1/auth/verify-otp').send({ email, otp: code });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.data;
}

// ---------------------------------------------------------------------------------------------
test('email cannot be changed through the profile update; re-sending the current email is harmless', async () => {
  const u = await mkUser('player', { email: 'mine@example.test' }); const t = await tokenFor(u, 'player');
  const squat = await request(app).put('/api/v1/profile').set(auth(t)).send({ email: 'victim@example.test' });
  assert.equal(squat.status, 400);
  assert.equal(squat.body.code, 'EMAIL_CHANGE_REQUIRES_VERIFICATION');
  assert.equal((await col('users').findOne({ _id: u._id })).email, 'mine@example.test');
  const same = await request(app).put('/api/v1/profile').set(auth(t)).send({ email: 'MINE@example.test', name: 'Renamed' });
  assert.equal(same.status, 200, JSON.stringify(same.body));
  assert.equal((await col('users').findOne({ _id: u._id })).name, 'Renamed');
});

test('verified email change: code goes to the NEW address, wrong code fails, taken address is refused, other sessions are signed out', async () => {
  const taken = await mkUser('player', { email: 'taken@example.test' });
  const u = await mkUser('player', { email: 'old@example.test' });
  const here = await sessionFor(u, 'player'); const other = await sessionFor(u, 'player');
  assert.equal((await request(app).post('/api/v1/profile/email/request-otp').set(auth(here.token)).send({ email: 'taken@example.test' })).status, 409);
  assert.equal((await request(app).post('/api/v1/profile/email/request-otp').set(auth(here.token)).send({ email: 'not-an-email' })).status, 400);
  assert.equal((await request(app).post('/api/v1/profile/email/request-otp').set(auth(here.token)).send({ email: 'new@example.test' })).status, 200);

  const code = sentCodes['new@example.test'];
  assert.match(code, /^\d{6}$/, 'the code is emailed to the NEW address');
  const wrong = await request(app).put('/api/v1/profile/email/confirm').set(auth(here.token)).send({ email: 'new@example.test', otp: code === '000000' ? '111111' : '000000' });
  assert.equal(wrong.status, 400);
  assert.equal((await col('users').findOne({ _id: u._id })).email, 'old@example.test');
  // a code issued for a different address cannot confirm this one
  const foreign = await otp.issueOtp({ email: 'elsewhere@example.test' }, 0);
  assert.equal((await request(app).put('/api/v1/profile/email/confirm').set(auth(here.token)).send({ email: 'new@example.test', otp: foreign })).status, 400);

  const ok = await request(app).put('/api/v1/profile/email/confirm').set(auth(here.token)).send({ email: 'New@Example.test', otp: code });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await col('users').findOne({ _id: u._id })).email, 'new@example.test');
  assert.equal((await request(app).get('/api/v1/profile').set(auth(here.token))).status, 200, 'the session that made the change stays signed in');
  const gone = await request(app).get('/api/v1/profile').set(auth(other.token));
  assert.equal(gone.status, 401, 'other sessions are signed out');
  // the new address now signs into the SAME account; the old one no longer does
  assert.equal(String((await loginEmail('new@example.test')).user._id), String(u._id));
  assert.notEqual(String((await loginEmail('old@example.test')).user._id), String(u._id));
  assert.equal((await col('users').findOne({ _id: taken._id })).email, 'taken@example.test');
});

test('email confirm loses a race for an address someone else registered meanwhile (409, nothing changes)', async () => {
  const u = await mkUser('player', { email: 'racer@example.test' }); const t = await tokenFor(u, 'player');
  const code = await otp.issueOtp({ email: 'contested@example.test' }, 0);
  await mkUser('player', { email: 'contested@example.test' });
  const res = await request(app).put('/api/v1/profile/email/confirm').set(auth(t)).send({ email: 'contested@example.test', otp: code });
  assert.equal(res.status, 409);
  assert.equal((await col('users').findOne({ _id: u._id })).email, 'racer@example.test');
});

// ---------------------------------------------------------------------------------------------
async function ownerWithVenue() {
  const owner = await mkUser('owner'); const venueId = oid();
  await col('venues').insertOne({ _id: venueId, ownerId: owner._id, name: 'V', address: 'x', status: 'active', isApproved: true });
  return { owner, venueId, token: await tokenFor(owner, 'owner') };
}

test('inviting an existing player does NOT change their role; they must accept, and only they can', async () => {
  const { owner, venueId, token } = await ownerWithVenue();
  const p = await mkUser('player', { email: 'invitee@example.test' }); const pt = await tokenFor(p, 'player');
  const q = await mkUser('player'); const qt = await tokenFor(q, 'player');

  const inv = await request(app).post('/api/v1/owner/staff').set(auth(token)).send({ email: 'invitee@example.test', name: 'Invitee', venueId: String(venueId), permissions: ['manage_profile'] });
  assert.equal(inv.status, 201, JSON.stringify(inv.body));
  assert.equal((await col('users').findOne({ _id: p._id })).role, 'player', 'role must not be flipped by the owner');
  const asg = await col('staffassignments').findOne({ staffId: p._id, venueId });
  assert.equal(asg.status, 'invited');

  // the owner cannot accept on their behalf
  const force = await request(app).put(`/api/v1/owner/staff/${p._id}/status`).set(auth(token)).send({ status: 'active' });
  assert.equal(force.status, 409);
  assert.equal(force.body.code, 'INVITATION_PENDING');
  assert.equal((await col('staffassignments').findOne({ _id: asg._id })).status, 'invited');

  // only the invitee sees / can answer it
  const list = await request(app).get('/api/v1/profile/staff-invitations').set(auth(pt));
  assert.equal(list.body.data.invitations.length, 1);
  assert.equal(list.body.data.invitations[0].venue.name, 'V');
  assert.equal((await request(app).get('/api/v1/profile/staff-invitations').set(auth(qt))).body.data.invitations.length, 0);
  assert.equal((await request(app).post(`/api/v1/profile/staff-invitations/${asg._id}/accept`).set(auth(qt))).status, 404);
  assert.equal((await request(app).post(`/api/v1/profile/staff-invitations/${asg._id}/decline`).set(auth(qt))).status, 404);
  assert.equal((await col('staffassignments').findOne({ _id: asg._id })).status, 'invited');
  assert.equal((await col('users').findOne({ _id: q._id })).role, 'player');

  const acc = await request(app).post(`/api/v1/profile/staff-invitations/${asg._id}/accept`).set(auth(pt));
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.equal(acc.body.data.role, 'staff');
  assert.equal((await col('users').findOne({ _id: p._id })).role, 'staff');
  assert.equal((await col('staffassignments').findOne({ _id: asg._id })).status, 'active');
  assert.equal((await request(app).post(`/api/v1/profile/staff-invitations/${asg._id}/accept`).set(auth(pt))).status, 404, 'cannot accept twice');
  // now the owner can manage the accepted assignment
  const susp = await request(app).put(`/api/v1/owner/staff/${p._id}/status`).set(auth(token)).send({ status: 'suspended' });
  assert.equal(susp.status, 200, JSON.stringify(susp.body));
});

test('declining keeps the role; owners/admins cannot be invited; a removed assignment cannot be reactivated by the owner', async () => {
  const { owner, venueId, token } = await ownerWithVenue();
  const p = await mkUser('player', { email: 'decliner@example.test' }); const pt = await tokenFor(p, 'player');
  await request(app).post('/api/v1/owner/staff').set(auth(token)).send({ email: 'decliner@example.test', name: 'Dee Cliner', venueId: String(venueId), permissions: [] });
  const asg = await col('staffassignments').findOne({ staffId: p._id, venueId });
  assert.equal((await request(app).post(`/api/v1/profile/staff-invitations/${asg._id}/decline`).set(auth(pt))).status, 200);
  assert.equal((await col('users').findOne({ _id: p._id })).role, 'player');
  assert.equal((await col('staffassignments').findOne({ _id: asg._id })).status, 'removed');
  const react = await request(app).put(`/api/v1/owner/staff/${p._id}/status`).set(auth(token)).send({ status: 'active' });
  assert.equal(react.status, 409);
  assert.equal(react.body.code, 'STAFF_REMOVED');

  const otherOwner = await mkUser('owner', { email: 'otherowner@example.test' });
  const adm = await mkUser('admin', { email: 'someadmin@example.test' });
  for (const e of ['otherowner@example.test', 'someadmin@example.test']) {
    const r = await request(app).post('/api/v1/owner/staff').set(auth(token)).send({ email: e, name: 'Xavier Doe', venueId: String(venueId), permissions: [] });
    assert.equal(r.status, 409, e);
  }
  assert.equal((await col('users').findOne({ _id: otherOwner._id })).role, 'owner');
  assert.equal((await col('users').findOne({ _id: adm._id })).role, 'admin');
});

test('a brand-new invited email gets an account that is still pending until they accept', async () => {
  const { venueId, token } = await ownerWithVenue();
  const r = await request(app).post('/api/v1/owner/staff').set(auth(token)).send({ email: 'brandnew@example.test', name: 'Brand New', venueId: String(venueId), permissions: ['manage_pitches'] });
  assert.equal(r.status, 201);
  const u = await col('users').findOne({ email: 'brandnew@example.test' });
  assert.equal(u.role, 'staff');
  const asg = await col('staffassignments').findOne({ staffId: u._id, venueId });
  assert.equal(asg.status, 'invited');
});

// ---------------------------------------------------------------------------------------------
test("logout cannot delete another user's device by push token; own device is removed; a token moves with the phone", async () => {
  const victim = await mkUser('player'); const attacker = await mkUser('player');
  await col('devices').insertOne({ userId: victim._id, deviceId: 'dv', platform: 'android', pushToken: 'TOKEN-VICTIM', lastSeen: new Date() });
  const at = await sessionFor(attacker, 'player');
  assert.equal((await request(app).post('/api/v1/auth/logout').set(auth(at.token)).send({ pushToken: 'TOKEN-VICTIM' })).status, 200);
  assert.equal(await col('devices').countDocuments({ userId: victim._id, pushToken: 'TOKEN-VICTIM' }), 1, "victim's device must survive");

  const mine = await tokenFor(attacker, 'player');
  await request(app).put('/api/v1/auth/push-token').set(auth(mine)).send({ deviceId: 'a1', platform: 'android', pushToken: 'TOKEN-MINE' });
  const s2 = await sessionFor(attacker, 'player');
  await request(app).post('/api/v1/auth/logout').set(auth(s2.token)).send({ pushToken: 'TOKEN-MINE' });
  assert.equal(await col('devices').countDocuments({ userId: attacker._id }), 0);

  // same physical phone, signed into a different account: previous account stops receiving pushes
  const shared = await mkUser('player');
  const sharedTok = await tokenFor(shared, 'player');
  const reg = await request(app).put('/api/v1/auth/push-token').set(auth(sharedTok)).send({ deviceId: 'phone-1', platform: 'android', pushToken: 'TOKEN-VICTIM' });
  assert.equal(reg.status, 200, JSON.stringify(reg.body));
  assert.equal(await col('devices').countDocuments({ pushToken: 'TOKEN-VICTIM' }), 1);
  assert.equal(await col('devices').countDocuments({ pushToken: 'TOKEN-VICTIM', userId: shared._id }), 1);
});

test('owner-portal sign-in does not reveal which emails are owner/staff accounts', async () => {
  const o = await mkUser('owner', { email: 'realowner@example.test' });
  const known = await request(app).post('/api/v1/auth/send-otp').send({ email: 'realowner@example.test', targetApp: 'owner' });
  const unknown = await request(app).post('/api/v1/auth/send-otp').send({ email: 'nobody-at-all@example.test', targetApp: 'owner' });
  const player = await mkUser('player', { email: 'justaplayer@example.test' });
  const notOwner = await request(app).post('/api/v1/auth/send-otp').send({ email: 'justaplayer@example.test', targetApp: 'owner' });
  assert.equal(known.status, 200);
  assert.deepEqual([unknown.status, unknown.body], [known.status, known.body]);
  assert.deepEqual([notOwner.status, notOwner.body], [known.status, known.body]);
  // and a wrong code looks the same whether or not the account exists
  const a = await request(app).post('/api/v1/auth/verify-otp').send({ email: 'realowner@example.test', otp: '123456', targetApp: 'owner' });
  const b = await request(app).post('/api/v1/auth/verify-otp').send({ email: 'nobody-at-all@example.test', otp: '123456', targetApp: 'owner' });
  assert.equal(a.status, 400);
  assert.deepEqual([b.status, b.body], [a.status, a.body]);
  void o; void player;
});
