import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { makeLimiter, userOrIpKey } from '../../middleware/rateLimiters';
import { uploadManyToCloudinary } from '../../middleware/multer.middleware';
import { createReview } from '../../controllers/player/reviews.controller';

const router = Router();
router.use(verifyAuthToken);

const reviewWrites = makeLimiter('review-write', { windowMs: 60 * 60 * 1000, max: 20, keyGenerator: userOrIpKey });

router.post('/', reviewWrites, uploadManyToCloudinary('reviews', 'photos', 3), createReview);

export default router;
