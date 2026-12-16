import { Request, Response } from 'express';
import { z } from 'zod';
import { submitReview } from '../../services/review.service';
import { User } from '../../models/User.model';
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
