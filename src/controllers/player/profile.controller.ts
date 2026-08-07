import { Request, Response } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.model';
import { Notification } from '../../models/Notification.model';
import { Venue } from '../../models/Venue.model';
import { Promotion } from '../../models/Promotion.model';
import { Referral } from '../../models/Referral.model';
import { Otp } from '../../models/Otp.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError } from '../../utils/ApiError';

const PHONE_OTP_RESEND_COOLDOWN_SECONDS = 60;

const MILESTONE_TIERS = [
  { tier: 'Bronze', minBookings: 0, minPoints: 0, badge: '🥉' },
  { tier: 'Silver', minBookings: 5, minPoints: 100, badge: '🥈' },
  { tier: 'Gold', minBookings: 15, minPoints: 300, badge: '🥇' },
  { tier: 'Platinum', minBookings: 30, minPoints: 600, badge: '💎' },
  { tier: 'Legend', minBookings: 50, minPoints: 1000, badge: '🏆' },
];

const addressSchema = z.object({
  street: z.string().optional(),
  area: z.string().optional(),
  city: z.string().optional(),
  landmark: z.string().optional(),
  country: z.string().optional(), // Added for international expansion
});

const updateProfileSchema = z.object({
  name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters')
    .optional(),
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(/^[a-z0-9_]+$/, 'Username may only contain lowercase letters, numbers and underscores')
    .optional(),
  email: z.string().email().optional(),
  city: z.string().optional(),
  address: addressSchema.optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

const requestPhoneOtpSchema = z.object({
  countryCode: z.string().default('+880'),
  phoneNumber: z.string().min(6),
});

const confirmPhoneSchema = z.object({
  countryCode: z.string().default('+880'),
  phoneNumber: z.string().min(6),
  otp: z.string().length(6),
});

function normalizePhone(countryCode: string, phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, '');
  const code = countryCode.startsWith('+') ? countryCode : `+${countryCode}`;
  return `${code}${digits.replace(/^0+/, '')}`;
}

export const getProfile = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).lean();
  res.json(new ApiResponse(200, { user }));
});

export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const { lat, lng, ...body } = updateProfileSchema.parse(req.body);

  if (body.username) {
    const taken = await User.findOne({ username: body.username, _id: { $ne: req.user!._id } }).lean();
    if (taken) throw new ApiError(409, 'Username is already taken');
  }

  const update: Record<string, any> = { ...body };
  if (lat !== undefined && lng !== undefined) {
    update.location = { type: 'Point', coordinates: [lng, lat] };
  }

  const user = await User.findByIdAndUpdate(req.user!._id, update, { new: true }).lean();
  res.json(new ApiResponse(200, { user }));
});

export const requestPhoneUpdateOtp = asyncHandler(async (req: Request, res: Response) => {
  const { countryCode, phoneNumber } = requestPhoneOtpSchema.parse(req.body);
  const phone = normalizePhone(countryCode, phoneNumber);

  const inUse = await User.findOne({ phone, _id: { $ne: req.user!._id } }).lean();
  if (inUse) throw new ApiError(409, 'Phone number is already in use');

  const existing = await Otp.findOne({ phone }).lean();
  if (existing) {
    const elapsedMs = Date.now() - new Date(existing.createdAt).getTime();
    const remaining = PHONE_OTP_RESEND_COOLDOWN_SECONDS - Math.floor(elapsedMs / 1000);
    if (remaining > 0) {
      throw new ApiError(429, `Please wait ${remaining}s before requesting another code`, [], 'OTP_COOLDOWN');
    }
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await Otp.findOneAndUpdate({ phone }, { otp, expiresAt }, { upsert: true, new: true });

  console.log(`[OTP SERVICE] Phone-update code for ${phone} is: ${otp}`);

  res.json(new ApiResponse(200, { resendCooldownSeconds: PHONE_OTP_RESEND_COOLDOWN_SECONDS }, 'OTP sent to phone'));
});

export const confirmPhoneUpdate = asyncHandler(async (req: Request, res: Response) => {
  const body = confirmPhoneSchema.parse(req.body);
  const phone = normalizePhone(body.countryCode, body.phoneNumber);

  const otpRecord = await Otp.findOne({ phone });
  if (!otpRecord) throw new ApiError(400, 'Invalid or expired OTP');
  if (otpRecord.otp !== body.otp) throw new ApiError(400, 'Invalid or expired OTP');
  if (otpRecord.expiresAt < new Date()) throw new ApiError(400, 'Invalid or expired OTP');

  await Otp.deleteOne({ _id: otpRecord._id });

  const user = await User.findByIdAndUpdate(
    req.user!._id,
    { phone, phoneVerified: true },
    { new: true }
  ).lean();

  res.json(new ApiResponse(200, { user }, 'Phone number updated'));
});

/**
 * POST /player/profile/avatar
 * Uploads and sets the user's avatar.
 * Changed: stores as avatar: { publicId, url } instead of profilePhoto string.
 */
export const uploadAvatar = asyncHandler(async (req: Request, res: Response) => {
  const url: string | undefined = (req as any).cloudinaryUrl;
  const publicId: string | undefined = (req as any).cloudinaryPublicId ?? '';

  if (!url) throw new ApiError(400, 'No image uploaded');

  const user = await User.findByIdAndUpdate(
    req.user!._id,
    { avatar: { publicId: publicId ?? '', url } },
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
  const { venueId } = req.query as Record<string, string>;
  const now = new Date();

  const scopeFilter: Record<string, any>[] = [{ scope: 'global' }];
  if (venueId) {
    const venue = await Venue.findById(venueId).select('ownerId').lean();
    if (venue) {
      scopeFilter.push({ scope: 'owner', ownerId: venue.ownerId });
      scopeFilter.push({ scope: 'venue', venueId: venue._id });
      scopeFilter.push({ scope: 'slot', venueId: venue._id });
    }
  }

  const offers = await Promotion.find({
    isActive: true,
    isPublic: true,
    $or: scopeFilter,
    $and: [
      { $or: [{ expiresAt: { $gt: now } }, { expiresAt: null }] },
      { $expr: { $or: [{ $lte: ['$maxUses', 0] }, { $lt: ['$usedCount', '$maxUses'] }] } },
    ],
  }).lean();
  res.json(new ApiResponse(200, { offers }));
});
