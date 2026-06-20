import { Slot } from '../models/Slot.model';
import { Pitch } from '../models/Pitch.model';
import { PlatformConfig } from '../models/PlatformConfig.model';
import { Types } from 'mongoose';

interface BulkSlotInput {
  pitchId: string;
  venueId: string;
  startDate: string;   // YYYY-MM-DD
  endDate: string;     // YYYY-MM-DD
  openHour: number;    // e.g. 6
  closeHour: number;   // e.g. 24
  slotDurationMinutes: number; // e.g. 60
}

function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().split('T')[0];
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export async function generateSlotsBulk(input: BulkSlotInput): Promise<number> {
  const config = await PlatformConfig.findOne().lean();
  const nightStartHour = config?.nightRateStartHour ?? 18;

  const pitch = await Pitch.findById(input.pitchId).lean();
  if (!pitch) throw new Error('Pitch not found');

  const docs = [];
  let current = input.startDate;

  while (current <= input.endDate) {
    let hour = input.openHour;
    while (hour + input.slotDurationMinutes / 60 <= input.closeHour) {
      const nextHour = hour + input.slotDurationMinutes / 60;
      const isNight = hour >= nightStartHour;
      const price = isNight ? pitch.defaultNightRate : pitch.defaultDayRate;

      const exists = await Slot.exists({
        pitchId: input.pitchId,
        date: current,
        startTime: `${pad(hour)}:00`,
      });

      if (!exists) {
        docs.push({
          pitchId: new Types.ObjectId(input.pitchId),
          venueId: new Types.ObjectId(input.venueId),
          date: current,
          startTime: `${pad(hour)}:00`,
          endTime: `${pad(nextHour % 24)}:00`,
          durationMinutes: input.slotDurationMinutes,
          price,
          isNightRate: isNight,
          status: 'available',
        });
      }

      hour += input.slotDurationMinutes / 60;
    }
    current = addDays(current, 1);
  }

  if (docs.length) await Slot.insertMany(docs, { ordered: false });
  return docs.length;
}
