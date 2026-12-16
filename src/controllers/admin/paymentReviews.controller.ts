import { Request, Response } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { Booking } from '../../models/Booking.model';
import { confirmSubmittedPayment, rejectSubmittedPayment } from '../../services/booking.service';
import { NotFoundError } from '../../utils/ApiError';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { collectedOnline } from '../../utils/paymentPlan';

const isId = (v: unknown): v is string => typeof v === 'string' && Types.ObjectId.isValid(v) && String(new Types.ObjectId(v)) === v;

/**
 * The queue of payments waiting to be checked, oldest first. For each, `amountToVerify` is what should have arrived in
 * eTurf's bKash / Nagad account under the transaction ID the player gave.
 */
export const listPaymentReviews = asyncHandler(async (req: Request, res: Response) => {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20));
  const filter = { status: 'pending_payment' as const, paymentStatus: 'submitted' as const };

  const [rows, total] = await Promise.all([
    Booking.find(filter)
      .sort({ paymentSubmittedAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('playerId', 'name phone email')
      .lean(),
    Booking.countDocuments(filter),
  ]);

  const reviews = rows.map((b) => ({
    bookingId: b._id,
    bookingRef: b.bookingRef,
    player: b.playerId,
    venueName: b.venueName,
    date: b.date,
    startTime: b.startTime,
    endTime: b.endTime,
    paymentMethod: b.paymentMethod,
    trxId: b.trxId,
    submittedAt: b.paymentSubmittedAt,
    amountToVerify: collectedOnline(b),
    totalAmount: b.totalAmount,
    balanceDue: b.balanceDue ?? 0,
    platformFee: b.platformFee,
    releaseAt: b.paymentExpiry,
  }));
  res.json(new ApiResponse(200, { reviews, total, page, limit }));
});

const resolveSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm') }),
  z.object({ action: z.literal('reject'), note: z.string().trim().min(3, 'Give the player a reason').max(200) }),
]);

/**
 * confirm: the money for this transaction ID arrived; the booking becomes confirmed and the slot booked.
 * reject: it did not; the player is told why and gets a short window to send a correct ID.
 */
export const resolvePaymentReview = asyncHandler(async (req: Request, res: Response) => {
  const body = resolveSchema.parse(req.body);
  if (!isId(req.params.bookingId)) throw new NotFoundError('Booking not found');

  if (body.action === 'confirm') {
    const { booking } = await confirmSubmittedPayment(req.params.bookingId);
    res.json(new ApiResponse(200, { booking }, 'Payment confirmed'));
    return;
  }
  const booking = await rejectSubmittedPayment(req.params.bookingId, body.note);
  res.json(new ApiResponse(200, { booking }, 'Payment rejected'));
});
