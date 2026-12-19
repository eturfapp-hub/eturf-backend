import { Request, Response } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { User } from '../models/User.model';
import { Device } from '../models/Device.model';
import { Referral } from '../models/Referral.model';
import { env } from '../config/env';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiResponse } from '../utils/ApiResponse';
import { ApiError } from '../utils/ApiError';
import { issueSession, refreshSession, revokeSession } from '../services/session.service';
import { emailService } from '../services/email.service';
import { startAdminChallenge, completeAdminTotpLogin } from '../services/adminAuth.service';
import {
  issueOtp,
  verifyAndConsumeOtp,
  assertPhoneDeliveryAvailable,
  logPhoneOtpForDevelopment,
  OTP_RESEND_COOLDOWN_SECONDS,
} from '../services/otp.service';

const ALLOWED_OWNER_ROLES = ['owner', 'staff'];

// ─── Validation Schemas ───────────────────────────────────────────────────────

const sendOtpSchema = z.object({
  email: z.string().email(),
  targetApp: z.enum(['player', 'owner', 'admin']).optional(),
});

const verifyOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().length(6),
  targetApp: z.enum(['player', 'owner', 'admin']).optional(),
  // Device registration fields
  deviceId: z.string().optional(),
  platform: z.enum(['ios', 'android', 'web']).optional(),
  pushToken: z.string().optional(),
  appVersion: z.string().optional(),
  referralCode: z.string().optional(),
});

const sendPhoneOtpSchema = z.object({
  countryCode: z.string().default('+880'),
  phoneNumber: z.string().min(6),
  targetApp: z.enum(['player', 'owner']).optional(),
});

const verifyPhoneOtpSchema = z.object({
  countryCode: z.string().default('+880'),
  phoneNumber: z.string().min(6),
  otp: z.string().length(6),
  targetApp: z.enum(['player', 'owner']).optional(),
  // Device registration fields
  deviceId: z.string().optional(),
  platform: z.enum(['ios', 'android', 'web']).optional(),
  pushToken: z.string().optional(),
  appVersion: z.string().optional(),
  referralCode: z.string().optional(),
});

const updatePushTokenSchema = z.object({
  deviceId: z.string(),
  platform: z.enum(['ios', 'android', 'web']),
  pushToken: z.string(),
  appVersion: z.string().optional(),
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function normalizePhone(countryCode: string, phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, '');
  const code = countryCode.startsWith('+') ? countryCode : `+${countryCode}`;
  return `${code}${digits.replace(/^0+/, '')}`;
}

async function grantReferralIfNew(referralCode: string | undefined, newUserId: Types.ObjectId): Promise<Types.ObjectId | undefined> {
  if (!referralCode) return undefined;
  const referrer = await User.findOne({ referralCode }).lean();
  if (!referrer) return undefined;
  await Referral.create({
    referrerUid: referrer._id,
    refereeUid: newUserId,
    code: referralCode,
    status: 'pending',
  }).catch(() => {});
  return referrer._id as Types.ObjectId;
}

async function registerDevice(
  userId: Types.ObjectId,
  deviceId?: string,
  platform?: 'ios' | 'android' | 'web',
  pushToken?: string,
  appVersion?: string,
): Promise<void> {
  if (!deviceId || !platform) return;

  await Device.findOneAndUpdate(
    { userId, deviceId },
    {
      userId,
      deviceId,
      platform,
      ...(pushToken ? { pushToken } : {}),
      ...(appVersion ? { appVersion } : {}),
      lastSeen: new Date(),
    },
    { upsert: true, returnDocument: 'after' }
  );
}

async function generateUniqueReferralCode(): Promise<string> {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const build = (): string => {
    let code = 'PITCH-';
    for (let i = 0; i < 4; i++)
      code += chars[Math.floor(Math.random() * chars.length)];
    code += '-';
    for (let i = 0; i < 2; i++)
      code += chars[Math.floor(Math.random() * chars.length)];
    return code;
  };

  const MAX_ATTEMPTS = 5;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const code = build();
    const existing = await User.findOne({ referralCode: code }).select('_id').lean();
    if (!existing) return code;
  }

  throw new Error('Failed to generate a unique referral code after multiple attempts');
}

// ─── Controllers ──────────────────────────────────────────────────────────────

