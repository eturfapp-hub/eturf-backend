import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listOwnerSlots,
  createSlot,
  createBulkSlots,
  updateSlot,
  deleteSlot,
} from '../../controllers/owner/slots.controller';

const router = Router();
router.use(verifyFirebaseToken, requireRole('owner', 'admin'));

router.get('/', listOwnerSlots);
router.post('/', createSlot);
router.post('/bulk', createBulkSlots);
router.put('/:slotId', updateSlot);
router.delete('/:slotId', deleteSlot);

export default router;
