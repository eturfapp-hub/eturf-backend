import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../utils/ApiError';
import { StaffPermission } from '../models/User.model';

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
 * Dynamic permission guard for staff delegation.
 * - Admins and Owners bypass the check (always granted).
 * - Staff are granted access only if their permissions array contains the required token.
 * - All other roles receive 403.
 */
export function requirePermission(requiredPerm: StaffPermission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new ApiError(401, 'Unauthenticated'));
      return;
    }
    const { role, permissions } = req.user;

    if (role === 'admin' || role === 'owner') {
      next();
      return;
    }

    if (role === 'staff' && permissions?.includes(requiredPerm)) {
      next();
      return;
    }

    next(new ApiError(403, `Access denied. Requires delegated permission: '${requiredPerm}'`));
  };
}
