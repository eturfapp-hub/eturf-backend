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
router.use(verifyAuthToken, requireRole('owner', 'admin'));

router.get('/methods', listPayoutMethods);
router.post('/bank', addBankAccount);
router.put('/bank/:id', updateBankAccount);
router.delete('/bank/:id', deleteBankAccount);
router.post('/mfs', addMfsGateway);
router.put('/mfs/:id', updateMfsGateway);
router.delete('/mfs/:id', deleteMfsGateway);
router.put('/:id/default', setDefaultPayoutMethod);
router.get('/schedule', getPayoutSchedule);

export default router;
