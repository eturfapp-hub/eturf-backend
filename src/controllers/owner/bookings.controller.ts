import { Request, Response } from 'express';
import { z } from 'zod';
import { takaSchema } from '../../utils/money';
import mongoose, { Types } from 'mongoose';
import { Booking } from '../../models/Booking.model';
import { Slot } from '../../models/Slot.model';
import { Pitch } from '../../models/Pitch.model';
import { sendNotification } from '../../services/notification.service';
import { releaseCouponUse, releasePointsUse } from '../../services/booking.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError, ConflictError } from '../../utils/ApiError';
import { dhakaDateStr } from '../../utils/dhakaTime';
import { assertVenueAccess, assertBookingAccess, getVenueScope, redactBookingFinancials } from '../../utils/authHelpers';
import { searchRegex } from '../../utils/queryParams';


const manualBookingSchema = z.object({
  pitchId: z.string(),
  venueId: z.string(),
  slotId: z.string().optional(),
  category: z.enum(['walk-in', 'maintenance']),
  teamName: z.string().default('Walk-in'),
  phone: z.string().optional(),
  paymentStatus: z.enum(['paid', 'unpaid']).default('unpaid'),
  rate: takaSchema,
  date: z.string(),
  startTime: z.string(),
  endTime: z.string(),
});

function generateRef(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  let ref = 'BK-';
  for (let i = 0; i < 6; i++) ref += chars[Math.floor(Math.random() * chars.length)];
  return ref;
}

