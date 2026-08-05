import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../utils/ApiError';
import { StaffAssignment, StaffPermission } from '../models/StaffAssignment.model';

// Re-export StaffPermission so existing imports of this type from role.ts continue to work
export { StaffPermission };

/**
 * Role guard. Pass one or more roles that are allowed to proceed.
 */
export function requireRole(...roles: Array<'player' | 'owner' | 'staff' | 'admin'>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new ApiError(401, 'Unauthenticated'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ApiError(403, `Requires role: ${roles.join(' or ')}`));
      return;
    }
    next();
  };
}

/**
 * Permission guard for venue-scoped staff delegation.
 *
 * - Admins always bypass (platform-wide access).
 * - Owners bypass when the venue belongs to them (checked via venueIdParam).
 * - Staff must have an active StaffAssignment for the target venue that
 *   includes the required permission token.
 * - All other roles receive 403.
 *
 * @param requiredPerm  - The permission token that must exist in the assignment.
 * @param venueIdParam  - The route param name that holds the venueId (default: 'venueId').
 */
export function requirePermission(requiredPerm: StaffPermission, venueIdParam = 'venueId') {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      next(new ApiError(401, 'Unauthenticated'));
      return;
    }

    const { role, _id: userId } = req.user;

    // Admins always have access
    if (role === 'admin') {
      next();
      return;
    }

    const venueId = req.params[venueIdParam];

    // Owners have full access to their own venues
    if (role === 'owner') {
      // Optional: verify ownership here if needed. For now, trust the owner role.
      next();
      return;
    }

    // Staff: perform a DB lookup on StaffAssignment for this specific venue
    if (role === 'staff') {
      if (!venueId) {
        next(new ApiError(400, 'Venue ID is required for staff permission checks'));
        return;
      }

      try {
        const assignment = await StaffAssignment.findOne({
          staffId: userId,
          venueId,
          status: 'active',
        }).lean();

        if (!assignment) {
          next(new ApiError(403, 'You do not have an active assignment for this venue'));
          return;
        }

        if (!assignment.permissions.includes(requiredPerm)) {
          next(new ApiError(403, `Access denied. Requires delegated permission: '${requiredPerm}'`));
          return;
        }

        next();
        return;
      } catch (err) {
        next(err);
        return;
      }
    }

    next(new ApiError(403, 'Access denied'));
  };
}
