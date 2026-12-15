// Access-control tests for owner/staff venue and booking authorisation (ET-010, ET-011).
// Runs with Node's built-in runner and stubbed Mongoose models: no database required.
//   npm test
// Dummy configuration so modules that import src/config/env can load (no real services are contacted).
process.env.MONGODB_URI ??= 'mongodb://localhost:27017/test';
process.env.CLOUDINARY_CLOUD_NAME ??= 'test';
process.env.CLOUDINARY_API_KEY ??= 'test';
process.env.CLOUDINARY_API_SECRET ??= 'test';
process.env.JWT_SECRET = require('crypto').randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');

const { Venue } = require('../src/models/Venue.model');
const { Booking } = require('../src/models/Booking.model');
const { StaffAssignment } = require('../src/models/StaffAssignment.model');
const { assertVenueAccess, assertBookingAccess, getEffectiveOwnerId } = require('../src/utils/authHelpers');

const oid = () => new Types.ObjectId();
const ownerA = oid();
const ownerB = oid();
const staffId = oid();
const venueOfA = oid();
const venueOfB = oid();

const venues = {
  [venueOfA]: { _id: venueOfA, ownerId: ownerA },
  [venueOfB]: { _id: venueOfB, ownerId: ownerB },
};
let assignments = [];
const bookings = {};

Venue.findById = (id) => ({ lean: async () => venues[String(id)] ?? null });
Booking.findById = async (id) => bookings[String(id)] ?? null;
StaffAssignment.findOne = (q) => {
  const found =
    assignments.find(
      (a) =>
        String(a.staffId) === String(q.staffId) &&
        String(a.venueId) === String(q.venueId) &&
        a.status === q.status
    ) ?? null;
  const chain = { select: () => chain, lean: async () => found };
  return chain;
};

const reqAs = (role, _id) => ({ user: { _id, role, firebaseUid: 'x', phone: '' } });
const code = async (p) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e.statusCode ?? `ERR:${e.message}`;
  }
};

test.beforeEach(() => {
  assignments = [];
});

test('owner can access own venue', async () => {
  assert.equal(await code(assertVenueAccess(reqAs('owner', ownerA), String(venueOfA))), 'OK');
});

test("owner cannot access another owner's venue (404, not 403)", async () => {
  assert.equal(await code(assertVenueAccess(reqAs('owner', ownerA), String(venueOfB))), 404);
});

test('admin can access any venue', async () => {
  assert.equal(await code(assertVenueAccess(reqAs('admin', oid()), String(venueOfB))), 'OK');
});

test('player is rejected', async () => {
  assert.equal(await code(assertVenueAccess(reqAs('player', oid()), String(venueOfA))), 403);
});

test('staff without an assignment is rejected (no fallback to the real owner)', async () => {
  assert.equal(await code(assertVenueAccess(reqAs('staff', staffId), String(venueOfA))), 403);
});

test('staff with a revoked/suspended assignment is rejected', async () => {
  for (const status of ['removed', 'suspended', 'invited']) {
    assignments = [{ staffId, venueId: venueOfA, status, permissions: [], invitedBy: ownerA }];
    assert.equal(await code(assertVenueAccess(reqAs('staff', staffId), String(venueOfA))), 403, status);
  }
});

test('staff assigned to venue A cannot touch venue B', async () => {
  assignments = [{ staffId, venueId: venueOfA, status: 'active', permissions: [], invitedBy: ownerA }];
  assert.equal(await code(assertVenueAccess(reqAs('staff', staffId), String(venueOfA))), 'OK');
  assert.equal(await code(assertVenueAccess(reqAs('staff', staffId), String(venueOfB))), 403);
});

test('staff delegated permission is enforced when required', async () => {
  assignments = [{ staffId, venueId: venueOfA, status: 'active', permissions: ['manage_reviews'], invitedBy: ownerA }];
  assert.equal(await code(assertVenueAccess(reqAs('staff', staffId), String(venueOfA), 'manage_reviews')), 'OK');
  assert.equal(await code(assertVenueAccess(reqAs('staff', staffId), String(venueOfA), 'manage_pitches')), 403);
});

