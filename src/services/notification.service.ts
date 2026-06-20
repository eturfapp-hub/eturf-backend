import { Types } from 'mongoose';
import { messaging } from '../config/firebase';
import { Notification } from '../models/Notification.model';
import { User } from '../models/User.model';

type NotificationType =
  | 'booking_confirmed'
  | 'booking_cancelled'
  | 'payment_expiry'
  | 'friend_request'
  | 'match_invite'
  | 'owner_approved'
  | 'review_reminder';

export async function sendNotification(
  userId: Types.ObjectId,
  type: NotificationType,
  title: string,
  body: string,
  meta?: { refId?: string; refType?: 'booking' | 'match' | 'venue' }
): Promise<void> {
  await Notification.create({ userId, type, title, body, isRead: false, ...meta });

  const user = await User.findById(userId).select('fcmToken').lean();
  if (user?.fcmToken) {
    try {
      await messaging.send({
        token: user.fcmToken,
        notification: { title, body },
        data: { type, refId: meta?.refId ?? '', refType: meta?.refType ?? '' },
      });
    } catch (fcmErr) {
      console.warn('FCM send failed (non-fatal):', fcmErr);
    }
  }
}
