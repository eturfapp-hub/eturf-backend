import { Request } from 'express';
import { Venue } from '../models/Venue.model';
import { StaffAssignment } from '../models/StaffAssignment.model';

/**
 * Returns the effective Owner ID for a Mongoose query.
 *
 * - For Owners/Admins: returns their own `_id` (they are the owner).
 * - For Staff: looks up the StaffAssignment for the given venueId and returns
 *   the `invitedBy` field (the owner who invited this staff member).
 *   Falls back to the venue's own `ownerId` if assignment not found.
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
    // Look up the StaffAssignment to find who the owner is for this venue
    const assignment = await StaffAssignment.findOne({
      staffId: _id,
      venueId,
      status: 'active',
    })
      .select('invitedBy')
      .lean();

    if (assignment?.invitedBy) {
      return assignment.invitedBy.toString();
    }

    // Fallback: resolve ownerId directly from the Venue document
    const venue = await Venue.findById(venueId).select('ownerId').lean();
    return venue?.ownerId?.toString() ?? '';
  }

  return _id.toString();
}

/**
 * Retrieves the StaffAssignment for a specific staff member and venue.
 * Returns null if no active assignment exists.
 */
export async function getStaffVenueAssignment(staffId: string, venueId: string) {
  return StaffAssignment.findOne({ staffId, venueId, status: 'active' }).lean();
}