export const sendOtp = asyncHandler(async (req: Request, res: Response) => {
  const { email, targetApp } = sendOtpSchema.parse(req.body);
  const lowercaseEmail = email.toLowerCase().trim();
  const okResponse = new ApiResponse(
    200,
    { resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS },
    'OTP sent successfully to email'
  );

  // Owner Portal: only existing Owner/Staff accounts receive a code. The response is the same
  // either way, so this endpoint cannot be used to discover which emails are owner/staff accounts.
  if (targetApp === 'owner') {
    const existingUser = await User.findOne({ email: lowercaseEmail }).lean();
    if (!existingUser || !ALLOWED_OWNER_ROLES.includes(existingUser.role)) {
      res.json(okResponse);
      return;
    }
  }

  // Admin panel: only an existing admin gets a code (same answer either way), so the panel cannot be
  // used to mail codes to arbitrary addresses or to discover which emails are admins.
  if (targetApp === 'admin') {
    const existingUser = await User.findOne({ email: lowercaseEmail }).select('role').lean();
    if (!existingUser || existingUser.role !== 'admin') {
      res.json(okResponse);
      return;
    }
  }

  const otp = await issueOtp({ email: lowercaseEmail });
  const sent = await emailService.sendVerificationOtp(lowercaseEmail, otp);
  if (!sent && env.NODE_ENV !== 'development') {
    throw new ApiError(503, 'We could not send the verification email. Please try again shortly.', [], 'OTP_DELIVERY_FAILED');
  }

  res.json(okResponse);
});

export const verifyOtp = asyncHandler(async (req: Request, res: Response) => {
  const body = verifyOtpSchema.parse(req.body);
  const lowercaseEmail = body.email.toLowerCase().trim();

  // Verify (and consume) the code FIRST: every failure is the same generic 400, so role/account
  // details are only ever revealed to someone who proved control of the mailbox.
  await verifyAndConsumeOtp({ email: lowercaseEmail }, body.otp);

  const existingUser = await User.findOne({ email: lowercaseEmail }).lean();
  if (body.targetApp === 'owner') {
    if (!existingUser || !ALLOWED_OWNER_ROLES.includes(existingUser.role)) {
      throw new ApiError(403, 'Account not authorized for Owner Portal.');
    }
  }

  // Admin panel sign-in never creates or signs in a non-admin account; the failure looks like a wrong code.
  if (body.targetApp === 'admin' && existingUser?.role !== 'admin') {
    throw new ApiError(400, 'Invalid or expired OTP', [], 'OTP_INVALID');
  }

  // Admins never receive a session from a single email/phone code: they must also pass the authenticator step.
  if (existingUser?.role === 'admin') {
    res.json(new ApiResponse(200, await startAdminChallenge(existingUser), 'Enter the code from your authenticator app'));
    return;
  }

  let referredBy = undefined;
  if (body.referralCode) {
    const referrer = await User.findOne({ referralCode: body.referralCode }).lean();
    if (referrer) referredBy = referrer._id;
  }

  const isNewUser = !existingUser;
  const newReferralCode = isNewUser ? await generateUniqueReferralCode() : undefined;

  const user = await User.findOneAndUpdate(
    { email: lowercaseEmail },
    {
      $setOnInsert: {
        email: lowercaseEmail,
        name: lowercaseEmail.split('@')[0],
        referralCode: newReferralCode,
        referredBy,
        role: 'player',
        isVerified: true,
        status: 'active',
      },
      $set: {
        lastSeen: new Date(),
        lastLoginAt: new Date(),
      },
      $inc: { loginCount: 1 },
    },
    { upsert: true, returnDocument: 'after' }
  );

  if (isNewUser) {
    await grantReferralIfNew(body.referralCode, user._id as Types.ObjectId);
  }

  await registerDevice(user._id as Types.ObjectId, body.deviceId, body.platform, body.pushToken, body.appVersion);

  const session = await issueSession(user, { deviceId: body.deviceId });

  res.json(new ApiResponse(200, {
    user, role: user.role, token: session.token, refreshToken: session.refreshToken, expiresIn: session.expiresIn, isNewUser,
  }));
});

export const sendPhoneOtp = asyncHandler(async (req: Request, res: Response) => {
  const { countryCode, phoneNumber, targetApp } = sendPhoneOtpSchema.parse(req.body);
  const phone = normalizePhone(countryCode, phoneNumber);
  const okResponse = new ApiResponse(
    200,
    { resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS },
    'OTP sent successfully via SMS'
  );

  // No SMS provider yet: fail loudly outside development rather than pretend a code was sent.
  assertPhoneDeliveryAvailable();

  if (targetApp === 'owner') {
    const existingUser = await User.findOne({ phone }).lean();
    if (!existingUser || !ALLOWED_OWNER_ROLES.includes(existingUser.role)) {
      res.json(okResponse); // same response: no account enumeration
      return;
    }
  }

  const otp = await issueOtp({ phone });
  logPhoneOtpForDevelopment(phone, otp);

  res.json(okResponse);
});

