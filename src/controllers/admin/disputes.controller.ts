import { Request, Response } from 'express';
import { Dispute } from '../../models/Dispute.model';
import { Refund } from '../../models/Refund.model';
import { Booking } from '../../models/Booking.model';
import { User } from '../../models/User.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { NotFoundError, ApiError } from '../../utils/ApiError';
import { ResolveDisputeSchema, PostDisputeMessageSchema } from '../../schemas/admin.schema';
import { nanoid } from 'nanoid';
import { searchRegex } from '../../utils/queryParams';

export const listDisputesAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { status, severity, search, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (status) filter.status = status;
  if (severity) filter.severity = severity;
  if (search) {
    filter.$or = [
      { ticketRef: searchRegex(search) },
      { bookingRef: searchRegex(search) },
      { playerName: searchRegex(search) },
      { ownerName: searchRegex(search) },
      { venueName: searchRegex(search) },
      { subject: searchRegex(search) },
    ];
  }

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = parseInt(limit, 10) || 20;
  const skip = (pageNum - 1) * limitNum;

  const [disputes, total] = await Promise.all([
    Dispute.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
    Dispute.countDocuments(filter),
  ]);

  res.json(
    new ApiResponse(200, {
      disputes,
      total,
      page: pageNum,
      limit: limitNum,
    })
  );
});

export const getDisputeAdmin = asyncHandler(async (req: Request, res: Response) => {
  const dispute = await Dispute.findById(req.params.disputeId).lean();
  if (!dispute) throw new NotFoundError('Dispute ticket not found');

  res.json(new ApiResponse(200, { dispute }));
});

export const resolveDispute = asyncHandler(async (req: Request, res: Response) => {
  const { resolutionAction, resolutionNote } = ResolveDisputeSchema.parse(req.body);

  const dispute = await Dispute.findById(req.params.disputeId);
  if (!dispute) throw new NotFoundError('Dispute ticket not found');

  dispute.status = 'resolved';
  dispute.resolutionAction = resolutionAction;
  dispute.resolutionNote = resolutionNote;
  dispute.resolvedAt = new Date();
  dispute.resolvedBy = req.user?._id;

  await dispute.save();

  // If resolutionAction is refund_player and booking exists, mark booking payment as refunded
  if (resolutionAction === 'refund_player' && dispute.bookingId) {
    await Booking.findByIdAndUpdate(dispute.bookingId, { paymentStatus: 'refunded' });
  }

  res.json(new ApiResponse(200, { dispute }, 'Dispute resolved'));
});

export const postDisputeMessage = asyncHandler(async (req: Request, res: Response) => {
  const { message } = PostDisputeMessageSchema.parse(req.body);

  const dispute = await Dispute.findById(req.params.disputeId);
  if (!dispute) throw new NotFoundError('Dispute ticket not found');

  const adminUser = await User.findById(req.user!._id).select('name').lean();
  const messageId = `MSG-${nanoid(8).toUpperCase()}`;
  const newMessage = {
    messageId,
    senderId: req.user!._id,
    senderName: adminUser?.name || 'Admin User',
    senderRole: req.user!.role,
    message,
    sentAt: new Date(),
  };

  dispute.messages.push(newMessage);
  if (dispute.status === 'open') {
    dispute.status = 'in_review';
  }
  await dispute.save();

  res.status(201).json(new ApiResponse(201, { messageId, messageDoc: newMessage }, 'Message posted'));
});
