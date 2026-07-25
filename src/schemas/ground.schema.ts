import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const TurfTypeSchema = z.enum(['artificial', 'grass', 'futsal']).openapi({
  example: 'artificial',
});

export const GroundSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e3' }),
  venueId: z.string().openapi({ description: 'Venue MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  name: z.string().openapi({ example: 'Pitch A (7-a-side)' }),
  type: z.enum(['5-a-side', '7-a-side', '11-a-side']).default('5-a-side').openapi({ example: '7-a-side' }),
  surface: TurfTypeSchema.default('artificial'),
  defaultDayRate: z.number().default(0),
  defaultNightRate: z.number().default(0),
  isActive: z.boolean().default(true),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const GroundComponent = registry.register('Ground', GroundSchema);

export type IGroundDto = z.infer<typeof GroundSchema>;
