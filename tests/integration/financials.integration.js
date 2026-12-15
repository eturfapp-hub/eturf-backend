// ET-043 (decision D-10): staff read revenue reports only for venues where they hold 'view_financials'.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('financials integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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

const dbName = `eturf_fin_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (n) => mongoose.connection.collection(n);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
test.before(async () => { await mongoose.connection.close().catch(() => {}); await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

async function mkUser(role) {
  const _id = oid();
  await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  return { _id, email: `${_id}@x.test` };
}
const tokenFor = async (u, role) => (await issueSession({ _id: u._id, role, email: u.email })).token;

const REPORT_ROUTES = ['/summary', '/weekly', '/top-grounds', '/transactions'];
const get = (t, path) => request(app).get(`/api/v1/owner/reports${path}`).set(auth(t));
const today = new Date().toISOString().slice(0, 10);

let F;
test.before(async () => {
  F = { owner: await mkUser('owner'), withPerm: await mkUser('staff'), noPerm: await mkUser('staff'), invitedOnly: await mkUser('staff'), otherOwner: await mkUser('owner') };
  F.venueA = oid(); F.venueB = oid(); F.venueOther = oid();
  const venue = (_id, ownerId, name) => ({ _id, ownerId, name, status: 'active', city: 'Sylhet', address: 'x', images: [], avgRating: 4 });
  await col('venues').insertMany([venue(F.venueA, F.owner._id, 'Venue-A-Marker'), venue(F.venueB, F.owner._id, 'Venue-B-Marker'), venue(F.venueOther, F.otherOwner._id, 'Venue-Other-Marker')]);
  const assign = (staff, venueId, status, permissions) => ({ _id: oid(), staffId: staff._id, venueId, invitedBy: F.owner._id, status, permissions });
  await col('staffassignments').insertMany([
    assign(F.withPerm, F.venueA, 'active', ['manage_profile', 'view_financials']), // can see venue A only
    assign(F.withPerm, F.venueB, 'active', ['manage_profile']),                    // NOT venue B
    assign(F.noPerm, F.venueA, 'active', ['manage_profile', 'manage_pitches']),
    assign(F.invitedOnly, F.venueA, 'invited', ['view_financials']),
  ]);
  const booking = (venueId, payout, n) => ({ _id: oid(), venueId, bookingRef: `FIN-${n}`, status: 'completed', category: 'regular', date: today, ownerPayout: payout, totalAmount: payout, createdAt: new Date(), playerId: oid() });
  await col('bookings').insertMany([booking(F.venueA, 1000, 1), booking(F.venueB, 5000, 2), booking(F.venueOther, 70000, 3)]);
});

test('owner sees reports for all of their own venues, never another owner\'s', async () => {
  const t = await tokenFor(F.owner, 'owner');
  const summary = await get(t, '/summary');
  assert.equal(summary.status, 200, JSON.stringify(summary.body));
  assert.equal(JSON.stringify(summary.body).includes('70000'), false);
  const top = await get(t, '/top-grounds');
  assert.deepEqual(top.body.data.grounds.map((g) => g.name).sort(), ['Venue-A-Marker', 'Venue-B-Marker']);
});

test('staff WITHOUT view_financials get 403 on every report route', async () => {
  const t = await tokenFor(F.noPerm, 'staff');
  for (const r of REPORT_ROUTES) {
    const res = await get(t, r);
    assert.equal(res.status, 403, `${r} -> ${res.status}`);
    assert.match(res.body.message, /view_financials/);
  }
});

test('staff whose only view_financials assignment is still merely invited get 403', async () => {
  const t = await tokenFor(F.invitedOnly, 'staff');
  for (const r of REPORT_ROUTES) assert.equal((await get(t, r)).status, 403, r);
});

test('staff WITH view_financials see only the venue(s) where the permission was granted', async () => {
  const t = await tokenFor(F.withPerm, 'staff');
  const top = await get(t, '/top-grounds');
  assert.equal(top.status, 200, JSON.stringify(top.body));
  assert.deepEqual(top.body.data.grounds.map((g) => g.name), ['Venue-A-Marker'], 'venue B (no permission there) and the other owner must not appear');
  const tx = await get(t, '/transactions');
  assert.equal(tx.status, 200);
  assert.deepEqual(tx.body.data.transactions.map((b) => b.bookingRef), ['FIN-1']);
  assert.equal(tx.body.data.total, 1);
  for (const r of ['/summary', '/weekly']) {
    const res = await get(t, r);
    assert.equal(res.status, 200, r);
    const body = JSON.stringify(res.body);
    assert.equal(body.includes('5000') || body.includes('70000'), false, `${r} leaked figures of a venue the staff member has no view_financials on`);
  }
});

test('payout and bank endpoints stay closed to staff, even with view_financials', async () => {
  const t = await tokenFor(F.withPerm, 'staff');
  for (const p of ['/methods', '/balance', '/history', '/schedule']) {
    assert.equal((await request(app).get(`/api/v1/owner/payouts${p}`).set(auth(t))).status, 403, p);
  }
});
