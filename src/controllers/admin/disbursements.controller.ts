import { Request, Response } from 'express';
import { Disbursement } from '../../models/Disbursement.model';
import { Payout } from '../../models/Payout.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError } from '../../utils/ApiError';
import { ExecuteDisbursementSchema } from '../../schemas/admin.schema';
import { nanoid } from 'nanoid';

export const executeDisbursement = asyncHandler(async (req: Request, res: Response) => {
  const { payoutIds, disbursementGateway, note } = ExecuteDisbursementSchema.parse(req.body);

  const payouts = await Payout.find({ _id: { $in: payoutIds } });
  if (payouts.length === 0) {
    throw new ApiError(404, 'No matching payouts found for provided IDs');
  }

  let totalDisbursedAmount = 0;
  const transactionVouchers = [];
  const now = new Date();

  for (const payout of payouts) {
    payout.status = 'disbursed';
    payout.disbursedAt = now;
    await payout.save();

    totalDisbursedAmount += payout.netPayoutAmount;
    transactionVouchers.push({
      payoutId: payout._id,
      trxId: `TRX-${disbursementGateway.toUpperCase().slice(0, 2)}-${nanoid(8).toUpperCase()}`,
      status: 'success',
      disbursedAt: now,
    });
  }

  const disbursementRef = `DISB-${nanoid(6).toUpperCase()}`;

  await Disbursement.create({
    disbursementRef,
    payoutIds: payouts.map((p) => p._id),
    disbursementGateway,
    executedCount: payouts.length,
    totalDisbursedAmount,
    transactionVouchers,
    note,
    executedBy: req.user?._id,
  });

  res.json(
    new ApiResponse(
      200,
      {
        executedCount: payouts.length,
        totalDisbursedAmount,
        transactionVouchers,
      },
      'Batch disbursement completed successfully'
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
