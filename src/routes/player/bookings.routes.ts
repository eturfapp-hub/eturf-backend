import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { makeLimiter, userOrIpKey } from '../../middleware/rateLimiters';
import {
  listMyBookings,
  getBooking,
  makeBooking,
  payBooking,
  cancelMyBooking,
  validateCoupon,
  getPaymentInstructions,
} from '../../controllers/player/bookings.controller';

const router = Router();
router.use(verifyAuthToken);

// Money/inventory actions and coupon-code guessing are limited per signed-in user (ET-030).
const bookingWrites = makeLimiter('booking-write', { windowMs: 60 * 1000, max: 10, keyGenerator: userOrIpKey });
const couponChecks = makeLimiter('coupon-check', { windowMs: 60 * 1000, max: 20, keyGenerator: userOrIpKey });

router.get('/', listMyBookings);
router.post('/', bookingWrites, makeBooking);
router.post('/validate-coupon', couponChecks, validateCoupon);
router.get('/payment-instructions', getPaymentInstructions);
router.get('/:bookingId', getBooking);
router.post('/:bookingId/pay', bookingWrites, payBooking);
router.put('/:bookingId/cancel', cancelMyBooking);

export default router;
