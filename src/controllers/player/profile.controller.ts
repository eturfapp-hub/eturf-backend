import { Request, Response } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.model';
import { Notification } from '../../models/Notification.model';
import { Venue } from '../../models/Venue.model';
import { Promotion } from '../../models/Promotion.model';
import { Referral } from '../../models/Referral.model';
import { PointHistory } from '../../models/PointHistory.model';
import { PlatformConfig } from '../../models/PlatformConfig.model';
import { computePointsRedemption } from '../../utils/pointsRedemption';
import {
  issueOtp,
  verifyAndConsumeOtp,
  assertPhoneDeliveryAvailable,
  logPhoneOtpForDevelopment,
  OTP_RESEND_COOLDOWN_SECONDS,
} from '../../services/otp.service';
import { emailService } from '../../services/email.service';
import { revokeUserSessions } from '../../services/session.service';
import { env } from '../../config/env';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';
import { deleteCloudinaryImage } from '../../utils/cloudinary';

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

const requestEmailOtpSchema = z.object({ email: z.string().email() });
const confirmEmailSchema = z.object({ email: z.string().email(), otp: z.string().length(6) });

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

  // The email is the sign-in identity: it can only change through the verified flow below, otherwise anyone
  // could squat on another person's address. Re-sending the current value is harmless and ignored.
  if (body.email !== undefined) {
    const current = await User.findById(req.user!._id).select('email').lean();
    if (body.email.toLowerCase().trim() !== (current?.email ?? '').toLowerCase()) {
      throw new ApiError(400, 'To change your email, verify a code sent to the new address.', [], 'EMAIL_CHANGE_REQUIRES_VERIFICATION');
    }
    delete body.email;
  }

  const update: Record<string, any> = { ...body };
  if (lat !== undefined && lng !== undefined) {
    update.location = { type: 'Point', coordinates: [lng, lat] };
  }

  const user = await User.findByIdAndUpdate(req.user!._id, update, { returnDocument: 'after' }).lean();
  res.json(new ApiResponse(200, { user }));
});

/** POST /profile/email/request-otp: sends a code to the NEW address. */
export const requestEmailUpdateOtp = asyncHandler(async (req: Request, res: Response) => {
  const { email } = requestEmailOtpSchema.parse(req.body);
  const lower = email.toLowerCase().trim();

  const inUse = await User.findOne({ email: lower, _id: { $ne: req.user!._id } }).lean();
  if (inUse) throw new ApiError(409, 'Email is already in use');

  const otp = await issueOtp({ email: lower }, OTP_RESEND_COOLDOWN_SECONDS);
  const sent = await emailService.sendVerificationOtp(lower, otp);
  if (!sent && env.NODE_ENV !== 'development') {
    throw new ApiError(503, 'We could not send the verification email. Please try again shortly.', [], 'OTP_DELIVERY_FAILED');
  }
  res.json(new ApiResponse(200, { resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS }, 'Verification code sent'));
});

/** PUT /profile/email/confirm: proves control of the new address, then switches the account to it. */
export const confirmEmailUpdate = asyncHandler(async (req: Request, res: Response) => {
  const { email, otp } = confirmEmailSchema.parse(req.body);
  const lower = email.toLowerCase().trim();

  await verifyAndConsumeOtp({ email: lower }, otp);

  let user;
  try {
    user = await User.findOneAndUpdate(
      { _id: req.user!._id },
      { email: lower },
      { returnDocument: 'after', runValidators: true }
    ).lean();
  } catch (err: any) {
    if (err?.code === 11000) throw new ApiError(409, 'Email is already in use');
    throw err;
  }
  // A sign-in identity changed: every OTHER session of this account is signed out.
  await revokeUserSessions(req.user!._id, undefined, req.user!.sessionId);

  res.json(new ApiResponse(200, { user }, 'Email updated'));
});

export const requestPhoneUpdateOtp = asyncHandler(async (req: Request, res: Response) => {
  const { countryCode, phoneNumber } = requestPhoneOtpSchema.parse(req.body);
  const phone = normalizePhone(countryCode, phoneNumber);

  const inUse = await User.findOne({ phone, _id: { $ne: req.user!._id } }).lean();
  if (inUse) throw new ApiError(409, 'Phone number is already in use');

  assertPhoneDeliveryAvailable();
  const otp = await issueOtp({ phone }, PHONE_OTP_RESEND_COOLDOWN_SECONDS);
  logPhoneOtpForDevelopment(phone, otp);

  res.json(new ApiResponse(200, { resendCooldownSeconds: PHONE_OTP_RESEND_COOLDOWN_SECONDS }, 'OTP sent to phone'));
});

