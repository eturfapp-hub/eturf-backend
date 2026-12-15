import { Request, Response } from 'express';
import { Disbursement } from '../../models/Disbursement.model';
import { Payout } from '../../models/Payout.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError } from '../../utils/ApiError';
import { ExecuteDisbursementSchema } from '../../schemas/admin.schema';
import { nanoid } from 'nanoid';
import { Types } from 'mongoose';

/**
 * Records that queued payouts were paid out. No payment gateway is integrated, so this
 * does NOT move money: the admin transfers funds manually (bKash/Nagad/bank) and records
 * the real transaction reference here. Only `queued` payouts can be settled, and each is
 * claimed atomically, so a payout can never be recorded as disbursed twice.
 */
export const executeDisbursement = asyncHandler(async (req: Request, res: Response) => {
  const { payments, disbursementGateway, note } = ExecuteDisbursementSchema.parse(req.body);

  const now = new Date();
  const settled: { payoutId: Types.ObjectId; transactionRef: string; amount: number }[] = [];
  const rejected: { payoutId: string; reason: string }[] = [];

  for (const { payoutId, transactionRef } of payments) {
    const payout = await Payout.findOneAndUpdate(
      { _id: payoutId, status: 'queued' },
      { $set: { status: 'disbursed', disbursedAt: now } },
      { returnDocument: 'after' }
    );
    if (!payout) {
      rejected.push({ payoutId, reason: 'Payout not found or not in queued status' });
      continue;
    }
    settled.push({ payoutId: payout._id as Types.ObjectId, transactionRef, amount: payout.netPayoutAmount });
  }

  if (settled.length === 0) {
    throw new ApiError(409, 'No payouts were settled: none were in queued status', rejected);
  }

  const totalDisbursedAmount = settled.reduce((s, p) => s + p.amount, 0);
  const transactionVouchers = settled.map((p) => ({
    payoutId: p.payoutId,
    trxId: p.transactionRef,
    status: 'success',
    disbursedAt: now,
  }));

  try {
    await Disbursement.create({
      disbursementRef: `DISB-${nanoid(6).toUpperCase()}`,
      payoutIds: settled.map((p) => p.payoutId),
      disbursementGateway,
      executedCount: settled.length,
      totalDisbursedAmount,
      transactionVouchers,
      note,
      executedBy: req.user?._id,
    });
  } catch (err) {
    // Keep the ledger consistent: put the payouts back in the queue so they can be retried.
    await Payout.updateMany(
      { _id: { $in: settled.map((p) => p.payoutId) }, status: 'disbursed', disbursedAt: now },
      { $set: { status: 'queued' }, $unset: { disbursedAt: '' } }
    );
    throw err;
  }

  res.json(
    new ApiResponse(
      200,
      { executedCount: settled.length, totalDisbursedAmount, transactionVouchers, rejected },
      rejected.length ? 'Disbursement recorded; some payouts were rejected' : 'Disbursement recorded'
    )
  );
});

export const listDisbursementsAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { page = '1', limit = '20' } = req.query as Record<string, string>;

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = parseInt(limit, 10) || 20;
  const skip = (pageNum - 1) * limitNum;

  const [disbursements, total] = await Promise.all([
    Disbursement.find().sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
    Disbursement.countDocuments(),
  ]);

  res.json(
    new ApiResponse(200, {
      disbursements,
      total,
      page: pageNum,
      limit: limitNum,
    })
  );
});
