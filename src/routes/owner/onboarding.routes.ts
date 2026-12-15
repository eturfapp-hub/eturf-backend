import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { makeLimiter, userOrIpKey } from '../../middleware/rateLimiters';
import { uploadManyToCloudinary } from '../../middleware/multer.middleware';
import {
  submitIdentity,
  submitGround,
  getMyApplication,
  submitBusinessDetails,
  uploadTaxDocuments,
} from '../../controllers/owner/onboarding.controller';

const router = Router();
router.use(verifyAuthToken);

router.get('/', getMyApplication);
const documentUploads = makeLimiter('onboarding-upload', { windowMs: 60 * 60 * 1000, max: 20, keyGenerator: userOrIpKey });

router.post('/identity', documentUploads, uploadManyToCloudinary('nid', 'photos', 2), submitIdentity);
router.post('/ground', submitGround);
router.put('/business', submitBusinessDetails);
router.post('/tax-documents', documentUploads, uploadManyToCloudinary('tax-documents', 'documents', 5), uploadTaxDocuments);

export default router;
