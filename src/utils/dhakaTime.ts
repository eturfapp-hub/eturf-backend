/**
 * Business-day helpers. eTurf operates in Bangladesh (Asia/Dhaka, UTC+6, no daylight saving),
 * so "today", "this week" and slot start times must be computed in Dhaka time, never in the
 * server's timezone (Vercel/Render run in UTC, where "today" is wrong from 00:00 to 06:00 BST).
 *
 * Slot dates are plain 'YYYY-MM-DD' strings and times zero-padded 'HH:mm' strings, so they
 * compare correctly as strings.
 */
export const DHAKA_TZ = 'Asia/Dhaka';
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

const pad = (n: number): string => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of the given instant, as seen in Dhaka. */
export function dhakaDateStr(at: Date = new Date()): string {
  return new Date(at.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/** 'HH:mm' of the given instant, as seen in Dhaka. */
export function dhakaTimeStr(at: Date = new Date()): string {
  const d = new Date(at.getTime() + DHAKA_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Add whole days to a 'YYYY-MM-DD' string (calendar arithmetic, timezone independent). */
export function addDaysToDateStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The instant at which the given Dhaka calendar day starts (00:00 BST). */
export function dhakaStartOfDay(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00+06:00`);
}

/** Start (00:00 BST) of the Dhaka day `n` days before today. */
export function dhakaDaysAgoStart(n: number, now: Date = new Date()): Date {
  return dhakaStartOfDay(addDaysToDateStr(dhakaDateStr(now), -n));
}

/** 0 = Sunday … 6 = Saturday, for the Dhaka calendar day of the given instant. */
export function dhakaDayOfWeek(at: Date = new Date()): number {
  return new Date(`${dhakaDateStr(at)}T00:00:00Z`).getUTCDay();
}

/** The instant a slot starts, from its stored Dhaka date and 'HH:mm' start time. */
export function slotStartInstant(date: string, startTime: string): Date {
  return new Date(`${date}T${startTime}:00+06:00`);
}

/** True when the slot has already started (or its date/time is malformed). */
export function hasSlotStarted(slot: { date: string; startTime: string }, now: Date = new Date()): boolean {
  const start = slotStartInstant(slot.date, slot.startTime);
  return Number.isNaN(start.getTime()) || start.getTime() <= now.getTime();
}

/** Mongo filter: slots that have not started yet (today's later slots, or any later date). */
export function upcomingSlotFilter(now: Date = new Date()) {
  const today = dhakaDateStr(now);
  const time = dhakaTimeStr(now);
  return {
    $or: [{ date: { $gt: today } }, { date: today, startTime: { $gt: time } }],
  };
}
