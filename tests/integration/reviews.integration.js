// Review photos (owner decision 2026-12-16). Cloudinary is STUBBED: nothing is ever uploaded to the real account.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('reviews integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri;
process.env.CLOUDINARY_CLOUD_NAME = 'test';
process.env.CLOUDINARY_API_KEY = 'test';
process.env.CLOUDINARY_API_SECRET = 'test';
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
const { cloudinary } = require('../../src/config/cloudinary');
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');

const uploads = []; const destroyed = [];
let n = 0;
cloudinary.uploader.upload = async (localPath, opts) => {
  const id = `${opts.folder}/rev${++n}`;
  uploads.push({ localPath, id });
  return { secure_url: `https://res.cloudinary.com/test/image/upload/v1/${id}.png`, public_id: id };
};
cloudinary.uploader.destroy = async (id) => { destroyed.push(id); return { result: 'ok' }; };

// (Temp-file cleanup is asserted in uploads.integration.js; this folder is shared by test files running in parallel.)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const HTML = Buffer.from('<html><script>alert(document.cookie)</script></html>');
const settle = () => new Promise((r) => setTimeout(r, 120));

const dbName = `eturf_reviews_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
test.beforeEach(() => { uploads.length = 0; destroyed.length = 0; });

let k = 0;
async function mkPlayer(extra = {}) {
  const _id = oid(); k += 1;
  await col('users').insertOne({ _id, name: `Rina Khan ${k}`, role: 'player', status: 'active', email: `r${k}-${_id}@x.test`, phone: `0172${String(k).padStart(7, '0')}`, referralCode: String(_id), ...extra });
  return { _id, h: { Authorization: `Bearer ${(await issueSession({ _id, role: 'player', email: `r${k}@x.test` })).token}` } };
}
async function mkVenue() { const _id = oid(); await col('venues').insertOne({ _id, ownerId: oid(), name: 'V', address: 'x', status: 'active', isApproved: true }); return _id; }
async function mkBooking(player, venueId, extra = {}) {
  const _id = oid();
  await col('bookings').insertOne({ _id, bookingRef: `BK-${_id}`, playerId: player._id, venueId, pitchId: oid(), slotId: oid(), date: '2026-12-01', startTime: '18:00', endTime: '19:00', pitchName: 'P1', venueName: 'V', venueAddress: 'x', totalAmount: 1000, platformFee: 100, ownerPayout: 900, status: 'completed', hasReview: false, ...extra });
  return _id;
}
const RATINGS = { authenticityRating: 5, visibilityRating: 4, hygieneRating: 5, facilityRating: 4, serviceRating: 5 };
const png = (name = 'a.png', type = 'image/png') => ({ buf: PNG, name, type });
function multipart(player, bookingId, fields = {}, files = []) {
  const r = request(app).post('/api/v1/reviews').set(player.h);
  for (const [key, v] of Object.entries({ bookingId: String(bookingId), ...RATINGS, comment: 'Great pitch', ...fields })) r.field(key, String(v));
  for (const f of files) r.attach('photos', f.buf, { filename: f.name, contentType: f.type });
  return r;
}

test('a review with photos: stored with the photos, the real name, and the venue averages', async () => {
  const player = await mkPlayer({ avatar: { publicId: 'p', url: 'https://img.test/rina.jpg' } });
  const venueId = await mkVenue(); const bookingId = await mkBooking(player, venueId);
  const res = await multipart(player, bookingId, {}, [png('1.png'), png('2.png')]);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const review = await col('reviews').findOne({ bookingId });
  assert.equal(review.highlightPhotos.length, 2);
  assert.ok(review.highlightPhotos.every((u) => u.startsWith('https://res.cloudinary.com/test/')));
  assert.match(review.playerName, /^Rina Khan \d+$/, 'the player name, not the placeholder "Player"');
  assert.equal(review.playerPhoto, 'https://img.test/rina.jpg');
  assert.deepEqual([review.authenticityRating, review.visibilityRating], [5, 4], 'form text became numbers');
  assert.equal(review.overallRating, 4.6);
  assert.equal((await col('bookings').findOne({ _id: bookingId })).hasReview, true);
  const venue = await col('venues').findOne({ _id: venueId });
  assert.equal(venue.totalReviews, 1); assert.equal(venue.avgRating, 4.6); assert.equal(venue.avgVisibilityRating, 4);
  await settle();
  assert.equal(destroyed.length, 0, 'a successful review keeps its photos');
});

test('a review without photos (JSON) still works, and averages over several reviews round to 2 decimals', async () => {
  const venueId = await mkVenue();
  const [p1, p2] = [await mkPlayer(), await mkPlayer()];
  const b1 = await mkBooking(p1, venueId); const b2 = await mkBooking(p2, venueId);
  const r1 = await request(app).post('/api/v1/reviews').set(p1.h).send({ bookingId: String(b1), ...RATINGS, comment: '' });
  assert.equal(r1.status, 201, JSON.stringify(r1.body));
  assert.deepEqual((await col('reviews').findOne({ bookingId: b1 })).highlightPhotos, []);
  const r2 = await request(app).post('/api/v1/reviews').set(p2.h).send({ bookingId: String(b2), authenticityRating: 3, visibilityRating: 3, hygieneRating: 3, facilityRating: 3, serviceRating: 4 });
  assert.equal(r2.status, 201, JSON.stringify(r2.body));
  const venue = await col('venues').findOne({ _id: venueId });
  assert.equal(venue.totalReviews, 2);
  assert.equal(venue.avgRating, 3.9); // (4.6 + 3.2) / 2
});

test('a second review of the same booking is refused and its photos are deleted', async () => {
  const player = await mkPlayer(); const venueId = await mkVenue(); const bookingId = await mkBooking(player, venueId);
  assert.equal((await multipart(player, bookingId, {}, [png()])).status, 201);
  uploads.length = 0; destroyed.length = 0;
  const again = await multipart(player, bookingId, {}, [png(), png()]);
  assert.equal(again.status, 409); assert.equal(again.body.code, 'ALREADY_REVIEWED');
  await settle();
  assert.equal(uploads.length, 2);
  assert.deepEqual(destroyed.sort(), uploads.map((u) => u.id).sort(), 'every photo of the refused review was removed');
  assert.equal(await col('reviews').countDocuments({ bookingId }), 1);
});

test('parallel submissions for one booking: exactly one review, one venue count, the others cleaned up', async () => {
  const player = await mkPlayer(); const venueId = await mkVenue(); const bookingId = await mkBooking(player, venueId);
  const res = await Promise.all([1, 2, 3, 4].map(() => multipart(player, bookingId, {}, [png()])));
  assert.equal(res.filter((r) => r.status === 201).length, 1, res.map((r) => r.status).join());
  assert.ok(res.every((r) => r.status === 201 || r.status === 409), res.map((r) => r.status).join());
  assert.equal(await col('reviews').countDocuments({ bookingId }), 1);
  assert.equal((await col('venues').findOne({ _id: venueId })).totalReviews, 1, 'counted once');
  await settle();
  assert.equal(destroyed.length, 3, 'the photos of the three refused submissions were removed');
});

test('more than 3 photos, or a file that is not an image, is refused before anything is stored', async () => {
  const player = await mkPlayer(); const venueId = await mkVenue(); const bookingId = await mkBooking(player, venueId);
  const four = await multipart(player, bookingId, {}, [png('1.png'), png('2.png'), png('3.png'), png('4.png')]);
  assert.equal(four.status, 400, JSON.stringify(four.body));
  const html = await multipart(player, bookingId, {}, [{ buf: HTML, name: 'x.png', type: 'image/png' }]);
  assert.equal(html.status, 400); assert.equal(html.body.code, 'INVALID_IMAGE');
  assert.equal(uploads.length, 0, 'nothing reached Cloudinary');
  assert.equal(await col('reviews').countDocuments({ bookingId }), 0);
  assert.equal((await col('bookings').findOne({ _id: bookingId })).hasReview, false);
});

test('bad ratings or an over-long comment are refused and the photos that were already uploaded are deleted', async () => {
  const player = await mkPlayer(); const venueId = await mkVenue(); const bookingId = await mkBooking(player, venueId);
  for (const bad of [{ hygieneRating: 0 }, { hygieneRating: 6 }, { hygieneRating: 4.5 }, { hygieneRating: 'abc' }, { hygieneRating: '' }, { comment: 'x'.repeat(1001) }]) {
    uploads.length = 0; destroyed.length = 0;
    const res = await multipart(player, bookingId, bad, [png()]);
    assert.equal(res.status, 400, `${JSON.stringify(bad).slice(0, 40)} -> ${res.status} ${JSON.stringify(res.body)}`);
    await settle();
    assert.deepEqual(destroyed, uploads.map((u) => u.id), 'the photo uploaded for the refused review was removed');
  }
  const missing = await request(app).post('/api/v1/reviews').set(player.h).send({ bookingId: String(bookingId), authenticityRating: 5 });
  assert.equal(missing.status, 400);
  assert.equal(await col('reviews').countDocuments({ bookingId }), 0);
  const ok = await multipart(player, bookingId, { comment: 'x'.repeat(1000) }, []);
  assert.equal(ok.status, 201, 'exactly 1000 characters is fine');
});

test('only your own completed booking can be reviewed', async () => {
  const [owner, other] = [await mkPlayer(), await mkPlayer()]; const venueId = await mkVenue();
  const mine = await mkBooking(owner, venueId);
  const open = await mkBooking(owner, venueId, { status: 'confirmed' });
  const theirs = await multipart(other, mine, {}, [png()]);
  assert.equal(theirs.status, 404, 'someone else cannot review it');
  const notDone = await multipart(owner, open, {}, [png()]);
  assert.equal(notDone.status, 409); assert.equal(notDone.body.code, 'NOT_COMPLETED');
  const junk = await multipart(owner, 'not-an-id', {}, []);
  assert.ok(junk.status === 400 || junk.status === 404, `bad id -> ${junk.status}`);
  assert.equal((await request(app).post('/api/v1/reviews').send({})).status, 401);
  await settle();
  assert.equal(await col('reviews').countDocuments({ venueId }), 0);
  assert.equal(destroyed.length, uploads.length, 'every upload of a refused review was removed');
});

test('the venue review list carries the photos and the real player name', async () => {
  const player = await mkPlayer(); const venueId = await mkVenue(); const bookingId = await mkBooking(player, venueId);
  await multipart(player, bookingId, { comment: 'Lovely turf' }, [png()]);
  const list = await request(app).get(`/api/v1/venues/${venueId}/reviews`);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const [r] = list.body.data.reviews;
  assert.equal(r.highlightPhotos.length, 1);
  assert.match(r.playerName, /^Rina Khan/);
  assert.equal(r.comment, 'Lovely turf');
  assert.ok(!JSON.stringify(list.body).includes('@x.test'), 'no email in the public list');
});
