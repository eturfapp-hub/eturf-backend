import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const NotificationSchema = z.object({
  id: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e9' }),
  userId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  title: z.string().openapi({ example: 'Booking Confirmed 🎉' }),
  body: z.string().openapi({ example: 'Your booking for Pitch A on 2026-08-01 18:00 is confirmed.' }),
  type: z.enum(['BOOKING_CONFIRMED', 'SLOT_EXPIRING', 'PAYMENT_RECEIVED', 'SYSTEM']).openapi({ example: 'BOOKING_CONFIRMED' }),
  isRead: z.boolean().default(false),
  createdAt: z.string().datetime().optional(),
});

export const NotificationComponent = registry.register('Notification', NotificationSchema);
export type INotificationDto = z.infer<typeof NotificationSchema>;
