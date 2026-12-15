import { Request, Response } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { Booking } from '../../models/Booking.model';
import { Slot } from '../../models/Slot.model';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { sendNotification } from '../../services/notification.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError, ConflictError } from '../../utils/ApiError';
import { getEffectiveOwnerId, assertVenueAccess, assertBookingAccess } from '../../utils/authHelpers';


const manualBookingSchema = z.object({
  pitchId: z.string(),
  venueId: z.string(),
  slotId: z.string().optional(),
  category: z.enum(['walk-in', 'maintenance']),
  teamName: z.string().default('Walk-in'),
  phone: z.string().optional(),
  paymentStatus: z.enum(['paid', 'unpaid']).default('unpaid'),
  rate: z.number().min(0),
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

  const effectiveOwnerId = await getEffectiveOwnerId(req);
  const myVenues = await Venue.find({ ownerId: effectiveOwnerId }).select('_id').lean();
  const venueIds = myVenues.map((v) => v._id);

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
      { bookingRef: new RegExp(search, 'i') },
      { venueName: new RegExp(search, 'i') },
      { teamName: new RegExp(search, 'i') },
    ];
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [bookings, total] = await Promise.all([
    Booking.find(filter).populate('playerId', 'name email phone avatarUrl').sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    Booking.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { bookings, total, page: parseInt(page), limit: parseInt(limit) }));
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

  // Check if any requested slot is already booked, reserved, or under maintenance
  const occupiedSlot = await Slot.findOne({
    venueId: venue._id,
    pitchId: { $in: targetPitches },
    date: body.date,
    startTime: { $in: requestedStartTimes },
    $or: [{ status: { $in: ['booked', 'reserved', 'maintenance'] } }, { isBooked: true }],
  }).lean();

  if (occupiedSlot) {
    throw new ConflictError(
      'SLOT_OCCUPIED',
      `Selected pitch(es) and time slot (${body.startTime} - ${body.endTime}) are already booked or blocked for maintenance.`
    );
  }

  // Check for any active overlapping booking for the venue and pitch(es)
  const existingBooking = await Booking.findOne({
    venueId: venue._id,
    date: body.date,
    status: { $in: ['confirmed', 'pending_payment'] },
    $or: [
      { pitchId: { $exists: false } },
      { pitchId: null },
      { pitchId: { $in: targetPitches } },
    ],
    startTime: { $lt: body.endTime },
    endTime: { $gt: body.startTime },
  }).lean();

  if (existingBooking) {
    throw new ConflictError(
      'SLOT_OCCUPIED',
      `Selected pitch(es) already have an active booking (${existingBooking.startTime} - ${existingBooking.endTime}).`
    );
  }

  const isMaintenance = body.category === 'maintenance';
  const finalRate = isMaintenance ? 0 : body.rate;

  let resolvedSlotId: Types.ObjectId | undefined = undefined;
  if (body.slotId && Types.ObjectId.isValid(body.slotId)) {
    resolvedSlotId = new Types.ObjectId(body.slotId);
  }

  const booking = await Booking.create({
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
  });

  const totalHours = Math.max(endH - startH, 1);
  const hourlyRate = finalRate > 0 ? Math.round(finalRate / (totalHours * targetPitches.length)) : 0;

  for (const pId of targetPitches) {
    for (let h = startH; h < endH; h++) {
      const slotStartStr = `${h.toString().padStart(2, '0')}:00`;
      const slotEndStr = `${(h + 1).toString().padStart(2, '0')}:00`;

      const existingSlot = await Slot.findOne({
        venueId: venue._id,
        pitchId: pId,
        date: body.date,
        startTime: slotStartStr,
      });

      if (!existingSlot) {
        await Slot.create({
          venueId: venue._id,
          pitchId: pId,
          date: body.date,
          startTime: slotStartStr,
          endTime: slotEndStr,
          durationMinutes: 60,
          price: hourlyRate,
          status: 'booked',
          bookingId: booking._id,
        });
      } else {
        existingSlot.status = 'booked';
        existingSlot.bookingId = booking._id as any;
        await existingSlot.save();
      }
    }
  }

  res.status(201).json(new ApiResponse(201, { booking }));
});

export const getBookingReceipt = asyncHandler(async (req: Request, res: Response) => {
  // Authorises against the booking's venue; foreign bookings answer 404.
  const access = await assertBookingAccess(req, req.params.bookingId);
  const booking = await Booking.findById(access._id).populate('playerId', 'name email phone avatarUrl').lean();
  if (!booking) throw new NotFoundError('Booking not found');
  res.json(new ApiResponse(200, { booking }));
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

export const updateBookingStatus = asyncHandler(async (req: Request, res: Response) => {
  const { bookingId } = req.params;
  const { status, paymentStatus } = updateStatusSchema.parse(req.body ?? {});

  const booking = await assertBookingAccess(req, bookingId);

  // Terminal states cannot be revived or rewritten (e.g. a cancelled booking re-confirmed).
  if (booking.status === 'cancelled') {
    throw new ConflictError('BOOKING_CLOSED', 'A cancelled booking cannot be modified');
  }
  if (booking.status === 'completed' && status && status !== 'completed') {
    throw new ConflictError('BOOKING_CLOSED', 'A completed booking cannot change status');
  }
  if (booking.paymentStatus === 'refunded' && paymentStatus) {
    throw new ConflictError('BOOKING_REFUNDED', 'The payment status of a refunded booking cannot be changed');
  }

  if (booking.category === 'maintenance') {
    if (status === 'completed' || paymentStatus === 'paid') {
      throw new ApiError(400, 'Maintenance block cannot be paid or marked as completed');
    }
  }

  if (status) booking.status = status;
  if (paymentStatus) booking.paymentStatus = paymentStatus;
  await booking.save();

  if (status === 'completed' || status === 'confirmed') {
    await Slot.updateMany(
      { $or: [{ bookingId: booking._id }, ...(booking.slotId ? [{ _id: booking.slotId }] : [])] },
      { status: 'booked' }
    );
  } else if (status === 'cancelled') {
    await Slot.updateMany(
      {
        $or: [
          { bookingId: booking._id },
          ...(booking.slotId ? [{ _id: booking.slotId }] : []),
          {
            venueId: booking.venueId,
            date: booking.date,
            startTime: { $gte: booking.startTime },
            endTime: { $lte: booking.endTime },
          },
        ],
      },
      {
        status: 'available',
        bookingId: null,
        reservedBy: null,
        reservedUntil: null,
      }
    );
  }

  res.json(new ApiResponse(200, { booking }, 'Booking status updated successfully'));
});
