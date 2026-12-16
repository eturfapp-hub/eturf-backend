import { Request, Response } from 'express';
import { z } from 'zod';
import { submitReview } from '../../services/review.service';
import { User } from '../../models/User.model';
import { Review } from '../../models/Review.model';
import { ReviewReport, REVIEW_PHOTO_REPORT_REASONS } from '../../models/ReviewReport.model';
import { ApiError, ConflictError, NotFoundError } from '../../utils/ApiError';
import { Types } from 'mongoose';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

// A review with photos is sent as multipart/form-data, where every field arrives as text ("4"), so ratings are coerced.
// They are whole stars. The comment is public and shown on the venue page, so it is bounded.
const star = z.coerce.number().int().min(1).max(5);
const reviewSchema = z.object({
  bookingId: z.string(),
  authenticityRating: star,
  visibilityRating: star,
  hygieneRating: star,
  facilityRating: star,
  serviceRating: star,
  comment: z.string().trim().max(1000).default(''),
});

const reportSchema = z.object({
  photoUrl: z.string().min(1).max(500),
  reason: z.enum(REVIEW_PHOTO_REPORT_REASONS),
  note: z.string().trim().max(300).default(''),
});

/**
 * Anyone signed in (a player, or the venue's owner) can report a photo on a review. The photo must really be on that
 * review, you cannot report your own, and each person reports a photo once. An admin decides (see admin/review-reports).
 */
export const reportReviewPhoto = asyncHandler(async (req: Request, res: Response) => {
  const body = reportSchema.parse(req.body);
  const { reviewId } = req.params;
  if (!Types.ObjectId.isValid(reviewId) || String(new Types.ObjectId(reviewId)) !== reviewId) throw new NotFoundError('Review not found');

  const review = await Review.findById(reviewId).select('playerId venueId highlightPhotos').lean();
  if (!review) throw new NotFoundError('Review not found');
  if (String(review.playerId) === String(req.user!._id)) throw new ApiError(400, 'You cannot report your own review');
  if (!review.highlightPhotos.includes(body.photoUrl)) throw new ApiError(400, 'That photo is not on this review');

  try {
    await ReviewReport.create({
      reviewId: review._id,
      venueId: review.venueId,
      reporterId: req.user!._id,
      photoUrl: body.photoUrl,
      reason: body.reason,
      note: body.note,
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ConflictError('ALREADY_REPORTED', 'You have already reported this photo');
    throw err;
  }

  res.status(201).json(new ApiResponse(201, { reported: true }, 'Thanks, we will take a look'));
});

export const createReview = asyncHandler(async (req: Request, res: Response) => {
  const body = reviewSchema.parse(req.body);
  const photos: string[] = (req as any).cloudinaryUrls ?? [];

  // The review shows the player's name and photo. (Nothing ever set req.userName, so every review used to say "Player".)
  const player = await User.findById(req.user!._id).select('name avatar').lean();

  const review = await submitReview({
    playerId: req.user!._id,
    playerName: player?.name?.trim() || 'Player',
    playerPhoto: player?.avatar?.url || undefined,
    highlightPhotos: photos,
    ...body,
  });

  res.status(201).json(new ApiResponse(201, { review }));
});
