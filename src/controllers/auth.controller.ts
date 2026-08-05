import { Request, Response } from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { User, IUser } from '../models/User.model';
import { Device } from '../models/Device.model';
import { Otp } from '../models/Otp.model';
import { Referral } from '../models/Referral.model';
import { env } from '../config/env';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiResponse } from '../utils/ApiResponse';
import { ApiError } from '../utils/ApiError';
import { emailService } from '../services/email.service';

const OTP_RESEND_COOLDOWN_SECONDS = 60;

const ALLOWED_OWNER_ROLES = ['owner', 'staff', 'admin'];

// ─── Validation Schemas ───────────────────────────────────────────────────────

const sendOtpSchema = z.object({
  email: z.string().email(),
  targetApp: z.enum(['player', 'owner']).optional(),
});

const verifyOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().length(6),
  targetApp: z.enum(['player', 'owner']).optional(),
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

async function assertNotOnCooldown(query: Record<string, string>): Promise<void> {
  const existing = await Otp.findOne(query).lean();
  if (!existing) return;
  const elapsedMs = Date.now() - new Date(existing.createdAt).getTime();
  const remaining = OTP_RESEND_COOLDOWN_SECONDS - Math.floor(elapsedMs / 1000);
  if (remaining > 0) {
    throw new ApiError(429, `Please wait ${remaining}s before requesting another code`, [], 'OTP_COOLDOWN');
  }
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
    { upsert: true, new: true }
  );
}

function signAuthToken(user: IUser): string {
  return jwt.sign(
    { userId: user._id, role: user.role, email: user.email },
    env.JWT_SECRET,
    { expiresIn: '30d' }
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

  // If Owner Portal login, ensure account exists and has Owner/Staff role
  if (targetApp === 'owner') {
    const existingUser = await User.findOne({ email: lowercaseEmail }).lean();
    if (!existingUser || !ALLOWED_OWNER_ROLES.includes(existingUser.role)) {
      throw new ApiError(404, 'No Owner or Staff account found for this email address.');
    }
  }

  await assertNotOnCooldown({ email: lowercaseEmail });

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  await Otp.findOneAndUpdate(
    { email: lowercaseEmail },
    { otp, expiresAt },
    { upsert: true, new: true }
  );

  await emailService.sendVerificationOtp(lowercaseEmail, otp);

  res.json(new ApiResponse(200, { resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS }, 'OTP sent successfully to email'));
});

export const verifyOtp = asyncHandler(async (req: Request, res: Response) => {
  const body = verifyOtpSchema.parse(req.body);
  const lowercaseEmail = body.email.toLowerCase().trim();

  const existingUser = await User.findOne({ email: lowercaseEmail }).lean();

  // If Owner Portal login, reject non-existing or non-owner/staff users
  if (body.targetApp === 'owner') {
    if (!existingUser || !ALLOWED_OWNER_ROLES.includes(existingUser.role)) {
      throw new ApiError(403, 'Account not authorized for Owner Portal.');
    }
  }

  const otpRecord = await Otp.findOne({ email: lowercaseEmail });
  if (!otpRecord) throw new ApiError(400, 'Invalid or expired OTP');
  if (otpRecord.otp !== body.otp) throw new ApiError(400, 'Invalid or expired OTP');
  if (otpRecord.expiresAt < new Date()) throw new ApiError(400, 'Invalid or expired OTP');

  await Otp.deleteOne({ _id: otpRecord._id });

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
    { upsert: true, new: true }
  );

  if (isNewUser) {
    await grantReferralIfNew(body.referralCode, user._id as Types.ObjectId);
  }

  await registerDevice(user._id as Types.ObjectId, body.deviceId, body.platform, body.pushToken, body.appVersion);

  const token = signAuthToken(user);

  res.json(new ApiResponse(200, { user, role: user.role, token, isNewUser }));
});

export const sendPhoneOtp = asyncHandler(async (req: Request, res: Response) => {
  const { countryCode, phoneNumber, targetApp } = sendPhoneOtpSchema.parse(req.body);
  const phone = normalizePhone(countryCode, phoneNumber);

  // If Owner Portal login, ensure account exists and has Owner/Staff role
  if (targetApp === 'owner') {
    const existingUser = await User.findOne({ phone }).lean();
    if (!existingUser || !ALLOWED_OWNER_ROLES.includes(existingUser.role)) {
      throw new ApiError(404, 'No Owner or Staff account found for this phone number.');
    }
  }

  await assertNotOnCooldown({ phone });

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  await Otp.findOneAndUpdate({ phone }, { otp, expiresAt }, { upsert: true, new: true });

  console.log(`\n==================================================`);
  console.log(`[OTP SERVICE] Code for ${phone} is: ${otp}`);
  console.log(`==================================================\n`);

  res.json(new ApiResponse(200, { resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS }, 'OTP sent successfully via SMS'));
});

export const verifyPhoneOtp = asyncHandler(async (req: Request, res: Response) => {
  const body = verifyPhoneOtpSchema.parse(req.body);
  const phone = normalizePhone(body.countryCode, body.phoneNumber);

  const existingUser = await User.findOne({ phone }).lean();

  // If Owner Portal login, reject non-existing or non-owner/staff users
  if (body.targetApp === 'owner') {
    if (!existingUser || !ALLOWED_OWNER_ROLES.includes(existingUser.role)) {
      throw new ApiError(403, 'Account not authorized for Owner Portal.');
    }
  }

  const otpRecord = await Otp.findOne({ phone });
  if (!otpRecord) throw new ApiError(400, 'Invalid or expired OTP');
  if (otpRecord.otp !== body.otp) throw new ApiError(400, 'Invalid or expired OTP');
  if (otpRecord.expiresAt < new Date()) throw new ApiError(400, 'Invalid or expired OTP');

  await Otp.deleteOne({ _id: otpRecord._id });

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
    { upsert: true, new: true }
  );

  if (isNewUser) {
    await grantReferralIfNew(body.referralCode, user._id as Types.ObjectId);
  }

  await registerDevice(user._id as Types.ObjectId, body.deviceId, body.platform, body.pushToken, body.appVersion);

  const token = signAuthToken(user);

  res.json(new ApiResponse(200, { user, role: user.role, token, isNewUser }));
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const { deviceId, pushToken } = req.body as { deviceId?: string; pushToken?: string };

  if (deviceId) {
    await Device.deleteOne({ userId: req.user!._id, deviceId });
  } else if (pushToken) {
    await Device.deleteOne({ pushToken });
  }

  res.json(new ApiResponse(200, null, 'Logged out'));
});

export const updatePushToken = asyncHandler(async (req: Request, res: Response) => {
  const { deviceId, platform, pushToken, appVersion } = updatePushTokenSchema.parse(req.body);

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
    { upsert: true, new: true }
  );

  res.json(new ApiResponse(200, null, 'Push token updated'));
});

export const updateFcmToken = updatePushToken;
