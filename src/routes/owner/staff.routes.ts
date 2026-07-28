import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listAvailablePermissions,
  inviteStaff,
  listStaff,
  getStaffMember,
  updateStaffPermissions,
  revokeStaff,
} from '../../controllers/owner/staff.controller';

const router = Router();

// All staff management routes are owner-only (staff cannot manage other staff)
router.use(verifyAuthToken, requireRole('owner', 'admin'));

router.get('/permissions', listAvailablePermissions);   // List available permission tokens
router.get('/', listStaff);                             // List all hired staff members
router.post('/', inviteStaff);                          // Invite/create a new staff member
router.get('/:staffId', getStaffMember);                // View a specific staff member
router.put('/:staffId/permissions', updateStaffPermissions); // Update staff permissions
router.delete('/:staffId', revokeStaff);                // Revoke staff access

export default router;