export const confirmPhoneUpdate = asyncHandler(async (req: Request, res: Response) => {
  const body = confirmPhoneSchema.parse(req.body);
  const phone = normalizePhone(body.countryCode, body.phoneNumber);

  await verifyAndConsumeOtp({ phone }, body.otp);

  const user = await User.findByIdAndUpdate(
    req.user!._id,
    { phone, phoneVerified: true },
    { returnDocument: 'after' }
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

  // returnDocument 'before' gives us the previous avatar so its file can be removed once replaced.
  const previous = await User.findByIdAndUpdate(
    req.user!._id,
    { avatar: { publicId: publicId ?? '', url } },
    { returnDocument: 'before' }
  ).lean();
  if (previous?.avatar?.publicId && previous.avatar.publicId !== publicId && previous.avatar.publicId.startsWith('eturf/')) {
    await deleteCloudinaryImage(previous.avatar.publicId);
  }
  const user = await User.findById(req.user!._id).lean();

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

export const markNotificationRead = asyncHandler(async (req: Request, res: Response) => {
  // Scoped to the caller: someone else's notification id answers 404.
  const updated = await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user!._id },
    { isRead: true },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) throw new NotFoundError('Notification not found');
  res.json(new ApiResponse(200, null, 'Notification marked as read'));
});

export const markNotificationsRead = asyncHandler(async (req: Request, res: Response) => {
  await Notification.updateMany({ userId: req.user!._id, isRead: false }, { isRead: true });
  res.json(new ApiResponse(200, null, 'Notifications marked as read'));
});

export const getMilestones = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).lean();
  const bookings = user?.totalBookings ?? 0;
  const points = user?.totalPoints ?? 0;

  // A tier is earned, so it counts every point ever earned. Spending points on a booking must not demote the player.
  const earnedAgg = await PointHistory.aggregate<{ total: number }>([
    { $match: { userId: req.user!._id, amount: { $gt: 0 }, type: { $in: ['booking_reward', 'referral_reward', 'admin_grant'] } } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const earned = Math.max(points, earnedAgg[0]?.total ?? 0);

  const currentTier = [...MILESTONE_TIERS]
    .reverse()
    .find((t) => bookings >= t.minBookings && earned >= t.minPoints) ?? MILESTONE_TIERS[0];

  const nextTier = MILESTONE_TIERS[MILESTONE_TIERS.indexOf(currentTier) + 1] ?? null;

  res.json(new ApiResponse(200, { points, earnedPoints: earned, totalBookings: bookings, currentTier, nextTier, tiers: MILESTONE_TIERS }));
});

const redemptionQuery = z.object({ price: z.coerce.number().int().min(0).max(10_000_000) });

/**
 * What the player's points would save on a booking of this price (after any coupon). The same calculation the booking
 * itself uses, so the number shown is the number charged; only a preview, the booking re-checks everything.
 */
export const previewPointsRedemption = asyncHandler(async (req: Request, res: Response) => {
  const { price } = redemptionQuery.parse(req.query);
  const [user, config] = await Promise.all([User.findById(req.user!._id).select('totalPoints').lean(), PlatformConfig.findOne().lean()]);
  const rules = {
    enabled: config?.pointsRedemptionEnabled ?? false,
    takaPerPoint: config?.pointsTakaValue ?? 1,
    maxPercentPerBooking: config?.pointsMaxPercentPerBooking ?? 20,
  };
  const availablePoints = user?.totalPoints ?? 0;
  const { pointsUsed, discount } = computePointsRedemption({
    priceAfterCoupon: price,
    commissionRate: config?.commissionRate ?? 0.15,
    availablePoints,
    config: rules,
  });
  res.json(new ApiResponse(200, { enabled: rules.enabled, availablePoints, takaPerPoint: rules.takaPerPoint, pointsUsed, discount, payable: price - discount }));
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
