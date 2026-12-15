import { Request } from 'express';
import { isValidObjectId } from 'mongoose';
import { Venue } from '../models/Venue.model';
import { Booking } from '../models/Booking.model';
import { StaffAssignment, StaffPermission } from '../models/StaffAssignment.model';
import { ApiError, NotFoundError } from './ApiError';

/**
 * Returns the effective Owner ID for a Mongoose query.
 *
 * - For Owners/Admins: returns their own `_id` (they are the owner).
 * - For Staff: requires an ACTIVE StaffAssignment for the given venueId and
 *   returns the `invitedBy` field (the owner who invited this staff member).
 *   Staff without an active assignment for that venue are rejected (403) —
 *   there is deliberately NO fallback to the venue's real owner, which would
 *   let unassigned/revoked staff act as the owner.
 *
 * This function is async because staff resolution requires a DB lookup.
 *
 * Usage:
 *   const ownerId = await getEffectiveOwnerId(req, req.params.venueId);
 *   const venues = await Venue.find({ ownerId });
 */
export async function getEffectiveOwnerId(req: Request, venueId?: string): Promise<string> {
  if (!req.user) return '';
  const { role, _id } = req.user;

  if (role === 'staff' && venueId) {
    const assignment = await StaffAssignment.findOne({
      staffId: _id,
      venueId,
      status: 'active',
    })
      .select('invitedBy')
      .lean();

    if (!assignment?.invitedBy) {
      throw new ApiError(403, 'You do not have an active assignment for this venue');
    }
    return assignment.invitedBy.toString();
  }

  return _id.toString();
}

/**
 * Venues whose financial figures (revenue reports) the caller may read (ET-043, decision D-10).
 *
 * - owner / admin: the venues they own (unchanged).
 * - staff: ONLY venues where they hold an ACTIVE assignment carrying 'view_financials'. Staff with no such
 *   assignment get 403, so a delegated staff member never sees the figures of venues they were not given.
 * - any other role: 403.
 */
export async function getFinancialVenues(req: Request, select = '_id') {
  if (!req.user) throw new ApiError(401, 'Unauthenticated');
  const { role, _id } = req.user;

  if (role === 'owner' || role === 'admin') {
    return Venue.find({ ownerId: _id }).select(select).lean();
  }
  if (role === 'staff') {
    const assignments = await StaffAssignment.find({
      staffId: _id,
      status: 'active',
      permissions: 'view_financials',
    })
      .select('venueId')
      .lean();
    if (assignments.length === 0) {
      throw new ApiError(403, "Access denied. Requires delegated permission: 'view_financials'");
    }
    return Venue.find({ _id: { $in: assignments.map((a) => a.venueId) } }).select(select).lean();
  }
  throw new ApiError(403, 'Access denied');
}

/**
 * The venues the caller works with, for list/summary endpoints that have no venue id in the URL (ET-052, D-03).
 *
 * - owner / admin: the venues they own.
 * - staff: only venues with an ACTIVE assignment. A staff member with no active assignment gets an empty list
 *   (not an error and, above all, never the owner's venues).
 *
 * `financialVenueIds` are the venues whose money figures the caller may see: all of an owner's venues, and for
 * staff only those where the assignment carries 'view_financials' (D-10).
 */
export async function getVenueScope(req: Request, select = '_id') {
  if (!req.user) throw new ApiError(401, 'Unauthenticated');
  const { role, _id } = req.user;

  if (role === 'owner' || role === 'admin') {
    const venues = await Venue.find({ ownerId: _id }).select(select).lean();
    return { venues, venueIds: venues.map((v) => v._id), financialVenueIds: venues.map((v) => v._id), isStaff: false };
  }
  if (role === 'staff') {
    const assignments = await StaffAssignment.find({ staffId: _id, status: 'active' }).select('venueId permissions').lean();
    const venues = await Venue.find({ _id: { $in: assignments.map((a) => a.venueId) } }).select(select).lean();
    const financial = new Set(assignments.filter((a) => a.permissions.includes('view_financials')).map((a) => String(a.venueId)));
    return {
      venues,
      venueIds: venues.map((v) => v._id),
      financialVenueIds: venues.map((v) => v._id).filter((id) => financial.has(String(id))),
      isStaff: true,
    };
  }
  throw new ApiError(403, 'Access denied');
}

