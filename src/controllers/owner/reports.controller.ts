import { Request, Response, NextFunction } from 'express';
import { Booking } from '../../models/Booking.model';
import { Venue } from '../../models/Venue.model';

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export async function getReportSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const period = (req.query.period as string) ?? 'week';
    const days = period === 'month' ? 30 : 7;

    const myVenues = await Venue.find({ ownerId: req.user!._id }).select('_id').lean();
    const venueIds = myVenues.map((v) => v._id);

    const currentStart = daysAgo(days);
    const prevStart = daysAgo(days * 2);

    const [current, previous] = await Promise.all([
      Booking.aggregate([
        {
          $match: {
            venueId: { $in: venueIds },
            createdAt: { $gte: currentStart },
            status: { $in: ['confirmed', 'completed'] },
          },
        },
        { $group: { _id: null, revenue: { $sum: '$ownerPayout' }, bookings: { $sum: 1 } } },
      ]).then((r) => r[0] ?? { revenue: 0, bookings: 0 }),
      Booking.aggregate([
        {
          $match: {
            venueId: { $in: venueIds },
            createdAt: { $gte: prevStart, $lt: currentStart },
            status: { $in: ['confirmed', 'completed'] },
          },
        },
        { $group: { _id: null, revenue: { $sum: '$ownerPayout' }, bookings: { $sum: 1 } } },
      ]).then((r) => r[0] ?? { revenue: 0, bookings: 0 }),
    ]);

    const revenueTrend =
      previous.revenue > 0
        ? parseFloat((((current.revenue - previous.revenue) / previous.revenue) * 100).toFixed(1))
        : 0;
    const bookingsTrend =
      previous.bookings > 0
        ? parseFloat((((current.bookings - previous.bookings) / previous.bookings) * 100).toFixed(1))
        : 0;

    res.json({
      period,
      revenue: current.revenue,
      bookings: current.bookings,
      revenueTrend,
      bookingsTrend,
    });
  } catch (err) {
    next(err);
  }
}

export async function getWeeklyChart(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const myVenues = await Venue.find({ ownerId: req.user!._id }).select('_id').lean();
    const venueIds = myVenues.map((v) => v._id);

    const weekStart = daysAgo(6);

    const raw = await Booking.aggregate([
      {
        $match: {
          venueId: { $in: venueIds },
          createdAt: { $gte: weekStart },
          status: { $in: ['confirmed', 'completed'] },
        },
      },
      {
        $group: {
          _id: { $dayOfWeek: '$createdAt' },
          revenue: { $sum: '$ownerPayout' },
          bookings: { $sum: 1 },
        },
      },
    ]);

    const chart = Array.from({ length: 7 }, (_, i) => {
      const dayOfWeek = ((new Date().getDay() - 6 + i + 7) % 7) + 1;
      const found = raw.find((r) => r._id === dayOfWeek);
      return {
        day: DAY_NAMES[(dayOfWeek + 5) % 7],
        revenue: found?.revenue ?? 0,
        bookings: found?.bookings ?? 0,
      };
    });

    res.json({ chart });
  } catch (err) {
    next(err);
  }
}

export async function getTopGrounds(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const myVenues = await Venue.find({ ownerId: req.user!._id }).lean();
    const venueIds = myVenues.map((v) => v._id);

    const stats = await Booking.aggregate([
      {
        $match: {
          venueId: { $in: venueIds },
          status: { $in: ['confirmed', 'completed'] },
        },
      },
      {
        $group: {
          _id: '$venueId',
          totalRevenue: { $sum: '$ownerPayout' },
          totalBookings: { $sum: 1 },
        },
      },
      { $sort: { totalRevenue: -1 } },
    ]);

    const grounds = stats.map((s) => {
      const venue = myVenues.find((v) => v._id.toString() === s._id.toString());
      return {
        venueId: s._id,
        name: venue?.name ?? 'Unknown',
        coverImage: venue?.coverImage ?? '',
        totalRevenue: s.totalRevenue,
        totalBookings: s.totalBookings,
        avgRating: venue?.avgRating ?? 0,
      };
    });

    res.json({ grounds });
  } catch (err) {
    next(err);
  }
}

export async function getTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page = '1', limit = '20' } = req.query as Record<string, string>;
    const myVenues = await Venue.find({ ownerId: req.user!._id }).select('_id').lean();
    const venueIds = myVenues.map((v) => v._id);

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [transactions, total] = await Promise.all([
      Booking.find({
        venueId: { $in: venueIds },
        status: { $in: ['confirmed', 'completed'] },
      })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Booking.countDocuments({
        venueId: { $in: venueIds },
        status: { $in: ['confirmed', 'completed'] },
      }),
    ]);

    res.json({ transactions, total, page: parseInt(page) });
  } catch (err) {
    next(err);
  }
}
