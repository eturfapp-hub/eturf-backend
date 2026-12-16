// ET-085: the public ads list and the admin ad rules.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('ads integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
process.env.RATE_LIMIT_GLOBAL_MAX = '1000000';

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { Booking } = require('../../src/models/Booking.model');
const { Slot } = require('../../src/models/Slot.model');
const { Promotion } = require('../../src/models/Promotion.model');
const { User } = require('../../src/models/User.model');
const { createBooking, confirmPayment, cancelBooking } = require('../../src/services/booking.service');
const expiry = require('../../src/jobs/payment-expiry.job');
const request = require('supertest');
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');
const { dhakaDateStr, addDaysToDateStr } = require('../../src/utils/dhakaTime');

const dbName = `eturf_ads_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

const FUTURE = () => addDaysToDateStr(dhakaDateStr(), 14);

const adminH = async () => {
  const _id = oid();
  await col('users').insertOne({ _id, name: 'Admin', role: 'admin', status: 'active', email: `${_id}@x.test`, referralCode: String(_id) });
  return { Authorization: `Bearer ${(await issueSession({ _id, role: 'admin', email: `${_id}@x.test` }, { refreshable: false, amr: ['otp', 'totp'] })).token}` };
};
const DAY = 86_400_000;
const ad = (over = {}) => ({ _id: oid(), title: 'Ad', imageUrl: 'https://res.cloudinary.com/t/a.jpg', targetType: 'venue', targetId: oid(), position: 'home_hero', displayOrder: 1, startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY), isActive: true, createdAt: new Date(), updatedAt: new Date(), ...over });

test('the public list returns only ads that are live now, in order, with safe fields only', async () => {
  await col('ads').deleteMany({});
  const good2 = ad({ title: 'second', displayOrder: 2 });
  const good1 = ad({ title: 'first', displayOrder: 1, targetType: 'external_link', targetId: undefined, targetUrl: 'https://eturf.app/promo' });
  await col('ads').insertMany([
    good2, good1,
    ad({ title: 'expired', endDate: new Date(Date.now() - 1000) }),
    ad({ title: 'future', startDate: new Date(Date.now() + DAY) }),
    ad({ title: 'off', isActive: false }),
    ad({ title: 'other place', position: 'search_top' }),
    ad({ title: 'http image', imageUrl: 'http://x.test/a.jpg' }),
    ad({ title: 'bad link', targetType: 'external_link', targetId: undefined, targetUrl: 'javascript:alert(1)' }),
    ad({ title: 'no target', targetType: 'venue', targetId: undefined }),
  ]);
  const res = await request(app).get('/api/v1/ads');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.data.ads.map((a) => a.title), ['first', 'second']);
  const first = res.body.data.ads[0];
  assert.equal(first.targetUrl, 'https://eturf.app/promo'); assert.equal(first.targetId, undefined);
  assert.deepEqual(Object.keys(res.body.data.ads[1]).sort(), ['adId', 'imageUrl', 'targetId', 'targetType', 'title'], 'no dates, flags or internal fields');
  assert.match(res.headers['cache-control'], /max-age=60/);
  const other = await request(app).get('/api/v1/ads?position=search_top');
  assert.deepEqual(other.body.data.ads.map((a) => a.title), ['other place']);
  assert.equal((await request(app).get('/api/v1/ads?position=' + 'x'.repeat(60))).body.data.ads.length, 2, 'an over-long position falls back to the default');
});

test('admins can only create ads with https images and links and a real venue id', async () => {
  const h = await adminH();
  const base = { title: 'Carnival', imageUrl: 'https://res.cloudinary.com/t/a.jpg', targetType: 'venue', targetId: String(oid()), startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-31T00:00:00.000Z' };
  const post = (b) => request(app).post('/api/v1/admin/ads').set(h).send(b);
  assert.equal((await post(base)).status, 201);
  for (const bad of [{ ...base, imageUrl: 'http://x.test/a.jpg' }, { ...base, targetId: 'not-an-id' }, { ...base, targetType: 'external_link', targetUrl: 'javascript:alert(1)' }, { ...base, targetType: 'external_link', targetUrl: 'http://x.test' }]) {
    assert.equal((await post(bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await post({ ...base, targetType: 'external_link', targetUrl: 'https://eturf.app/x' })).status, 201);
});
