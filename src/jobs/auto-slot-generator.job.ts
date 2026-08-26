import cron from 'node-cron';
import { Venue } from '../models/Venue.model';
import { Pitch } from '../models/Pitch.model';
import { generateSlotsBulk } from '../services/slot.service';

function parseHour(timeStr?: string, isEnd: boolean = false): number {
  if (!timeStr) return isEnd ? 24 : 6;
  const h = parseInt(timeStr.split(':')[0], 10);
  if (isNaN(h)) return isEnd ? 24 : 6;
  if (h === 0 && isEnd) return 24;
  return h;
}

export async function runAutoSlotGeneratorNow(): Promise<number> {
  try {
    console.log('auto-slot-generator: running slot generation job...');
    const activeVenues = await Venue.find({ status: 'active', autoGenerateSlots: { $ne: false } }).lean();

    const today = new Date();
    const startDate = today.toISOString().split('T')[0];
    const future = new Date(today);
    future.setDate(future.getDate() + 14); // 14-day rolling window
    const endDate = future.toISOString().split('T')[0];

    let totalGenerated = 0;

    for (const venue of activeVenues) {
      const pitches = await Pitch.find({ venueId: venue._id, isActive: { $ne: false } }).lean();
      const openHour = parseHour(venue.slotStartTime, false);
      let closeHour = parseHour(venue.slotEndTime, true);
      if (closeHour <= openHour) closeHour = 24;

      for (const pitch of pitches) {
        const generated = await generateSlotsBulk({
          pitchId: pitch._id.toString(),
          venueId: venue._id.toString(),
          startDate,
          endDate,
          openHour,
          closeHour,
          slotDurationMinutes: 60,
        });
        totalGenerated += generated;
      }
    }

    console.log(`auto-slot-generator: created ${totalGenerated} slots across ${activeVenues.length} active venues`);
    return totalGenerated;
  } catch (err) {
    console.error('auto-slot-generator job error:', err);
    return 0;
  }
}

export function registerAutoSlotGeneratorJob(): void {
  // Run immediately on boot to ensure current rolling window is populated
  runAutoSlotGeneratorNow();

  // Run daily at 1:00 AM server time
  cron.schedule('0 1 * * *', async () => {
    await runAutoSlotGeneratorNow();
  });
}
