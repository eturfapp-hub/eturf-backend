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
  getMyStaffAccess,
} from '../../controllers/owner/staff.controller';

const router = Router();

// All staff management routes require authentication
router.use(verifyAuthToken);

// Global: list available permission tokens (no venueId needed)
router.get('/permissions', requireRole('owner', 'admin'), listAvailablePermissions);

// The signed-in staff member's own access (before the /:staffId routes so 'me' is not read as an id)
router.get('/me', requireRole('owner', 'staff', 'admin'), getMyStaffAccess);

// Direct owner-level staff management routes (e.g. /api/v1/owner/staff)
router.get('/', requireRole('owner', 'admin'), listStaff);
router.post('/', requireRole('owner', 'admin'), inviteStaff);
router.get('/:staffId', requireRole('owner', 'admin'), getStaffMember);
router.put('/:staffId/permissions', requireRole('owner', 'admin'), updateStaffPermissions);
router.put('/:staffId/status', requireRole('owner', 'admin'), updateStaffStatus);
router.delete('/:staffId', requireRole('owner', 'admin'), revokeStaff);

// Venue-scoped staff management routes
router.get('/venues/:venueId', requireRole('owner', 'admin'), listStaff);
router.post('/venues/:venueId', requireRole('owner', 'admin'), inviteStaff);
router.get('/venues/:venueId/:staffId', requireRole('owner', 'admin'), getStaffMember);
router.put('/venues/:venueId/:staffId/permissions', requireRole('owner', 'admin'), updateStaffPermissions);
router.put('/venues/:venueId/:staffId/status', requireRole('owner', 'admin'), updateStaffStatus);
router.delete('/venues/:venueId/:staffId', requireRole('owner', 'admin'), revokeStaff);

// Legacy / nested fallback
router.get('/:venueId/staff', requireRole('owner', 'admin'), listStaff);
router.post('/:venueId/staff', requireRole('owner', 'admin'), inviteStaff);
router.get('/:venueId/staff/:staffId', requireRole('owner', 'admin'), getStaffMember);
router.put('/:venueId/staff/:staffId/permissions', requireRole('owner', 'admin'), updateStaffPermissions);
router.put('/:venueId/staff/:staffId/status', requireRole('owner', 'admin'), updateStaffStatus);
router.delete('/:venueId/staff/:staffId', requireRole('owner', 'admin'), revokeStaff);

export default router;
