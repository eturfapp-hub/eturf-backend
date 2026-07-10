import { Request, Response } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.model';
import { Notification } from '../../models/Notification.model';
import { Venue } from '../../models/Venue.model';
import { Promotion } from '../../models/Promotion.model';
import { Referral } from '../../models/Referral.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError } from '../../utils/ApiError';

const MILESTONE_TIERS = [
  { tier: 'Bronze', minBookings: 0, minPoints: 0, badge: '🥉' },
  { tier: 'Silver', minBookings: 5, minPoints: 100, badge: '🥈' },
  { tier: 'Gold', minBookings: 15, minPoints: 300, badge: '🥇' },
  { tier: 'Platinum', minBookings: 30, minPoints: 600, badge: '💎' },
  { tier: 'Legend', minBookings: 50, minPoints: 1000, badge: '🏆' },
];

const updateProfileSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  city: z.string().optional(),
});

export const getProfile = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).lean();
  res.json(new ApiResponse(200, { user }));
});

export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const body = updateProfileSchema.parse(req.body);
  const user = await User.findByIdAndUpdate(req.user!._id, body, { new: true }).lean();
  res.json(new ApiResponse(200, { user }));
});

export const uploadAvatar = asyncHandler(async (req: Request, res: Response) => {
  const url: string | undefined = (req as any).cloudinaryUrl;
  if (!url) throw new ApiError(400, 'No image uploaded');
  const user = await User.findByIdAndUpdate(
    req.user!._id,
    { profilePhoto: url },
    { new: true }
  ).lean();
  res.json(new ApiResponse(200, { user }));
});

export const getNotifications = asyncHandler(async (req: Request, res: Response) => {
  const { page = '1', limit = '20' } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [notifications, total, unread] = await Promise.all([
    Notification.find({ userId: req.user!._id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Notification.countDocuments({ userId: req.user!._id }),
    Notification.countDocuments({ userId: req.user!._id, isRead: false }),
  ]);

  res.json(new ApiResponse(200, { notifications, total, unread, page: parseInt(page) }));
});

export const markNotificationsRead = asyncHandler(async (req: Request, res: Response) => {
  await Notification.updateMany({ userId: req.user!._id, isRead: false }, { isRead: true });
  res.json(new ApiResponse(200, null, 'Notifications marked as read'));
});

export const getMilestones = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).lean();
  const bookings = user?.totalBookings ?? 0;
  const points = user?.totalPoints ?? 0;

  const currentTier = [...MILESTONE_TIERS]
    .reverse()
    .find((t) => bookings >= t.minBookings && points >= t.minPoints) ?? MILESTONE_TIERS[0];

  const nextTier = MILESTONE_TIERS[MILESTONE_TIERS.indexOf(currentTier) + 1] ?? null;

  res.json(new ApiResponse(200, { points, totalBookings: bookings, currentTier, nextTier, tiers: MILESTONE_TIERS }));
});

export const getReferral = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).lean();
  const referrals = await Referral.find({ referrerUid: req.user!._id }).lean();
  const rewarded = referrals.filter((r) => r.status === 'rewarded').length;

  res.json(new ApiResponse(200, {
    referralCode: user?.referralCode,
    totalReferrals: referrals.length,
    rewardedReferrals: rewarded,
    pendingReferrals: referrals.length - rewarded,
  }));
});

export const getFavorites = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).lean();
  const venues = await Venue.find({
    _id: { $in: user?.favorites ?? [] },
    isApproved: true,
  }).lean();
  res.json(new ApiResponse(200, { venues }));
});

export const addFavorite = asyncHandler(async (req: Request, res: Response) => {
  await User.findByIdAndUpdate(req.user!._id, {
    $addToSet: { favorites: req.params.venueId },
  });
  res.json(new ApiResponse(200, null, 'Added to favorites'));
});

export const removeFavorite = asyncHandler(async (req: Request, res: Response) => {
  await User.findByIdAndUpdate(req.user!._id, {
    $pull: { favorites: req.params.venueId },
  });
  res.json(new ApiResponse(200, null, 'Removed from favorites'));
});

export const getOffers = asyncHandler(async (req: Request, res: Response) => {
  const now = new Date();
  const offers = await Promotion.find({
    isActive: true,
    $or: [{ expiresAt: { $gt: now } }, { expiresAt: null }],
    $expr: { $lt: ['$usedCount', '$maxUses'] },
  }).lean();
  res.json(new ApiResponse(200, { offers }));
});
