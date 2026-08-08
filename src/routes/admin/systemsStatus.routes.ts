import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { getSystemsStatusAdmin } from '../../controllers/admin/systemsStatus.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', getSystemsStatusAdmin);

export default router;
