import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const SlotStatusSchema = z.enum(['available', 'booked', 'reserved', 'inactive']).openapi({
  example: 'available',
});

export const SlotSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e4' }),
  pitchId: z.string().openapi({ description: 'Pitch MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e3' }),
  venueId: z.string().openapi({ description: 'Venue MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  date: z.string().openapi({ example: '2026-08-01' }),
  startTime: z.string().openapi({ example: '18:00' }),
  endTime: z.string().openapi({ example: '19:00' }),
  durationMinutes: z.number().default(60),
  price: z.number().default(0).openapi({ example: 2500 }),
  isNightRate: z.boolean().default(false),
  status: SlotStatusSchema.default('available'),
  bookingId: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
  reservedUntil: z.string().datetime().optional(),
  reservedBy: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const SlotComponent = registry.register('Slot', SlotSchema);

export type ISlotDto = z.infer<typeof SlotSchema>;
