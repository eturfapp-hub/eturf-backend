import { Types } from 'mongoose';
import { messaging } from '../config/firebase';
import { Notification } from '../models/Notification.model';
import { Device } from '../models/Device.model';
import { emitNotification } from '../socket/slot.socket';
import { logger } from '../utils/logger';

type NotificationType =
  | 'booking_confirmed'
  | 'booking_cancelled'
  | 'payment_expiry'
  | 'friend_request'
  | 'match_invite'
  | 'owner_approved'
  | 'review_reminder'
  | 'broadcast';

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
  const doc = await Notification.create({ userId, type, title, body, isRead: false, ...meta });

  emitNotification(userId.toString(), {
    notifId: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    body: doc.body,
    isRead: doc.isRead,
    refId: doc.refId,
    refType: doc.refType,
    createdAt: doc.createdAt,
  });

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
        logger.warn('FCM send failed (non-fatal)', { deviceId: String(device._id), err: fcmErr });
      }
    })
  );
}
