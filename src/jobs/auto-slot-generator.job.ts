import cron from 'node-cron';
import { Venue } from '../models/Venue.model';
import { Pitch } from '../models/Pitch.model';
import { generateSlotsBulk } from '../services/slot.service';
import { addDaysToDateStr, dhakaDateStr, DHAKA_TZ } from '../utils/dhakaTime';
import { logger } from '../utils/logger';
import { captureException } from '../utils/monitoring';

function parseHour(timeStr?: string, isEnd: boolean = false): number {
  if (!timeStr) return isEnd ? 24 : 6;
  const h = parseInt(timeStr.split(':')[0], 10);
  if (isNaN(h)) return isEnd ? 24 : 6;
  if (h === 0 && isEnd) return 24;
  return h;
}

export async function runAutoSlotGeneratorNow(): Promise<number> {
  try {
    logger.info('auto-slot-generator: running');
    const activeVenues = await Venue.find({ status: 'active', autoGenerateSlots: { $ne: false } }).lean();

    const startDate = dhakaDateStr();
    const endDate = addDaysToDateStr(startDate, 14); // 14-day rolling window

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

    logger.info('auto-slot-generator: finished', { slotsCreated: totalGenerated, activeVenues: activeVenues.length });
    return totalGenerated;
  } catch (err) {
    logger.error('auto-slot-generator job failed', { err });
    captureException(err, { job: 'auto-slot-generator' });
    return 0;
  }
}

export function registerAutoSlotGeneratorJob(): void {
  // Daily at 01:00 Dhaka time. Deliberately NOT run at boot (ET-048): every restart or deploy would regenerate
  // for every venue. Slots already created persist; owners can also generate on demand.
  cron.schedule('0 1 * * *', async () => {
    await runAutoSlotGeneratorNow();
  }, { timezone: DHAKA_TZ });
}
