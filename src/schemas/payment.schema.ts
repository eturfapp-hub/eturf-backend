import { z } from 'zod';
import { registry } from '../docs/openapi/registry';
import { PaymentMethodSchema } from './booking.schema';

export const PaymentSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e8' }),
  bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
  amount: z.number().openapi({ example: 2500 }),
  method: PaymentMethodSchema,
  transactionId: z.string().openapi({ example: 'TRX-982341234' }),
  status: z.enum(['success', 'failed', 'pending']).openapi({ example: 'success' }),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const PaymentComponent = registry.register('Payment', PaymentSchema);
export type IPaymentDto = z.infer<typeof PaymentSchema>;
