import cron from 'node-cron';
import { Venue } from '../models/Venue.model';
import { Pitch } from '../models/Pitch.model';
import { generateSlotsBulk } from '../services/slot.service';

export function registerAutoSlotGeneratorJob(): void {
  // Run daily at 1:00 AM server time
  cron.schedule('0 1 * * *', async () => {
    try {
      console.log('auto-slot-generator: starting daily slot generation job...');
      const activeVenues = await Venue.find({ status: 'active', autoGenerateSlots: { $ne: false } }).lean();
      
      const today = new Date();
      const startDate = today.toISOString().split('T')[0];
      const future = new Date(today);
      future.setDate(future.getDate() + 14); // 14-day rolling window
      const endDate = future.toISOString().split('T')[0];

      let totalGenerated = 0;

      for (const venue of activeVenues) {
        const pitches = await Pitch.find({ venueId: venue._id, isActive: { $ne: false } }).lean();
        for (const pitch of pitches) {
          const generated = await generateSlotsBulk({
            pitchId: pitch._id.toString(),
            venueId: venue._id.toString(),
            startDate,
            endDate,
            openHour: 6,
            closeHour: 24,
            slotDurationMinutes: 60,
          });
          totalGenerated += generated;
        }
      }

      console.log(`auto-slot-generator: created ${totalGenerated} slots across ${activeVenues.length} active venues`);
    } catch (err) {
      console.error('auto-slot-generator job error:', err);
    }
  });
}
