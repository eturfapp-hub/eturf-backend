import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const ReviewSchema = z.object({
  id: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e6' }),
  venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  playerId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  rating: z.number().min(1).max(5).openapi({ example: 5 }),
  comment: z.string().openapi({ example: 'Excellent turf condition, well-maintained lights!' }),
  createdAt: z.string().datetime().optional(),
});

export const ReviewComponent = registry.register('Review', ReviewSchema);

export type IReviewDto = z.infer<typeof ReviewSchema>;
