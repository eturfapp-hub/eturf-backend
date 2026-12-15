// ET-052 (D-03: staff are part of the launch): what staff see in the owner panel, on the real app + a real local MongoDB.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('staff integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
const { dhakaDateStr } = require('../../src/utils/dhakaTime');

const dbName = `eturf_staff_${Date.now()}`;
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
const get = async (u, role, path) => request(app).get(`/api/v1/owner${path}`).set(auth(await tokenFor(u, role)));

const today = dhakaDateStr();
let F;
test.before(async () => {
  F = {
    owner: await mkUser('owner'), otherOwner: await mkUser('owner'),
    full: await mkUser('staff'),     // venue A with view_financials, venue B without
    plain: await mkUser('staff'),    // venue A, no view_financials
    nobody: await mkUser('staff'),   // no assignment at all
    invited: await mkUser('staff'),  // only an unaccepted invitation
  };
  F.vA = oid(); F.vB = oid(); F.vC = oid(); F.vX = oid();
  const venue = (_id, ownerId, name) => ({ _id, ownerId, name, address: 'x', status: 'active', isApproved: true });
  await col('venues').insertMany([venue(F.vA, F.owner._id, 'Venue-A'), venue(F.vB, F.owner._id, 'Venue-B'), venue(F.vC, F.owner._id, 'Venue-C-unassigned'), venue(F.vX, F.otherOwner._id, 'Venue-X-other-owner')]);
  const asg = (staff, venueId, status, permissions) => ({ _id: oid(), staffId: staff._id, venueId, invitedBy: F.owner._id, status, permissions });
  await col('staffassignments').insertMany([
    asg(F.full, F.vA, 'active', ['manage_profile', 'view_financials']),
    asg(F.full, F.vB, 'active', ['manage_profile']),
    asg(F.plain, F.vA, 'active', ['manage_profile']),
    asg(F.invited, F.vA, 'invited', ['view_financials']),
  ]);
  const b = (venueId, ref, payout) => ({ _id: oid(), venueId, venueName: String(venueId), bookingRef: ref, status: 'completed', paymentStatus: 'paid', category: 'regular', date: today, totalAmount: payout + 100, platformFee: 100, taxesFees: 7, ownerPayout: payout, playerId: oid(), createdAt: new Date() });
  await col('bookings').insertMany([b(F.vA, 'BK-A', 1000), b(F.vB, 'BK-B', 20000), b(F.vC, 'BK-C', 300000), b(F.vX, 'BK-X', 4000000)]);
  F.requests = [F.vA, F.vB, F.vC].map((venueId) => ({ _id: oid(), venueId, ownerId: F.owner._id, requestedBy: F.owner._id, currentDayRate: 1000, currentNightRate: 1200, requestedDayRate: 1100, requestedNightRate: 1300, status: 'pending', createdAt: new Date() }));
  await col('pricingchangerequests').insertMany(F.requests);
});

const refs = (res) => res.body.data.bookings.map((x) => x.bookingRef).sort();
const FIN = ['platformFee', 'ownerPayout', 'taxesFees'];

test('owner still sees all of their own venues and money, never another owner\'s', async () => {
  const dash = await get(F.owner, 'owner', '/dashboard');
  assert.equal(dash.status, 200, JSON.stringify(dash.body));
  assert.equal(dash.body.data.today.revenue, 321000);
  assert.equal(dash.body.data.canViewFinancials, true);
  assert.deepEqual(refs(await get(F.owner, 'owner', '/bookings')), ['BK-A', 'BK-B', 'BK-C']);
  assert.deepEqual((await get(F.owner, 'owner', '/grounds')).body.data.venues.map((v) => v.name).sort(), ['Venue-A', 'Venue-B', 'Venue-C-unassigned']);
});

test('staff dashboard counts only the assigned venues, and revenue only where they hold view_financials', async () => {
  const full = (await get(F.full, 'staff', '/dashboard')).body.data;
  assert.equal(full.totalVenues, 2, 'venue C (not assigned) and X (other owner) must not count');
  assert.equal(full.today.bookings, 2);
  assert.equal(full.today.revenue, 1000, 'only venue A carries view_financials: B (20000), C and X must be excluded');
  assert.equal(full.canViewFinancials, true);

  const plain = (await get(F.plain, 'staff', '/dashboard')).body.data;
  assert.equal(plain.totalVenues, 1);
  assert.equal(plain.today.bookings, 1);
  assert.equal(plain.today.revenue, null, 'no view_financials -> null, not 0');
  assert.equal(plain.week.revenue, null);
  assert.equal(plain.canViewFinancials, false);
});

