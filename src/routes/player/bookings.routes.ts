import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import {
  listMyBookings,
  getBooking,
  makeBooking,
  payBooking,
  cancelMyBooking,
} from '../../controllers/player/bookings.controller';

const router = Router();
router.use(verifyFirebaseToken);

router.get('/', listMyBookings);
router.post('/', makeBooking);
router.get('/:bookingId', getBooking);
router.post('/:bookingId/pay', payBooking);
router.put('/:bookingId/cancel', cancelMyBooking);

export default router;
