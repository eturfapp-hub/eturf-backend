import { Types } from 'mongoose';
import { messaging } from '../config/firebase';
import { Notification } from '../models/Notification.model';
import { Device } from '../models/Device.model';

type NotificationType =
  | 'booking_confirmed'
  | 'booking_cancelled'
  | 'payment_expiry'
  | 'friend_request'
  | 'match_invite'
  | 'owner_approved'
  | 'review_reminder';

/**
 * Sends a push notification to all active devices for a user.
 * Also saves the notification to the Notifications collection.
 *
 * Updated: Replaced User.fcmToken lookup with Device.find({ userId })
 * to support multiple devices per user.
 */
export async function sendNotification(
  userId: Types.ObjectId,
  type: NotificationType,
  title: string,
  body: string,
  meta?: { refId?: string; refType?: 'booking' | 'match' | 'venue' }
): Promise<void> {
  await Notification.create({ userId, type, title, body, isRead: false, ...meta });

  // Fetch all devices for this user that have a push token
  const devices = await Device.find({
    userId,
    pushToken: { $exists: true, $nin: [null, ''] },
  })
    .select('pushToken')
    .lean();

  if (!devices.length) return;

  // Send to each device in parallel; failures are non-fatal
  await Promise.allSettled(
    devices.map(async (device) => {
      if (!device.pushToken) return;
      try {
        await messaging.send({
          token: device.pushToken,
          notification: { title, body },
          data: { type, refId: meta?.refId ?? '', refType: meta?.refType ?? '' },
        });
      } catch (fcmErr) {
        console.warn(`FCM send failed for device ${device._id} (non-fatal):`, fcmErr);
      }
    })
  );
}
