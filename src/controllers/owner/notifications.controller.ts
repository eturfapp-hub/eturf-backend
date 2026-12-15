import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { Notification } from '../../models/Notification.model';
import { NotFoundError } from '../../utils/ApiError';

/** Map backend notification types → frontend UI category */
function toFrontendType(type: string): 'booking' | 'payment' | 'review' | 'system' {
  if (type.startsWith('booking')) return 'booking';
  if (type.startsWith('payment') || type === 'payment_expiry') return 'payment';
  if (type === 'review_reminder') return 'review';
  return 'system';
}

/**
 * GET /api/v1/owner/notifications
 * Paginated notifications inbox for the authenticated owner.
 */
export const getNotifications = asyncHandler(async (req: Request, res: Response) => {
  const { page = '1', limit = '20' } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const userId = req.user!._id;

  const [notifications, total, unread] = await Promise.all([
    Notification.find({ userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Notification.countDocuments({ userId }),
    Notification.countDocuments({ userId, isRead: false }),
  ]);

  const mapped = notifications.map((n) => ({
    id: n._id.toString(),
    type: toFrontendType(n.type),
    title: n.title,
    message: n.body,
    date: (n.createdAt as Date).toISOString(),
    read: n.isRead,
    link: n.refType === 'booking' && n.refId ? `/bookings/${n.refId}` : undefined,
  }));

  res.json(new ApiResponse(200, { notifications: mapped, total, unread, page: parseInt(page) }));
});

/**
 * PUT /api/v1/owner/notifications/:id/read
 * Mark a single notification as read.
 */
export const markNotificationRead = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!._id;
  // Scoped to the caller; someone else's (or a missing) notification is a 404, never a silent success.
  const updated = await Notification.findOneAndUpdate({ _id: req.params.id, userId }, { isRead: true });
  if (!updated) throw new NotFoundError('Notification not found');
  res.json(new ApiResponse(200, null, 'Notification marked as read'));
});

/**
 * PUT /api/v1/owner/notifications/read
 * Mark ALL notifications for the owner as read.
 */
export const markAllNotificationsRead = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!._id;
  await Notification.updateMany({ userId, isRead: false }, { isRead: true });
  res.json(new ApiResponse(200, null, 'All notifications marked as read'));
});
