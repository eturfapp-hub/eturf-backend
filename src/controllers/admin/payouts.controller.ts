import { Request, Response } from 'express';
import { Payout } from '../../models/Payout.model';
import { Booking } from '../../models/Booking.model';
import { User } from '../../models/User.model';
import { PayoutMethod } from '../../models/PayoutMethod.model';
import { PlatformConfig } from '../../models/PlatformConfig.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { CalculatePayoutSchema } from '../../schemas/admin.schema';
import { nanoid } from 'nanoid';

export const listPayoutsAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { status, ownerId, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (status) filter.status = status;
  if (ownerId) filter.ownerId = ownerId;

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = parseInt(limit, 10) || 20;
  const skip = (pageNum - 1) * limitNum;

  const [payouts, total] = await Promise.all([
    Payout.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
    Payout.countDocuments(filter),
  ]);

  res.json(
    new ApiResponse(200, {
      payouts,
      total,
      page: pageNum,
      limit: limitNum,
    })
  );
});

export const calculatePayouts = asyncHandler(async (req: Request, res: Response) => {
  const { startDate, endDate } = CalculatePayoutSchema.parse(req.body);

  const start = new Date(startDate);
  const end = new Date(endDate);
  end.setHours(23, 59, 59, 999);

  // Fetch platform config for commission rate
  const config = await PlatformConfig.findOne().lean();
  const commissionRate = config?.commissionRate ?? 0.15;

  // Find all confirmed/completed bookings within range
  const bookings = await Booking.find({
    status: { $in: ['confirmed', 'completed'] },
    createdAt: { $gte: start, $lte: end },
  }).lean();

  if (bookings.length === 0) {
    return res.status(201).json(
      new ApiResponse(
        201,
        { generatedPayouts: 0, totalNetPayout: 0 },
        'No eligible bookings found for settlement calculation'
      )
    );
  }

  // Aggregate by ownerId / venueName
  const ownerBookingsMap = new Map<string, typeof bookings>();

  for (const booking of bookings) {
    // Look up owner of the venue or slot if available
    // We group by venueId snapshot or venue owner
    const key = String(booking.venueId);
    if (!ownerBookingsMap.has(key)) {
      ownerBookingsMap.set(key, []);
    }
    ownerBookingsMap.get(key)!.push(booking);
  }

  let generatedPayouts = 0;
  let totalNetPayout = 0;

  for (const [venueId, vBookings] of ownerBookingsMap.entries()) {
    const sample = vBookings[0];
    // Find owner from venue or player
    const ownerUser = await User.findById(sample.playerId).lean();
    const totalValue = vBookings.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
    const commission = Math.round(totalValue * commissionRate);
    const netPayout = totalValue - commission;

    const payoutRef = `PAY-${startDate.replace(/-/g, '').slice(0, 6)}-${nanoid(4).toUpperCase()}`;

    // Get default payout method for owner if exists
    const payoutMethodDoc = await PayoutMethod.findOne({ ownerId: sample.playerId, isDefault: true }).lean();

    await Payout.create({
      payoutRef,
      ownerId: sample.playerId,
      ownerName: ownerUser?.name || 'Venue Owner',
      ownerPhone: ownerUser?.phone || '01700000000',
      venueName: sample.venueName || 'Turf Complex',
      period: `${startDate} to ${endDate}`,
      totalBookings: vBookings.length,
      grossBookingValue: totalValue,
      platformCommission: commission,
      netPayoutAmount: netPayout,
      payoutMethod: {
        type: payoutMethodDoc?.type || 'bkash',
        accountNumber: payoutMethodDoc?.mfsPhone || payoutMethodDoc?.accountNumber || '01711223344',
      },
      status: 'queued',
      calculatedAt: new Date(),
    });

    generatedPayouts++;
    totalNetPayout += netPayout;
  }

  res.status(201).json(
    new ApiResponse(
      201,
      { generatedPayouts, totalNetPayout },
      'Payout calculations completed for target window'
    )
  );
});
