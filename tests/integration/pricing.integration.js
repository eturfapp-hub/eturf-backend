// ET-041 / ET-019 (D-09 deferred, D-18 owner-controlled): a price change reaches pitch defaults and slots still for sale,
// never booked or past ones, and every owner price edit is audited. Real app + real local MongoDB.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('pricing integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
const { addDaysToDateStr, dhakaDateStr } = require('../../src/utils/dhakaTime');
const { generateSlotsBulk } = require('../../src/services/slot.service');
const { repriceFutureSlots } = require('../../src/services/pricing.service');

const dbName = `eturf_pricing_${Date.now()}`;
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

const today = dhakaDateStr();
const tomorrow = addDaysToDateStr(today, 1);
const yesterday = addDaysToDateStr(today, -1);
let owner, admin, other;

// Each test gets its own venue so they cannot interfere: two pitches, slots in every state.
async function mkVenue(day = 1000, night = 1500) {
  const venueId = oid(); const p1 = oid(); const p2 = oid();
  await col('venues').insertOne({ _id: venueId, ownerId: owner._id, name: 'V', address: 'x', status: 'active', isApproved: true, dayRate: day, nightRate: night, pitchCount: 2 });
  const pitch = (_id, name) => ({ _id, venueId, name, sport: 'football', size: '5v5', defaultDayRate: day, defaultNightRate: night, isActive: true });
  await col('pitches').insertMany([pitch(p1, 'P1'), pitch(p2, 'P2')]);
  const slot = (pitchId, date, startTime, status, isNightRate, price) => ({ _id: oid(), pitchId, venueId, date, startTime, endTime: '23:00', durationMinutes: 60, price, isNightRate, status });
  const S = {
    futureDay: slot(p1, tomorrow, '10:00', 'available', false, day),
    futureNight: slot(p1, tomorrow, '20:00', 'available', true, night),
    futureDayP2: slot(p2, tomorrow, '11:00', 'available', false, day),
    booked: slot(p1, tomorrow, '12:00', 'booked', false, day),
    reserved: slot(p1, tomorrow, '13:00', 'reserved', false, day),
    blocked: slot(p1, tomorrow, '14:00', 'blocked', false, day),
    past: slot(p1, yesterday, '10:00', 'available', false, day),
  };
  await col('slots').insertMany(Object.values(S));
  return { venueId, p1, p2, S };
}
const price = async (s) => (await col('slots').findOne({ _id: s._id })).price;

test.before(async () => { owner = await mkUser('owner'); admin = await mkUser('admin'); other = await mkUser('owner'); });

