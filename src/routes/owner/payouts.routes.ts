import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listPayoutMethods,
  addBankAccount,
  updateBankAccount,
  deleteBankAccount,
  addMfsGateway,
  updateMfsGateway,
  deleteMfsGateway,
  setDefaultPayoutMethod,
  getPayoutSchedule,
} from '../../controllers/owner/payouts.controller';

const router = Router();
router.use(verifyAuthToken);

// Staff with the `view_financials` permission for a venue may read (but never mutate) payout data.
router.get('/methods', requireRole('owner', 'staff', 'admin'), listPayoutMethods);
router.get('/schedule', requireRole('owner', 'staff', 'admin'), getPayoutSchedule);

router.use(requireRole('owner', 'admin'));
router.post('/bank', addBankAccount);
router.put('/bank/:id', updateBankAccount);
router.delete('/bank/:id', deleteBankAccount);
router.post('/mfs', addMfsGateway);
router.put('/mfs/:id', updateMfsGateway);
router.delete('/mfs/:id', deleteMfsGateway);
router.put('/:id/default', setDefaultPayoutMethod);

export default router;
