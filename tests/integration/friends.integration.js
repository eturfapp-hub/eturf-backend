// Friends, found by referral code (owner decision 2026-12-16). Real app + real local MongoDB.
// Regression: the old unique index on `participants` let each person have exactly ONE friendship ever.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('friends integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
const { migrateFriendships } = require('../../src/scripts/migrateFriendships');

const dbName = `eturf_friends_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (n) => mongoose.connection.collection(n);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

let n = 0;
async function mk(extra = {}) {
  const _id = oid(); n += 1;
  const code = extra.referralCode ?? `PITCH-${'ABCDEFGH'[n % 8]}${'JKLMNPQR'[(n >> 3) % 8]}${'STUVWXYZ'[(n >> 6) % 8]}${'23456789'[(n >> 9) % 8]}-${'ABCDEFGH'[(n >> 2) % 8]}${'23456789'[(n >> 5) % 8]}`;
  const role = extra.role ?? 'player';
  await col('users').insertOne({ _id, name: `Player ${n}`, role, status: 'active', email: `p${n}-${_id}@secret.test`, phone: `0171${String(n).padStart(7, '0')}`, city: 'Sylhet', referralCode: code, ...extra });
  const tok = (await issueSession({ _id, role, email: `p${n}-${_id}@secret.test` })).token;
  return { _id, code, email: `p${n}-${_id}@secret.test`, phone: `0171${String(n).padStart(7, '0')}`, h: { Authorization: `Bearer ${tok}` } };
}
const send = (from, to) => request(app).post(`/api/v1/friends/request/${to._id}`).set(from.h);
const lookup = (who, code) => request(app).get('/api/v1/friends/lookup').query({ code }).set(who.h);

test('one person can have several friends (regression: unique multikey index)', async () => {
  const [A, B, C, D] = [await mk(), await mk(), await mk(), await mk()];
  assert.equal((await send(A, B)).status, 201);
  assert.equal((await send(A, C)).status, 201, 'A asks a second person');
  assert.equal((await send(D, B)).status, 201, 'a second person asks B');
  assert.equal(await col('friendships').countDocuments({ participants: A._id }), 2);
});

test('the same pair never gets two rows, whoever asks first, even at the same moment', async () => {
  const [A, B] = [await mk(), await mk()];
  const res = await Promise.all([send(A, B), send(B, A), send(A, B), send(B, A)]);
  assert.equal(res.filter((r) => r.status === 201).length, 1, res.map((r) => r.status).join());
  assert.ok(res.every((r) => r.status === 201 || r.status === 409));
  assert.equal(await col('friendships').countDocuments({ participants: { $all: [A._id, B._id] } }), 1);
});

test('the friends list carries the friendship id (needed to remove a friend) and hides suspended friends', async () => {
  const [A, B, C] = [await mk(), await mk(), await mk()];
  const ab = (await send(A, B)).body.data.friendship._id;
  const ac = (await send(A, C)).body.data.friendship._id;
  await request(app).put(`/api/v1/friends/${ab}/accept`).set(B.h);
  await request(app).put(`/api/v1/friends/${ac}/accept`).set(C.h);
  const list = (await request(app).get('/api/v1/friends').set(A.h)).body.data.friends;
  assert.equal(list.length, 2);
  assert.equal(list.find((f) => String(f._id) === String(B._id)).friendshipId, ab);
  assert.equal(list.find((f) => String(f._id) === String(C._id)).friendshipId, ac);
  const text = JSON.stringify(list);
  assert.ok(!text.includes(B.email) && !text.includes(B.phone), 'no email or phone in the list');
  await col('users').updateOne({ _id: C._id }, { $set: { status: 'blocked' } });
  assert.equal((await request(app).get('/api/v1/friends').set(A.h)).body.data.friends.length, 1, 'a suspended friend is not listed');
  assert.equal((await request(app).delete(`/api/v1/friends/${ab}`).set(A.h)).status, 200, 'removed with that id');
  assert.equal((await request(app).get('/api/v1/friends').set(A.h)).body.data.friends.length, 0);
});

test('lookup by code returns only what a stranger may see', async () => {
  const [A, B] = [await mk(), await mk({ avatar: { publicId: 'secret-storage-id', url: 'https://img.test/b.jpg' } })];
  const r = await lookup(A, `  ${B.code.toLowerCase()} `);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const { user, relationship } = r.body.data;
  assert.equal(relationship, 'none');
  assert.equal(String(user._id), String(B._id));
  assert.equal(user.profilePhoto, 'https://img.test/b.jpg', 'the photo comes from avatar.url');
  assert.ok(!JSON.stringify(r.body).includes('secret-storage-id'), 'the storage id is not exposed');
  assert.ok(Object.keys(user).every((k) => ['_id', 'name', 'profilePhoto', 'city'].includes(k)), `unexpected fields: ${Object.keys(user)}`);
  const text = JSON.stringify(r.body);
  assert.ok(!text.includes(B.email) && !text.includes(B.phone) && !/secret\.test/.test(text), 'no email or phone in the response');
});

test('lookup: bad format 400, unknown 404, own code 400, needs a signed-in user', async () => {
  const A = await mk();
  assert.equal((await lookup(A, 'hello')).status, 400);
  assert.equal((await lookup(A, '')).status, 400);
  assert.equal((await lookup(A, 'PITCH-AAAA-AA')).status, 404);
  assert.equal((await lookup(A, A.code)).status, 400);
  assert.equal((await request(app).get('/api/v1/friends/lookup').query({ code: A.code })).status, 401);
  // an object in the query string must not become a MongoDB operator
  assert.equal((await request(app).get('/api/v1/friends/lookup?code[$ne]=x').set(A.h)).status, 400);
});

test('lookup hides suspended accounts and non-players', async () => {
  const A = await mk();
  const gone = await mk({ status: 'blocked' });
  const owner = await mk({ role: 'owner' });
  assert.equal((await lookup(A, gone.code)).status, 404);
  assert.equal((await lookup(A, owner.code)).status, 404);
  assert.equal((await send(A, gone)).status, 404);
  assert.equal((await send(A, owner)).status, 404);
});

test('lookup shows the relationship: request sent, received, friends', async () => {
  const [A, B] = [await mk(), await mk()];
  assert.equal((await lookup(A, B.code)).body.data.relationship, 'none');
  const sent = await send(A, B);
  assert.equal((await lookup(A, B.code)).body.data.relationship, 'request_sent');
  assert.equal((await lookup(B, A.code)).body.data.relationship, 'request_received');
  const id = sent.body.data.friendship._id;
  assert.equal((await request(app).put(`/api/v1/friends/${id}/accept`).set(B.h)).status, 200);
  assert.equal((await lookup(A, B.code)).body.data.relationship, 'friends');
  assert.equal((await lookup(B, A.code)).body.data.relationship, 'friends');
});

test('a block, from either side, makes the pair invisible to each other and cannot be undone by the blocked person', async () => {
  const [A, B] = [await mk(), await mk()];
  assert.equal((await request(app).post(`/api/v1/friends/block/${B._id}`).set(A.h)).status, 200); // A blocks B
  assert.equal((await lookup(B, A.code)).status, 404, 'B cannot find A');
  assert.equal((await lookup(A, B.code)).status, 404, 'A does not see B either');
  assert.equal((await send(B, A)).status, 404, 'B cannot ask A, and cannot tell why');
  const row = await col('friendships').findOne({ participants: { $all: [A._id, B._id] } });
  // the blocked person tries to delete the row that holds the block
  assert.equal((await request(app).delete(`/api/v1/friends/${row._id}`).set(B.h)).status, 404);
  assert.equal((await col('friendships').findOne({ _id: row._id })).status, 'blocked');
  // the blocker can lift it, and then they can find each other again
  assert.equal((await request(app).delete(`/api/v1/friends/${row._id}/block`).set(A.h)).status, 200);
  assert.equal((await lookup(B, A.code)).status, 200);
});

test('bad ids and self requests', async () => {
  const A = await mk();
  assert.equal((await request(app).post('/api/v1/friends/request/not-an-id').set(A.h)).status, 404);
  assert.equal((await request(app).post(`/api/v1/friends/request/${A._id}`).set(A.h)).status, 400);
});

test('rows saved before pairKey existed still count (the migration is not a prerequisite)', async () => {
  const [A, B, C] = [await mk(), await mk(), await mk()];
  const ids = [A._id, B._id].sort((x, y) => String(x).localeCompare(String(y)));
  const legacy = oid();
  await col('friendships').insertOne({ _id: legacy, participants: ids, requestedBy: A._id, status: 'accepted' }); // no pairKey
  assert.equal((await lookup(A, B.code)).body.data.relationship, 'friends');
  assert.equal((await send(B, A)).status, 409, 'no second row for the same pair');
  assert.equal(await col('friendships').countDocuments({ participants: { $all: [A._id, B._id] } }), 1);
  assert.equal((await send(A, C)).status, 201, 'other friendships are unaffected');
  assert.equal((await request(app).post(`/api/v1/friends/block/${B._id}`).set(A.h)).status, 200);
  const row = await col('friendships').findOne({ _id: legacy });
  assert.equal(row.status, 'blocked');
  assert.ok(row.pairKey, 'saving the row filled its pairKey in');
  assert.equal(await col('friendships').countDocuments({ participants: { $all: [A._id, B._id] } }), 1, 'blocked in place, not duplicated');
});

test('the friend request notification names the sender', async () => {
  const [A, B] = [await mk(), await mk()];
  await send(A, B);
  await new Promise((r) => setTimeout(r, 150));
  const note = await col('notifications').findOne({ userId: B._id, type: 'friend_request' });
  assert.ok(note, 'notification saved');
  assert.match(note.body, /Player \d+ sent you a friend request/);
});

test('code lookups are rate limited per signed-in user', async () => {
  const [A, B] = [await mk(), await mk()];
  let limited = false;
  for (let i = 0; i < 40 && !limited; i += 1) limited = (await lookup(A, 'PITCH-AAAA-AA')).status === 429;
  assert.ok(limited, 'a burst of lookups gets 429');
  assert.equal((await lookup(B, A.code)).status, 200, 'another user is unaffected');
});

test('migration: backfills pairKey and drops the old unique index', async () => {
  const f = col('friendships');
  await f.drop().catch(() => {});
  await f.createIndex({ participants: 1 }, { unique: true, name: 'participants_1' }); // the old, broken index
  const [a, b, c] = [oid(), oid(), oid()];
  await f.insertOne({ participants: [a, b], requestedBy: a, status: 'accepted' });
  const dry = await migrateFriendships(false);
  assert.equal(dry.rows, 1); assert.equal(dry.needBackfill, 1); assert.equal(dry.oldUniqueIndexPresent, true); assert.equal(dry.applied, false);
  assert.equal((await f.findOne({})).pairKey, undefined, 'dry run changes nothing');
  await assert.rejects(f.insertOne({ participants: [a, c], requestedBy: a, status: 'pending' }), /duplicate key/i, 'the old index really is broken');
  const done = await migrateFriendships(true);
  assert.equal(done.applied, true);
  assert.ok((await f.findOne({})).pairKey);
  const names = (await f.indexes()).map((i) => i.name);
  assert.ok(!names.includes('participants_1'));
  assert.ok(names.includes('pairKey_1'));
  await f.insertOne({ participants: [a, c], requestedBy: a, status: 'pending', pairKey: [String(a), String(c)].sort().join(':') }); // now allowed
  await assert.rejects(f.insertOne({ participants: [b, a], requestedBy: b, status: 'pending', pairKey: [String(a), String(b)].sort().join(':') }), /duplicate key/i, 'the same pair is still unique');
});

test('migration refuses to apply while the same pair is stored twice', async () => {
  const f = col('friendships');
  await f.drop().catch(() => {});
  const [a, b] = [oid(), oid()];
  await f.insertMany([{ participants: [a, b], requestedBy: a, status: 'pending' }, { participants: [b, a], requestedBy: b, status: 'pending' }]);
  const dry = await migrateFriendships(false);
  assert.equal(dry.duplicatePairs.length, 1);
  await assert.rejects(migrateFriendships(true), /Refusing to apply/);
  assert.equal((await f.findOne({})).pairKey, undefined, 'nothing was changed');
});