test('staff with no active assignment (nobody, or only invited) see nothing, never the owner\'s data', async () => {
  for (const u of [F.nobody, F.invited]) {
    const d = (await get(u, 'staff', '/dashboard')).body.data;
    assert.equal(d.totalVenues, 0); assert.equal(d.today.bookings, 0); assert.equal(d.today.revenue, null);
    assert.deepEqual((await get(u, 'staff', '/bookings')).body.data.bookings, []);
    assert.deepEqual((await get(u, 'staff', '/dashboard/recent-bookings')).body.data.bookings, []);
    assert.deepEqual((await get(u, 'staff', '/grounds')).body.data.venues, []);
    assert.deepEqual((await get(u, 'staff', '/grounds/pricing-requests/mine')).body.data.requests, []);
  }
});

test('staff booking lists are limited to assigned venues and hide the money split without view_financials', async () => {
  const fullList = await get(F.full, 'staff', '/bookings');
  assert.deepEqual(refs(fullList), ['BK-A', 'BK-B']);
  const byRef = Object.fromEntries(fullList.body.data.bookings.map((x) => [x.bookingRef, x]));
  for (const f of FIN) assert.ok(f in byRef['BK-A'], `${f} must stay visible on the venue with view_financials`);
  for (const f of FIN) assert.ok(!(f in byRef['BK-B']), `${f} must be hidden on a venue without view_financials`);
  assert.ok('totalAmount' in byRef['BK-B'], 'the price the player paid is operational and stays visible');

  const plain = await get(F.plain, 'staff', '/bookings');
  assert.deepEqual(refs(plain), ['BK-A']);
  for (const f of FIN) assert.ok(!(f in plain.body.data.bookings[0]), `${f} leaked to staff without view_financials`);

  const recent = await get(F.plain, 'staff', '/dashboard/recent-bookings');
  assert.deepEqual(recent.body.data.bookings.map((x) => x.bookingRef), ['BK-A']);
  for (const f of FIN) assert.ok(!(f in recent.body.data.bookings[0]));
});

test('staff receipt hides the money split without view_financials, and another venue\'s booking is refused', async () => {
  const idA = (await col('bookings').findOne({ bookingRef: 'BK-A' }))._id;
  const idB = (await col('bookings').findOne({ bookingRef: 'BK-B' }))._id;
  const own = await get(F.plain, 'staff', `/bookings/${idA}/receipt`);
  assert.equal(own.status, 200);
  for (const f of FIN) assert.ok(!(f in own.body.data.booking), `${f} leaked in the receipt`);
  assert.equal((await get(F.plain, 'staff', `/bookings/${idB}/receipt`)).status, 403);
  const full = await get(F.full, 'staff', `/bookings/${idA}/receipt`);
  for (const f of FIN) assert.ok(f in full.body.data.booking);
});

test('staff venue list and pricing requests are limited to the assigned venues', async () => {
  assert.deepEqual((await get(F.full, 'staff', '/grounds')).body.data.venues.map((v) => v.name).sort(), ['Venue-A', 'Venue-B']);
  assert.deepEqual((await get(F.plain, 'staff', '/grounds')).body.data.venues.map((v) => v.name), ['Venue-A']);
  const reqs = await get(F.full, 'staff', '/grounds/pricing-requests/mine');
  assert.deepEqual(reqs.body.data.requests.map((r) => String(r.venueId)).sort(), [String(F.vA), String(F.vB)].sort());
});

test('GET /owner/staff/me lists only the caller\'s own active assignments with their permissions', async () => {
  const full = (await get(F.full, 'staff', '/staff/me')).body.data.assignments;
  assert.deepEqual(full.map((a) => a.venueName).sort(), ['Venue-A', 'Venue-B']);
  assert.deepEqual(full.find((a) => a.venueName === 'Venue-A').permissions.sort(), ['manage_profile', 'view_financials']);
  assert.deepEqual(full.find((a) => a.venueName === 'Venue-B').permissions, ['manage_profile']);
  assert.deepEqual((await get(F.plain, 'staff', '/staff/me')).body.data.assignments.map((a) => a.venueName), ['Venue-A']);
  for (const u of [F.nobody, F.invited]) assert.deepEqual((await get(u, 'staff', '/staff/me')).body.data.assignments, [], 'no active assignment -> nothing');
  assert.deepEqual((await get(F.owner, 'owner', '/staff/me')).body.data.assignments, [], 'an owner is not assigned to anything');
});

test('areas that are not part of the staff role stay closed', async () => {
  for (const path of ['/payouts/balance', '/payouts/methods', '/security/sessions', '/staff', '/staff/permissions', '/onboarding/status']) {
    const res = await get(F.full, 'staff', path);
    assert.ok([401, 403, 404].includes(res.status), `${path} -> ${res.status}`);
    assert.notEqual(res.status, 200, `${path} must not answer 200 for staff`);
  }
});
