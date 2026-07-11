import { Request, Response } from 'express';
import { z } from 'zod';
import { PayoutMethod } from '../../models/PayoutMethod.model';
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
