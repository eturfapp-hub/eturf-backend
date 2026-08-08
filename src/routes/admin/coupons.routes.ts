import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  createGlobalCoupon,
  listGlobalCoupons,
  updateGlobalCoupon,
  deleteGlobalCoupon,
} from '../../controllers/admin/coupons.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listGlobalCoupons);
router.post('/', createGlobalCoupon);
router.patch('/:couponId', updateGlobalCoupon);
router.delete('/:couponId', deleteGlobalCoupon);

export default router;
