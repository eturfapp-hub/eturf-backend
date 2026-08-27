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

// Global: the permission catalogue needs no venue context, so it is mounted
// separately at /api/v1/owner/staff.
export const staffPermissionsRouter = Router();
staffPermissionsRouter.use(verifyAuthToken);
staffPermissionsRouter.get('/permissions', requireRole('owner', 'admin'), listAvailablePermissions);

// Venue-scoped staff management, mounted at /api/v1/owner/venues so the paths
// resolve to /api/v1/owner/venues/:venueId/staff/... as the controllers document.
const router = Router();

router.use(verifyAuthToken);

// Global: list available permission tokens (no venueId needed)
router.get('/permissions', requireRole('owner', 'admin'), listAvailablePermissions);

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
