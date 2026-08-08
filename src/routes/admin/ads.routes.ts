import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listAdsAdmin,
  createAdAdmin,
  updateAdAdmin,
  deleteAdAdmin,
} from '../../controllers/admin/ads.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listAdsAdmin);
router.post('/', createAdAdmin);
router.put('/:adId', updateAdAdmin);
router.delete('/:adId', deleteAdAdmin);

export default router;
