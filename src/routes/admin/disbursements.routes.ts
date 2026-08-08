import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  executeDisbursement,
  listDisbursementsAdmin,
} from '../../controllers/admin/disbursements.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.post('/execute', executeDisbursement);
router.get('/', listDisbursementsAdmin);

export default router;