test('owner pricing request reprices future available slots only, updates pitch defaults, and is audited', async () => {
  const { venueId, p1, S } = await mkVenue();
  const res = await request(app).post(`/api/v1/owner/grounds/${venueId}/pricing-requests`).set(auth(await tokenFor(owner, 'owner')))
    .send({ requestedDayRate: 1200, requestedNightRate: 1800, reason: 'busy season' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.slotsRepriced, 3, 'two day slots and one night slot');

  assert.equal(await price(S.futureDay), 1200);
  assert.equal(await price(S.futureDayP2), 1200);
  assert.equal(await price(S.futureNight), 1800, 'night slots use the night rate');
  for (const k of ['booked', 'reserved', 'blocked', 'past']) assert.equal(await price(S[k]), 1000, `${k} must keep its price`);

  const venue = await col('venues').findOne({ _id: venueId });
  assert.deepEqual([venue.dayRate, venue.nightRate], [1200, 1800]);
  const pitch = await col('pitches').findOne({ _id: p1 });
  assert.deepEqual([pitch.defaultDayRate, pitch.defaultNightRate], [1200, 1800]);

  const log = await col('auditlogs').findOne({ action: 'PRICE_CHANGE venue (owner request)', targetResource: `venue:${venueId}` });
  assert.ok(log, 'an audit entry exists');
  assert.equal(String(log.actor._id), String(owner._id));
  assert.deepEqual(log.metadata.from, { dayRate: 1000, nightRate: 1500 });
  assert.deepEqual(log.metadata.to, { dayRate: 1200, nightRate: 1800 });
  assert.equal(log.metadata.slotsRepriced, 3);
});

test('another owner cannot change this venue\'s prices and nothing is repriced', async () => {
  const { venueId, S } = await mkVenue();
  const res = await request(app).post(`/api/v1/owner/grounds/${venueId}/pricing-requests`).set(auth(await tokenFor(other, 'owner')))
    .send({ requestedDayRate: 1, requestedNightRate: 1 });
  assert.equal(res.status, 404);
  assert.equal(await price(S.futureDay), 1000);
  assert.equal((await col('venues').findOne({ _id: venueId })).dayRate, 1000);
});

test('editing the venue form with changed rates propagates; re-sending the same rates does not and writes no audit entry', async () => {
  const { venueId, S } = await mkVenue();
  const tok = await tokenFor(owner, 'owner');
  const before = await col('auditlogs').countDocuments({ action: 'PRICE_CHANGE venue (owner edit)' });

  const same = await request(app).put(`/api/v1/owner/grounds/${venueId}`).set(auth(tok)).send({ dayRate: 1000, nightRate: 1500 });
  assert.equal(same.status, 200, JSON.stringify(same.body));
  assert.equal(await col('auditlogs').countDocuments({ action: 'PRICE_CHANGE venue (owner edit)' }), before, 'unchanged rates are not a price change');

  const changed = await request(app).put(`/api/v1/owner/grounds/${venueId}`).set(auth(tok)).send({ dayRate: 900, nightRate: 1400 });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal(await price(S.futureDay), 900);
  assert.equal(await price(S.futureNight), 1400);
  assert.equal(await price(S.booked), 1000);
  assert.equal(await col('auditlogs').countDocuments({ action: 'PRICE_CHANGE venue (owner edit)' }), before + 1);
});

test('a pitch rate change reprices only that pitch\'s future available slots', async () => {
  const { venueId, p1, S } = await mkVenue();
  const res = await request(app).put(`/api/v1/owner/grounds/${venueId}/pitches/${p1}`).set(auth(await tokenFor(owner, 'owner')))
    .send({ defaultDayRate: 1100, defaultNightRate: 1700 });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(await price(S.futureDay), 1100);
  assert.equal(await price(S.futureNight), 1700);
  assert.equal(await price(S.futureDayP2), 1000, 'the other pitch keeps its own rate');
  assert.equal(await price(S.booked), 1000);
  assert.equal(await col('auditlogs').countDocuments({ action: 'PRICE_CHANGE pitch (owner edit)', targetResource: `pitch:${p1}` }), 1);
  // renaming a pitch without touching rates is not a price change
  const rename = await request(app).put(`/api/v1/owner/grounds/${venueId}/pitches/${p1}`).set(auth(await tokenFor(owner, 'owner'))).send({ name: 'Renamed' });
  assert.equal(rename.status, 200);
  assert.equal(await col('auditlogs').countDocuments({ action: 'PRICE_CHANGE pitch (owner edit)', targetResource: `pitch:${p1}` }), 1);
});

test('an admin-approved pending request propagates too', async () => {
  const { venueId, S } = await mkVenue();
  const reqId = oid();
  await col('pricingchangerequests').insertOne({ _id: reqId, venueId, ownerId: owner._id, requestedBy: owner._id, currentDayRate: 1000, currentNightRate: 1500, requestedDayRate: 800, requestedNightRate: 1300, reason: 'x', status: 'pending', createdAt: new Date() });
  const res = await request(app).put(`/api/v1/admin/pricing-requests/${reqId}/approve`).set(auth(await adminToken())).send({});
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(await price(S.futureDay), 800);
  assert.equal(await price(S.futureNight), 1300);
  assert.equal(await price(S.booked), 1000);
});
async function adminToken() {
  return (await issueSession({ _id: admin._id, role: 'admin', email: admin.email }, { refreshable: false, amr: ['otp', 'totp'] })).token;
}

test('slots generated after a change use the new rates, and slots that already started today are left alone', async () => {
  const { venueId, p1 } = await mkVenue();
  const tok = await tokenFor(owner, 'owner');
  await request(app).post(`/api/v1/owner/grounds/${venueId}/pricing-requests`).set(auth(tok)).send({ requestedDayRate: 1300, requestedNightRate: 2000 });
  const d = addDaysToDateStr(today, 5);
  await generateSlotsBulk({ pitchId: String(p1), venueId: String(venueId), startDate: d, endDate: d, openHour: 10, closeHour: 12, slotDurationMinutes: 60 });
  const day = await col('slots').findOne({ pitchId: p1, date: d, startTime: '10:00' });
  assert.equal(day.price, 1300);

  // a slot earlier today (already started) is not repriced; a slot later today is
  const fixed = new Date(Date.UTC(2031, 0, 15, 8, 0, 0)); // 14:00 in Dhaka
  const date = '2031-01-15';
  const mk = (startTime) => ({ _id: oid(), pitchId: p1, venueId, date, startTime, endTime: '23:00', durationMinutes: 60, price: 1000, isNightRate: false, status: 'available' });
  const early = mk('09:00'); const late = mk('16:00');
  await col('slots').insertMany([early, late]);
  await repriceFutureSlots({ venueId, dayRate: 5000, nightRate: 6000, now: fixed });
  assert.equal((await col('slots').findOne({ _id: early._id })).price, 1000);
  assert.equal((await col('slots').findOne({ _id: late._id })).price, 5000);
});

// ---- decisions recorded with this task: coupons are owner-only; walk-in prices are free but audited ----
test('coupons are owner-only: staff (even holding the reserved manage_promotions token) and players get 403, the owner still can', async () => {
  const { venueId } = await mkVenue();
  const staff = await mkUser('staff'); const player = await mkUser('player');
  await col('staffassignments').insertOne({ _id: oid(), staffId: staff._id, venueId, invitedBy: owner._id, status: 'active', permissions: ['manage_profile', 'manage_promotions'] });
  const body = { scope: 'venue', venueId: String(venueId), code: `T${Date.now().toString().slice(-6)}`, title: 'Ten off', discount: 10, type: 'percentage' };
  for (const [who, role] of [[staff, 'staff'], [player, 'player']]) {
    const t = await tokenFor(who, role);
    assert.equal((await request(app).get(`/api/v1/owner/coupons?venueId=${venueId}`).set(auth(t))).status, 403, `${role} list`);
    assert.equal((await request(app).post('/api/v1/owner/coupons').set(auth(t)).send(body)).status, 403, `${role} create`);
  }
  assert.equal(await col('promotions').countDocuments({ code: body.code }), 0, 'nothing was created');
  const t = await tokenFor(owner, 'owner');
  const created = await request(app).post('/api/v1/owner/coupons').set(auth(t)).send(body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal((await request(app).get(`/api/v1/owner/coupons?venueId=${venueId}`).set(auth(t))).status, 200);
});

test('a walk-in booking may use any price, and the price is recorded in the audit log', async () => {
  const { venueId, p1, S } = await mkVenue();
  const res = await request(app).post('/api/v1/owner/bookings/manual').set(auth(await tokenFor(owner, 'owner')))
    .send({ pitchId: String(p1), venueId: String(venueId), category: 'walk-in', teamName: 'Regulars', date: tomorrow, startTime: '10:00', endTime: '11:00', rate: 250 });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const log = await col('auditlogs').findOne({ action: 'POST /api/v1/owner/bookings/manual', 'metadata.statusCode': 201, 'metadata.body.rate': 250, 'metadata.body.venueId': String(venueId) });
  assert.ok(log, 'the walk-in booking and its price are in the audit log');
  assert.equal(String(log.actor._id), String(owner._id));
  assert.equal((await col('slots').findOne({ _id: S.futureDay._id })).status, 'booked');
});
