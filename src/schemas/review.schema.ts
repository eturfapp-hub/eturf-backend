import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const ReviewSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e6' }),
  playerId: z.string().openapi({ description: 'User MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  playerName: z.string().openapi({ example: 'Tanvir Ahmed' }),
  playerPhoto: z.string().optional().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/avatar.jpg' }),
  bookingId: z.string().openapi({ description: 'Booking MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
  venueId: z.string().openapi({ description: 'Venue MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  matchType: z.string().default('5v5 Match').openapi({ example: '7v7 Match' }),
  matchDate: z.string().openapi({ example: '2026-08-01' }),
  isVerifiedBooking: z.boolean().default(true),
  authenticityRating: z.number().min(1).max(5).openapi({ example: 5 }),
  visibilityRating: z.number().min(1).max(5).openapi({ example: 4 }),
  hygieneRating: z.number().min(1).max(5).openapi({ example: 5 }),
  facilityRating: z.number().min(1).max(5).openapi({ example: 5 }),
  serviceRating: z.number().min(1).max(5).openapi({ example: 4 }),
  overallRating: z.number().min(1).max(5).openapi({ example: 5 }),
  comment: z.string().openapi({ example: 'Excellent turf condition, well-maintained lights!' }),
  highlightPhotos: z.array(z.string()).default([]),
  ownerResponse: z
    .object({
      comment: z.string().openapi({ example: 'Thank you for the feedback! We have fixed the lighting issue.' }),
      respondedAt: z.string().datetime(),
    })
    .optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const ReviewComponent = registry.register('Review', ReviewSchema);

export type IReviewDto = z.infer<typeof ReviewSchema>;
