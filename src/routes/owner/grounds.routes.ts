import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { makeLimiter, userOrIpKey } from '../../middleware/rateLimiters';
import { requireVenueAccess } from '../../middleware/venueAccess';
import { requireRole, requirePermission } from '../../middleware/role';
import { uploadManyToCloudinary } from '../../middleware/multer.middleware';
import {
  listMyVenues,
  createVenue,
  getMyVenue,
  updateVenue,
  uploadVenuePhotos,
  setVenueCoverImage,
  deleteVenuePhoto,
  createPitch,
  updatePitch,
  deletePitch,
  requestPricingChange,
  listMyPricingRequests,
} from '../../controllers/owner/grounds.controller';

const router = Router();

// Base: Both owners and staff (with any permission) can access this router
router.use(verifyAuthToken, requireRole('owner', 'staff', 'admin'));

// Read routes - all owners and staff can view
router.get('/', listMyVenues);
router.get('/:venueId', getMyVenue);
router.get('/pricing-requests/mine', listMyPricingRequests);

// Venue creation - owner only
router.post('/', requireRole('owner', 'admin'), createVenue);

// Venue profile editing - requires 'manage_profile' permission for staff
router.put('/:venueId', requirePermission('manage_profile'), updateVenue);
const photoUploads = makeLimiter('venue-photo-upload', { windowMs: 60 * 60 * 1000, max: 60, keyGenerator: userOrIpKey });

router.post('/:venueId/photos', requirePermission('manage_profile'), photoUploads, requireVenueAccess('manage_profile'), uploadManyToCloudinary('venues', 'photos', 6), uploadVenuePhotos);
router.delete('/:venueId/photos', requirePermission('manage_profile'), deleteVenuePhoto);
router.patch('/:venueId/cover-image', requirePermission('manage_profile'), setVenueCoverImage);

// Pitch management - requires 'manage_pitches' permission for staff
router.post('/:venueId/pitches', requirePermission('manage_pitches'), createPitch);
router.put('/:venueId/pitches/:pitchId', requirePermission('manage_pitches'), updatePitch);
router.delete('/:venueId/pitches/:pitchId', requirePermission('manage_pitches'), deletePitch);

// Pricing requests - requires 'request_pricing' permission for staff
router.post('/:venueId/pricing-requests', requirePermission('request_pricing'), requestPricingChange);

export default router;
