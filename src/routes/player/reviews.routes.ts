import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import { uploadManyToCloudinary } from '../../middleware/upload';
import { createReview } from '../../controllers/player/reviews.controller';

const router = Router();
router.use(verifyFirebaseToken);

router.post('/', uploadManyToCloudinary('reviews', 'photos', 3), createReview);

export default router;
