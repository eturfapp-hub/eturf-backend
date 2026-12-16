import { Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import type { ClientSession, Types } from 'mongoose';
import { PayoutMethod } from '../../models/PayoutMethod.model';
import { Payout } from '../../models/Payout.model';
import { Venue } from '../../models/Venue.model';
import { Booking } from '../../models/Booking.model';
import { User } from '../../models/User.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';
import { nanoid } from 'nanoid';
import { bankAccountNumberSchema, mfsPhoneSchema, personNameSchema, routingNumberSchema } from '../../utils/inputFormats';

const bankSchema = z.object({
  bankName: z.string().trim().min(2).max(80),
  accountHolderName: personNameSchema,
  accountNumber: bankAccountNumberSchema,
  routingNumber: routingNumberSchema.optional(),
  branchName: z.string().optional(),
});

const mfsSchema = z.object({
  type: z.enum(['bkash', 'nagad', 'upay']),
  mfsPhone: mfsPhoneSchema,
});

export const listPayoutMethods = asyncHandler(async (req: Request, res: Response) => {
  const methods = await PayoutMethod.find({ ownerId: req.user!._id }).lean();
  res.json(new ApiResponse(200, { methods }));
});

export const addBankAccount = asyncHandler(async (req: Request, res: Response) => {
  const body = bankSchema.parse(req.body);
  const method = await PayoutMethod.create({ ownerId: req.user!._id, type: 'bank', isActive: true, ...body });
  res.status(201).json(new ApiResponse(201, { method }));
});

export const updateBankAccount = asyncHandler(async (req: Request, res: Response) => {
  const body = bankSchema.partial().parse(req.body);
  const method = await PayoutMethod.findOneAndUpdate(
    { _id: req.params.id, ownerId: req.user!._id, type: 'bank' },
    body,
    { returnDocument: 'after' }
  );
  if (!method) throw new NotFoundError('Bank account not found');
  res.json(new ApiResponse(200, { method }));
});

export const addMfsGateway = asyncHandler(async (req: Request, res: Response) => {
  const body = mfsSchema.parse(req.body);
  const method = await PayoutMethod.create({ ownerId: req.user!._id, isActive: true, ...body });
  res.status(201).json(new ApiResponse(201, { method }));
});

export const updateMfsGateway = asyncHandler(async (req: Request, res: Response) => {
  const body = mfsSchema.partial().parse(req.body);
  const method = await PayoutMethod.findOneAndUpdate(
    { _id: req.params.id, ownerId: req.user!._id, type: { $in: ['bkash', 'nagad', 'upay'] } },
    body,
    { returnDocument: 'after' }
  );
  if (!method) throw new NotFoundError('MFS gateway not found');
  res.json(new ApiResponse(200, { method }));
});

export const deleteMfsGateway = asyncHandler(async (req: Request, res: Response) => {
  const result = await PayoutMethod.findOneAndDelete({
    _id: req.params.id,
    ownerId: req.user!._id,
  });
  if (!result) throw new NotFoundError('Payout method not found');
  res.json(new ApiResponse(200, null, 'Payout method removed'));
});

export const deleteBankAccount = asyncHandler(async (req: Request, res: Response) => {
  const result = await PayoutMethod.findOneAndDelete({
    _id: req.params.id,
    ownerId: req.user!._id,
    type: 'bank',
  });
  if (!result) throw new NotFoundError('Bank account not found');
  res.json(new ApiResponse(200, null, 'Bank account removed'));
});

export const setDefaultPayoutMethod = asyncHandler(async (req: Request, res: Response) => {
  const method = await PayoutMethod.findOne({ _id: req.params.id, ownerId: req.user!._id });
  if (!method) throw new NotFoundError('Payout method not found');

  await PayoutMethod.updateMany({ ownerId: req.user!._id }, { isDefault: false });
  method.isDefault = true;
  await method.save();

  res.json(new ApiResponse(200, { method }, 'Default payout method updated'));
});

const MIN_PAYOUT_AMOUNT = 500;

/**
 * Settlement terms shown to owners. Only facts we actually store are returned: the
 * cycle comes from the owner's default payout method; nothing else is invented.
 */
export const getPayoutSchedule = asyncHandler(async (req: Request, res: Response) => {
  const method = await PayoutMethod.findOne({ ownerId: req.user!._id, isDefault: true }).select('settlementCycle').lean();
  res.json(
    new ApiResponse(200, {
      schedule: method?.settlementCycle ?? null,
      nextPayout: null,
      minimumAmount: MIN_PAYOUT_AMOUNT,
      processingDays: null,
    })
  );
});

/**
 * Real balance for an owner, derived only from stored booking amounts:
 *  - eligible = completed, paid, online bookings on the owner's venues not yet settled
 *    (no payoutId); their stored ownerPayout is what the owner is owed.
 *  - requested = payout requests (status 'unpaid') awaiting admin action.
 *  - available = eligible - requested (never negative).
 * Bookings already settled into a queued/disbursed payout carry a payoutId and are
 * excluded from `eligible`.
 */
export async function computeOwnerBalance(ownerId: Types.ObjectId, session?: ClientSession) {
  const venueIds = await Venue.find({ ownerId }).session(session ?? null).distinct('_id');
  const [eligibleAgg, payoutTotals] = await Promise.all([
    Booking.aggregate([
      {
        $match: {
          venueId: { $in: venueIds },
          status: 'completed',
          paymentStatus: 'paid',
          isManual: { $ne: true },
          paymentMethod: { $ne: 'cash' },
          payoutId: { $exists: false },
        },
      },
      // The venue's share minus the cash it collected itself from half-payment bookings: eTurf only owes what it collected.
      { $group: { _id: null, total: { $sum: { $max: [0, { $subtract: ['$ownerPayout', { $ifNull: ['$balanceDue', 0] }] }] } } } },
    ]).session(session ?? null),
    // Summed in the database: the number of payouts an owner has grows forever, the 3 totals do not.
    Payout.aggregate([{ $match: { ownerId } }, { $group: { _id: '$status', total: { $sum: '$netPayoutAmount' } } }]).session(session ?? null),
  ]);
  const eligible: number = eligibleAgg[0]?.total ?? 0;
  const totals = new Map<string, number>(payoutTotals.map((t: { _id: string; total: number }) => [t._id, t.total]));
  const sum = (s: string) => totals.get(s) ?? 0;
  const requested = sum('unpaid');
  return {
    eligible,
    availableBalance: Math.max(0, eligible - requested),
    totalSettled: sum('disbursed'),
    totalProcessing: sum('queued') + requested,
    requested,
  };
}

export const getPayoutBalance = asyncHandler(async (req: Request, res: Response) => {
  const { availableBalance, totalSettled, totalProcessing } = await computeOwnerBalance(req.user!._id);
  res.json(new ApiResponse(200, { availableBalance, totalSettled, totalProcessing, currency: 'BDT' }));
});

export const getPayoutHistory = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = req.user!._id;
  // Paginated (newest first). sanitizeInput already clamps page >= 1 and limit to 1..100.
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '100'), 10) || 100));
  const [payouts, total] = await Promise.all([
    Payout.find({ ownerId }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Payout.countDocuments({ ownerId }),
  ]);

  const history = payouts.map((p) => ({
    id: p._id.toString(),
    reference: p.payoutRef,
    amount: p.netPayoutAmount,
    method: p.payoutMethod?.type || 'Bank Transfer',
    destination: p.payoutMethod?.accountNumber || 'Bank Account',
    status: p.status === 'disbursed' ? 'completed' : p.status === 'queued' ? 'processing' : 'pending',
    createdAt: p.createdAt.toISOString(),
  }));

  res.json(new ApiResponse(200, { history, total, page, limit }));
});