/** Money fields a staff member without 'view_financials' on the booking's venue must not receive. */
const BOOKING_FINANCIAL_FIELDS = ['platformFee', 'ownerPayout', 'taxesFees'] as const;

/** Returns a copy of the booking without the platform/owner money split when the caller is staff without view_financials for that venue. */
export function redactBookingFinancials<T extends Record<string, any>>(
  booking: T,
  scope: { isStaff: boolean; financialVenueIds: unknown[] }
): T {
  if (!scope.isStaff || !booking) return booking;
  const venueId = String((booking as any).venueId?._id ?? (booking as any).venueId);
  if (scope.financialVenueIds.some((id) => String(id) === venueId)) return booking;
  // Mongoose documents are converted to plain objects first so the copy keeps their fields.
  const plain: Record<string, any> = typeof (booking as any).toObject === 'function' ? (booking as any).toObject() : booking;
  const copy: Record<string, any> = { ...plain };
  for (const f of BOOKING_FINANCIAL_FIELDS) delete copy[f];
  return copy as T;
}

/**
 * Retrieves the StaffAssignment for a specific staff member and venue.
 * Returns null if no active assignment exists.
 */
export async function getStaffVenueAssignment(staffId: string, venueId: string) {
  return StaffAssignment.findOne({ staffId, venueId, status: 'active' }).lean();
}

/**
 * Authorises the caller to operate on a specific venue and returns it.
 *
 * - admin: any existing venue.
 * - owner: only a venue whose `ownerId` is the caller. Anything else answers
 *   404 (not 403) so venue ids of other owners cannot be probed.
 * - staff: requires an ACTIVE StaffAssignment for that venue, and, if given,
 *   the delegated `permission`.
 * - any other role: 403.
 *
 * Every owner/staff endpoint that takes a venueId, slotId or bookingId from
 * the client must go through this (or assertBookingAccess).
 */
export async function assertVenueAccess(
  req: Request,
  venueId: unknown,
  permission?: StaffPermission
) {
  if (!req.user) throw new ApiError(401, 'Unauthenticated');
  if (typeof venueId !== 'string' && !(venueId && isValidObjectId(venueId))) {
    throw new NotFoundError('Venue not found');
  }
  const id = String(venueId);
  if (!isValidObjectId(id)) throw new NotFoundError('Venue not found');

  const venue = await Venue.findById(id).lean();
  if (!venue) throw new NotFoundError('Venue not found');

  const { role, _id } = req.user;

  if (role === 'admin') return venue;

  if (role === 'owner') {
    if (venue.ownerId?.toString() !== _id.toString()) throw new NotFoundError('Venue not found');
    return venue;
  }

  if (role === 'staff') {
    const assignment = await StaffAssignment.findOne({
      staffId: _id,
      venueId: id,
      status: 'active',
    }).lean();
    if (!assignment) throw new ApiError(403, 'You do not have an active assignment for this venue');
    if (permission && !assignment.permissions.includes(permission)) {
      throw new ApiError(403, `Access denied. Requires delegated permission: '${permission}'`);
    }
    return venue;
  }

  throw new ApiError(403, 'Access denied');
}

/**
 * Loads a booking by id and authorises the caller against the booking's venue.
 * Returns a non-lean Mongoose document so callers may modify and save it.
 * A booking the caller may not manage answers 404.
 */
export async function assertBookingAccess(req: Request, bookingId: unknown) {
  if (typeof bookingId !== 'string' || !isValidObjectId(bookingId)) {
    throw new NotFoundError('Booking not found');
  }
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new NotFoundError('Booking not found');

  try {
    await assertVenueAccess(req, booking.venueId.toString());
  } catch (err) {
    if (err instanceof NotFoundError) throw new NotFoundError('Booking not found');
    throw err;
  }
  return booking;
}
