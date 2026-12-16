import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const BookingStatusSchema = z.enum(['pending_payment', 'confirmed', 'cancelled', 'completed']).openapi({
  example: 'confirmed',
});

export const PaymentStatusSchema = z.enum(['unpaid', 'submitted', 'paid', 'refunded']).openapi({
  example: 'paid',
});

export const PaymentMethodSchema = z.enum(['bkash', 'nagad', 'card', 'cash']).openapi({
  example: 'bkash',
});

export const BookingSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
  bookingRef: z.string().openapi({ example: 'BK-20260801-9876' }),
  playerId: z.string().openapi({ description: 'User MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  venueId: z.string().openapi({ description: 'Venue MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  pitchId: z.string().openapi({ description: 'Pitch MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e3' }),
  slotId: z.string().openapi({ description: 'Slot MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e4' }),
  venueName: z.string().openapi({ example: 'Dhaka Arena Turf' }),
  venueAddress: z.string().openapi({ example: 'Banani, Dhaka' }),
  pitchName: z.string().openapi({ example: 'Pitch A (7-a-side)' }),
  date: z.string().openapi({ example: '2026-08-01' }),
  startTime: z.string().openapi({ example: '18:00' }),
  endTime: z.string().openapi({ example: '19:00' }),
  totalAmount: z.number().openapi({ example: 2500 }),
  platformFee: z.number().default(0),
  depositAmount: z.number().optional().openapi({ description: 'Paid online now. Absent on bookings made before deposits existed (the whole price was online).', example: 1250 }),
  balanceDue: z.number().default(0).openapi({ description: 'Paid in cash at the ground (half-payment venues).', example: 1250 }),
  paymentPolicy: z.enum(['full', 'half']).default('full'),
  trxId: z.string().optional().openapi({ example: '8N7A6D5EE7' }),
  paymentSubmittedAt: z.string().datetime().optional(),
  paymentNote: z.string().optional().openapi({ description: 'Why the last submitted payment was rejected' }),
  ownerPayout: z.number().default(0),
  status: BookingStatusSchema.default('pending_payment'),
  paymentStatus: PaymentStatusSchema.default('unpaid'),
  paymentMethod: PaymentMethodSchema.default('bkash'),
  paymentRef: z.string().optional().openapi({ example: 'BKASH_TRX123456' }),
  paymentExpiry: z.string().datetime().optional(),
  cancelledBy: z.string().optional().openapi({ example: 'player' }),
  cancelReason: z.string().optional().openapi({ example: 'Incorrect slot selected' }),
  hasReview: z.boolean().default(false),
  isManual: z.boolean().default(false),
  category: z.enum(['walk-in', 'maintenance']).optional().openapi({ example: 'walk-in' }),
  teamName: z.string().optional().openapi({ example: 'Walk-in' }),
  phone: z.string().optional().openapi({ example: '01712345678' }),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const BookingComponent = registry.register('Booking', BookingSchema);

export type IBookingDto = z.infer<typeof BookingSchema>;