test('malformed or unknown venue ids answer 404', async () => {
  assert.equal(await code(assertVenueAccess(reqAs('owner', ownerA), 'not-an-id')), 404);
  assert.equal(await code(assertVenueAccess(reqAs('owner', ownerA), String(oid()))), 404);
  assert.equal(await code(assertVenueAccess(reqAs('owner', ownerA), { $ne: null })), 404);
  assert.equal(await code(assertVenueAccess(reqAs('owner', ownerA), undefined)), 404);
});

test('unauthenticated request is rejected', async () => {
  assert.equal(await code(assertVenueAccess({}, String(venueOfA))), 401);
});

test('booking of another owner answers 404; own booking is allowed', async () => {
  const mine = { _id: oid(), venueId: venueOfA };
  const theirs = { _id: oid(), venueId: venueOfB };
  bookings[mine._id] = mine;
  bookings[theirs._id] = theirs;
  assert.equal(await code(assertBookingAccess(reqAs('owner', ownerA), String(mine._id))), 'OK');
  assert.equal(await code(assertBookingAccess(reqAs('owner', ownerA), String(theirs._id))), 404);
  assert.equal(await code(assertBookingAccess(reqAs('owner', ownerA), 'garbage')), 404);
});

test('staff booking access follows the assignment of the booking venue', async () => {
  const b = { _id: oid(), venueId: venueOfB };
  bookings[b._id] = b;
  assignments = [{ staffId, venueId: venueOfA, status: 'active', permissions: [], invitedBy: ownerA }];
  assert.equal(await code(assertBookingAccess(reqAs('staff', staffId), String(b._id))), 403);
});

test('getEffectiveOwnerId: unassigned staff is rejected instead of resolving to the venue owner', async () => {
  assert.equal(await code(getEffectiveOwnerId(reqAs('staff', staffId), String(venueOfA))), 403);
  assignments = [{ staffId, venueId: venueOfA, status: 'active', permissions: [], invitedBy: ownerA }];
  assert.equal(await getEffectiveOwnerId(reqAs('staff', staffId), String(venueOfA)), String(ownerA));
  assert.equal(await getEffectiveOwnerId(reqAs('owner', ownerA)), String(ownerA));
});

// ─── ET-034: a player may only cancel their own booking ──────────────────────
const { cancelBooking } = require('../src/services/booking.service');

test('cancelBooking: another player cannot cancel my booking; admin path is explicit', async () => {
  const playerA = oid();
  const playerB = oid();
  const b = { _id: oid(), playerId: playerA, status: 'cancelled' }; // already closed -> stops after the access check
  const origFindOne = Booking.findOne;
  const origFindById = Booking.findById;
  const origTransaction = require('mongoose').connection.transaction;
  let usedFindById = false;
  // cancelBooking runs in a transaction and reads with .session(); the real behaviour is covered by tests/integration/booking.integration.js.
  const reads = (v) => ({ session: () => Promise.resolve(v) });
  require('mongoose').connection.transaction = (fn) => fn({});
  Booking.findOne = (q) => reads(String(q.playerId) === String(b.playerId) && String(q._id) === String(b._id) ? b : null);
  Booking.findById = (id) => {
    usedFindById = true;
    return reads(String(id) === String(b._id) ? b : null);
  };
  try {
    // other player: not found (404), never reaches status logic
    assert.equal(await code(cancelBooking(String(b._id), playerB, 'x')), 404);
    // owner of the booking: passes the access check, then hits the status rule (409)
    assert.equal(await code(cancelBooking(String(b._id), playerA, 'x')), 409);
    assert.equal(usedFindById, false, 'players must never use the unscoped lookup');
    // admin: explicit opt-in uses the unscoped lookup
    assert.equal(await code(cancelBooking(String(b._id), oid(), 'x', { asAdmin: true })), 409);
    assert.equal(usedFindById, true);
  } finally {
    Booking.findOne = origFindOne;
    Booking.findById = origFindById;
    require('mongoose').connection.transaction = origTransaction;
  }
});
