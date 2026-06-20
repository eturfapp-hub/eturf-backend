import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { PayoutMethod } from '../../models/PayoutMethod.model';
import { NotFoundError } from '../../middleware/errorHandler';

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

export async function listPayoutMethods(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const methods = await PayoutMethod.find({ ownerId: req.user!._id }).lean();
    res.json({ methods });
  } catch (err) {
    next(err);
  }
}

export async function addBankAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = bankSchema.parse(req.body);
    const method = await PayoutMethod.create({ ownerId: req.user!._id, type: 'bank', isActive: true, ...body });
    res.status(201).json({ method });
  } catch (err) {
    next(err);
  }
}

export async function updateBankAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = bankSchema.partial().parse(req.body);
    const method = await PayoutMethod.findOneAndUpdate(
      { _id: req.params.id, ownerId: req.user!._id, type: 'bank' },
      body,
      { new: true }
    );
    if (!method) throw new NotFoundError('Bank account not found');
    res.json({ method });
  } catch (err) {
    next(err);
  }
}

export async function addMfsGateway(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = mfsSchema.parse(req.body);
    const method = await PayoutMethod.create({ ownerId: req.user!._id, isActive: true, ...body });
    res.status(201).json({ method });
  } catch (err) {
    next(err);
  }
}

export async function updateMfsGateway(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = mfsSchema.partial().parse(req.body);
    const method = await PayoutMethod.findOneAndUpdate(
      { _id: req.params.id, ownerId: req.user!._id, type: { $in: ['bkash', 'nagad', 'upay'] } },
      body,
      { new: true }
    );
    if (!method) throw new NotFoundError('MFS gateway not found');
    res.json({ method });
  } catch (err) {
    next(err);
  }
}

export async function deleteMfsGateway(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await PayoutMethod.findOneAndDelete({
      _id: req.params.id,
      ownerId: req.user!._id,
    });
    if (!result) throw new NotFoundError('Payout method not found');
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function getPayoutSchedule(_req: Request, res: Response): Promise<void> {
  res.json({
    schedule: 'Weekly',
    nextPayout: 'Every Sunday at 11:59 PM',
    minimumAmount: 500,
    processingDays: '1-3 business days',
  });
}
