import { Request, Response, NextFunction, RequestHandler } from 'express';
import { assertVenueAccess } from '../utils/authHelpers';
import type { StaffPermission } from '../models/StaffAssignment.model';

/**
 * Authorises the caller against req.params.venueId BEFORE anything else happens. Put it ahead of upload
 * middleware so a request for a venue you may not manage never costs a Cloudinary upload.
 */
export function requireVenueAccess(permission?: StaffPermission): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    assertVenueAccess(req, req.params.venueId, permission).then(() => next(), next);
  };
}
