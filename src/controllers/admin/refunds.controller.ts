import { Request, Response } from 'express';
import { Refund } from '../../models/Refund.model';
import { Booking } from '../../models/Booking.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { NotFoundError, ApiError } from '../../utils/ApiError';
import { ApproveRefundSchema, RejectRefundSchema } from '../../schemas/admin.schema';
import { searchRegex } from '../../utils/queryParams';

export const listRefundsAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { status, search, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (status) filter.status = status;
  if (search) {
    filter.$or = [
      { bookingRef: searchRegex(search) },
      { refundRef: searchRegex(search) },
      { playerName: searchRegex(search) },
      { playerPhone: searchRegex(search) },
    ];
  }

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = parseInt(limit, 10) || 20;
  const skip = (pageNum - 1) * limitNum;

  const [refunds, total] = await Promise.all([
    Refund.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
    Refund.countDocuments(filter),
  ]);

  res.json(
    new ApiResponse(200, {
      refunds,
      total,
      page: pageNum,
      limit: limitNum,
    })
  );
});

export const getRefundAdmin = asyncHandler(async (req: Request, res: Response) => {
  const refund = await Refund.findById(req.params.refundId).lean();
  if (!refund) throw new NotFoundError('Refund claim not found');

  const booking = await Booking.findById(refund.bookingId).lean();

  res.json(new ApiResponse(200, { refund, booking }));
});

export const approveRefund = asyncHandler(async (req: Request, res: Response) => {
  const { adminNote } = ApproveRefundSchema.parse(req.body);

  const refund = await Refund.findById(req.params.refundId);
  if (!refund) throw new NotFoundError('Refund claim not found');
  if (refund.status !== 'pending') {
    throw new ApiError(409, 'Refund claim already processed');
  }

  refund.status = 'approved';
  refund.adminNote = adminNote || refund.adminNote;
  refund.approvedAt = new Date();
  await refund.save();

  // Mark corresponding booking payment status as refunded
  await Booking.findByIdAndUpdate(refund.bookingId, { paymentStatus: 'refunded' });

  res.json(new ApiResponse(200, { refund }, 'Refund claim approved successfully'));
});

export const rejectRefund = asyncHandler(async (req: Request, res: Response) => {
  const { adminNote } = RejectRefundSchema.parse(req.body);

  const refund = await Refund.findById(req.params.refundId);
  if (!refund) throw new NotFoundError('Refund claim not found');
  if (refund.status !== 'pending') {
    throw new ApiError(409, 'Refund claim already processed');
  }

  refund.status = 'rejected';
  refund.adminNote = adminNote;
  refund.rejectedAt = new Date();
  await refund.save();

  res.json(new ApiResponse(200, { refund }, 'Refund claim rejected'));
});
