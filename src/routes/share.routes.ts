import { Router } from 'express';
import { renderVenueShare } from '../controllers/share.controller';

const router = Router();

router.get('/v/:venueId', renderVenueShare);

export default router;
