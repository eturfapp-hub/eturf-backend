import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { makeLimiter, userOrIpKey } from '../../middleware/rateLimiters';
import { uploadManyToCloudinary } from '../../middleware/multer.middleware';
import { createReview, reportReviewPhoto } from '../../controllers/player/reviews.controller';

const router = Router();
router.use(verifyAuthToken);

const reviewWrites = makeLimiter('review-write', { windowMs: 60 * 60 * 1000, max: 20, keyGenerator: userOrIpKey });

const reviewReports = makeLimiter('review-report', { windowMs: 60 * 60 * 1000, max: 15, keyGenerator: userOrIpKey });

router.post('/:reviewId/photos/report', reviewReports, reportReviewPhoto);
router.post('/', reviewWrites, uploadManyToCloudinary('reviews', 'photos', 3), createReview);

export default router;
