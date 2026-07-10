import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { uploadManyToCloudinary } from '../../middleware/multer.middleware';
import { createReview } from '../../controllers/player/reviews.controller';

const router = Router();
router.use(verifyAuthToken);

router.post('/', uploadManyToCloudinary('reviews', 'photos', 3), createReview);

export default router;
