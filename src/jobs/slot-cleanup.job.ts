import cron from 'node-cron';
import { Slot } from '../models/Slot.model';

export function registerSlotCleanupJob(): void {
  cron.schedule('0 * * * *', async () => {
    try {
      const result = await Slot.updateMany(
        { status: 'reserved', reservedUntil: { $lt: new Date() } },
        { status: 'available', reservedBy: null, reservedUntil: null, bookingId: null }
      );
      if (result.modifiedCount > 0) {
        console.log(`slot-cleanup: freed ${result.modifiedCount} stale reserved slots`);
      }
    } catch (err) {
      console.error('slot-cleanup job error:', err);
    }
  });
}
