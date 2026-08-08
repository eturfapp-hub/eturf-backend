import { Request, Response } from 'express';
import { Booking } from '../../models/Booking.model';
import { Venue } from '../../models/Venue.model';
import { Slot } from '../../models/Slot.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { getEffectiveOwnerId } from '../../utils/authHelpers';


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

export const getDashboard = asyncHandler(async (req: Request, res: Response) => {
  // getEffectiveOwnerId is now async — resolves via StaffAssignment for staff users
  const ownerId = await getEffectiveOwnerId(req);
  const myVenues = await Venue.find({ ownerId }).select('_id name').lean();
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

  res.json(new ApiResponse(200, {
    today: { bookings: todayBookings, revenue: todayRevenue },
    week: { bookings: weekBookings, revenue: weekRevenue },
    occupancyRate,
    totalVenues: myVenues.length,
  }));
});

export const getRecentBookings = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = await getEffectiveOwnerId(req);
  const myVenues = await Venue.find({ ownerId }).select('_id').lean();
  const venueIds = myVenues.map((v) => v._id);

  const bookings = await Booking.find({
    venueId: { $in: venueIds },
    status: { $in: ['confirmed', 'completed'] },
  })
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();

  res.json(new ApiResponse(200, { bookings }));
});
