import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listPayoutMethods,
  addBankAccount,
  updateBankAccount,
  addMfsGateway,
  updateMfsGateway,
  deleteMfsGateway,
  getPayoutSchedule,
} from '../../controllers/owner/payouts.controller';

const router = Router();
router.use(verifyFirebaseToken, requireRole('owner', 'admin'));

router.get('/methods', listPayoutMethods);
router.post('/bank', addBankAccount);
router.put('/bank/:id', updateBankAccount);
router.post('/mfs', addMfsGateway);
router.put('/mfs/:id', updateMfsGateway);
router.delete('/mfs/:id', deleteMfsGateway);
router.get('/schedule', getPayoutSchedule);

export default router;
