import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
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
router.post('/identity', uploadManyToCloudinary('nid', 'photos', 2), submitIdentity);
router.post('/ground', submitGround);
router.put('/business', submitBusinessDetails);
router.post('/tax-documents', uploadManyToCloudinary('tax-documents', 'documents', 5), uploadTaxDocuments);

export default router;