const requestPayoutSchema = z.object({
  amount: z.number().int().min(MIN_PAYOUT_AMOUNT),
  // Must identify one of the owner's own verified payout methods (account number / MFS phone).
  destination: z.string().min(2),
  method: z.string().min(2).optional(),
  notes: z.string().max(500).optional(),
});

/**
 * Owner asks for a payout. Creates a pending request (status 'unpaid') for admin review:
 * the amount is capped by the server-computed balance and the destination must be one of
 * the owner's verified payout methods. The destination details are copied from our records,
 * never from the request.
 */
export const requestPayout = asyncHandler(async (req: Request, res: Response) => {
  const body = requestPayoutSchema.parse(req.body);
  const ownerId = req.user!._id;

  const methods = await PayoutMethod.find({ ownerId, isActive: true, verificationStatus: 'verified' }).lean();
  const method = methods.find((m) => body.destination === m.accountNumber || body.destination === m.mfsPhone);
  if (!method) throw new ApiError(400, 'Destination must be one of your verified payout methods');

  const user = await User.findById(ownerId).select('name phone').lean();
  const venues = await Venue.find({ ownerId }).select('name').lean();
  const payoutRef = `PO-${nanoid(8).toUpperCase()}`;

  const payoutDoc = {
    payoutRef,
    ownerId,
    ownerName: user?.name || 'Owner',
    ownerPhone: user?.phone || undefined,
    venueName: venues.length === 1 ? venues[0].name : `${venues.length} venues`,
    period: new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }),
    totalBookings: 0,
    grossBookingValue: body.amount,
    platformCommission: 0,
    netPayoutAmount: body.amount,
    payoutMethod: {
      type: method.type,
      accountNumber: String(method.type === 'bank' ? method.accountNumber : method.mfsPhone || method.accountNumber),
    },
    status: 'unpaid' as const,
    calculatedAt: new Date(),
  };

  // Check the balance and record the request in ONE transaction. The write to the owner's row first makes
  // overlapping requests from the same owner conflict, so they run one after the other (the driver retries the
  // loser) and each sees the previous request when it checks the balance. Without this, two requests that
  // each fit the balance on their own could both be accepted and overdraw it.
  let newPayout!: InstanceType<typeof Payout>;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await User.collection.updateOne({ _id: ownerId }, { $inc: { payoutRequestSeq: 1 } }, { session });
      const { availableBalance } = await computeOwnerBalance(ownerId, session);
      if (body.amount > availableBalance) {
        throw new ApiError(409, 'Requested amount exceeds your available balance', [], 'INSUFFICIENT_BALANCE');
      }
      [newPayout] = await Payout.create([payoutDoc], { session });
    });
  } finally {
    await session.endSession();
  }

  const transaction = {
    id: newPayout._id.toString(),
    reference: payoutRef,
    amount: body.amount,
    method: method.type,
    destination: newPayout.payoutMethod.accountNumber,
    status: 'pending',
    createdAt: newPayout.createdAt.toISOString(),
    notes: body.notes,
  };

  res.status(201).json(new ApiResponse(201, { transaction }, 'Payout request submitted successfully'));
});
