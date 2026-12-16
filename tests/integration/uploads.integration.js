// ET-039: upload hardening over HTTP. Cloudinary is STUBBED (no network, nothing is ever uploaded to the real account).
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('uploads integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
// A private temp folder: other integration files upload in parallel and share the system one, which made the
// "no temp files left behind" checks below flaky.
const privateTmp = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'eturf-uploads-test-'));
process.env.TEMP = privateTmp; process.env.TMP = privateTmp; process.env.TMPDIR = privateTmp;

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const request = require('supertest');
const { cloudinary } = require('../../src/config/cloudinary');
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');

// ---- Cloudinary stub ----
const uploads = []; const destroyed = [];
let n = 0;
cloudinary.uploader.upload = async (localPath, opts) => {
  assert.ok(fs.existsSync(localPath), 'the file must exist on disk while uploading');
  const id = `${opts.folder}/img${++n}`;
  uploads.push({ localPath, id });
  return { secure_url: `https://res.cloudinary.com/test/image/upload/v1/${id}.png`, public_id: id };
};
cloudinary.uploader.destroy = async (id) => { destroyed.push(id); return { result: 'ok' }; };
const urlOf = (id) => `https://res.cloudinary.com/test/image/upload/v1/${id}.png`;

const TEMP_DIR = path.join(os.tmpdir(), 'eturf-temp');
const tempFiles = () => (fs.existsSync(TEMP_DIR) ? fs.readdirSync(TEMP_DIR).sort() : []);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const HTML = Buffer.from('<html><script>alert(document.cookie)</script></html>');
const settle = () => new Promise((r) => setTimeout(r, 80));

