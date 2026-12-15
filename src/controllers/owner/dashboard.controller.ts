import { Request, Response } from 'express';
import { Booking } from '../../models/Booking.model';
import { Slot } from '../../models/Slot.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { getVenueScope, redactBookingFinancials } from '../../utils/authHelpers';
import { addDaysToDateStr, dhakaDateStr } from '../../utils/dhakaTime';


function daysAgoStr(n: number): string {
  return addDaysToDateStr(dhakaDateStr(), -n);
}

export const getDashboard = asyncHandler(async (req: Request, res: Response) => {
  // Owners see all their venues; staff only the venues they are assigned to, and revenue only where they hold
  // 'view_financials' (ET-052 / D-10). Without it the revenue figures are null, never zero, so a screen cannot show "0".
  const scope = await getVenueScope(req, '_id name');
  const myVenues = scope.venues;
  const venueIds = scope.venueIds;
  const financialVenueIds = scope.financialVenueIds;
  const seesRevenue = !scope.isStaff || financialVenueIds.length > 0;

  const todayDate = dhakaDateStr();
  const weekStartDate = daysAgoStr(7);

  const [todayBookings, weekBookings, todayRevenue, weekRevenue, totalSlots, bookedSlots] =
    await Promise.all([
      Booking.countDocuments({
        venueId: { $in: venueIds },
        date: todayDate,
        status: { $in: ['confirmed', 'completed'] },
      }),
      Booking.countDocuments({
        venueId: { $in: venueIds },
        date: { $gte: weekStartDate },
        status: { $in: ['confirmed', 'completed'] },
      }),
      Booking.aggregate([
        {
          $match: {
            venueId: { $in: financialVenueIds },
            date: todayDate,
            status: 'completed',
            category: { $ne: 'maintenance' },
          },
        },
        { $group: { _id: null, total: { $sum: '$ownerPayout' } } },
      ]).then((r) => r[0]?.total ?? 0),
      Booking.aggregate([
        {
          $match: {
            venueId: { $in: financialVenueIds },
            date: { $gte: weekStartDate },
            status: 'completed',
            category: { $ne: 'maintenance' },
          },
        },
        { $group: { _id: null, total: { $sum: '$ownerPayout' } } },
      ]).then((r) => r[0]?.total ?? 0),
      Slot.countDocuments({ venueId: { $in: venueIds } }),
      Slot.countDocuments({ venueId: { $in: venueIds }, status: 'booked' }),
    ]);

  const occupancyRate = totalSlots > 0 ? parseFloat(((bookedSlots / totalSlots) * 100).toFixed(1)) : 0;

  res.json(new ApiResponse(200, {
    today: { bookings: todayBookings, revenue: seesRevenue ? todayRevenue : null },
    week: { bookings: weekBookings, revenue: seesRevenue ? weekRevenue : null },
    canViewFinancials: seesRevenue,
    occupancyRate,
    totalVenues: myVenues.length,
  }));
});

export const getRecentBookings = asyncHandler(async (req: Request, res: Response) => {
  const scope = await getVenueScope(req);
  const venueIds = scope.venueIds;

  const bookings = await Booking.find({
    venueId: { $in: venueIds },
    status: { $in: ['confirmed', 'completed'] },
  })
    .populate('playerId', 'name email phone avatarUrl')
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();

  res.json(new ApiResponse(200, { bookings: bookings.map((b) => redactBookingFinancials(b, scope)) }));
});
