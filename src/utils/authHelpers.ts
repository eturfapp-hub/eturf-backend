import { Request } from 'express';

/**
 * Returns the effective Owner ID for a Mongoose query.
 *
 * - For Owners: returns their own `_id` (they are the owner).
 * - For Staff: returns their `employerId` (they act on behalf of the owner).
 * - For Admins: returns their own `_id` (admin can query any owner's data via
 *   explicit params, so this is a sensible fallback).
 *
 * Usage: const ownerId = getEffectiveOwnerId(req);
 *        const venues = await Venue.find({ ownerId });
 */
export function getEffectiveOwnerId(req: Request): string {
  if (!req.user) return '';
  const { role, _id, employerId } = req.user;
  if (role === 'staff' && employerId) {
    return employerId.toString();
  }
  return _id.toString();
}
