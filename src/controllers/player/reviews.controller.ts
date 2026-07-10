import { Request, Response } from 'express';
import { z } from 'zod';
import { submitReview } from '../../services/review.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

const reviewSchema = z.object({
  bookingId: z.string(),
  authenticityRating: z.number().min(1).max(5),
  visibilityRating: z.number().min(1).max(5),
  hygieneRating: z.number().min(1).max(5),
  facilityRating: z.number().min(1).max(5),
  serviceRating: z.number().min(1).max(5),
  comment: z.string().default(''),
});

export const createReview = asyncHandler(async (req: Request, res: Response) => {
  const body = reviewSchema.parse(req.body);
  const photos: string[] = (req as any).cloudinaryUrls ?? [];

  const review = await submitReview({
    playerId: req.user!._id,
    playerName: (req as any).userName ?? 'Player',
    playerPhoto: (req as any).userPhoto,
    highlightPhotos: photos,
    ...body,
  });

  res.status(201).json(new ApiResponse(201, { review }));
});
