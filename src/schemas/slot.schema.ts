import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const SlotStatusSchema = z.enum(['AVAILABLE', 'LOCKED', 'BOOKED', 'MAINTENANCE']).openapi({
  example: 'AVAILABLE',
});

export const SlotSchema = z.object({
  id: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e4' }),
  groundId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e3' }),
  date: z.string().openapi({ example: '2026-08-01' }),
  startTime: z.string().openapi({ example: '18:00' }),
  endTime: z.string().openapi({ example: '19:00' }),
  price: z.number().positive().openapi({ example: 2500 }),
  status: SlotStatusSchema,
  lockedBy: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  lockExpiresAt: z.string().datetime().optional(),
});

export const SlotComponent = registry.register('Slot', SlotSchema);

export type ISlotDto = z.infer<typeof SlotSchema>;
