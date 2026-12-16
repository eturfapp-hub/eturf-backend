import { Request, Response } from 'express';
import { z } from 'zod';
import { Booking } from '../../models/Booking.model';
import { Slot } from '../../models/Slot.model';
import { Venue } from '../../models/Venue.model';
import { createBooking, confirmPayment, cancelBooking } from '../../services/booking.service';
import { resolveCoupon } from '../../services/coupon.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError } from '../../utils/ApiError';

const createSchema = z.object({
  slotId: z.string(),
  paymentMethod: z.enum(['bkash', 'nagad', 'card', 'cash']),
  couponCode: z.string().trim().min(1).optional(),
  usePoints: z.boolean().optional(),
});

const validateCouponSchema = z.object({
  slotId: z.string(),
  code: z.string().trim().min(1),
});

const cancelSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

const paySchema = z.object({
  paymentRef: z.string().optional(),
});

export const listMyBookings = asyncHandler(async (req: Request, res: Response) => {
  const { status, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = { playerId: req.user!._id };

  if (status === 'upcoming') {
    filter.status = { $in: ['pending_payment', 'confirmed'] };
  } else if (status === 'past') {
    filter.status = { $in: ['completed', 'cancelled'] };
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [bookings, total] = await Promise.all([
    Booking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    Booking.countDocuments(filter),
  ]);

  // One query for all venues on the page (was one query per booking).
  const venues = await Venue.find({ _id: { $in: [...new Set(bookings.map((b) => String(b.venueId)))] } })
    .select('coverImage')
    .lean();
  const coverByVenue = new Map(venues.map((v) => [String(v._id), v.coverImage]));
  const enriched = bookings.map((b) => ({ ...b, venueCoverImage: coverByVenue.get(String(b.venueId)) }));

  res.json(new ApiResponse(200, { bookings: enriched, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const getBooking = asyncHandler(async (req: Request, res: Response) => {
  const booking = await Booking.findOne({
    _id: req.params.bookingId,
    playerId: req.user!._id,
  }).lean();
  if (!booking) throw new ApiError(404, 'Booking not found');
  res.json(new ApiResponse(200, { booking }));
});

export const makeBooking = asyncHandler(async (req: Request, res: Response) => {
  const body = createSchema.parse(req.body);
  const booking = await createBooking({ playerId: req.user!._id, ...body });
  res.status(201).json(new ApiResponse(201, { booking }));
});

export const payBooking = asyncHandler(async (req: Request, res: Response) => {
  const { paymentRef } = paySchema.parse(req.body);
  const result = await confirmPayment(req.params.bookingId, req.user!._id, paymentRef);
  res.json(new ApiResponse(200, result));
});

export const cancelMyBooking = asyncHandler(async (req: Request, res: Response) => {
  const { reason } = cancelSchema.parse(req.body ?? {});
  const booking = await cancelBooking(req.params.bookingId, req.user!._id, reason);
  res.json(new ApiResponse(200, { booking }));
});

export const validateCoupon = asyncHandler(async (req: Request, res: Response) => {
  const { slotId, code } = validateCouponSchema.parse(req.body);

  const slot = await Slot.findById(slotId).lean();
  if (!slot) throw new ApiError(404, 'Slot not found');

  const venue = await Venue.findById(slot.venueId).select('ownerId').lean();
  if (!venue) throw new ApiError(404, 'Venue not found');

  const { promotion, discountAmount } = await resolveCoupon({
    code,
    venue,
    slot: { _id: slot._id, price: slot.price },
  });

  res.json(
    new ApiResponse(200, {
      code: promotion.code,
      title: promotion.title,
      discountAmount,
      finalAmount: slot.price - discountAmount,
    })
  );
});
