import cron from 'node-cron';
import mongoose from 'mongoose';
import { Booking } from '../models/Booking.model';
import { Slot } from '../models/Slot.model';
import { sendNotification } from '../services/notification.service';
import { releaseCouponUse, releasePointsUse } from '../services/booking.service';
import { emitSlotUpdate } from '../socket/slot.socket';
import { logger } from '../utils/logger';
import { captureException } from '../utils/monitoring';

/**
 * Releases one unpaid booking whose payment window has closed. The check and the release are one
 * transaction on the booking itself, so a payment that lands first, a manual cancel, or a second
 * overlapping run all make this a no-op instead of cancelling a paid booking or freeing a slot twice.
 * Returns true when this call released it.
 */
export async function releaseExpiredBooking(bookingId: string, now: Date = new Date()): Promise<boolean> {
  let wasSubmitted = false;
  const booking = await mongoose.connection.transaction(async (session) => {
    wasSubmitted = false;
    const found = await Booking.findOne({
      _id: bookingId,
      status: 'pending_payment',
      paymentExpiry: { $lt: now },
    }).session(session);
    if (!found) return null;

    wasSubmitted = found.paymentStatus === 'submitted';
    found.status = 'cancelled';
    found.cancelledBy = 'system';
    // A payment nobody checked in time is not a payment: the player is told to contact support with the ID.
    found.paymentStatus = 'unpaid';
    await found.save({ session });

    // Only free the slot if it is still held by this booking.
    if (found.slotId) {
      await Slot.updateOne(
        { _id: found.slotId, bookingId: found._id },
        { $set: { status: 'available', bookingId: null, reservedBy: null, reservedUntil: null } },
        { session }
      );
    }
    await releaseCouponUse(found.couponCode, session);
    await releasePointsUse(found, session);
    return found;
  });
  if (!booking) return false;

  sendNotification(
    booking.playerId,
    'payment_expiry',
    'Slot Released',
    wasSubmitted
      ? `Your booking for ${booking.date} was released because your payment could not be verified in time. If you did pay, contact support with your transaction ID (${booking.trxId ?? 'see your booking'}).`
      : `Your reservation for ${booking.date} expired. The slot is now available again.`,
    { refId: booking.bookingRef, refType: 'booking' }
  ).catch(() => {});

  if (booking.slotId) {
    emitSlotUpdate(booking.venueId.toString(), booking.slotId.toString(), 'available', booking.date);
  }
  return true;
}

/** Releases every unpaid booking past its window. Returns how many this run released. */
export async function expirePendingBookings(now: Date = new Date()): Promise<number> {
  const due = await Booking.find({ status: 'pending_payment', paymentExpiry: { $lt: now } }).select('_id').lean();
  let released = 0;
  for (const { _id } of due) {
    try {
      if (await releaseExpiredBooking(String(_id), now)) released++;
    } catch (err) {
      // One bad booking must not stop the rest of the sweep; it is retried on the next run.
      logger.error('payment-expiry: could not release booking', { bookingId: String(_id), err });
      captureException(err, { job: 'payment-expiry', bookingId: String(_id) });
    }
  }
  return released;
}

export function registerPaymentExpiryJob(): void {
  cron.schedule('* * * * *', async () => {
    try {
      await expirePendingBookings();
    } catch (err) {
      logger.error('payment-expiry job failed', { err });
      captureException(err, { job: 'payment-expiry' });
    }
  });
}
