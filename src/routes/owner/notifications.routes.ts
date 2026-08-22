import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../../controllers/owner/notifications.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('owner', 'staff', 'admin'));

router.get('/', getNotifications);
router.put('/read', markAllNotificationsRead);        // bulk — must come before /:id/read
router.put('/:id/read', markNotificationRead);        // single

export default router;
