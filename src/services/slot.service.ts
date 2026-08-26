import { Slot } from '../models/Slot.model';
import { Pitch } from '../models/Pitch.model';
import { Venue } from '../models/Venue.model';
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

  const venue = await Venue.findById(input.venueId).lean();
  const dayRate = pitch.defaultDayRate || venue?.dayRate || 1000;
  const nightRate = pitch.defaultNightRate || venue?.nightRate || 1500;

  // Fetch all existing slots in the given date range for this pitch in one query
  const existingSlots = await Slot.find(
    { pitchId: input.pitchId, date: { $gte: input.startDate, $lte: input.endDate } },
    { date: 1, startTime: 1 }
  ).lean();

  const existingSet = new Set(existingSlots.map((s) => `${s.date}_${s.startTime}`));

  const docs = [];
  let current = input.startDate;

  while (current <= input.endDate) {
    let hour = input.openHour;
    while (hour + input.slotDurationMinutes / 60 <= input.closeHour) {
      const nextHour = hour + input.slotDurationMinutes / 60;
      const isNight = hour >= nightStartHour;
      const price = isNight ? nightRate : dayRate;
      const startStr = `${pad(hour)}:00`;
      const key = `${current}_${startStr}`;

      if (!existingSet.has(key)) {
        docs.push({
          pitchId: new Types.ObjectId(input.pitchId),
          venueId: new Types.ObjectId(input.venueId),
          date: current,
          startTime: startStr,
          endTime: `${pad(nextHour % 24)}:00`,
          durationMinutes: input.slotDurationMinutes,
          price,
          isNightRate: isNight,
          status: 'available',
        });
        existingSet.add(key);
      }

      hour += input.slotDurationMinutes / 60;
    }
    current = addDays(current, 1);
  }

  if (docs.length) {
    try {
      await Slot.insertMany(docs, { ordered: false });
    } catch (err: any) {
      // Ignore duplicate key errors (code 11000 or writeErrors) from concurrent insertions
      if (err.code !== 11000 && !err.writeErrors) {
        throw err;
      }
    }
  }
  return docs.length;
}
