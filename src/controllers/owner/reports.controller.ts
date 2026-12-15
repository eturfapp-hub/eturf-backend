import { Request, Response } from 'express';
import { Booking } from '../../models/Booking.model';
import { Venue } from '../../models/Venue.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { getEffectiveOwnerId } from '../../utils/authHelpers';
import { DHAKA_TZ, dhakaDayOfWeek, dhakaDaysAgoStart } from '../../utils/dhakaTime';


function daysAgo(n: number): Date {
  return dhakaDaysAgoStart(n);
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const getReportSummary = asyncHandler(async (req: Request, res: Response) => {
  const period = (req.query.period as string) ?? 'week';
  const days = period === 'month' ? 30 : 7;

  // getEffectiveOwnerId is now async
  const ownerId = await getEffectiveOwnerId(req);
  const myVenues = await Venue.find({ ownerId }).select('_id').lean();
  const venueIds = myVenues.map((v) => v._id);

  const currentStart = daysAgo(days);
  const prevStart = daysAgo(days * 2);

  const [current, previous] = await Promise.all([
    Booking.aggregate([
      {
        $match: {
          venueId: { $in: venueIds },
          createdAt: { $gte: currentStart },
          status: 'completed',
          category: { $ne: 'maintenance' },
        },
      },
      { $group: { _id: null, revenue: { $sum: '$ownerPayout' }, bookings: { $sum: 1 } } },
    ]).then((r) => r[0] ?? { revenue: 0, bookings: 0 }),
    Booking.aggregate([
      {
        $match: {
          venueId: { $in: venueIds },
          createdAt: { $gte: prevStart, $lt: currentStart },
          status: 'completed',
          category: { $ne: 'maintenance' },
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

  res.json(new ApiResponse(200, {
    period,
    revenue: current.revenue,
    bookings: current.bookings,
    revenueTrend,
    bookingsTrend,
  }));
});

export const getWeeklyChart = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = await getEffectiveOwnerId(req);
  const myVenues = await Venue.find({ ownerId }).lean();
  const venueIds = myVenues.map((v) => v._id);

  const weekStart = dhakaDaysAgoStart(6);

  const raw = await Booking.aggregate([
    {
      $match: {
        venueId: { $in: venueIds },
        createdAt: { $gte: weekStart },
        status: 'completed',
        category: { $ne: 'maintenance' },
      },
    },
    {
      $group: {
        _id: { $dayOfWeek: { date: '$createdAt', timezone: DHAKA_TZ } },
        revenue: { $sum: '$ownerPayout' },
        bookings: { $sum: 1 },
      },
    },
  ]);

  const chart = Array.from({ length: 7 }, (_, i) => {
    const dayOfWeek = ((dhakaDayOfWeek() - 6 + i + 7) % 7) + 1;
    const found = raw.find((r) => r._id === dayOfWeek);
    return {
      day: DAY_NAMES[dayOfWeek - 1], // Mongo $dayOfWeek: 1 = Sunday
      revenue: found?.revenue ?? 0,
      bookings: found?.bookings ?? 0,
    };
  });

  res.json(new ApiResponse(200, { chart }));
});

export const getTopGrounds = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = await getEffectiveOwnerId(req);
  const myVenues = await Venue.find({ ownerId }).lean();
  const venueIds = myVenues.map((v) => v._id);

  const stats = await Booking.aggregate([
    {
      $match: {
        venueId: { $in: venueIds },
        status: 'completed',
        category: { $ne: 'maintenance' },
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

  res.json(new ApiResponse(200, { grounds }));
});

export const getTransactions = asyncHandler(async (req: Request, res: Response) => {
  const { page = '1', limit = '20' } = req.query as Record<string, string>;
  const ownerId = await getEffectiveOwnerId(req);
  const myVenues = await Venue.find({ ownerId }).select('_id').lean();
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

  res.json(new ApiResponse(200, { transactions, total, page: parseInt(page) }));
});
