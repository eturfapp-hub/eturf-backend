import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listVenuesAdmin,
  getVenueAdmin,
  approveVenue,
  suspendVenue,
  rejectVenue,
  deleteVenueAdmin,
} from '../../controllers/admin/venues.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listVenuesAdmin);
router.get('/:venueId', getVenueAdmin);
router.put('/:venueId/approve', approveVenue);
router.put('/:venueId/suspend', suspendVenue);
router.put('/:venueId/reject', rejectVenue);
router.delete('/:venueId', deleteVenueAdmin);

export default router;
