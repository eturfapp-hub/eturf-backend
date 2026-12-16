import { Router } from 'express';
import { listActiveAds } from '../../controllers/player/ads.controller';

const router = Router();
router.get('/', listActiveAds);

export default router;
