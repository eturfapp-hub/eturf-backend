import { Request, Response } from 'express';
import { z } from 'zod';
import { PricingChangeRequest } from '../../models/PricingChangeRequest.model';
import { Venue } from '../../models/Venue.model';
import { sendNotification } from '../../services/notification.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError, ConflictError } from '../../utils/ApiError';

export const listPricingRequestsAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { status, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (status) filter.status = status;

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [requests, total] = await Promise.all([
    PricingChangeRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    PricingChangeRequest.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { requests, total, page: parseInt(page), limit: parseInt(limit) }));
});

const reviewSchema = z.object({ adminNote: z.string().optional() });

export const approvePricingRequest = asyncHandler(async (req: Request, res: Response) => {
  const { adminNote } = reviewSchema.parse(req.body);

  const request = await PricingChangeRequest.findById(req.params.requestId);
  if (!request) throw new NotFoundError('Pricing change request not found');
  if (request.status !== 'pending') throw new ConflictError('ALREADY_REVIEWED', 'Request already reviewed');

  await Venue.findByIdAndUpdate(request.venueId, {
    dayRate: request.requestedDayRate,
    nightRate: request.requestedNightRate,
  });

  request.status = 'approved';
  request.adminNote = adminNote;
  request.reviewedBy = req.user!._id;
  request.reviewedAt = new Date();
  await request.save();

  sendNotification(
    request.ownerId,
    'owner_approved',
    'Pricing Change Approved',
    `Your requested rate change has been approved and is now live.`,
    { refId: request.venueId.toString(), refType: 'venue' }
  ).catch(() => {});

  res.json(new ApiResponse(200, { request }, 'Pricing change approved'));
});

export const rejectPricingRequest = asyncHandler(async (req: Request, res: Response) => {
  const { adminNote } = reviewSchema.parse(req.body);
  if (!adminNote) throw new ApiError(400, 'adminNote is required when rejecting a pricing request');

  const request = await PricingChangeRequest.findById(req.params.requestId);
  if (!request) throw new NotFoundError('Pricing change request not found');
  if (request.status !== 'pending') throw new ConflictError('ALREADY_REVIEWED', 'Request already reviewed');

  request.status = 'rejected';
  request.adminNote = adminNote;
  request.reviewedBy = req.user!._id;
  request.reviewedAt = new Date();
  await request.save();

  sendNotification(
    request.ownerId,
    'owner_approved',
    'Pricing Change Rejected',
    `Your requested rate change was rejected: ${adminNote}`,
    { refId: request.venueId.toString(), refType: 'venue' }
  ).catch(() => {});

  res.json(new ApiResponse(200, { request }, 'Pricing change rejected'));
});
