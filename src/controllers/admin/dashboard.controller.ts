import { Request, Response } from 'express';
import { User } from '../../models/User.model';
import { Venue } from '../../models/Venue.model';
import { Booking } from '../../models/Booking.model';
import { OwnerApplication } from '../../models/OwnerApplication.model';
import { PricingChangeRequest } from '../../models/PricingChangeRequest.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d;
}

export const getAdminDashboard = asyncHandler(async (_req: Request, res: Response) => {
  const weekStart = daysAgo(7);

  const [
    totalUsers,
    totalOwners,
    totalVenues,
    activeVenues,
    pendingVenues,
    totalBookingsCount,
    weekBookingsCount,
    revenueAgg,
    weekRevenueAgg,
    pendingOwnerApplications,
    pendingPricingRequests,
    recentBookings,
  ] = await Promise.all([
    User.countDocuments({ role: 'player' }),
    User.countDocuments({ role: 'owner' }),
    Venue.countDocuments({}),
    Venue.countDocuments({ status: 'active', isApproved: true }),
    Venue.countDocuments({ status: 'pending' }),
    Booking.countDocuments({ status: { $in: ['confirmed', 'completed'] } }),
    Booking.countDocuments({ status: { $in: ['confirmed', 'completed'] }, createdAt: { $gte: weekStart } }),
    Booking.aggregate([
      { $match: { status: 'completed', category: { $ne: 'maintenance' } } },
      { $group: { _id: null, gross: { $sum: '$totalAmount' }, commission: { $sum: '$platformFee' } } },
    ]).then((r) => r[0] ?? { gross: 0, commission: 0 }),
    Booking.aggregate([
      { $match: { status: 'completed', category: { $ne: 'maintenance' }, createdAt: { $gte: weekStart } } },
      { $group: { _id: null, gross: { $sum: '$totalAmount' }, commission: { $sum: '$platformFee' } } },
    ]).then((r) => r[0] ?? { gross: 0, commission: 0 }),
    OwnerApplication.countDocuments({ status: 'pending' }),
    PricingChangeRequest.countDocuments({ status: 'pending' }),
    Booking.find({ status: { $in: ['confirmed', 'completed'] } }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  res.json(new ApiResponse(200, {
    kpis: {
      totalUsers,
      totalOwners,
      totalVenues,
      activeVenues,
      pendingVenues,
      totalBookings: totalBookingsCount,
      weekBookings: weekBookingsCount,
      totalGrossBookingValue: revenueAgg.gross,
      totalCommission: revenueAgg.commission,
      weekGrossBookingValue: weekRevenueAgg.gross,
      weekCommission: weekRevenueAgg.commission,
    },
    ownerRequests: {
      pendingOwnerApplications,
      pendingPricingRequests,
    },
    recentBookings,
  }));
});