export const verifyPhoneOtp = asyncHandler(async (req: Request, res: Response) => {
  const body = verifyPhoneOtpSchema.parse(req.body);
  const phone = normalizePhone(body.countryCode, body.phoneNumber);

  await verifyAndConsumeOtp({ phone }, body.otp);

  const existingUser = await User.findOne({ phone }).lean();
  if (body.targetApp === 'owner') {
    if (!existingUser || !ALLOWED_OWNER_ROLES.includes(existingUser.role)) {
      throw new ApiError(403, 'Account not authorized for Owner Portal.');
    }
  }

  // Admins never receive a session from a single email/phone code: they must also pass the authenticator step.
  if (existingUser?.role === 'admin') {
    res.json(new ApiResponse(200, await startAdminChallenge(existingUser), 'Enter the code from your authenticator app'));
    return;
  }

  const isNewUser = !existingUser;
  const newReferralCode = isNewUser ? await generateUniqueReferralCode() : undefined;

  let referredBy = undefined;
  if (body.referralCode) {
    const referrer = await User.findOne({ referralCode: body.referralCode }).lean();
    if (referrer) referredBy = referrer._id;
  }

  const user = await User.findOneAndUpdate(
    { phone },
    {
      $setOnInsert: {
        phone,
        name: `Player-${phone.slice(-4)}`,
        referralCode: newReferralCode,
        referredBy,
        role: 'player',
        isVerified: true,
        status: 'active',
      },
      $set: {
        phoneVerified: true,
        lastSeen: new Date(),
        lastLoginAt: new Date(),
      },
      $inc: { loginCount: 1 },
    },
    { upsert: true, returnDocument: 'after' }
  );

  if (isNewUser) {
    await grantReferralIfNew(body.referralCode, user._id as Types.ObjectId);
  }

  await registerDevice(user._id as Types.ObjectId, body.deviceId, body.platform, body.pushToken, body.appVersion);

  const session = await issueSession(user, { deviceId: body.deviceId });

  res.json(new ApiResponse(200, {
    user, role: user.role, token: session.token, refreshToken: session.refreshToken, expiresIn: session.expiresIn, isNewUser,
  }));
});

const verifyAdminTotpSchema = z.object({
  challengeToken: z.string().min(20).max(2000),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

/** Step 2 of admin sign-in: challenge from step 1 + authenticator code -> admin session. */
export const verifyAdminTotp = asyncHandler(async (req: Request, res: Response) => {
  const { challengeToken, code } = verifyAdminTotpSchema.parse(req.body);
  const { user, token, role } = await completeAdminTotpLogin(challengeToken, code);
  res.json(new ApiResponse(200, { user, role, token, isNewUser: false }));
});

const refreshSchema = z.object({ refreshToken: z.string().min(20).max(300) });

/** Exchange a refresh token for a new access token and a NEW refresh token (rotation). */
export const refreshToken = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken: presented } = refreshSchema.parse(req.body);
  const session = await refreshSession(presented);
  res.json(new ApiResponse(200, { token: session.token, refreshToken: session.refreshToken, expiresIn: session.expiresIn }));
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const { deviceId, pushToken } = req.body as { deviceId?: string; pushToken?: string };

  // The access token stops working immediately, not when it expires.
  await revokeSession(req.user!.sessionId);

  if (deviceId) {
    await Device.deleteOne({ userId: req.user!._id, deviceId });
  } else if (pushToken) {
    // Scoped to the caller: a push token alone must never let one user delete another user's device.
    await Device.deleteOne({ userId: req.user!._id, pushToken });
  }

  res.json(new ApiResponse(200, null, 'Logged out'));
});

export const updatePushToken = asyncHandler(async (req: Request, res: Response) => {
  const { deviceId, platform, pushToken, appVersion } = updatePushTokenSchema.parse(req.body);

  // A push token identifies one physical install. If the phone was used by another account before, that
  // account stops receiving this user's notifications.
  await Device.deleteMany({ pushToken, userId: { $ne: req.user!._id } });

  await Device.findOneAndUpdate(
    { userId: req.user!._id, deviceId },
    {
      userId: req.user!._id,
      deviceId,
      platform,
      pushToken,
      ...(appVersion ? { appVersion } : {}),
      lastSeen: new Date(),
    },
    { upsert: true, returnDocument: 'after' }
  );

  res.json(new ApiResponse(200, null, 'Push token updated'));
});

export const updateFcmToken = updatePushToken;
