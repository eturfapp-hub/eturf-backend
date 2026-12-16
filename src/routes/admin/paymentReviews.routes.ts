import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { listPaymentReviews, resolvePaymentReview } from '../../controllers/admin/paymentReviews.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listPaymentReviews);
router.put('/:bookingId/resolve', resolvePaymentReview);

export default router;
