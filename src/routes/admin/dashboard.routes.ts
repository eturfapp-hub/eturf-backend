import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { getAdminDashboard } from '../../controllers/admin/dashboard.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', getAdminDashboard);

export default router;
