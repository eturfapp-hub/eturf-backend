import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const NotificationTypeSchema = z.enum([
  'booking_confirmed',
  'booking_cancelled',
  'payment_expiry',
  'friend_request',
  'match_invite',
  'owner_approved',
  'review_reminder',
]).openapi({
  example: 'booking_confirmed',
});

export const NotificationRefTypeSchema = z.enum(['booking', 'match', 'venue']).openapi({
  example: 'booking',
});

export const NotificationSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e9' }),
  userId: z.string().openapi({ description: 'User MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  title: z.string().openapi({ example: 'Booking Confirmed 🎉' }),
  body: z.string().openapi({ example: 'Your booking for Pitch A on 2026-08-01 18:00 is confirmed.' }),
  type: NotificationTypeSchema,
  isRead: z.boolean().default(false),
  refId: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
  refType: NotificationRefTypeSchema.optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const NotificationComponent = registry.register('Notification', NotificationSchema);
export type INotificationDto = z.infer<typeof NotificationSchema>;
