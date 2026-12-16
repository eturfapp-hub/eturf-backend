// Review photo moderation (owner decision 2026-12-16). Cloudinary is STUBBED: nothing is uploaded or deleted in the real account.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('review reports integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
  const id = `${opts.folder}/rep${++n}`;
  uploads.push({ localPath, id });
  return { secure_url: `https://res.cloudinary.com/test/image/upload/v1/${id}.png`, public_id: id };
};
cloudinary.uploader.destroy = async (id) => { destroyed.push(id); return { result: 'ok' }; };

// (Temp-file cleanup is asserted in uploads.integration.js; this folder is shared by test files running in parallel.)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const HTML = Buffer.from('<html><script>alert(document.cookie)</script></html>');
const settle = () => new Promise((r) => setTimeout(r, 120));

const dbName = `eturf_revreports_${Date.now()}`;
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

let a = 0;
async function mkAdmin() {
  const _id = oid(); a += 1;
  await col('users').insertOne({ _id, name: `Admin ${a}`, role: 'admin', status: 'active', email: `adm${a}-${_id}@x.test`, phone: `0183${String(a).padStart(7, '0')}`, createdAt: new Date(), updatedAt: new Date() });
  const token = (await issueSession({ _id, role: 'admin', email: `adm${a}@x.test` }, { refreshable: false, amr: ['otp', 'totp'] })).token;
  return { _id, h: { Authorization: `Bearer ${token}` } };
}
const imgUrl = (id) => `https://res.cloudinary.com/test/image/upload/v1/eturf/reviews/${id}.png`;
async function mkReview(author, venueId, photos = [imgUrl('p1'), imgUrl('p2')]) {
  const _id = oid();
  await col('reviews').insertOne({ _id, playerId: author._id, venueId, bookingId: oid(), playerName: 'Rina', comment: 'ok', highlightPhotos: photos, createdAt: new Date(), updatedAt: new Date() });
  return { _id, photos };
}
const report = (user, reviewId, body) => request(app).post(`/api/v1/reviews/${reviewId}/photos/report`).set(user.h).send(body);

test('a report is stored once per person per photo, and bad reports are refused', async () => {
  const author = await mkPlayer(); const reporter = await mkPlayer(); const venueId = await mkVenue();
  const rev = await mkReview(author, venueId);
  const ok = await report(reporter, rev._id, { photoUrl: rev.photos[0], reason: 'inappropriate', note: ' rude ' });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const row = await col('reviewreports').findOne({ reviewId: rev._id });
  assert.equal(row.status, 'open'); assert.equal(row.note, 'rude'); assert.equal(String(row.reporterId), String(reporter._id));
  assert.equal(String(row.venueId), String(venueId));

  const again = await report(reporter, rev._id, { photoUrl: rev.photos[0], reason: 'spam' });
  assert.equal(again.status, 409); assert.equal(again.body.code, 'ALREADY_REPORTED');
  assert.equal(await col('reviewreports').countDocuments({ reviewId: rev._id }), 1, 'no duplicate row');
  assert.equal((await report(reporter, rev._id, { photoUrl: rev.photos[1], reason: 'spam' })).status, 201, 'a different photo is a different report');

  assert.equal((await report(author, rev._id, { photoUrl: rev.photos[0], reason: 'spam' })).status, 400, 'own review');
  assert.equal((await report(reporter, rev._id, { photoUrl: 'https://evil.test/x.png', reason: 'spam' })).status, 400, 'photo not on the review');
  assert.equal((await report(reporter, rev._id, { photoUrl: rev.photos[0], reason: 'bogus' })).status, 400, 'unknown reason');
  assert.equal((await report(reporter, rev._id, { photoUrl: rev.photos[0], reason: 'spam', note: 'x'.repeat(301) })).status, 400, 'note too long');
  assert.equal((await report(reporter, 'not-an-id', { photoUrl: 'u', reason: 'spam' })).status, 404);
  assert.equal((await report(reporter, oid(), { photoUrl: 'u', reason: 'spam' })).status, 404);
  assert.equal((await request(app).post(`/api/v1/reviews/${rev._id}/photos/report`).send({ photoUrl: rev.photos[0], reason: 'spam' })).status, 401, 'signed-out');
});

test('only an admin can see or resolve reports', async () => {
  const author = await mkPlayer(); const reporter = await mkPlayer(); const venueId = await mkVenue();
  const rev = await mkReview(author, venueId);
  await report(reporter, rev._id, { photoUrl: rev.photos[0], reason: 'spam' });
  const id = String((await col('reviewreports').findOne({ reviewId: rev._id }))._id);
  for (const u of [reporter, author]) {
    assert.equal((await request(app).get('/api/v1/admin/review-reports').set(u.h)).status, 403);
    assert.equal((await request(app).put(`/api/v1/admin/review-reports/${id}/resolve`).set(u.h).send({ action: 'remove_photo' })).status, 403);
  }
  assert.equal((await request(app).get('/api/v1/admin/review-reports')).status, 401);
  assert.equal((await col('reviews').findOne({ _id: rev._id })).highlightPhotos.length, 2, 'nothing was removed');
});

