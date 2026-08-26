import cron from 'node-cron';
import { Booking } from '../models/Booking.model';
import { Slot } from '../models/Slot.model';
import { sendNotification } from '../services/notification.service';
import { emitSlotUpdate } from '../socket/slot.socket';

export function registerPaymentExpiryJob(): void {
  cron.schedule('* * * * *', async () => {
    try {
      const expired = await Booking.find({
        status: 'pending_payment',
        paymentExpiry: { $lt: new Date() },
      });

      for (const booking of expired) {
        await Slot.updateOne(
          { _id: booking.slotId },
          { status: 'available', bookingId: null, reservedBy: null, reservedUntil: null }
        );
        booking.status = 'cancelled';
        booking.cancelledBy = 'system';
        await booking.save();

        sendNotification(
          booking.playerId,
          'payment_expiry',
          'Slot Released',
          `Your reservation for ${booking.date} expired. The slot is now available again.`,
          { refId: booking.bookingRef, refType: 'booking' }
        ).catch(() => {});

        if (booking.slotId) {
          emitSlotUpdate(
            booking.venueId.toString(),
            booking.slotId.toString(),
            'available',
            booking.date
          );
        }
      }
    } catch (err) {
      console.error('payment-expiry job error:', err);
    }
  });
}
