import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import { uploadManyToCloudinary } from '../../middleware/upload';
import { submitIdentity, submitGround } from '../../controllers/owner/onboarding.controller';

const router = Router();
router.use(verifyFirebaseToken);

router.post('/identity', uploadManyToCloudinary('nid', 'photos', 2), submitIdentity);
router.post('/ground', submitGround);

export default router;
