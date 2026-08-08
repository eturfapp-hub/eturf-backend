import { Schema, model, Document, Types } from 'mongoose';

type NotificationType =
  | 'booking_confirmed'
  | 'booking_cancelled'
  | 'payment_expiry'
  | 'friend_request'
  | 'match_invite'
  | 'owner_approved'
  | 'review_reminder'
  | 'broadcast';

export interface INotification extends Document {
  userId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  isRead: boolean;
  refId?: string;
  refType?: 'booking' | 'match' | 'venue';
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: ['booking_confirmed', 'booking_cancelled', 'payment_expiry', 'friend_request', 'match_invite', 'owner_approved', 'review_reminder', 'broadcast'],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, required: true },
    isRead: { type: Boolean, default: false },
    refId: String,
    refType: { type: String, enum: ['booking', 'match', 'venue'] },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, isRead: 1 });
notificationSchema.index({ userId: 1, createdAt: -1 });

export const Notification = model<INotification>('Notification', notificationSchema);
