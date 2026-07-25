import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const BookingStatusSchema = z.enum(['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED']).openapi({
  example: 'CONFIRMED',
});

export const PaymentStatusSchema = z.enum(['UNPAID', 'PAID', 'REFUNDED', 'FAILED']).openapi({
  example: 'PAID',
});

export const BookingSchema = z.object({
  id: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
  bookingNumber: z.string().openapi({ example: 'BK-20260801-9876' }),
  playerId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  groundId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e3' }),
  slotIds: z.array(z.string()).openapi({ example: ['66a1b2c3d4e5f6a7b8c9d0e4'] }),
  date: z.string().openapi({ example: '2026-08-01' }),
  totalAmount: z.number().openapi({ example: 2500 }),
  advanceAmountPaid: z.number().default(0),
  bookingStatus: BookingStatusSchema,
  paymentStatus: PaymentStatusSchema,
  qrCodeUrl: z.string().url().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const BookingComponent = registry.register('Booking', BookingSchema);

export type IBookingDto = z.infer<typeof BookingSchema>;
