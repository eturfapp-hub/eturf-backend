import { Types } from 'mongoose';
import { Pitch } from '../models/Pitch.model';
import { Slot } from '../models/Slot.model';
import { Venue } from '../models/Venue.model';
import { dhakaDateStr, dhakaTimeStr } from '../utils/dhakaTime';

/**
 * Price propagation (ET-041, decisions D-09 and D-18).
 *
 * A rate change used to update only `Venue.dayRate/nightRate`, but slot generation takes a pitch's own default
 * rate first, so an approved change often changed nothing a player could see. These helpers make a change reach
 * the pitch defaults and the slots that are still for sale.
 *
 * Rules:
 * - Only slots that are `available` and have not started yet are repriced. Booked, reserved, blocked and past
 *   slots keep their price, so nobody who already saw or paid a price is affected.
 * - A booking records its own amount when it is created, so existing bookings never change.
 * - Weekend and peak pricing are deferred (D-09): day and night rates only.
 */

interface RepriceInput {
  venueId: Types.ObjectId | string;
  dayRate: number;
  nightRate: number;
  /** Limit the change to these pitches; omit for every pitch of the venue. */
  pitchIds?: Array<Types.ObjectId | string>;
  now?: Date;
}

/** Reprices future available slots. Returns how many were changed. */
export async function repriceFutureSlots(input: RepriceInput): Promise<number> {
  const now = input.now ?? new Date();
  const today = dhakaDateStr(now);
  const nowTime = dhakaTimeStr(now);
  const scope: Record<string, unknown> = {
    venueId: input.venueId,
    status: 'available',
    // a later date, or today but not yet started
    $or: [{ date: { $gt: today } }, { date: today, startTime: { $gt: nowTime } }],
  };
  if (input.pitchIds) scope.pitchId = { $in: input.pitchIds };

  const [day, night] = await Promise.all([
    Slot.updateMany({ ...scope, isNightRate: false, price: { $ne: input.dayRate } }, { $set: { price: input.dayRate } }),
    Slot.updateMany({ ...scope, isNightRate: true, price: { $ne: input.nightRate } }, { $set: { price: input.nightRate } }),
  ]);
  return day.modifiedCount + night.modifiedCount;
}

/**
 * A venue-wide rate change: sets the venue rates, makes every pitch default to them and reprices future
 * available slots. Returns the number of slots changed.
 */
export async function applyVenueRateChange(
  venueId: Types.ObjectId | string,
  dayRate: number,
  nightRate: number,
  now?: Date
): Promise<number> {
  await Venue.updateOne({ _id: venueId }, { $set: { dayRate, nightRate } });
  await Pitch.updateMany({ venueId }, { $set: { defaultDayRate: dayRate, defaultNightRate: nightRate } });
  return repriceFutureSlots({ venueId, dayRate, nightRate, now });
}

/** A change to one pitch's own default rates: reprices only that pitch's future available slots. */
export async function applyPitchRateChange(
  pitch: { _id: Types.ObjectId | string; venueId: Types.ObjectId | string; defaultDayRate: number; defaultNightRate: number },
  now?: Date
): Promise<number> {
  return repriceFutureSlots({
    venueId: pitch.venueId,
    pitchIds: [pitch._id],
    dayRate: pitch.defaultDayRate,
    nightRate: pitch.defaultNightRate,
    now,
  });
}
