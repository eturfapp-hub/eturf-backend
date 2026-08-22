import cron from 'node-cron';
import { Booking } from '../models/Booking.model';
import { Venue } from '../models/Venue.model';

export function registerWeeklyStatsJob(): void {
  // Monday 9am BDT = Monday 03:00 UTC
  cron.schedule('0 3 * * 1', async () => {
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
  });
}
