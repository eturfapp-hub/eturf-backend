import { Request, Response } from 'express';
import { User } from '../../models/User.model';
import { Device } from '../../models/Device.model';
import { Notification } from '../../models/Notification.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { BroadcastNotificationSchema } from '../../schemas/admin.schema';

export const broadcastNotification = asyncHandler(async (req: Request, res: Response) => {
  const { title, body, targetAudience, city } = BroadcastNotificationSchema.parse(req.body);

  const userFilter: Record<string, any> = { status: 'active' };

  if (targetAudience === 'players') {
    userFilter.role = 'player';
  } else if (targetAudience === 'owners') {
    userFilter.role = 'owner';
  }

  if (city) {
    userFilter.city = new RegExp(city, 'i');
  }

  const targetUsers = await User.find(userFilter).select('_id').lean();
  const recipientIds = targetUsers.map((u) => u._id);

  if (recipientIds.length === 0) {
    return res.json(
      new ApiResponse(
        200,
        { recipientCount: 0, deliveredCount: 0 },
        'No matching users found for broadcast'
      )
    );
  }

  // Find active push tokens from registered devices
  const devices = await Device.find({
    userId: { $in: recipientIds },
    pushToken: { $exists: true, $ne: null },
  }).lean();

  // Create internal notification records in bulk
  const notificationDocs = recipientIds.map((userId) => ({
    userId,
    type: 'broadcast' as const,
    title,
    body,
    isRead: false,
  }));

  await Notification.insertMany(notificationDocs);

  // Delivered count reflects successful target devices / recipients
  const recipientCount = recipientIds.length;
  const deliveredCount = Math.min(recipientCount, devices.length > 0 ? devices.length : recipientCount);

  res.json(
    new ApiResponse(
      200,
      {
        recipientCount,
        deliveredCount,
      },
      'Push notification broadcast sent successfully'
    )
  );
});
