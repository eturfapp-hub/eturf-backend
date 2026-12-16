import { Request, Response } from 'express';
import { Payout } from '../../models/Payout.model';
import { Types, type QueryFilter } from 'mongoose';
import { Booking, type IBooking } from '../../models/Booking.model';
import { User } from '../../models/User.model';
import { PayoutMethod } from '../../models/PayoutMethod.model';
import { Venue } from '../../models/Venue.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { CalculatePayoutSchema } from '../../schemas/admin.schema';
import { nanoid } from 'nanoid';
import { collectedOnline, payoutDue } from '../../utils/paymentPlan';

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

/**
 * Generates one queued payout per owner for completed, paid, online bookings whose
 * play date falls in [startDate, endDate] and that have not been settled before.
 *
 * - The owner is the venue's owner (never the booking player).
 * - Amounts come from the per-booking amounts stored at booking time (ownerPayout /
 *   platformFee), not from a re-derived commission rate.
 * - Bookings are claimed atomically via Booking.payoutId, so re-running or running
 *   concurrently can never settle the same booking twice.
 * - Owners without a verified default payout method are skipped and reported; nothing
 *   is invented for missing phone/account details.
 */
export const calculatePayouts = asyncHandler(async (req: Request, res: Response) => {
  const { startDate, endDate } = CalculatePayoutSchema.parse(req.body);

  const eligible: QueryFilter<IBooking> = {
    status: 'completed',
    paymentStatus: 'paid',
    isManual: { $ne: true },
    paymentMethod: { $ne: 'cash' },
    payoutId: { $exists: false },
    date: { $gte: startDate, $lte: endDate },
  };

  const venueIds: Types.ObjectId[] = await Booking.distinct('venueId', eligible);
  if (venueIds.length === 0) {
    return res.status(201).json(
      new ApiResponse(
        201,
        { generatedPayouts: 0, totalNetPayout: 0, skippedOwners: [] },
        'No eligible bookings found for settlement calculation'
      )
    );
  }

  const venues = await Venue.find({ _id: { $in: venueIds } }).select('_id ownerId').lean();
  const venueOwner = new Map(venues.map((v) => [String(v._id), String(v.ownerId)]));
  const ownerVenueIds = new Map<string, Types.ObjectId[]>();
  for (const vid of venueIds) {
    const owner = venueOwner.get(String(vid));
    if (!owner) continue; // venue no longer exists: leave bookings unsettled for manual review
    ownerVenueIds.set(owner, [...(ownerVenueIds.get(owner) ?? []), vid]);
  }

  let generatedPayouts = 0;
  let totalNetPayout = 0;
  const skippedOwners: { ownerId: string; reason: string }[] = [];

  for (const [ownerId, vIds] of ownerVenueIds.entries()) {
    const [ownerUser, method] = await Promise.all([
      User.findById(ownerId).select('name phone').lean(),
      PayoutMethod.findOne({
        ownerId,
        isDefault: true,
        isActive: true,
        verificationStatus: 'verified',
      }).lean(),
    ]);
    const account = method && (method.type === 'bank' ? method.accountNumber : method.mfsPhone || method.accountNumber);
    if (!ownerUser || !method || !account) {
      skippedOwners.push({ ownerId, reason: 'No verified default payout method' });
      continue;
    }

    // Atomically claim this owner's eligible bookings.
    const payoutId = new Types.ObjectId();
    const claim = await Booking.updateMany({ ...eligible, venueId: { $in: vIds } }, { $set: { payoutId } });
    if (claim.modifiedCount === 0) continue;

    try {
      const claimed = await Booking.find({ payoutId }).select('totalAmount depositAmount balanceDue platformFee ownerPayout venueName').lean();
      // What eTurf collected online (the deposit; the whole price for older bookings). The cash a half-payment venue
      // collected itself is not eTurf's to pay out, so it is taken off the venue's share: gross = commission + net.
      const gross = claimed.reduce((s, b) => s + collectedOnline(b), 0);
      const commission = claimed.reduce((s, b) => s + (b.platformFee || 0), 0);
      const net = claimed.reduce((s, b) => s + payoutDue(b), 0);
      const names = [...new Set(claimed.map((b) => b.venueName).filter(Boolean))];

      await Payout.create({
        _id: payoutId,
        payoutRef: `PAY-${startDate.replace(/-/g, '').slice(0, 6)}-${nanoid(6).toUpperCase()}`,
        ownerId,
        ownerName: ownerUser.name,
        ownerPhone: ownerUser.phone || undefined,
        venueName: names.length === 1 ? names[0] : `${names.length} venues`,
        period: `${startDate} to ${endDate}`,
        totalBookings: claimed.length,
        grossBookingValue: gross,
        platformCommission: commission,
        netPayoutAmount: net,
        payoutMethod: { type: method.type, accountNumber: String(account) },
        status: 'queued',
        calculatedAt: new Date(),
      });
      generatedPayouts++;
      totalNetPayout += net;
    } catch (err) {
      // Release the claim so the bookings can be settled by a later run.
      await Booking.updateMany({ payoutId }, { $unset: { payoutId: '' } });
      throw err;
    }
  }

  res.status(201).json(
    new ApiResponse(201, { generatedPayouts, totalNetPayout, skippedOwners }, 'Payout calculations completed for target window')
  );
});
