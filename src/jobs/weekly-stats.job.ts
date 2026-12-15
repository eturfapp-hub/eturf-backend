import cron from 'node-cron';
import { Booking } from '../models/Booking.model';
import { Venue } from '../models/Venue.model';
import { DHAKA_TZ } from '../utils/dhakaTime';
import { logger } from '../utils/logger';
import { captureException } from '../utils/monitoring';

/**
 * Recomputes `Venue.totalRevenue` for every venue that had a completed booking in the last 7 days.
 * Two aggregations + one bulk write in total (was one aggregation and one update PER venue).
 */
export async function refreshVenueRevenueTotals(now: Date = new Date()): Promise<number> {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const recentVenueIds = await Booking.distinct('venueId', {
    status: 'completed',
    category: { $ne: 'maintenance' },
    createdAt: { $gte: sevenDaysAgo },
  });
  if (!recentVenueIds.length) return 0;

  const totals: Array<{ _id: unknown; total: number }> = await Booking.aggregate([
    { $match: { venueId: { $in: recentVenueIds }, status: 'completed', category: { $ne: 'maintenance' } } },
    { $group: { _id: '$venueId', total: { $sum: '$ownerPayout' } } },
  ]);
  const byVenue = new Map(totals.map((t) => [String(t._id), t.total]));

  await Venue.bulkWrite(
    recentVenueIds.map((id) => ({
      updateOne: { filter: { _id: id }, update: { $set: { totalRevenue: byVenue.get(String(id)) ?? 0 } } },
    }))
  );
  return recentVenueIds.length;
}

export function registerWeeklyStatsJob(): void {
  // Monday 9am Bangladesh time, independent of the server's timezone
  cron.schedule('0 9 * * 1', async () => {
    try {
      const updated = await refreshVenueRevenueTotals();
      logger.info('weekly-stats: updated revenue', { venues: updated });
    } catch (err) {
      logger.error('weekly-stats job failed', { err });
      captureException(err, { job: 'weekly-stats' });
    }
  }, { timezone: DHAKA_TZ });
}
