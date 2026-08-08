import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listPayoutsAdmin,
  calculatePayouts,
} from '../../controllers/admin/payouts.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listPayoutsAdmin);
router.post('/calculate', calculatePayouts);

export default router;
