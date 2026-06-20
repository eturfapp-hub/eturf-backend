import { Request, Response, NextFunction } from 'express';
import { Booking } from '../../models/Booking.model';
import { Venue } from '../../models/Venue.model';
import { Slot } from '../../models/Slot.model';

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const myVenues = await Venue.find({ ownerId: req.user!._id }).select('_id name').lean();
    const venueIds = myVenues.map((v) => v._id);

    const todayStart = startOfDay(new Date());
    const weekStart = daysAgo(7);

    const [todayBookings, weekBookings, todayRevenue, weekRevenue, totalSlots, bookedSlots] =
      await Promise.all([
        Booking.countDocuments({
          venueId: { $in: venueIds },
          createdAt: { $gte: todayStart },
          status: { $in: ['confirmed', 'completed'] },
        }),
        Booking.countDocuments({
          venueId: { $in: venueIds },
          createdAt: { $gte: weekStart },
          status: { $in: ['confirmed', 'completed'] },
        }),
        Booking.aggregate([
          {
            $match: {
              venueId: { $in: venueIds },
              createdAt: { $gte: todayStart },
              status: { $in: ['confirmed', 'completed'] },
            },
          },
          { $group: { _id: null, total: { $sum: '$ownerPayout' } } },
        ]).then((r) => r[0]?.total ?? 0),
        Booking.aggregate([
          {
            $match: {
              venueId: { $in: venueIds },
              createdAt: { $gte: weekStart },
              status: { $in: ['confirmed', 'completed'] },
            },
          },
          { $group: { _id: null, total: { $sum: '$ownerPayout' } } },
        ]).then((r) => r[0]?.total ?? 0),
        Slot.countDocuments({ venueId: { $in: venueIds } }),
        Slot.countDocuments({ venueId: { $in: venueIds }, status: 'booked' }),
      ]);

    const occupancyRate = totalSlots > 0 ? parseFloat(((bookedSlots / totalSlots) * 100).toFixed(1)) : 0;

    res.json({
      today: { bookings: todayBookings, revenue: todayRevenue },
      week: { bookings: weekBookings, revenue: weekRevenue },
      occupancyRate,
      totalVenues: myVenues.length,
    });
  } catch (err) {
    next(err);
  }
}

export async function getRecentBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const myVenues = await Venue.find({ ownerId: req.user!._id }).select('_id').lean();
    const venueIds = myVenues.map((v) => v._id);

    const bookings = await Booking.find({
      venueId: { $in: venueIds },
      status: { $in: ['confirmed', 'completed'] },
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    res.json({ bookings });
  } catch (err) {
    next(err);
  }
}