export const listOwnerBookings = asyncHandler(async (req: Request, res: Response) => {
  const { search, status, page = '1', limit = '20', date, startDate, endDate } = req.query as Record<string, string>;

  // Owners see their venues; staff only the venues they are assigned to (ET-052).
  const scope = await getVenueScope(req);
  const venueIds = scope.venueIds;

  const filter: Record<string, any> = { venueId: { $in: venueIds } };
  if (status) filter.status = status;
  if (date) {
    filter.date = date;
  } else if (startDate && endDate) {
    filter.date = { $gte: startDate, $lte: endDate };
  } else if (startDate) {
    filter.date = { $gte: startDate };
  } else if (endDate) {
    filter.date = { $lte: endDate };
  }

  if (search) {
    filter.$or = [
      { bookingRef: searchRegex(search) },
      { venueName: searchRegex(search) },
      { teamName: searchRegex(search) },
    ];
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [bookings, total] = await Promise.all([
    Booking.find(filter).populate('playerId', 'name email phone avatarUrl').sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    Booking.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { bookings: bookings.map((b) => redactBookingFinancials(b, scope)), total, page: parseInt(page), limit: parseInt(limit) }));
});

export const createManualBooking = asyncHandler(async (req: Request, res: Response) => {
  const body = manualBookingSchema.parse(req.body);

  const venue = await assertVenueAccess(req, body.venueId);

  const isAllPitches = body.pitchId === 'all';
  let pitch: any = null;
  let targetPitches: Types.ObjectId[] = [];

  if (isAllPitches) {
    const venuePitches = await Pitch.find({ venueId: venue._id }).lean();
    if (venuePitches.length === 0) throw new NotFoundError('No pitches found for venue');
    pitch = { _id: venuePitches[0]._id, name: 'All Pitches' };
    targetPitches = venuePitches.map((p) => p._id as Types.ObjectId);
  } else {
    pitch = await Pitch.findOne({ _id: body.pitchId, venueId: venue._id }).lean();
    if (!pitch) throw new NotFoundError('Pitch not found');
    targetPitches = [pitch._id as Types.ObjectId];
  }

  const startH = parseInt(body.startTime.split(':')[0], 10);
  const endH = parseInt(body.endTime.split(':')[0], 10);

  const requestedStartTimes: string[] = [];
  for (let h = startH; h < endH; h++) {
    requestedStartTimes.push(`${h.toString().padStart(2, '0')}:00`);
  }

  const isMaintenance = body.category === 'maintenance';
  const finalRate = isMaintenance ? 0 : body.rate;

  let resolvedSlotId: Types.ObjectId | undefined = undefined;
  if (body.slotId && Types.ObjectId.isValid(body.slotId)) {
    resolvedSlotId = new Types.ObjectId(body.slotId);
  }

  const totalHours = Math.max(endH - startH, 1);
  const hourlyRate = finalRate > 0 ? Math.round(finalRate / (totalHours * targetPitches.length)) : 0;

  // Check, record the booking and take the slots in ONE transaction, so a player booking the same
  // slot at the same moment cannot be double-allocated (the slot update is conditional on 'available').
  const occupied = () =>
    new ConflictError(
      'SLOT_OCCUPIED',
      `Selected pitch(es) and time slot (${body.startTime} - ${body.endTime}) are already booked, reserved or blocked.`
    );

  const session = await mongoose.startSession();
  let booking: Awaited<ReturnType<typeof Booking.create>>[number] | undefined;
  try {
    await session.withTransaction(async () => {
      // A slot blocks a manual booking unless it is 'available'. That includes owner-deactivated
      // ('inactive') slots: re-activate the slot first if the block should be lifted (ET-091).
      const blockedSlot = await Slot.findOne({
        venueId: venue._id,
        pitchId: { $in: targetPitches },
        date: body.date,
        startTime: { $in: requestedStartTimes },
        status: { $ne: 'available' },
      })
        .session(session)
        .lean();
      if (blockedSlot) throw occupied();

      // Any active overlapping booking for the venue and pitch(es)
      const existingBooking = await Booking.findOne({
        venueId: venue._id,
        date: body.date,
        status: { $in: ['confirmed', 'pending_payment'] },
        $or: [{ pitchId: { $exists: false } }, { pitchId: null }, { pitchId: { $in: targetPitches } }],
        startTime: { $lt: body.endTime },
        endTime: { $gt: body.startTime },
      })
        .session(session)
        .lean();
      if (existingBooking) {
        throw new ConflictError(
          'SLOT_OCCUPIED',
          `Selected pitch(es) already have an active booking (${existingBooking.startTime} - ${existingBooking.endTime}).`
        );
      }

      const [created] = await Booking.create(
        [
          {
            bookingRef: generateRef(),
            playerId: req.user!._id,
            venueId: venue._id,
            pitchId: isAllPitches ? undefined : pitch._id,
            slotId: resolvedSlotId,
            venueName: venue.name,
            venueAddress: venue.address,
            pitchName: isAllPitches ? 'All Pitches' : pitch.name,
            date: body.date,
            startTime: body.startTime,
            endTime: body.endTime,
            totalAmount: finalRate,
            platformFee: 0,
            ownerPayout: finalRate,
            status: 'confirmed',
            paymentStatus: isMaintenance ? 'unpaid' : body.paymentStatus,
            paymentMethod: 'cash',
            isManual: true,
            category: body.category,
            teamName: body.teamName,
            phone: body.phone,
          },
        ],
        { session }
      );
      booking = created;

      for (const pId of targetPitches) {
        for (let h = startH; h < endH; h++) {
          const slotStartStr = `${h.toString().padStart(2, '0')}:00`;
          const slotEndStr = `${(h + 1).toString().padStart(2, '0')}:00`;
          const key = { venueId: venue._id, pitchId: pId, date: body.date, startTime: slotStartStr };

          const taken = await Slot.findOneAndUpdate(
            { ...key, status: 'available' },
            { status: 'booked', bookingId: created._id },
            { session }
          );
          if (taken) continue;

          // No available slot: either it does not exist yet (create it) or it changed under us.
          const exists = await Slot.exists(key).session(session);
          if (exists) throw occupied();
          await Slot.create(
            [{ ...key, endTime: slotEndStr, durationMinutes: 60, price: hourlyRate, status: 'booked', bookingId: created._id }],
            { session }
          );
        }
      }
    });
  } catch (err: any) {
    // Lost a race (transaction write conflict / duplicate slot key) -> same answer as a plain conflict.
    if (err?.code === 11000 || err?.code === 112 || err?.hasErrorLabel?.('TransientTransactionError')) throw occupied();
    throw err;
  } finally {
    await session.endSession();
  }

  if (!booking) throw new ApiError(500, 'Booking was not created');
  res.status(201).json(new ApiResponse(201, { booking: redactBookingFinancials(booking, await getVenueScope(req)) }));
});

export const getBookingReceipt = asyncHandler(async (req: Request, res: Response) => {
  // Authorises against the booking's venue; foreign bookings answer 404.
  const access = await assertBookingAccess(req, req.params.bookingId);
  const booking = await Booking.findById(access._id).populate('playerId', 'name email phone avatarUrl').lean();
  if (!booking) throw new NotFoundError('Booking not found');
  res.json(new ApiResponse(200, { booking: redactBookingFinancials(booking, await getVenueScope(req)) }));
});

const notifySchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  message: z.string().trim().min(1).max(500).optional(),
});

export const notifyPlayer = asyncHandler(async (req: Request, res: Response) => {
  const { bookingId } = req.params;
  const { title, message } = notifySchema.parse(req.body ?? {});
  const booking = await assertBookingAccess(req, bookingId);

  await sendNotification(
    booking.playerId,
    'booking_confirmed',
    title || 'Update regarding your booking',
    message || `Message from ${booking.venueName}: Your booking is confirmed.`,
    { refId: bookingId, refType: 'booking' }
  );

  res.json(new ApiResponse(200, null, 'Notification sent to player'));
});

