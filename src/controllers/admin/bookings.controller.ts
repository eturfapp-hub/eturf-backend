import { Request, Response } from 'express';
import { Booking } from '../../models/Booking.model';
import { cancelBooking } from '../../services/booking.service';
import { sendNotification } from '../../services/notification.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError, ConflictError } from '../../utils/ApiError';
import { searchRegex } from '../../utils/queryParams';

export const listBookingsAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { status, search, venueId, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (status) filter.status = status;
  if (venueId) filter.venueId = venueId;
  if (search) {
    filter.$or = [
      { bookingRef: searchRegex(search) },
      { venueName: searchRegex(search) },
    ];
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [bookings, total] = await Promise.all([
    Booking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    Booking.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { bookings, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const markBookingCompleted = asyncHandler(async (req: Request, res: Response) => {
  const booking = await Booking.findById(req.params.bookingId);
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.status !== 'confirmed') {
    throw new ConflictError('INVALID_STATUS', 'Only confirmed bookings can be marked completed');
  }

  booking.status = 'completed';
  await booking.save();

  sendNotification(
    booking.playerId,
    'review_reminder',
    'How was your game?',
    `Your match at ${booking.venueName} is complete. Leave a review to help other players.`,
    { refId: booking.bookingRef, refType: 'booking' }
  ).catch(() => {});

  res.json(new ApiResponse(200, { booking }, 'Booking marked as completed'));
});

export const cancelBookingAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { reason } = req.body as { reason?: string };
  const booking = await cancelBooking(req.params.bookingId, req.user!._id, reason ?? 'Cancelled by admin', { asAdmin: true });
  res.json(new ApiResponse(200, { booking }, 'Booking cancelled'));
});

export const refundBookingAdmin = asyncHandler(async (req: Request, res: Response) => {
  const booking = await Booking.findById(req.params.bookingId);
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.paymentStatus !== 'paid') {
    throw new ApiError(400, 'Only paid bookings can be refunded');
  }

  booking.paymentStatus = 'refunded';
  await booking.save();

  sendNotification(
    booking.playerId,
    'booking_cancelled',
    'Refund Processed',
    `Your payment for the booking at ${booking.venueName} on ${booking.date} has been refunded.`,
    { refId: booking.bookingRef, refType: 'booking' }
  ).catch(() => {});

  res.json(new ApiResponse(200, { booking }, 'Refund processed'));
});
