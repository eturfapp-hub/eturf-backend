import cron from 'node-cron';
import { Booking } from '../models/Booking.model';
import { Venue } from '../models/Venue.model';
import { DHAKA_TZ } from '../utils/dhakaTime';

export function registerWeeklyStatsJob(): void {
  // Monday 9am Bangladesh time, independent of the server's timezone
  cron.schedule('0 9 * * 1', async () => {
    try {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const stats = await Booking.aggregate([
        {
          $match: {
            status: 'completed',
            category: { $ne: 'maintenance' },
            createdAt: { $gte: sevenDaysAgo },
          },
        },
        {
          $group: {
            _id: '$venueId',
            weeklyRevenue: { $sum: '$ownerPayout' },
            weeklyBookings: { $sum: 1 },
          },
        },
      ]);

      for (const stat of stats) {
        const totalRevenue = await Booking.aggregate([
          { $match: { venueId: stat._id, status: 'completed', category: { $ne: 'maintenance' } } },
          { $group: { _id: null, total: { $sum: '$ownerPayout' } } },
        ]);

        await Venue.updateOne(
          { _id: stat._id },
          { totalRevenue: totalRevenue[0]?.total ?? 0 }
        );
      }

      console.log('weekly-stats: updated revenue for', stats.length, 'venues');
    } catch (err) {
      console.error('weekly-stats job error:', err);
    }
  }, { timezone: DHAKA_TZ });
}
