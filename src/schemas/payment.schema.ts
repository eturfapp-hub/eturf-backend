import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const PaymentMethodSchema = z.enum(['BKASH', 'NAGAD', 'CARD', 'CASH_AT_TURF']).openapi({ example: 'BKASH' });

export const PaymentSchema = z.object({
  id: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e8' }),
  bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
  amount: z.number().openapi({ example: 2500 }),
  method: PaymentMethodSchema,
  transactionId: z.string().openapi({ example: 'TRX-982341234' }),
  status: z.enum(['SUCCESS', 'FAILED', 'PENDING']).openapi({ example: 'SUCCESS' }),
  createdAt: z.string().datetime().optional(),
});

export const PaymentComponent = registry.register('Payment', PaymentSchema);
export type IPaymentDto = z.infer<typeof PaymentSchema>;
