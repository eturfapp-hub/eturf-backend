import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listBookingsAdmin,
  markBookingCompleted,
  cancelBookingAdmin,
  refundBookingAdmin,
} from '../../controllers/admin/bookings.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listBookingsAdmin);
router.put('/:bookingId/complete', markBookingCompleted);
router.put('/:bookingId/cancel', cancelBookingAdmin);
router.put('/:bookingId/refund', refundBookingAdmin);

export default router;
