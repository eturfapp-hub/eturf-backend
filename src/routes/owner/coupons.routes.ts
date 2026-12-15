import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { createCoupon, listCoupons, updateCoupon, deleteCoupon } from '../../controllers/owner/coupons.controller';

const router = Router();

// Owners only at launch (decision: staff do not manage coupons). Staff and players get 403.
router.use(verifyAuthToken, requireRole('owner'));

router.get('/', listCoupons);
router.post('/', createCoupon);
router.patch('/:couponId', updateCoupon);
router.delete('/:couponId', deleteCoupon);

export default router;
