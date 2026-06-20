import mongoose from 'mongoose';
import { Slot } from '../models/Slot.model';
import { Booking } from '../models/Booking.model';
import { Venue } from '../models/Venue.model';
import { Pitch } from '../models/Pitch.model';
import { PlatformConfig } from '../models/PlatformConfig.model';
import { User } from '../models/User.model';
import { ConflictError, NotFoundError } from '../middleware/errorHandler';
import { emitSlotUpdate } from '../socket/slot.socket';
import { sendNotification } from './notification.service';
import { Types } from 'mongoose';

function generateRef(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  let ref = 'BK-';
  for (let i = 0; i < 6; i++) ref += chars[Math.floor(Math.random() * chars.length)];
  return ref;
}

interface CreateBookingInput {
  playerId: Types.ObjectId;
  slotId: string;
  paymentMethod: 'bkash' | 'nagad' | 'card' | 'cash';
}

export async function createBooking(input: CreateBookingInput) {
  const config = await PlatformConfig.findOne().lean();
  const expiryMinutes = config?.paymentExpiryMinutes ?? 15;
  const commissionRate = config?.commissionRate ?? 0.15;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const slot = await Slot.findOne({ _id: input.slotId, status: 'available' }).session(session);
    if (!slot) throw new ConflictError('SLOT_NOT_AVAILABLE', 'Slot is no longer available');

    const [venue, pitch] = await Promise.all([
      Venue.findById(slot.venueId).lean(),
      Pitch.findById(slot.pitchId).lean(),
    ]);
    if (!venue) throw new NotFoundError('Venue not found');
    if (!pitch) throw new NotFoundError('Pitch not found');

    const reservedUntil = new Date(Date.now() + expiryMinutes * 60 * 1000);
    slot.status = 'reserved';
    slot.reservedBy = input.playerId;
    slot.reservedUntil = reservedUntil;
    await slot.save({ session });

    const platformFee = Math.round(slot.price * commissionRate);
    const ownerPayout = slot.price - platformFee;

    const [booking] = await Booking.create(
      [
        {
          bookingRef: generateRef(),
          playerId: input.playerId,
          venueId: venue._id,
          pitchId: pitch._id,
          slotId: slot._id,
          venueName: venue.name,
          venueAddress: venue.address,
          pitchName: pitch.name,
          date: slot.date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          totalAmount: slot.price,
          platformFee,
          ownerPayout,
          status: 'pending_payment',
          paymentStatus: 'unpaid',
          paymentMethod: input.paymentMethod,
          paymentExpiry: reservedUntil,
          isManual: false,
        },
      ],
      { session }
    );

    slot.bookingId = booking._id as Types.ObjectId;
    await slot.save({ session });

    await session.commitTransaction();

    emitSlotUpdate(venue._id.toString(), slot._id.toString(), 'reserved', slot.date);

    return booking;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
}

export async function confirmPayment(bookingId: string, playerId: Types.ObjectId, paymentRef?: string) {
  const booking = await Booking.findOne({ _id: bookingId, playerId });
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.status !== 'pending_payment') {
    throw new ConflictError('INVALID_STATUS', 'Booking is not awaiting payment');
  }
  if (booking.paymentExpiry && booking.paymentExpiry < new Date()) {
    throw new ConflictError('PAYMENT_EXPIRED', 'Payment window has expired');
  }

  booking.status = 'confirmed';
  booking.paymentStatus = 'paid';
  if (paymentRef) booking.paymentRef = paymentRef;
  await booking.save();

  await Slot.findByIdAndUpdate(booking.slotId, {
    status: 'booked',
    reservedUntil: null,
    reservedBy: null,
  });

  await User.findByIdAndUpdate(playerId, { $inc: { totalBookings: 1 } });

  emitSlotUpdate(booking.venueId.toString(), booking.slotId.toString(), 'booked', booking.date);

  sendNotification(
    playerId,
    'booking_confirmed',
    'Booking Confirmed!',
    `Your slot at ${booking.venueName} on ${booking.date} is confirmed.`,
    { refId: booking.bookingRef, refType: 'booking' }
  ).catch(() => {});

  return booking;
}

export async function cancelBooking(bookingId: string, cancelledBy: Types.ObjectId, reason?: string) {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new NotFoundError('Booking not found');
  if (!['pending_payment', 'confirmed'].includes(booking.status)) {
    throw new ConflictError('INVALID_STATUS', 'Booking cannot be cancelled');
  }

  booking.status = 'cancelled';
  booking.cancelledBy = cancelledBy.toString();
  booking.cancelReason = reason ?? '';
  booking.paymentStatus = booking.paymentStatus === 'paid' ? 'refunded' : 'unpaid';
  await booking.save();

  await Slot.findByIdAndUpdate(booking.slotId, {
    status: 'available',
    bookingId: null,
    reservedBy: null,
    reservedUntil: null,
  });

  emitSlotUpdate(booking.venueId.toString(), booking.slotId.toString(), 'available', booking.date);

  sendNotification(
    booking.playerId,
    'booking_cancelled',
    'Booking Cancelled',
    `Your booking at ${booking.venueName} on ${booking.date} has been cancelled.`,
    { refId: booking.bookingRef, refType: 'booking' }
  ).catch(() => {});

  return booking;
}
