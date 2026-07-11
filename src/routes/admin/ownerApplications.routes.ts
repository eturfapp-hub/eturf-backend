import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listOwnerApplications,
  getOwnerApplication,
  approveOwnerApplication,
  rejectOwnerApplication,
  requestOwnerApplicationModifications,
} from '../../controllers/admin/ownerApplications.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listOwnerApplications);
router.get('/:applicationId', getOwnerApplication);
router.put('/:applicationId/approve', approveOwnerApplication);
router.put('/:applicationId/reject', rejectOwnerApplication);
router.put('/:applicationId/request-modifications', requestOwnerApplicationModifications);

export default router;
