import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { broadcastNotification } from '../../controllers/admin/notifications.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.post('/broadcast', broadcastNotification);

export default router;
