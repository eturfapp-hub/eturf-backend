import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import {
  listMyBookings,
  getBooking,
  makeBooking,
  payBooking,
  cancelMyBooking,
  validateCoupon,
} from '../../controllers/player/bookings.controller';

const router = Router();
router.use(verifyAuthToken);

router.get('/', listMyBookings);
router.post('/', makeBooking);
router.post('/validate-coupon', validateCoupon);
router.get('/:bookingId', getBooking);
router.post('/:bookingId/pay', payBooking);
router.put('/:bookingId/cancel', cancelMyBooking);

export default router;
