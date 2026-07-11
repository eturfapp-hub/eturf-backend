import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { uploadManyToCloudinary } from '../../middleware/multer.middleware';
import {
  listMyVenues,
  createVenue,
  getMyVenue,
  updateVenue,
  uploadVenuePhotos,
  createPitch,
  updatePitch,
  deletePitch,
  requestPricingChange,
  listMyPricingRequests,
} from '../../controllers/owner/grounds.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('owner', 'admin'));

router.get('/', listMyVenues);
router.post('/', createVenue);
router.get('/:venueId', getMyVenue);
router.put('/:venueId', updateVenue);
router.post('/:venueId/photos', uploadManyToCloudinary('venues', 'photos', 6), uploadVenuePhotos);

router.post('/:venueId/pitches', createPitch);
router.put('/:venueId/pitches/:pitchId', updatePitch);
router.delete('/:venueId/pitches/:pitchId', deletePitch);

router.post('/:venueId/pricing-requests', requestPricingChange);
router.get('/pricing-requests/mine', listMyPricingRequests);

export default router;
