import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../utils/ApiError';

export function requireRole(...roles: Array<'player' | 'owner' | 'admin'>) {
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
