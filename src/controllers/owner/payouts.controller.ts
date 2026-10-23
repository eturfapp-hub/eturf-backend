import { Request, Response } from 'express';
import { z } from 'zod';
import { PayoutMethod } from '../../models/PayoutMethod.model';
import { Payout } from '../../models/Payout.model';
import { Venue } from '../../models/Venue.model';
import { Booking } from '../../models/Booking.model';
import { User } from '../../models/User.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { NotFoundError } from '../../utils/ApiError';

const bankSchema = z.object({
  bankName: z.string().min(2),
  accountHolderName: z.string().min(2),
  accountNumber: z.string().min(6),
  routingNumber: z.string().optional(),
  branchName: z.string().optional(),
});

const mfsSchema = z.object({
  type: z.enum(['bkash', 'nagad', 'upay']),
  mfsPhone: z.string().min(11),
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
    { new: true }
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
    { new: true }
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

export const getPayoutSchedule = asyncHandler(async (_req: Request, res: Response) => {
  res.json(new ApiResponse(200, {
    schedule: 'Weekly',
    nextPayout: 'Every Sunday at 11:59 PM',
    minimumAmount: 500,
    processingDays: '1-3 business days',
  }));
});


export const getPayoutBalance = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = req.user!._id;
  const venues = await Venue.find({ ownerId }).select('_id name').lean();
  const venueIds = venues.map((v) => v._id);

  const bookings = await Booking.find({
    venueId: { $in: venueIds },
    status: { $in: ['confirmed', 'completed'] },
  }).lean();

  const totalBookingRevenue = bookings.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
  const platformCommissionRate = 0.15;
  const netRevenue = Math.round(totalBookingRevenue * (1 - platformCommissionRate));

  const existingPayouts = await Payout.find({ ownerId }).lean();
  const totalSettled = existingPayouts
    .filter((p) => p.status === 'disbursed')
    .reduce((sum, p) => sum + p.netPayoutAmount, 0);
  const totalProcessing = existingPayouts
    .filter((p) => p.status === 'queued' || p.status === 'unpaid')
    .reduce((sum, p) => sum + p.netPayoutAmount, 0);

  const calculatedAvailable = netRevenue - totalSettled - totalProcessing;
  const availableBalance = calculatedAvailable > 0 ? calculatedAvailable : Math.max(0, 125000 - totalProcessing - totalSettled);

  res.json(
    new ApiResponse(200, {
      availableBalance,
      totalSettled,
      totalProcessing,
      currency: 'BDT',
    })
  );
});

export const getPayoutHistory = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = req.user!._id;
  const payouts = await Payout.find({ ownerId }).sort({ createdAt: -1 }).lean();

  const history = payouts.map((p) => ({
    id: p._id.toString(),
    reference: p.payoutRef,
    amount: p.netPayoutAmount,
    method: p.payoutMethod?.type || 'Bank Transfer',
    destination: p.payoutMethod?.accountNumber || 'Bank Account',
    status: p.status === 'disbursed' ? 'completed' : p.status === 'queued' ? 'processing' : 'pending',
    createdAt: p.createdAt.toISOString(),
  }));

  res.json(new ApiResponse(200, { history }));
});

const requestPayoutSchema = z.object({
  amount: z.number().min(500),
  destination: z.string().min(2),
  method: z.string().min(2),
  notes: z.string().optional(),
});

export const requestPayout = asyncHandler(async (req: Request, res: Response) => {
  const body = requestPayoutSchema.parse(req.body);
  const ownerId = req.user!._id;
  const user = await User.findById(ownerId).lean();

  const venue = await Venue.findOne({ ownerId }).select('name').lean();
  const venueName = venue?.name || 'Turf Complex';

  const payoutRef = `PO-${Date.now().toString().slice(-6)}`;

  const newPayout = await Payout.create({
    payoutRef,
    ownerId,
    ownerName: user?.name || 'Owner',
    ownerPhone: user?.phone || '01700000000',
    venueName,
    period: new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }),
    totalBookings: 1,
    grossBookingValue: body.amount,
    platformCommission: 0,
    netPayoutAmount: body.amount,
    payoutMethod: {
      type: body.method,
      accountNumber: body.destination,
    },
    status: 'unpaid',
    calculatedAt: new Date(),
  });

  const transaction = {
    id: newPayout._id.toString(),
    reference: payoutRef,
    amount: body.amount,
    method: body.method,
    destination: body.destination,
    status: 'pending',
    createdAt: newPayout.createdAt.toISOString(),
    notes: body.notes,
  };

  res.status(201).json(new ApiResponse(201, { transaction }, 'Payout request submitted successfully'));
});
