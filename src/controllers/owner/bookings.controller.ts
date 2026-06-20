import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Booking } from '../../models/Booking.model';
import { Slot } from '../../models/Slot.model';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { cancelBooking } from '../../services/booking.service';
import { sendNotification } from '../../services/notification.service';
import { NotFoundError } from '../../middleware/errorHandler';

const manualBookingSchema = z.object({
  pitchId: z.string(),
  venueId: z.string(),
  slotId: z.string(),
  category: z.enum(['walk-in', 'maintenance']),
  teamName: z.string().default('Walk-in'),
  phone: z.string().optional(),
  paymentStatus: z.enum(['paid', 'unpaid']).default('unpaid'),
  rate: z.number().positive(),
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

export async function listOwnerBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { search, status, page = '1', limit = '20' } = req.query as Record<string, string>;

    const myVenues = await Venue.find({ ownerId: req.user!._id }).select('_id').lean();
    const venueIds = myVenues.map((v) => v._id);

    const filter: Record<string, any> = { venueId: { $in: venueIds } };
    if (status) filter.status = status;
    if (search) {
      filter.$or = [
        { bookingRef: new RegExp(search, 'i') },
        { venueName: new RegExp(search, 'i') },
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [bookings, total] = await Promise.all([
      Booking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
      Booking.countDocuments(filter),
    ]);

    res.json({ bookings, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    next(err);
  }
}

export async function createManualBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = manualBookingSchema.parse(req.body);

    const [venue, pitch] = await Promise.all([
      Venue.findOne({ _id: body.venueId, ownerId: req.user!._id }).lean(),
      Pitch.findById(body.pitchId).lean(),
    ]);
    if (!venue) throw new NotFoundError('Venue not found');
    if (!pitch) throw new NotFoundError('Pitch not found');

    await Slot.findByIdAndUpdate(body.slotId, { status: 'booked' });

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
      totalAmount: body.rate,
      platformFee: 0,
      ownerPayout: body.rate,
      status: 'confirmed',
      paymentStatus: body.paymentStatus,
      paymentMethod: 'cash',
      isManual: true,
    });

    res.status(201).json({ booking });
  } catch (err) {
    next(err);
  }
}

export async function getBookingReceipt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await Booking.findById(req.params.bookingId).lean();
    if (!booking) throw new NotFoundError('Booking not found');
    res.json({ booking });
  } catch (err) {
    next(err);
  }
}

export async function notifyPlayer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await Booking.findById(req.params.bookingId).lean();
    if (!booking) throw new NotFoundError('Booking not found');

    await sendNotification(
      booking.playerId,
      'booking_confirmed',
      'Message from venue',
      (req.body as { message?: string }).message ?? `Update regarding your booking at ${booking.venueName}`,
      { refId: booking.bookingRef, refType: 'booking' }
    );

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}