test('the queue lists open reports oldest first, filters by status and pages', async () => {
  const admin = await mkAdmin(); const author = await mkPlayer(); const venueId = await mkVenue();
  const rev = await mkReview(author, venueId, [imgUrl('q1'), imgUrl('q2'), imgUrl('q3')]);
  for (const p of rev.photos) { const r = await mkPlayer(); assert.equal((await report(r, rev._id, { photoUrl: p, reason: 'other' })).status, 201); await settle(); }
  const res = await request(app).get('/api/v1/admin/review-reports?limit=2').set(admin.h);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const d = res.body.data;
  assert.equal(d.total >= 3, true); assert.equal(d.reports.length, 2); assert.equal(d.limit, 2);
  assert.ok(new Date(d.reports[0].createdAt) <= new Date(d.reports[1].createdAt), 'oldest first');
  assert.equal(d.reports[0].reviewId.comment, 'ok', 'review context is included');
  const none = await request(app).get('/api/v1/admin/review-reports?status=dismissed').set(admin.h);
  assert.equal(none.body.data.reports.filter((x) => x.status !== 'dismissed').length, 0);
  assert.equal((await request(app).get('/api/v1/admin/review-reports?status=junk&limit=9999').set(admin.h)).body.data.limit, 100, 'limit is clamped and a bad status means open');
});

test('remove_photo takes the photo off, deletes the image, closes every report on it and tells the author', async () => {
  const admin = await mkAdmin(); const author = await mkPlayer(); const r1 = await mkPlayer(); const r2 = await mkPlayer(); const venueId = await mkVenue();
  const rev = await mkReview(author, venueId, [imgUrl('bad'), imgUrl('good')]);
  await report(r1, rev._id, { photoUrl: rev.photos[0], reason: 'inappropriate' });
  await report(r2, rev._id, { photoUrl: rev.photos[0], reason: 'spam' });
  await report(r2, rev._id, { photoUrl: rev.photos[1], reason: 'other' });
  const first = await col('reviewreports').findOne({ reviewId: rev._id, photoUrl: rev.photos[0] });

  const res = await request(app).put(`/api/v1/admin/review-reports/${first._id}/resolve`).set(admin.h).send({ action: 'remove_photo' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual((await col('reviews').findOne({ _id: rev._id })).highlightPhotos, [rev.photos[1]], 'only the reported photo is gone');
  const rows = await col('reviewreports').find({ reviewId: rev._id }).toArray();
  assert.deepEqual(rows.filter((x) => x.photoUrl === rev.photos[0]).map((x) => x.status), ['actioned', 'actioned'], 'both reports on that photo are closed');
  assert.equal(rows.find((x) => x.photoUrl === rev.photos[1]).status, 'open', 'a report on the other photo stays open');
  assert.equal(String(rows.find((x) => x._id.equals(first._id)).handledBy), String(admin._id));
  await settle();
  assert.deepEqual(destroyed, ['eturf/reviews/bad'], 'the stored image was deleted');
  const note = await col('notifications').findOne({ userId: author._id });
  assert.ok(note && /removed/i.test(note.title), 'the author is told');

  const again = await request(app).put(`/api/v1/admin/review-reports/${first._id}/resolve`).set(admin.h).send({ action: 'remove_photo' });
  assert.equal(again.status, 409); assert.equal(again.body.code, 'ALREADY_HANDLED');
});

test('dismiss closes only that report and keeps the photo; bad input is refused', async () => {
  const admin = await mkAdmin(); const author = await mkPlayer(); const r1 = await mkPlayer(); const venueId = await mkVenue();
  const rev = await mkReview(author, venueId);
  await report(r1, rev._id, { photoUrl: rev.photos[0], reason: 'not_this_venue' });
  const row = await col('reviewreports').findOne({ reviewId: rev._id });
  assert.equal((await request(app).put(`/api/v1/admin/review-reports/${row._id}/resolve`).set(admin.h).send({ action: 'delete_review' })).status, 400, 'unknown action');
  assert.equal((await request(app).put(`/api/v1/admin/review-reports/not-an-id/resolve`).set(admin.h).send({ action: 'dismiss' })).status, 404);
  assert.equal((await request(app).put(`/api/v1/admin/review-reports/${oid()}/resolve`).set(admin.h).send({ action: 'dismiss' })).status, 404);
  const res = await request(app).put(`/api/v1/admin/review-reports/${row._id}/resolve`).set(admin.h).send({ action: 'dismiss' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal((await col('reviews').findOne({ _id: rev._id })).highlightPhotos.length, 2, 'the photo stays up');
  assert.equal((await col('reviewreports').findOne({ _id: row._id })).status, 'dismissed');
  await settle(); assert.equal(destroyed.length, 0, 'nothing deleted from storage');
});

test('removing a photo that is already gone from the review still closes the report without error', async () => {
  const admin = await mkAdmin(); const author = await mkPlayer(); const r1 = await mkPlayer(); const venueId = await mkVenue();
  const rev = await mkReview(author, venueId);
  await report(r1, rev._id, { photoUrl: rev.photos[0], reason: 'spam' });
  await col('reviews').updateOne({ _id: rev._id }, { $set: { highlightPhotos: [] } });
  const row = await col('reviewreports').findOne({ reviewId: rev._id });
  const res = await request(app).put(`/api/v1/admin/review-reports/${row._id}/resolve`).set(admin.h).send({ action: 'remove_photo' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.photoWasStillOnReview, false);
  assert.equal((await col('reviewreports').findOne({ _id: row._id })).status, 'actioned');
});
