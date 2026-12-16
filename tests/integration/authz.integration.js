// ET-070: authorization matrix. Enumerates EVERY route registered under /api/v1 (by introspecting Express, so a
// newly added route is covered automatically) and checks who may call it: nobody / forged / revoked / blocked /
// wrong role / admin without 2FA must never get through; positive controls prove the test is not vacuous.
const uri = process.env.MONGO_TEST_URI;
const test = require('node:test');
if (!uri) { test('authz matrix', { skip: 'MONGO_TEST_URI not set' }, () => {}); return; }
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
process.env.RATE_LIMIT_GLOBAL_MAX = '1000000'; // the matrix sends thousands of requests

require('ts-node').register({ transpileOnly: true });
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { app } = require('../../src/app');
const { issueSession, revokeSession } = require('../../src/services/session.service');

const dbName = `eturf_authz_${Date.now()}`;
const oid = () => new mongoose.Types.ObjectId();
const col = (n) => mongoose.connection.collection(n);
test.before(async () => { await mongoose.connect(uri, { dbName }); await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
test.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

// ---- route enumeration ----------------------------------------------------------------------
function mountPath(layer) {
  if (layer.regexp.fast_slash) return '';
  return layer.regexp.source.replace(/^\^/, '').replace(/\\\/\?\(\?=\\\/\|\$\)$/, '').replace(/\\\//g, '/');
}
function enumerateRoutes() {
  const out = [];
  const walk = (stack, prefix) => {
    for (const l of stack) {
      if (l.route) for (const m of Object.keys(l.route.methods)) out.push({ method: m.toUpperCase(), path: prefix + l.route.path });
      else if (l.name === 'router' && l.handle.stack) walk(l.handle.stack, prefix + mountPath(l));
    }
  };
  walk(app._router.stack, '');
  return out.filter((r) => r.path.startsWith('/api/v1/'));
}
const ROUTES = enumerateRoutes();
const rel = (r) => r.path.replace('/api/v1/', '');

// ---- who is allowed where (the policy under test) --------------------------------------------
const PUBLIC = [
  /^auth\/(send-otp|verify-otp|phone\/send-otp|phone\/verify-otp|admin\/verify-totp|refresh)$/,
  /^venues(\/|$)/, // public browsing (optional auth for the favourite flag)
  /^ads\/?$/, // deliberately public: the live ads the home screen shows to guests too (ads.controller.ts)
  /^profile\/offers$/, // deliberately public: only promotions flagged isPublic (see profile.routes.ts)
];
const isPublic = (r) => PUBLIC.some((p) => p.test(rel(r)));
const isAdminArea = (r) => rel(r).startsWith('admin/');
// owner/* is for owners, staff and admins -- except onboarding, where a player applies to become an owner.
const isOwnerArea = (r) => rel(r).startsWith('owner/') && !rel(r).startsWith('owner/onboarding');
const fill = (r) => r.path.replace(/:[A-Za-z]+(\([^)]*\))?\??/g, () => String(oid()));

// ---- identities ------------------------------------------------------------------------------
const ids = {};
async function mkUser(role, extra = {}) {
  const _id = oid();
  await col('users').insertOne({ _id, name: role, role, status: 'active', email: `${_id}@x.test`, referralCode: String(_id), ...extra });
  return _id;
}
const tokenOf = async (userId, role, opts = {}) => (await issueSession({ _id: userId, role, email: `${userId}@x.test` }, opts)).token;
const send = (r, token) => {
  const req = request(app)[r.method.toLowerCase()](fill(r));
  if (token) req.set('Authorization', `Bearer ${token}`);
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method) ? req.send({}) : req;
};
// `token` may be a function returning a fresh token per request: some routes legitimately end the caller's own
// session (logout, "sign out all devices"), which must not make later requests look like auth failures.
async function matrix(routes, token, ok) {
  const bad = [];
  for (const r of routes) {
    const res = await send(r, typeof token === 'function' ? await token() : token);
    if (!ok(res.status)) bad.push(`${r.method} ${r.path} -> ${res.status}`);
  }
  return bad;
}
const expectNone = (bad, what) => assert.deepEqual(bad, [], `${what}: ${bad.length} route(s) misbehave:\n  ${bad.join('\n  ')}`);

test.before(async () => {
  ids.player = await mkUser('player'); ids.owner = await mkUser('owner'); ids.staff = await mkUser('staff');
  ids.admin = await mkUser('admin'); ids.blocked = await mkUser('player', { status: 'blocked' });
  ids.revoked = await mkUser('player');
  ids.tok = {
    player: await tokenOf(ids.player, 'player'),
    owner: await tokenOf(ids.owner, 'owner'),
    staff: await tokenOf(ids.staff, 'staff'),
    adminFull: await tokenOf(ids.admin, 'admin', { refreshable: false, amr: ['otp', 'totp'] }),
    adminNo2fa: await tokenOf(ids.admin, 'admin', { refreshable: false, amr: ['otp'] }),
    blocked: await tokenOf(ids.blocked, 'player'),
  };
  const revoked = await issueSession({ _id: ids.revoked, role: 'player', email: 'r@x.test' });
  await revokeSession(revoked.sessionId);
  ids.tok.revoked = revoked.token;
});

const PROTECTED = ROUTES.filter((r) => !isPublic(r));

test(`sanity: the enumeration found the API (${ROUTES.length} routes, ${PROTECTED.length} non-public)`, () => {
  assert.ok(ROUTES.length > 150, `only ${ROUTES.length} routes found: enumeration is broken`);
  assert.ok(ROUTES.some((r) => r.path === '/api/v1/admin/dashboard' || isAdminArea(r)));
  assert.ok(ROUTES.some(isOwnerArea) && PROTECTED.some((r) => rel(r).startsWith('bookings')));
});

test('unauthenticated: every non-public route answers 401', async () => {
  expectNone(await matrix(PROTECTED, null, (s) => s === 401), 'no token');
});

test('forged, garbage, alg-none and wrong-secret tokens: every non-public route answers 401', async () => {
  const forged = jwt.sign({ userId: String(ids.admin), role: 'admin', sid: String(oid()), amr: ['otp', 'totp'] }, 'x'.repeat(48));
  expectNone(await matrix(PROTECTED, forged, (s) => s === 401), 'forged secret');
  expectNone(await matrix(PROTECTED, 'not.a.jwt', (s) => s === 401), 'garbage');
  const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ userId: String(ids.admin), role: 'admin' })).toString('base64url')}.`;
  expectNone(await matrix(PROTECTED, none, (s) => s === 401), 'alg none');
});

test('revoked session (signed out): every non-public route answers 401', async () => {
  expectNone(await matrix(PROTECTED, ids.tok.revoked, (s) => s === 401), 'revoked session');
});

test('blocked user with a still-valid session: every non-public route refuses (401/403)', async () => {
  expectNone(await matrix(PROTECTED, ids.tok.blocked, (s) => s === 401 || s === 403), 'blocked user');
});

test('admin area: players, owners and staff get 403; an admin without the second factor gets 401', async () => {
  const admin = PROTECTED.filter(isAdminArea);
  assert.ok(admin.length > 40);
  expectNone(await matrix(admin, ids.tok.player, (s) => s === 403), 'player -> admin');
  expectNone(await matrix(admin, ids.tok.owner, (s) => s === 403), 'owner -> admin');
  expectNone(await matrix(admin, ids.tok.staff, (s) => s === 403), 'staff -> admin');
  expectNone(await matrix(admin, ids.tok.adminNo2fa, (s) => s === 401), 'admin without 2FA');
});

test('owner area: a player gets 403 on every owner route', async () => {
  const owner = PROTECTED.filter(isOwnerArea);
  assert.ok(owner.length > 60);
  expectNone(await matrix(owner, ids.tok.player, (s) => s === 403), 'player -> owner area');
});

test('positive controls (the matrix is not vacuous): the right role is not turned away at the door', async () => {
  const notDenied = (s) => s !== 401 && s !== 403 && s !== 429;
  const fresh = (userId, role, opts) => () => tokenOf(userId, role, opts);
  expectNone(await matrix(PROTECTED.filter(isAdminArea), fresh(ids.admin, 'admin', { refreshable: false, amr: ['otp', 'totp'] }), notDenied), 'admin with 2FA -> admin area');
  // owners: allowed everywhere in the owner area (controllers may still 400/404 on our dummy ids)
  expectNone(await matrix(PROTECTED.filter(isOwnerArea), fresh(ids.owner, 'owner'), notDenied), 'owner -> owner area');
  const shared = PROTECTED.filter((r) => !isAdminArea(r) && !isOwnerArea(r) && !['POST /api/v1/bookings', 'POST /api/v1/bookings/:bookingId/pay'].includes(`${r.method} ${r.path}`));
  expectNone(await matrix(shared, fresh(ids.player, 'player'), notDenied), 'player -> player routes');
});

// ---------------------------------------------------------------------------------------------
// Tenant isolation and revoked staff: owner B / ex-staff / another player must not read or change owner A's data
// ---------------------------------------------------------------------------------------------
const MARK = { venue: 'TenantA-Venue-Marker', coupon: 'TENANTACOUPON', review: 'TenantA-Review-Marker', staff: 'TenantA-Staff-Marker' };
const A = {};
const SNAP_COLLECTIONS = ['venues', 'pitches', 'slots', 'bookings', 'promotions', 'reviews', 'staffassignments', 'notifications', 'friendships', 'payouts', 'payoutmethods', 'users'];

async function seedTenantA() {
  const id = () => oid();
  A.owner = await mkUser('owner'); A.player = await mkUser('player'); A.player2 = await mkUser('player');
  A.staffActive = await mkUser('staff', { name: MARK.staff });
  A.venue = id(); A.pitch = id(); A.slot = id(); A.booking = id(); A.coupon = id(); A.review = id(); A.notification = id(); A.friendship = id(); A.assignment = id();
  await col('venues').insertOne({ _id: A.venue, ownerId: A.owner, name: MARK.venue, address: 'x', status: 'active', isApproved: true });
  await col('pitches').insertOne({ _id: A.pitch, venueId: A.venue, name: 'P1' });
  await col('slots').insertOne({ _id: A.slot, pitchId: A.pitch, venueId: A.venue, date: '2099-01-01', startTime: '10:00', endTime: '11:00', price: 1000, status: 'available' });
  await col('bookings').insertOne({ _id: A.booking, playerId: A.player, venueId: A.venue, pitchId: A.pitch, slotId: A.slot, ownerId: A.owner, status: 'confirmed', paymentStatus: 'paid', totalAmount: 1000, date: '2099-01-02', startTime: '12:00', endTime: '13:00' });
  await col('promotions').insertOne({ _id: A.coupon, ownerId: A.owner, scope: 'owner', code: MARK.coupon, isActive: true, isPublic: false });
  await col('reviews').insertOne({ _id: A.review, venueId: A.venue, playerId: A.player, rating: 4, comment: MARK.review });
  await col('notifications').insertOne({ _id: A.notification, userId: A.player, title: 'n', message: 'n', isRead: false });
  await col('friendships').insertOne({ _id: A.friendship, requesterId: A.player, recipientId: A.player2, status: 'pending' });
  await col('staffassignments').insertOne({ _id: A.assignment, staffId: A.staffActive, venueId: A.venue, invitedBy: A.owner, permissions: ['manage_profile', 'manage_pitches'], status: 'active' });
  // staff whose access was withdrawn in each possible way
  for (const status of ['removed', 'suspended', 'invited']) {
    const u = await mkUser('staff'); A[`staff_${status}`] = u;
    const aid = id(); if (status === 'invited') A.assignmentInvited = aid;
    await col('staffassignments').insertOne({ _id: aid, staffId: u, venueId: A.venue, invitedBy: A.owner, permissions: ['manage_profile', 'manage_pitches', 'view_financials', 'manage_promotions', 'manage_reviews', 'request_pricing'], status });
  }
  A.ownerB = await mkUser('owner'); A.playerB = await mkUser('player');
}
const snapshot = async () => {
  const out = {};
  for (const c of SNAP_COLLECTIONS) {
    out[c] = (await col(c).find({ _id: { $nin: [A.ownerB, A.playerB, ids.player, ids.owner, ids.staff, ids.admin, ids.blocked, ids.revoked] } }).sort({ _id: 1 }).toArray())
      .map((d) => { const { lastSeen, updatedAt, ...rest } = d; return rest; });
  }
  return JSON.stringify(out);
};
const paramMap = () => ({ venueId: A.venue, pitchId: A.pitch, slotId: A.slot, bookingId: A.booking, couponId: A.coupon, reviewId: A.review, staffId: A.staffActive, id: A.notification, notificationId: A.notification, friendshipId: A.friendship, assignmentId: A.assignmentInvited });
const withResource = (r) => /:(venueId|pitchId|slotId|bookingId|couponId|reviewId|staffId|id|notificationId|friendshipId|assignmentId)\b/.test(r.path);
const sendA = (r, token) => {
  const map = paramMap();
  const url = r.path.replace(/:([A-Za-z]+)(\([^)]*\))?\??/g, (_m, n) => String(map[n] ?? oid()));
  const req = request(app)[r.method.toLowerCase()](url);
  req.set('Authorization', `Bearer ${token}`);
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method) ? req.send(ATTACK_BODY) : req;
};
// Plausible content for every write: with an empty body most routes stop at input validation (400) and never reach
// the ownership logic we want to test.
const ATTACK_BODY = { permissions: ['manage_profile'], status: 'suspended', isActive: false, name: 'Hacked', price: 1, title: 'x', message: 'x', comment: 'x', reply: 'x', response: 'x', rating: 5, notes: 'x', reason: 'x', code: 'HACK', discountValue: 1, discountType: 'fixed', isCancelled: true, action: 'cancel' };
async function attack(routes, token) {
  const bad = [];
  for (const r of routes) {
    const res = await sendA(r, typeof token === 'function' ? await token() : token);
    const text = JSON.stringify(res.body ?? {}) + (res.text ?? '');
    const leaked = Object.values(MARK).filter((m) => text.includes(m)).concat(text.includes(String(A.booking)) ? ['bookingId'] : []);
    if (res.status < 400 || res.status >= 500 || leaked.length) bad.push(`${r.method} ${r.path} -> ${res.status}${leaked.length ? ` LEAKS ${leaked}` : ''}`);
  }
  return bad;
}

test('tenant isolation: owner B cannot read or change owner A\'s venues, slots, bookings, coupons, reviews, staff or notifications', async () => {
  await seedTenantA();
  const before = await snapshot();
  const routes = PROTECTED.filter((r) => isOwnerArea(r) && withResource(r));
  assert.ok(routes.length >= 30, `only ${routes.length} owner routes with resource ids`);
  expectNone(await attack(routes, () => tokenOf(A.ownerB, 'owner')), 'owner B -> owner A resources');
  assert.equal(await snapshot(), before, "owner A's data was modified by owner B");
});

test('revoked staff: removed, suspended and merely-invited staff get nothing from the owner area; nothing changes', async () => {
  const before = await snapshot();
  const routes = PROTECTED.filter((r) => isOwnerArea(r) && withResource(r));
  for (const status of ['removed', 'suspended', 'invited']) {
    expectNone(await attack(routes, () => tokenOf(A[`staff_${status}`], 'staff')), `${status} staff -> owner A resources`);
  }
  assert.equal(await snapshot(), before, "owner A's data was modified by revoked staff");
});

test("tenant isolation (players): player B cannot read or change player A's bookings, notifications or friend requests", async () => {
  const before = await snapshot();
  const routes = PROTECTED.filter((r) => !isOwnerArea(r) && !isAdminArea(r) && /:(bookingId|friendshipId|id|notificationId|reviewId|assignmentId)\b/.test(r.path) && !rel(r).startsWith('owner/'));
  assert.ok(routes.length >= 4, `only ${routes.length} player routes with resource ids`);
  const bad = await attack(routes, () => tokenOf(A.playerB, 'player'));
  expectNone(bad, 'player B -> player A resources');
  assert.equal(await snapshot(), before, "player A's data was modified by player B");
});
