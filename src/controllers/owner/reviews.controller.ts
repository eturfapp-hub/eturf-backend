import { Request, Response } from 'express';
import { z } from 'zod';
import { Review } from '../../models/Review.model';
import { Venue } from '../../models/Venue.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { NotFoundError } from '../../utils/ApiError';
import { getEffectiveOwnerId } from '../../utils/authHelpers';

const respondSchema = z.object({
  comment: z.string().min(1).max(1000),
});

async function assertOwnsVenue(venueId: string, req: Request) {
  const ownerId = await getEffectiveOwnerId(req, venueId);
  const venue = await Venue.findOne({ _id: venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Venue not found');
  return venue;
}

export const listVenueReviews = asyncHandler(async (req: Request, res: Response) => {
  const { page = '1', limit = '10' } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  await assertOwnsVenue(req.params.venueId, req);

  const [reviews, total] = await Promise.all([
    Review.find({ venueId: req.params.venueId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Review.countDocuments({ venueId: req.params.venueId }),
  ]);

  res.json(new ApiResponse(200, { reviews, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const respondToReview = asyncHandler(async (req: Request, res: Response) => {
  const { comment } = respondSchema.parse(req.body);

  const review = await Review.findById(req.params.reviewId);
  if (!review) throw new NotFoundError('Review not found');

  await assertOwnsVenue(review.venueId.toString(), req);

  review.ownerResponse = { comment, respondedAt: new Date() };
  await review.save();

  res.json(new ApiResponse(200, { review }, 'Response submitted'));
});
