import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole, requirePermission } from '../../middleware/role';
import {
  listAvailablePermissions,
  inviteStaff,
  listStaff,
  getStaffMember,
  updateStaffPermissions,
  updateStaffStatus,
  revokeStaff,
} from '../../controllers/owner/staff.controller';

const router = Router();

// All staff management routes require authentication
router.use(verifyAuthToken);

// Global: list available permission tokens (no venueId needed)
router.get('/permissions', requireRole('owner', 'admin'), listAvailablePermissions);

// Venue-scoped staff management routes
// Staff management is now nested under venues to enforce venue-scoping
router.get('/:venueId/staff', requireRole('owner', 'admin'), listStaff);
router.post('/:venueId/staff', requireRole('owner', 'admin'), inviteStaff);
router.get('/:venueId/staff/:staffId', requireRole('owner', 'admin'), getStaffMember);
router.put('/:venueId/staff/:staffId/permissions', requireRole('owner', 'admin'), updateStaffPermissions);
router.put('/:venueId/staff/:staffId/status', requireRole('owner', 'admin'), updateStaffStatus);
router.delete('/:venueId/staff/:staffId', requireRole('owner', 'admin'), revokeStaff);

export default router;
