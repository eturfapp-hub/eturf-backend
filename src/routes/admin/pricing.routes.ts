import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listPricingRequestsAdmin,
  approvePricingRequest,
  rejectPricingRequest,
} from '../../controllers/admin/pricing.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listPricingRequestsAdmin);
router.put('/:requestId/approve', approvePricingRequest);
router.put('/:requestId/reject', rejectPricingRequest);

export default router;
