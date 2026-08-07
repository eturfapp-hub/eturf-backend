import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole, requirePermission } from '../../middleware/role';
import { listVenueReviews, respondToReview } from '../../controllers/owner/reviews.controller';

const router = Router();

router.use(verifyAuthToken, requireRole('owner', 'staff', 'admin'));

router.get('/:venueId', requirePermission('manage_reviews'), listVenueReviews);
router.post('/:venueId/:reviewId/respond', requirePermission('manage_reviews'), respondToReview);

export default router;
