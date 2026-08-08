import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listRefundsAdmin,
  getRefundAdmin,
  approveRefund,
  rejectRefund,
} from '../../controllers/admin/refunds.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listRefundsAdmin);
router.get('/:refundId', getRefundAdmin);
router.put('/:refundId/approve', approveRefund);
router.put('/:refundId/reject', rejectRefund);

export default router;
