import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { getRevenueAnalytics, exportTransactions } from '../../controllers/admin/reports.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/revenue', getRevenueAnalytics);
router.get('/transactions', exportTransactions);

export default router;