const dbName = `eturf_up_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); fs.rmSync(privateTmp, { recursive: true, force: true }); });
test.beforeEach(() => { uploads.length = 0; destroyed.length = 0; });

async function ownerWithVenue(images = []) {
  const _id = oid(); const venueId = oid();
  await col('users').insertOne({ _id, name: 'o', role: 'owner', status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  await col('venues').insertOne({ _id: venueId, ownerId: _id, name: 'V', address: 'x', status: 'active', isApproved: true, images, coverImage: images[0] ?? '' });
  const token = (await issueSession({ _id, role: 'owner', email: 'o@x.test' })).token;
  return { ownerId: _id, venueId, token };
}
const photos = (venueId, token, parts) => {
  const r = request(app).post(`/api/v1/owner/grounds/${venueId}/photos`).set(auth(token));
  for (const p of parts) r.attach('photos', p.buf, { filename: p.name, contentType: p.type });
  return r;
};
const png = (name = 'a.png', type = 'image/png') => ({ buf: PNG, name, type });

test('a real image is uploaded; the first photo becomes the cover; no temp file is left behind', async () => {
  const before = tempFiles();
  const { venueId, token } = await ownerWithVenue();
  const res = await photos(venueId, token, [png()]);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(uploads.length, 1);
  const v = await col('venues').findOne({ _id: venueId });
  assert.equal(v.images.length, 1); assert.equal(v.coverImage, v.images[0]);
  assert.deepEqual(tempFiles(), before);
});

test('spoofed content is refused BEFORE reaching Cloudinary: html/php/svg posing as images, and a PNG claiming to be a JPEG', async () => {
  const before = tempFiles();
  const { venueId, token } = await ownerWithVenue();
  for (const part of [
    { buf: HTML, name: 'x.jpg', type: 'image/jpeg' },
    { buf: Buffer.from('<?php system($_GET[0]); ?>'), name: 'shell.php.png', type: 'image/png' },
    { buf: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), name: 'x.png', type: 'image/png' },
    { buf: PNG, name: 'x.jpg', type: 'image/jpeg' },
  ]) {
    const res = await photos(venueId, token, [part]);
    assert.equal(res.status, 400, `${part.name}: ${res.status}`);
    assert.equal(res.body.code, 'INVALID_IMAGE');
  }
  assert.equal(uploads.length, 0, 'nothing may be uploaded');
  assert.deepEqual(tempFiles(), before, 'rejected files are deleted from disk');
  assert.equal((await col('venues').findOne({ _id: venueId })).images.length, 0);
});

test('one bad file in a batch rejects the whole batch (nothing uploaded, no temp files left)', async () => {
  const before = tempFiles();
  const { venueId, token } = await ownerWithVenue();
  const res = await photos(venueId, token, [png('ok.png'), { buf: HTML, name: 'bad.png', type: 'image/png' }]);
  assert.equal(res.status, 400);
  assert.equal(uploads.length, 0);
  assert.deepEqual(tempFiles(), before);
});

test('the stored file name never carries the client-supplied extension', async () => {
  const { venueId, token } = await ownerWithVenue();
  const res = await photos(venueId, token, [{ buf: PNG, name: 'evil.php.exe', type: 'image/png' }]);
  assert.equal(res.status, 200);
  assert.match(path.basename(uploads[0].localPath), /^\d+-\d+\.png$/);
});

test('request is authorised BEFORE uploading: another owner\'s venue costs no upload and answers 404', async () => {
  const a = await ownerWithVenue(); const b = await ownerWithVenue();
  const res = await photos(a.venueId, b.token, [png()]);
  assert.equal(res.status, 404);
  assert.equal(uploads.length, 0);
  assert.equal(destroyed.length, 0);
  const missing = await photos(oid(), b.token, [png()]);
  assert.equal(missing.status, 404);
  assert.equal(uploads.length, 0);
});

test('too many files is rejected without leaving temp files; a venue is capped at 20 photos and the surplus upload is deleted again', async () => {
  const before = tempFiles();
  const { venueId, token } = await ownerWithVenue();
  const seven = Array.from({ length: 7 }, (_, i) => png(`p${i}.png`));
  assert.equal((await photos(venueId, token, seven)).status, 400);
  assert.deepEqual(tempFiles(), before);
  assert.equal(uploads.length, 0);

  const full = await ownerWithVenue(Array.from({ length: 19 }, (_, i) => urlOf(`eturf/venues/seed${i}`)));
  const res = await photos(full.venueId, full.token, [png('1.png'), png('2.png')]);
  assert.equal(res.status, 400);
  await settle();
  assert.equal(uploads.length, 2);
  assert.deepEqual(destroyed.sort(), uploads.map((u) => u.id).sort(), 'orphaned uploads are removed from Cloudinary');
  assert.equal((await col('venues').findOne({ _id: full.venueId })).images.length, 19);
});

test('cover image: only one of the venue\'s own photos on our Cloudinary account', async () => {
  const own = urlOf('eturf/venues/mine');
  const { venueId, token } = await ownerWithVenue([urlOf('eturf/venues/first'), own]);
  const set = (u) => request(app).patch(`/api/v1/owner/grounds/${venueId}/cover-image`).set(auth(token)).send({ coverImage: u });
  for (const bad of ['https://evil.example/track.png', 'http://res.cloudinary.com/test/image/upload/v1/eturf/venues/mine.png', 'https://res.cloudinary.com/someone-else/image/upload/v1/eturf/venues/mine.png', 'javascript:alert(1)', urlOf('eturf/venues/not-in-this-venue')]) {
    const res = await set(bad);
    assert.equal(res.status, 400, bad);
  }
  assert.equal((await col('venues').findOne({ _id: venueId })).coverImage, urlOf('eturf/venues/first'));
  assert.equal((await set(own)).status, 200);
  assert.equal((await col('venues').findOne({ _id: venueId })).coverImage, own);
  // someone else's venue stays a 404
  const other = await ownerWithVenue([own]);
  const res = await request(app).patch(`/api/v1/owner/grounds/${venueId}/cover-image`).set(auth(other.token)).send({ coverImage: own });
  assert.equal(res.status, 404);
});

test('deleting a photo removes the file from Cloudinary too; unknown or foreign photos change nothing', async () => {
  const a = urlOf('eturf/venues/a'); const b = urlOf('eturf/venues/b');
  const { venueId, token } = await ownerWithVenue([a, b]);
  const del = (u) => request(app).delete(`/api/v1/owner/grounds/${venueId}/photos`).set(auth(token)).send({ photoUrl: u });
  assert.equal((await del('https://evil.example/x.png')).status, 404);
  assert.equal((await del(urlOf('eturf/venues/not-mine'))).status, 404);
  assert.equal(destroyed.length, 0, 'never deletes assets the venue does not hold');
  const ok = await del(a);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(destroyed, ['eturf/venues/a']);
  const v = await col('venues').findOne({ _id: venueId });
  assert.deepEqual(v.images, [b]); assert.equal(v.coverImage, b);
});

test('replacing an avatar deletes the previous file', async () => {
  const _id = oid();
  await col('users').insertOne({ _id, name: 'p', role: 'player', status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  const token = (await issueSession({ _id, role: 'player', email: 'p@x.test' })).token;
  const up = () => request(app).post('/api/v1/profile/avatar').set(auth(token)).attach('avatar', PNG, { filename: 'me.png', contentType: 'image/png' });
  assert.equal((await up()).status, 200);
  const first = (await col('users').findOne({ _id })).avatar.publicId;
  assert.match(first, /^eturf\/avatars\//);
  assert.equal(destroyed.length, 0);
  assert.equal((await up()).status, 200);
  assert.deepEqual(destroyed, [first]);
  assert.notEqual((await col('users').findOne({ _id })).avatar.publicId, first);
});

test('an upload attached to a request that then fails is deleted from Cloudinary (review with invalid data)', async () => {
  const _id = oid();
  await col('users').insertOne({ _id, name: 'p', role: 'player', status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  const token = (await issueSession({ _id, role: 'player', email: 'p@x.test' })).token;
  const res = await request(app).post('/api/v1/reviews').set(auth(token)).field('rating', '5').attach('photos', PNG, { filename: 'r.png', contentType: 'image/png' });
  assert.ok(res.status >= 400 && res.status < 500, String(res.status));
  await settle();
  assert.equal(uploads.length, 1);
  assert.deepEqual(destroyed, [uploads[0].id]);
});
