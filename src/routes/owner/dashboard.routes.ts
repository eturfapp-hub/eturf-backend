import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { getDashboard, getRecentBookings } from '../../controllers/owner/dashboard.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('owner', 'staff', 'admin'));

router.get('/', getDashboard);
router.get('/recent-bookings', getRecentBookings);

export default router;
