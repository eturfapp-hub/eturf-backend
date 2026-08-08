import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listDisputesAdmin,
  getDisputeAdmin,
  resolveDispute,
  postDisputeMessage,
} from '../../controllers/admin/disputes.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listDisputesAdmin);
router.get('/:disputeId', getDisputeAdmin);
router.put('/:disputeId/resolve', resolveDispute);
router.post('/:disputeId/messages', postDisputeMessage);

export default router;
