import { Request, Response } from 'express';
import { z } from 'zod';
import { Booking } from '../../models/Booking.model';
import { Slot } from '../../models/Slot.model';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { sendNotification } from '../../services/notification.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';
import { getEffectiveOwnerId, getAccessibleVenueIds } from '../../utils/authHelpers';


const manualBookingSchema = z.object({
  pitchId: z.string(),
  venueId: z.string(),
  slotId: z.string(),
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

  const venueIds = await getAccessibleVenueIds(req);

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
    Booking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    Booking.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { bookings, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const createManualBooking = asyncHandler(async (req: Request, res: Response) => {
  const body = manualBookingSchema.parse(req.body);

  const effectiveOwnerId = await getEffectiveOwnerId(req, body.venueId);
  const [venue, pitch] = await Promise.all([
    Venue.findOne({ _id: body.venueId, ownerId: effectiveOwnerId }).lean(),
    Pitch.findById(body.pitchId).lean(),
  ]);
  if (!venue) throw new NotFoundError('Venue not found');
  if (!pitch) throw new NotFoundError('Pitch not found');

  const isMaintenance = body.category === 'maintenance';
  const finalRate = isMaintenance ? 0 : body.rate;

  const booking = await Booking.create({
    bookingRef: generateRef(),
    playerId: req.user!._id,
    venueId: venue._id,
    pitchId: pitch._id,
    slotId: body.slotId,
    venueName: venue.name,
    venueAddress: venue.address,
    pitchName: pitch.name,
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

  await Slot.findByIdAndUpdate(body.slotId, { status: 'booked', bookingId: booking._id });

  res.status(201).json(new ApiResponse(201, { booking }));
});

async function assertOwnsBookingVenue(venueId: string, req: Request): Promise<void> {
  const ownerId = await getEffectiveOwnerId(req, venueId);
  const venue = await Venue.findOne({ _id: venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Booking not found');
}

export const getBookingReceipt = asyncHandler(async (req: Request, res: Response) => {
  const booking = await Booking.findById(req.params.bookingId).lean();
  if (!booking) throw new NotFoundError('Booking not found');
  await assertOwnsBookingVenue(booking.venueId.toString(), req);
  res.json(new ApiResponse(200, { booking }));
});

export const notifyPlayer = asyncHandler(async (req: Request, res: Response) => {
  const { bookingId } = req.params;
  const { title, message } = req.body as { title?: string; message?: string };
  const booking = await Booking.findById(bookingId).lean();
  if (!booking) throw new NotFoundError('Booking not found');
  await assertOwnsBookingVenue(booking.venueId.toString(), req);

  await sendNotification(
    booking.playerId,
    'booking_confirmed',
    title || 'Update regarding your booking',
    message || `Message from ${booking.venueName}: Your booking is confirmed.`,
    { refId: bookingId, refType: 'booking' }
  );

  res.json(new ApiResponse(200, null, 'Notification sent to player'));
});

export const updateBookingStatus = asyncHandler(async (req: Request, res: Response) => {
  const { bookingId } = req.params;
  const { status, paymentStatus } = req.body as { status?: string; paymentStatus?: string };

  const booking = await Booking.findById(bookingId);
  if (!booking) throw new NotFoundError('Booking not found');
  await assertOwnsBookingVenue(booking.venueId.toString(), req);

  if (booking.category === 'maintenance') {
    if (status === 'completed' || paymentStatus === 'paid') {
      throw new ApiError(400, 'Maintenance block cannot be paid or marked as completed');
    }
  }

  if (status) booking.status = status as any;
  if (paymentStatus) booking.paymentStatus = paymentStatus as any;
  await booking.save();

  if (status === 'completed' || status === 'confirmed') {
    await Slot.findByIdAndUpdate(booking.slotId, { status: 'booked' });
  } else if (status === 'cancelled') {
    await Slot.findByIdAndUpdate(booking.slotId, {
      status: 'available',
      bookingId: null,
      reservedBy: null,
      reservedUntil: null,
    });
  }

  res.json(new ApiResponse(200, { booking }, 'Booking status updated successfully'));
});