const updateStatusSchema = z
  .object({
    status: z.enum(['confirmed', 'completed', 'cancelled']).optional(),
    // 'refunded' is only ever set by the refund flow, never by an owner.
    paymentStatus: z.enum(['unpaid', 'paid']).optional(),
  })
  .refine((v) => v.status !== undefined || v.paymentStatus !== undefined, {
    message: 'status or paymentStatus is required',
  });

/**
 * Marks that the players have arrived (ET-086). For owners and for staff assigned to the venue. Only a confirmed,
 * real booking on its own day can be checked in, and only once: the check is part of the update itself, so two
 * staff tapping at the same moment record one check-in. It does not change the booking's status or any money.
 */
export const checkInBooking = asyncHandler(async (req: Request, res: Response) => {
  const initial = await assertBookingAccess(req, req.params.bookingId);
  if (initial.category === 'maintenance') throw new ApiError(400, 'A maintenance block cannot be checked in');
  if (initial.date !== dhakaDateStr()) throw new ConflictError('NOT_TODAY', 'Only bookings for today can be checked in');

  const updated = await Booking.findOneAndUpdate(
    { _id: initial._id, status: 'confirmed', checkedInAt: { $exists: false } },
    { $set: { checkedInAt: new Date(), checkedInBy: req.user!._id } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) {
    const now = await Booking.findById(initial._id).select('status checkedInAt').lean();
    if (now?.checkedInAt) throw new ConflictError('ALREADY_CHECKED_IN', 'This booking is already checked in');
    throw new ConflictError('NOT_CONFIRMED', 'Only a confirmed booking can be checked in');
  }
  const scope = await getVenueScope(req);
  res.json(new ApiResponse(200, { booking: redactBookingFinancials(updated, scope) }, 'Checked in'));
});

export const updateBookingStatus = asyncHandler(async (req: Request, res: Response) => {
  const { bookingId } = req.params;
  const { status, paymentStatus } = updateStatusSchema.parse(req.body ?? {});

  // Access is decided on the booking as loaded here; the change itself is re-read and applied in one transaction.
  const initial = await assertBookingAccess(req, bookingId);

  const booking = await mongoose.connection.transaction(async (session) => {
    const b = await Booking.findById(initial._id).session(session);
    if (!b) throw new NotFoundError('Booking not found');

    // Terminal states cannot be revived or rewritten (e.g. a cancelled booking re-confirmed).
    if (b.status === 'cancelled') {
      throw new ConflictError('BOOKING_CLOSED', 'A cancelled booking cannot be modified');
    }
    if (b.status === 'completed' && status && status !== 'completed') {
      throw new ConflictError('BOOKING_CLOSED', 'A completed booking cannot change status');
    }
    if (b.paymentStatus === 'refunded' && paymentStatus) {
      throw new ConflictError('BOOKING_REFUNDED', 'The payment status of a refunded booking cannot be changed');
    }

    if (b.category === 'maintenance') {
      if (status === 'completed' || paymentStatus === 'paid') {
        throw new ApiError(400, 'Maintenance block cannot be paid or marked as completed');
      }
    }

    const wasActive = ['pending_payment', 'confirmed'].includes(b.status);
    const heldCoupon = wasActive ? b.couponCode : undefined;
    if (status) b.status = status;
    if (paymentStatus) b.paymentStatus = paymentStatus;
    await b.save({ session });

    // Only slots that belong to THIS booking are touched. (A slot with no booking recorded is adopted
    // only when it is this booking's own slot.) Never match on venue/date/time alone: that also catches
    // other pitches' bookings at the same hour and would reopen slots that are paid for.
    const ownSlots = {
      $or: [
        { bookingId: b._id },
        ...(b.slotId ? [{ _id: b.slotId, bookingId: { $in: [null, b._id] } }] : []),
      ],
    };
    if (status === 'completed' || status === 'confirmed') {
      await Slot.updateMany(ownSlots, { status: 'booked' }, { session });
    } else if (status === 'cancelled') {
      await Slot.updateMany(ownSlots, { status: 'available', bookingId: null, reservedBy: null, reservedUntil: null }, { session });
      await releaseCouponUse(heldCoupon, session);
      if (wasActive) await releasePointsUse(b, session);
    }
    return b;
  });

  res.json(new ApiResponse(200, { booking: redactBookingFinancials(booking, await getVenueScope(req)) }, 'Booking status updated successfully'));
});
