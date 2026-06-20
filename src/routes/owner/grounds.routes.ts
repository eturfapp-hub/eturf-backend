import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { memUpload, uploadManyToCloudinary } from '../../middleware/upload';
import {
  listMyVenues,
  createVenue,
  getMyVenue,
  updateVenue,
  uploadVenuePhotos,
} from '../../controllers/owner/grounds.controller';

const router = Router();
router.use(verifyFirebaseToken, requireRole('owner', 'admin'));

router.get('/', listMyVenues);
router.post('/', createVenue);
router.get('/:venueId', getMyVenue);
router.put('/:venueId', updateVenue);
router.post('/:venueId/photos', uploadManyToCloudinary('venues', 'photos', 6), uploadVenuePhotos);

export default router;
