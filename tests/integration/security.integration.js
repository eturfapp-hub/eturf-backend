// ET-072: attack-class regression probes over real HTTP against a real MongoDB. These are the classes the
// route-by-route authorization matrix (authz.integration.js) and the token/injection tests (http.integration.js)
// do not cover: mass assignment, self-approval, data exposure, review abuse, error and header hygiene.
// This is an internal re-test written by the same team that fixed the issues, NOT an independent penetration test.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('security integration', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri)) throw new Error('Refusing to run: MONGO_TEST_URI must point at localhost');

process.env.MONGODB_URI = uri;
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.TOTP_ENCRYPTION_KEY = require('crypto').randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.VERCEL = '1';
process.env.RATE_LIMIT_GLOBAL_MAX = '1000000';

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { app } = require('../../src/app');
const { issueSession } = require('../../src/services/session.service');
const { createBooking } = require('../../src/services/booking.service');
const { dhakaDateStr, addDaysToDateStr } = require('../../src/utils/dhakaTime');

const dbName = `eturf_security_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (c) => mongoose.connection.collection(c);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

async function mkUser(role, extra = {}) {
  const _id = oid();
  await col('users').insertOne({ _id, name: `${role} Person`, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id), totalPoints: 0, totalBookings: 0, ...extra });
  const { token } = await issueSession({ _id, role, email: `${_id}@x.test` });
  return { _id, token, h: { Authorization: `Bearer ${token}` } };
}
async function mkVenue(ownerId, { slots = 1 } = {}) {
  const venueId = oid(); const pitchId = oid();
  await col('venues').insertOne({ _id: venueId, ownerId, name: 'Arena', address: 'Dhaka', status: 'active', isApproved: true });
  await col('pitches').insertOne({ _id: pitchId, venueId, name: 'P1', isActive: true });
  const slotIds = [];
  for (let i = 0; i < slots; i++) {
    const _id = oid(); slotIds.push(_id);
    await col('slots').insertOne({ _id, pitchId, venueId, date: addDaysToDateStr(dhakaDateStr(), 9), startTime: `${String(8 + i).padStart(2, '0')}:00`, endTime: `${String(9 + i).padStart(2, '0')}:00`, price: 1000, status: 'available' });
  }
  return { venueId, pitchId, slotIds };
}

// ─── mass assignment / self-approval ────────────────────────────────────────
test('mass assignment: a player cannot grant themselves role, status, points, verification or an admin secret', async () => {
  const p = await mkUser('player');
  const evil = { name: 'Eve Player', role: 'admin', status: 'active', isVerified: true, phoneVerified: true, totalPoints: 999999, totalBookings: 99, referralCode: 'STOLEN', loginCount: 0, adminTotp: { secretEnc: 'x' }, firebaseUid: 'x', deletedAt: null, twoFaEnabled: false };
  await request(app).put('/api/v1/profile').set(p.h).send(evil);
  const u = await col('users').findOne({ _id: p._id });
  assert.equal(u.role, 'player');
  assert.equal(u.totalPoints, 0);
  assert.equal(u.totalBookings, 0);
  assert.notEqual(u.referralCode, 'STOLEN');
  assert.ok(!u.adminTotp, 'no admin secret can be planted');
  assert.ok(!u.isVerified, 'no self-verification');
  assert.ok(!u.firebaseUid);
});

test('self-approval: a new venue is always pending and unapproved whatever the owner sends, and ownership cannot be reassigned', async () => {
  const o = await mkUser('owner'); const other = await mkUser('owner');
  const res = await request(app).post('/api/v1/owner/grounds').set(o.h).send({
    name: 'Sneaky Arena', address: '1 Road, Dhaka', city: 'Dhaka', dayRate: 1000, nightRate: 1500,
    status: 'active', isApproved: true, ownerId: String(other._id), rating: 5, isFeatured: true,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const v = await col('venues').findOne({ name: 'Sneaky Arena' });
  assert.equal(v.status, 'pending');
  assert.equal(v.isApproved, false);
  assert.equal(String(v.ownerId), String(o._id));
  assert.ok(!v.isFeatured);

  const up = await request(app).put(`/api/v1/owner/grounds/${v._id}`).set(o.h).send({ name: 'Renamed', status: 'active', isApproved: true, ownerId: String(other._id) });
  assert.ok([200, 400].includes(up.status), String(up.status));
  const v2 = await col('venues').findOne({ _id: v._id });
  assert.equal(v2.status, 'pending', 'an owner cannot approve their own venue by editing it');
  assert.equal(v2.isApproved, false);
  assert.equal(String(v2.ownerId), String(o._id));
});

test('a player cannot reach owner or admin routes, and an owner cannot reach admin routes', async () => {
  const p = await mkUser('player'); const o = await mkUser('owner');
  for (const path of ['/api/v1/owner/dashboard', '/api/v1/owner/payouts', '/api/v1/admin/users', '/api/v1/admin/payouts']) {
    assert.equal((await request(app).get(path).set(p.h)).status, 403, `player -> ${path}`);
  }
  for (const path of ['/api/v1/admin/users', '/api/v1/admin/payouts', '/api/v1/admin/disbursements']) {
    assert.equal((await request(app).get(path).set(o.h)).status, 403, `owner -> ${path}`);
  }
});

// ─── data exposure ──────────────────────────────────────────────────────────
const SECRET_KEYS = ['adminTotp', 'secretEnc', 'password', 'passwordHash', 'otp', 'otpHash', 'codeHash', 'refreshTokenHash', 'tokenHash', 'fcmToken', 'jwt'];
function leaked(obj, path = '') {
  const out = [];
  if (Array.isArray(obj)) obj.forEach((x, i) => out.push(...leaked(x, `${path}[${i}]`)));
  else if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) {
    if (SECRET_KEYS.includes(k)) out.push(`${path}.${k}`);
    out.push(...leaked(v, `${path}.${k}`));
  }
  return out;
}

test('data exposure: no secret-bearing field is ever returned in profile, session or listing responses', async () => {
  const p = await mkUser('player'); const o = await mkUser('owner');
  const admin = await mkUser('admin', { adminTotp: { secretEnc: 'ENCRYPTED', enrolledAt: new Date(), lastUsedStep: 0, failedAttempts: 0 } });
  const adminSession = (await issueSession({ _id: admin._id, role: 'admin', email: `${admin._id}@x.test` }, { refreshable: false, amr: ['otp', 'totp'] })).token;
  const probes = [
    ['GET', '/api/v1/profile', p.h], ['GET', '/api/v1/profile/security', p.h], ['GET', '/api/v1/profile/security/devices', p.h],
    ['GET', '/api/v1/owner/dashboard', o.h], ['GET', '/api/v1/admin/users', { Authorization: `Bearer ${adminSession}` }],
  ];
  for (const [m, path, h] of probes) {
    const res = await request(app)[m.toLowerCase()](path).set(h);
    const found = leaked(res.body);
    assert.deepEqual(found, [], `${path} leaked ${found.join(', ')}`);
    assert.ok(!JSON.stringify(res.body).includes('ENCRYPTED'), `${path} returned the admin secret`);
  }
});

test('data exposure: a venue slot list does not reveal who reserved a slot or which booking holds it', async () => {
  const o = await mkUser('owner'); const p1 = await mkUser('player'); const p2 = await mkUser('player');
  const v = await mkVenue(o._id);
  await createBooking({ playerId: p1._id, slotId: String(v.slotIds[0]), paymentMethod: 'bkash' });
  const date = addDaysToDateStr(dhakaDateStr(), 9);
  const res = await request(app).get(`/api/v1/venues/${v.venueId}/slots`).query({ pitchId: String(v.pitchId), date }).set(p2.h);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const slot = res.body.data.slots[0];
  assert.equal(slot.status, 'reserved');
  for (const k of ['reservedBy', 'bookingId', 'reservedUntil']) assert.equal(slot[k], undefined, `${k} must not be exposed to other players`);
  assert.ok(!JSON.stringify(res.body).includes(String(p1._id)), "another player's id must not appear");
});

// ─── review abuse ───────────────────────────────────────────────────────────
const ratings = { authenticityRating: 5, visibilityRating: 5, hygieneRating: 5, facilityRating: 5, serviceRating: 5, comment: 'great' };
async function completedBooking(player, owner) {
  const v = await mkVenue(owner._id);
  const b = await createBooking({ playerId: player._id, slotId: String(v.slotIds[0]), paymentMethod: 'bkash' });
  await col('bookings').updateOne({ _id: b._id }, { $set: { status: 'completed' } });
  return { b, v };
}

test('reviews: only the booking\'s player, only once, only when completed', async () => {
  const o = await mkUser('owner'); const p = await mkUser('player'); const stranger = await mkUser('player');
  const { b } = await completedBooking(p, o);
  assert.equal((await request(app).post('/api/v1/reviews').set(stranger.h).send({ bookingId: String(b._id), ...ratings })).status, 404);
  assert.equal((await request(app).post('/api/v1/reviews').set(p.h).send({ bookingId: String(b._id), ...ratings, overallRating: 5, serviceRating: 9 })).status, 400, 'ratings are range-checked');
  const first = await request(app).post('/api/v1/reviews').set(p.h).send({ bookingId: String(b._id), ...ratings });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal((await request(app).post('/api/v1/reviews').set(p.h).send({ bookingId: String(b._id), ...ratings })).status, 409);

  const pending = await mkVenue(o._id);
  const notDone = await createBooking({ playerId: p._id, slotId: String(pending.slotIds[0]), paymentMethod: 'bkash' });
  assert.equal((await request(app).post('/api/v1/reviews').set(p.h).send({ bookingId: String(notDone._id), ...ratings })).status, 409);
});

test('reviews: parallel submissions for one booking create exactly one review and one rating contribution', async () => {
  const o = await mkUser('owner'); const p = await mkUser('player');
  const { b, v } = await completedBooking(p, o);
  const r = await Promise.all(Array.from({ length: 6 }, () => request(app).post('/api/v1/reviews').set(p.h).send({ bookingId: String(b._id), ...ratings })));
  assert.equal(r.filter((x) => x.status === 201).length, 1, JSON.stringify(r.map((x) => x.status)));
  assert.equal(await col('reviews').countDocuments({ bookingId: b._id }), 1, 'a booking can carry only one review');
  assert.equal((await col('venues').findOne({ _id: v.venueId })).reviewCount ?? 1, 1);
});

// ─── error and header hygiene ───────────────────────────────────────────────
test('errors never leak stack traces, file paths or database details', async () => {
  const p = await mkUser('player');
  const bodies = [];
  const broken = await request(app).post('/api/v1/bookings').set(p.h).set('Content-Type', 'application/json').send('{"slotId": ');
  assert.equal(broken.status, 400, 'broken JSON is the client\'s mistake, not a server error');
  bodies.push(broken.text);
  bodies.push((await request(app).get('/api/v1/bookings/not-an-object-id').set(p.h)).text);
  bodies.push((await request(app).get(`/api/v1/venues/${'z'.repeat(24)}`).set(p.h)).text);
  bodies.push((await request(app).get('/api/v1/does-not-exist').set(p.h)).text);
  bodies.push((await request(app).post('/api/v1/auth/login').send({ email: { $ne: null } })).text);
  for (const t of bodies) {
    assert.ok(!/node_modules|\\src\\|\/src\/|\.ts:\d+|at\s+\S+\s+\(|MongoServerError|MongooseError|E11000/.test(t), `leaked internals: ${t.slice(0, 200)}`);
  }
});

test('headers: no framework banner, content sniffing off, framing denied', async () => {
  const res = await request(app).get('/api/v1/health').catch(() => request(app).get('/'));
  assert.equal(res.headers['x-powered-by'], undefined);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.ok(/DENY|SAMEORIGIN/i.test(String(res.headers['x-frame-options'] ?? res.headers['content-security-policy'] ?? '')) || /frame-ancestors/.test(String(res.headers['content-security-policy'])), 'framing must be restricted');
});

test('request size: an oversized JSON body is refused with 413 before it reaches a handler', async () => {
  const p = await mkUser('player');
  const res = await request(app).put('/api/v1/profile').set(p.h).send({ name: 'x'.repeat(2 * 1024 * 1024) });
  assert.equal(res.status, 413);
});

test('an unauthenticated request cannot reach any data route', async () => {
  for (const [m, path] of [['get', '/api/v1/profile'], ['get', '/api/v1/bookings'], ['get', '/api/v1/owner/grounds'], ['get', '/api/v1/admin/users'], ['post', '/api/v1/bookings'], ['post', '/api/v1/reviews']]) {
    const res = await request(app)[m](path);
    assert.equal(res.status, 401, `${m} ${path} -> ${res.status}`);
  }
});
