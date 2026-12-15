// ET-044: query-count regression tests. Each hot endpoint must issue the SAME number of database commands
// whether the page holds 3 rows or 30 (no N+1), and the aggregations must still be correct.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('perf integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
const { refreshVenueRevenueTotals } = require('../../src/jobs/weekly-stats.job');

const dbName = `eturf_perf_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
const auth = (t) => ({ Authorization: `Bearer ${t}` });

const DATA_COMMANDS = new Set(['find', 'aggregate', 'count', 'distinct', 'update', 'insert', 'delete', 'findAndModify']);
let collecting = null;
test.before(async () => {
  await mongoose.connect(uri, { dbName, monitorCommands: true });
  mongoose.connection.getClient().on('commandStarted', (e) => {
    if (collecting && DATA_COMMANDS.has(e.commandName) && e.databaseName === dbName) collecting.push(`${e.commandName}:${e.command[e.commandName]}`);
  });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

/** Runs fn and returns the database commands it caused. */
async function measure(fn) { collecting = []; try { await fn(); return collecting; } finally { collecting = null; } }

async function mkUser(role, extra = {}) {
  const _id = oid();
  await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id), ...extra });
  return { _id, token: (await issueSession({ _id, role, email: `${_id}@x.test` })).token };
}
const future = (d) => `2099-01-${String(d).padStart(2, '0')}`;

async function seedVenues(n, owner) {
  const ids = [];
  for (let i = 0; i < n; i++) {
    const venueId = oid(); ids.push(venueId);
    await col('venues').insertOne({ _id: venueId, ownerId: owner._id, name: `Venue ${i}`, address: 'x', status: 'active', isApproved: true, coverImage: `cover-${i}`, location: { type: 'Point', coordinates: [90.4, 23.8] }, createdAt: new Date(Date.now() - i * 1000) });
  }
  return ids;
}

test('player bookings list: constant number of queries, covers still attached', async (t) => {
  const owner = await mkUser('owner');
  const counts = [];
  for (const n of [3, 30]) {
    const player = await mkUser('player');
    const venues = await seedVenues(n, owner);
    await col('bookings').insertMany(venues.map((v, i) => ({ bookingRef: String(oid()), playerId: player._id, venueId: v, pitchId: oid(), slotId: oid(), ownerId: owner._id, status: 'confirmed', totalAmount: 100, date: future(1 + (i % 28)), startTime: '10:00', endTime: '11:00', createdAt: new Date(Date.now() - i * 1000) })));
    await request(app).get('/api/v1/bookings').set(auth(player.token)); // warm up (lastSeen write)
    let body;
    const cmds = await measure(async () => { body = (await request(app).get('/api/v1/bookings?limit=50').set(auth(player.token))).body; });
    counts.push(cmds.length);
    assert.equal(body.data.bookings.length, n);
    assert.ok(body.data.bookings.every((b) => b.venueCoverImage && b.venueCoverImage.startsWith('cover-')), 'every booking keeps its venue cover');
  }
  t.diagnostic(`bookings list DB commands for 3 / 30 bookings: ${counts.join(' / ')} (before ET-044: 8 / 35)`);
  assert.equal(counts[0], counts[1], `query count grew with the page size: ${counts}`);
  assert.ok(counts[1] <= 6, `too many queries: ${counts[1]}`);
});

test('venue list: next free slot per venue comes from ONE query and is the earliest upcoming one', async (t) => {
  const owner = await mkUser('owner');
  const counts = [];
  for (const n of [3, 30]) {
    await col('venues').deleteMany({}); await col('slots').deleteMany({});
    const venues = await seedVenues(n, owner);
    const slots = [];
    venues.forEach((v, i) => {
      if (i % 5 === 4) return; // some venues have no slots at all
      const pitchId = oid();
      slots.push({ venueId: v, pitchId, date: future(20), startTime: '10:00', endTime: '11:00', price: 1, status: 'available' });
      slots.push({ venueId: v, pitchId, date: future(10), startTime: '18:00', endTime: '19:00', price: 1, status: 'available' }); // earliest
      slots.push({ venueId: v, pitchId, date: future(10), startTime: '20:00', endTime: '21:00', price: 1, status: 'available' });
      slots.push({ venueId: v, pitchId, date: future(2), startTime: '09:00', endTime: '10:00', price: 1, status: 'booked' }); // earlier but taken
      slots.push({ venueId: v, pitchId, date: '2000-01-01', startTime: '09:00', endTime: '10:00', price: 1, status: 'available' }); // in the past
    });
    await col('slots').insertMany(slots);
    let body;
    const cmds = await measure(async () => { body = (await request(app).get('/api/v1/venues?limit=50')).body; });
    counts.push(cmds.length);
    assert.equal(body.data.venues.length, n);
    for (const [i, v] of venues.entries()) {
      const got = body.data.venues.find((x) => String(x._id) === String(v));
      if (i % 5 === 4) assert.equal(got.nextAvailableSlot, null);
      else assert.deepEqual(got.nextAvailableSlot, { date: future(10), startTime: '18:00', endTime: '19:00' });
    }
  }
  t.diagnostic(`venue list DB commands for 3 / 30 venues: ${counts.join(' / ')} (before ET-044: 5 / 32)`);
  assert.equal(counts[0], counts[1], `query count grew with the number of venues: ${counts}`);
  assert.ok(counts[1] <= 4, `too many queries: ${counts[1]}`);
});

test('venue filters (pitch format, date) use distinct() and still filter correctly', async () => {
  const owner = await mkUser('owner');
  await col('venues').deleteMany({}); await col('slots').deleteMany({}); await col('pitches').deleteMany({});
  const [a, b, c] = await seedVenues(3, owner);
  await col('pitches').insertMany([{ venueId: a, type: '5-a-side', isActive: true }, { venueId: b, type: '7-a-side', isActive: true }, { venueId: c, type: '5-a-side', isActive: false }]);
  await col('slots').insertMany([{ venueId: a, pitchId: oid(), date: future(5), startTime: '10:00', endTime: '11:00', price: 1, status: 'available' }, { venueId: b, pitchId: oid(), date: future(6), startTime: '10:00', endTime: '11:00', price: 1, status: 'available' }]);
  const ids = async (q) => (await request(app).get(`/api/v1/venues?${q}`)).body.data.venues.map((v) => String(v._id)).sort();
  assert.deepEqual(await ids('format=5-a-side'), [String(a)]); // inactive pitch does not count
  assert.deepEqual(await ids('format=7-a-side'), [String(b)]);
  assert.deepEqual(await ids(`date=${future(5)}`), [String(a)]);
  assert.deepEqual(await ids(`date=${future(5)}&format=7-a-side`), []);
});

test('lastSeen is written at most once per 5 minutes, not on every request', async () => {
  const stale = await mkUser('player', { lastSeen: new Date(Date.now() - 60 * 60 * 1000) });
  const writes = async (fn) => (await measure(fn)).filter((c) => c === 'update:users').length;
  assert.equal(await writes(() => request(app).get('/api/v1/profile').set(auth(stale.token))), 1, 'a stale lastSeen is refreshed');
  assert.equal(await writes(async () => { for (let i = 0; i < 4; i++) await request(app).get('/api/v1/profile').set(auth(stale.token)); }), 0, 'fresh lastSeen: no more writes');
  const now = (await col('users').findOne({ _id: stale._id })).lastSeen;
  assert.ok(Date.now() - now.getTime() < 60_000);
  const brandNew = await mkUser('player'); // never seen
  assert.equal(await writes(() => request(app).get('/api/v1/profile').set(auth(brandNew.token))), 1);
});

test('owner balance sums payouts in the database (constant queries) and history is paginated', async () => {
  const owner = await mkUser('owner');
  const mk = (status, amt, i) => ({ ownerId: owner._id, status, netPayoutAmount: amt, payoutRef: `R${i}`, createdAt: new Date(Date.now() - i * 1000), payoutMethod: { type: 'bank', accountNumber: '123' } });
  const counts = [];
  for (const n of [10, 250]) {
    await col('payouts').deleteMany({});
    await col('payouts').insertMany(Array.from({ length: n }, (_, i) => mk(['disbursed', 'queued', 'unpaid'][i % 3], 100, i)));
    await request(app).get('/api/v1/owner/payouts/balance').set(auth(owner.token));
    let body;
    const cmds = await measure(async () => { body = (await request(app).get('/api/v1/owner/payouts/balance').set(auth(owner.token))).body; });
    counts.push(cmds.length);
    const settled = Math.ceil(n / 3) * 100;
    assert.equal(body.data.totalSettled, settled);
    assert.equal(body.data.totalProcessing, (n - settled / 100) * 100); // queued + requested
  }
  assert.equal(counts[0], counts[1], `balance query count grew with payout history: ${counts}`);

  const page = async (q) => (await request(app).get(`/api/v1/owner/payouts/history${q}`).set(auth(owner.token))).body.data;
  const first = await page('');
  assert.equal(first.history.length, 100); assert.equal(first.total, 250); assert.equal(first.page, 1);
  assert.equal((await page('?page=3&limit=100')).history.length, 50);
  assert.equal((await page('?limit=5')).history.length, 5);
  assert.equal((await page('?limit=100000')).history.length, 100, 'limit is capped');
  assert.equal(first.history[0].reference, 'R0', 'newest first');
});

test('weekly revenue job: one aggregation + one bulk write regardless of venue count; totals exclude maintenance', async () => {
  const owner = await mkUser('owner');
  await col('venues').deleteMany({}); await col('bookings').deleteMany({});
  const venues = await seedVenues(40, owner);
  const bookings = [];
  venues.forEach((v, i) => {
    const active = i < 30; // 10 venues had no recent bookings: untouched
    bookings.push({ bookingRef: String(oid()), venueId: v, status: 'completed', ownerPayout: 100, category: 'standard', createdAt: new Date(Date.now() - (active ? 2 : 30) * 86400000) });
    if (active) {
      bookings.push({ bookingRef: String(oid()), venueId: v, status: 'completed', ownerPayout: 50, category: 'standard', createdAt: new Date(Date.now() - 60 * 86400000) }); // old but counts toward the total
      bookings.push({ bookingRef: String(oid()), venueId: v, status: 'completed', ownerPayout: 999, category: 'maintenance', createdAt: new Date() }); // excluded
      bookings.push({ bookingRef: String(oid()), venueId: v, status: 'cancelled', ownerPayout: 999, category: 'standard', createdAt: new Date() }); // excluded
    }
  });
  await col('bookings').insertMany(bookings);
  await col('venues').updateMany({}, { $set: { totalRevenue: -1 } });
  let updated;
  const cmds = await measure(async () => { updated = await refreshVenueRevenueTotals(); });
  assert.equal(updated, 30);
  assert.ok(cmds.length <= 4, `expected a handful of commands, got ${cmds.length}: ${cmds}`);
  for (const [i, v] of venues.entries()) assert.equal((await col('venues').findOne({ _id: v })).totalRevenue, i < 30 ? 150 : -1, `venue ${i}`);
  assert.equal(await refreshVenueRevenueTotals(new Date(Date.now() + 365 * 86400000)), 0, 'nothing recent: no writes');
});
