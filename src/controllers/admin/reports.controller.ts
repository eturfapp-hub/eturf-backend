import { Request, Response } from 'express';
import { Booking } from '../../models/Booking.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d;
}

export const getRevenueAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const period = (req.query.period as string) ?? 'month';
  const days = period === 'week' ? 7 : period === 'year' ? 365 : 30;
  const since = daysAgo(days);

  const matchStage = { status: 'completed', category: { $ne: 'maintenance' }, createdAt: { $gte: since } };

  const [totals, byCity] = await Promise.all([
    Booking.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: null,
          totalGrossBookingValue: { $sum: '$totalAmount' },
          totalCommission: { $sum: '$platformFee' },
          totalOwnerPayout: { $sum: '$ownerPayout' },
          totalBookings: { $sum: 1 },
        },
      },
    ]).then((r) => r[0] ?? { totalGrossBookingValue: 0, totalCommission: 0, totalOwnerPayout: 0, totalBookings: 0 }),
    Booking.aggregate([
      { $match: matchStage },
      {
        $lookup: { from: 'venues', localField: 'venueId', foreignField: '_id', as: 'venue' },
      },
      { $unwind: '$venue' },
      {
        $group: {
          _id: '$venue.city',
          grossBookingValue: { $sum: '$totalAmount' },
          commission: { $sum: '$platformFee' },
          bookings: { $sum: 1 },
        },
      },
      { $sort: { grossBookingValue: -1 } },
    ]),
  ]);

  res.json(new ApiResponse(200, {
    period,
    totals,
    byCity: byCity.map((c) => ({ city: c._id ?? 'Unknown', ...c })),
  }));
});

export const exportTransactions = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = req.query as Record<string, string>;

  const filter: Record<string, any> = { status: { $in: ['confirmed', 'completed'] } };
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }

  const transactions = await Booking.find(filter).sort({ createdAt: -1 }).lean();

  if (req.query.format === 'csv') {
    const header = 'bookingRef,venueName,date,totalAmount,platformFee,taxesFees,ownerPayout,paymentStatus,status\n';
    const rows = transactions
      .map((t) =>
        [t.bookingRef, t.venueName, t.date, t.totalAmount, t.platformFee, t.taxesFees ?? 0, t.ownerPayout, t.paymentStatus, t.status]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="transactions.csv"');
    res.send(header + rows);
    return;
  }

  res.json(new ApiResponse(200, { transactions, total: transactions.length }));
});
