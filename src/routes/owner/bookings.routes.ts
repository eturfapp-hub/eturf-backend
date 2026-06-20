import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listOwnerBookings,
  createManualBooking,
  getBookingReceipt,
  notifyPlayer,
} from '../../controllers/owner/bookings.controller';

const router = Router();
router.use(verifyFirebaseToken, requireRole('owner', 'admin'));

router.get('/', listOwnerBookings);
router.post('/manual', createManualBooking);
router.get('/:bookingId/receipt', getBookingReceipt);
router.post('/:bookingId/notify', notifyPlayer);

export default router;
