import { Router } from 'express';
import { listVenues, getVenue, getVenueSlots, getVenueReviews } from '../../controllers/player/venues.controller';

const router = Router();

router.get('/', listVenues);
router.get('/:venueId', getVenue);
router.get('/:venueId/slots', getVenueSlots);
router.get('/:venueId/reviews', getVenueReviews);

export default router;
