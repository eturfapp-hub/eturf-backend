import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listOwnerBookings,
  createManualBooking,
  getBookingReceipt,
  notifyPlayer,
  updateBookingStatus,
  checkInBooking,
} from '../../controllers/owner/bookings.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('owner', 'staff', 'admin'));

router.get('/', listOwnerBookings);
router.post('/manual', createManualBooking);
router.get('/:bookingId/receipt', getBookingReceipt);
router.post('/:bookingId/notify', notifyPlayer);
router.put('/:bookingId/status', updateBookingStatus);
router.post('/:bookingId/check-in', checkInBooking);

export default router;
