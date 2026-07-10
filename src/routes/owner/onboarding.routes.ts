import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { uploadManyToCloudinary } from '../../middleware/multer.middleware';
import { submitIdentity, submitGround } from '../../controllers/owner/onboarding.controller';

const router = Router();
router.use(verifyAuthToken);

router.post('/identity', uploadManyToCloudinary('nid', 'photos', 2), submitIdentity);
router.post('/ground', submitGround);

export default router;
