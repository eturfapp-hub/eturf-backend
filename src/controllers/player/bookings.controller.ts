import { Request, Response } from 'express';
import { z } from 'zod';
import { Booking } from '../../models/Booking.model';
import { Slot } from '../../models/Slot.model';
import { Venue } from '../../models/Venue.model';
import { PlatformConfig } from '../../models/PlatformConfig.model';
import { createBooking, submitPayment, cancelBooking } from '../../services/booking.service';
import { resolveCoupon } from '../../services/coupon.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, ConflictError } from '../../utils/ApiError';

const createSchema = z.object({
  slotId: z.string(),
  // Players pay online; cash is only for walk-ins an owner enters. Card waits for a payment gateway.
  paymentMethod: z.enum(['bkash', 'nagad']),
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

// bKash and Nagad transaction IDs are short letters-and-digits codes, for example 8N7A6D5EE7.
const paySchema = z.object({
  trxId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{6,20}$/, 'Enter the transaction ID from your bKash or Nagad message (letters and numbers only)')
    .transform((v) => v.toUpperCase()),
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
  // A method with no receiving number set up is not offered, so a booking can never be made that nobody can pay.
  const config = await PlatformConfig.findOne().select('paymentBkashNumber paymentNagadNumber').lean();
  const number = body.paymentMethod === 'bkash' ? config?.paymentBkashNumber : config?.paymentNagadNumber;
  if (!number) {
    throw new ConflictError('PAYMENT_NOT_CONFIGURED', `${body.paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} payments are not available right now`);
  }
  const booking = await createBooking({ playerId: req.user!._id, ...body });
  res.status(201).json(new ApiResponse(201, { booking }));
});

export const payBooking = asyncHandler(async (req: Request, res: Response) => {
  const { trxId } = paySchema.parse(req.body);
  // The booking is NOT confirmed here: an admin checks the transaction ID against the money received first.
  const booking = await submitPayment(req.params.bookingId, req.user!._id, trxId);
  res.json(new ApiResponse(200, { booking }, 'Payment submitted. We will confirm your booking once we verify it.'));
});

/** Where to send the online payment: only methods with a number set up are listed. */
export const getPaymentInstructions = asyncHandler(async (_req: Request, res: Response) => {
  const config = await PlatformConfig.findOne().select('paymentBkashNumber paymentNagadNumber paymentInstructions paymentReviewHours').lean();
  const methods = [
    { method: 'bkash', label: 'bKash', number: config?.paymentBkashNumber ?? '' },
    { method: 'nagad', label: 'Nagad', number: config?.paymentNagadNumber ?? '' },
  ].filter((m) => m.number);
  res.json(new ApiResponse(200, { methods, instructions: config?.paymentInstructions ?? '', reviewHours: config?.paymentReviewHours ?? 24 }));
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

  const config = await PlatformConfig.findOne().select('commissionRate').lean();
  const { promotion, discountAmount } = await resolveCoupon({
    code,
    venue,
    slot: { _id: slot._id, price: slot.price },
    commissionRate: config?.commissionRate ?? 0.15,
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
