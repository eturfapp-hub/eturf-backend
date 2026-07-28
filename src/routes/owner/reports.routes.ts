import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  getReportSummary,
  getWeeklyChart,
  getTopGrounds,
  getTransactions,
} from '../../controllers/owner/reports.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('owner', 'staff', 'admin'));

router.get('/summary', getReportSummary);
router.get('/weekly', getWeeklyChart);
router.get('/top-grounds', getTopGrounds);
router.get('/transactions', getTransactions);

export default router;
