// Access-control tests for owner/staff venue and booking authorisation (ET-010, ET-011).
// Runs with Node's built-in runner and stubbed Mongoose models: no database required.
//   npm test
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
