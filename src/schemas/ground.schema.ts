import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const TurfTypeSchema = z.enum(['NATURAL_GRASS', 'ARTIFICIAL_TURF', 'HYBRID', 'INDOOR_COURT']).openapi({
  example: 'ARTIFICIAL_TURF',
});

export const GroundSchema = z.object({
  id: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e3' }),
  venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  name: z.string().openapi({ example: 'Pitch A (7-a-side)' }),
  size: z.string().openapi({ example: '7-a-side' }),
  turfType: TurfTypeSchema,
  pricePerHour: z.number().positive().openapi({ example: 2500 }),
  isAvailable: z.boolean().default(true),
  images: z.array(z.string().url()).optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const GroundComponent = registry.register('Ground', GroundSchema);

export type IGroundDto = z.infer<typeof GroundSchema>;
