import { Request, Response } from "express";
import { z } from "zod";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import { User, IUser } from "../models/User.model";
import { Device } from "../models/Device.model";
import { Otp } from "../models/Otp.model";
import { Referral } from "../models/Referral.model";
import { env } from "../config/env";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiResponse } from "../utils/ApiResponse";
import { ApiError } from "../utils/ApiError";
import { emailService } from "../services/email.service";

const OTP_RESEND_COOLDOWN_SECONDS = 60;

const sendOtpSchema = z.object({
  email: z.string().email(),
});

const verifyOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().length(6),
  fcmToken: z.string().optional(),
  deviceName: z.string().optional(),
  deviceType: z.enum(["ios", "android", "web"]).optional(),
  referralCode: z.string().optional(),
});

const sendPhoneOtpSchema = z.object({
  countryCode: z.string().default("+880"),
  phoneNumber: z.string().min(6),
});

const verifyPhoneOtpSchema = z.object({
  countryCode: z.string().default("+880"),
  phoneNumber: z.string().min(6),
  otp: z.string().length(6),
  fcmToken: z.string().optional(),
  deviceName: z.string().optional(),
  deviceType: z.enum(["ios", "android", "web"]).optional(),
  referralCode: z.string().optional(),
});

function normalizePhone(countryCode: string, phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, "");
  const code = countryCode.startsWith("+") ? countryCode : `+${countryCode}`;
  return `${code}${digits.replace(/^0+/, "")}`;
}

async function assertNotOnCooldown(query: Record<string, string>): Promise<void> {
  const existing = await Otp.findOne(query).lean();
  if (!existing) return;
  const elapsedMs = Date.now() - new Date(existing.createdAt).getTime();
  const remaining = OTP_RESEND_COOLDOWN_SECONDS - Math.floor(elapsedMs / 1000);
  if (remaining > 0) {
    throw new ApiError(429, `Please wait ${remaining}s before requesting another code`, [], "OTP_COOLDOWN");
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
    status: "pending",
  }).catch(() => {});
  return referrer._id as Types.ObjectId;
}

async function registerDevice(
  userId: Types.ObjectId,
  fcmToken?: string,
  deviceName?: string,
  deviceType?: "ios" | "android" | "web"
): Promise<void> {
  if (!fcmToken || !deviceName || !deviceType) return;
  await Device.findOneAndUpdate(
    { fcmToken },
    { userId, deviceName, deviceType, isCurrent: true, lastSeen: new Date() },
    { upsert: true }
  );
  await Device.updateMany({ userId, fcmToken: { $ne: fcmToken } }, { isCurrent: false });
}

function signAuthToken(user: IUser): string {
  return jwt.sign(
    { userId: user._id, role: user.role, email: user.email },
    env.JWT_SECRET,
    { expiresIn: "30d" }
  );
}

async function generateUniqueReferralCode(): Promise<string> {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  const build = (): string => {
    let code = "PITCH-";
    for (let i = 0; i < 4; i++)
      code += chars[Math.floor(Math.random() * chars.length)];
    code += "-";
    for (let i = 0; i < 2; i++)
      code += chars[Math.floor(Math.random() * chars.length)];
    return code;
  };

  const MAX_ATTEMPTS = 5;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const code = build();
    const existing = await User.findOne({ referralCode: code })
      .select("_id")
      .lean();
    if (!existing) return code;
  }

  // Extremely unlikely with this charset/length, but fail loudly rather than
  // silently return a colliding code
  throw new Error(
    "Failed to generate a unique referral code after multiple attempts",
  );
}

export const sendOtp = asyncHandler(async (req: Request, res: Response) => {
  const { email } = sendOtpSchema.parse(req.body);
  const lowercaseEmail = email.toLowerCase();

  await assertNotOnCooldown({ email: lowercaseEmail });

  // Generate a 6-digit numeric code
  const otp = Math.floor(100000 + Math.random() * 900000).toString();

  // Expire in 5 minutes
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  await Otp.findOneAndUpdate(
    { email: lowercaseEmail },
    { otp, expiresAt },
    { upsert: true, new: true }
  );

  // Send the verification OTP (falls back to console if SMTP is not configured)
  await emailService.sendVerificationOtp(lowercaseEmail, otp);

  res.json(new ApiResponse(200, { resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS }, "OTP sent successfully to email"));
});

export const verifyOtp = asyncHandler(async (req: Request, res: Response) => {
  const body = verifyOtpSchema.parse(req.body);
  const lowercaseEmail = body.email.toLowerCase();

  // Verify OTP against the Otp model
  const otpRecord = await Otp.findOne({ email: lowercaseEmail });
  if (!otpRecord) throw new ApiError(400, "Invalid or expired OTP");
  if (otpRecord.otp !== body.otp) throw new ApiError(400, "Invalid or expired OTP");
  if (otpRecord.expiresAt < new Date()) throw new ApiError(400, "Invalid or expired OTP");

  // Delete verified OTP record
  await Otp.deleteOne({ _id: otpRecord._id });

  let referredBy = undefined;
  if (body.referralCode) {
    const referrer = await User.findOne({
      referralCode: body.referralCode,
    }).lean();
    if (referrer) referredBy = referrer._id;
  }

  const existingUser = await User.findOne({ email: lowercaseEmail })
    .select("_id")
    .lean();
  const isNewUser = !existingUser;
  const newReferralCode = isNewUser
    ? await generateUniqueReferralCode()
    : undefined;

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
      },
      $set: {
        lastSeen: new Date(),
        ...(body.fcmToken ? { fcmToken: body.fcmToken } : {}),
      },
    },
    { upsert: true, new: true }
  );

  if (isNewUser) {
    await grantReferralIfNew(body.referralCode, user._id as Types.ObjectId);
  }

  await registerDevice(user._id as Types.ObjectId, body.fcmToken, body.deviceName, body.deviceType);

  const token = signAuthToken(user);

  res.json(new ApiResponse(200, { user, role: user.role, token, isNewUser }));
});

export const sendPhoneOtp = asyncHandler(async (req: Request, res: Response) => {
  const { countryCode, phoneNumber } = sendPhoneOtpSchema.parse(req.body);
  const phone = normalizePhone(countryCode, phoneNumber);

  await assertNotOnCooldown({ phone });

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  await Otp.findOneAndUpdate({ phone }, { otp, expiresAt }, { upsert: true, new: true });

  console.log(`\n==================================================`);
  console.log(`[OTP SERVICE] Code for ${phone} is: ${otp}`);
  console.log(`==================================================\n`);

  res.json(new ApiResponse(200, { resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS }, "OTP sent successfully via SMS"));
});

export const verifyPhoneOtp = asyncHandler(async (req: Request, res: Response) => {
  const body = verifyPhoneOtpSchema.parse(req.body);
  const phone = normalizePhone(body.countryCode, body.phoneNumber);

  const otpRecord = await Otp.findOne({ phone });
  if (!otpRecord) throw new ApiError(400, "Invalid or expired OTP");
  if (otpRecord.otp !== body.otp) throw new ApiError(400, "Invalid or expired OTP");
  if (otpRecord.expiresAt < new Date()) throw new ApiError(400, "Invalid or expired OTP");

  await Otp.deleteOne({ _id: otpRecord._id });

  const existingUser = await User.findOne({ phone }).select("_id").lean();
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
        role: "player",
        isVerified: true,
      },
      $set: {
        phoneVerified: true,
        lastSeen: new Date(),
        ...(body.fcmToken ? { fcmToken: body.fcmToken } : {}),
      },
    },
    { upsert: true, new: true }
  );

  if (isNewUser) {
    await grantReferralIfNew(body.referralCode, user._id as Types.ObjectId);
  }

  await registerDevice(user._id as Types.ObjectId, body.fcmToken, body.deviceName, body.deviceType);

  const token = signAuthToken(user);

  res.json(new ApiResponse(200, { user, role: user.role, token, isNewUser }));
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const { fcmToken } = req.body as { fcmToken?: string };
  if (fcmToken) {
    await Device.deleteOne({ fcmToken });
    await User.updateOne({ _id: req.user!._id }, { $unset: { fcmToken: 1 } });
  }
  res.json(new ApiResponse(200, null, "Logged out"));
});

export const updateFcmToken = asyncHandler(async (req: Request, res: Response) => {
  const { fcmToken, deviceName, deviceType } = req.body as {
    fcmToken: string;
    deviceName?: string;
    deviceType?: "ios" | "android" | "web";
  };
  await User.updateOne({ _id: req.user!._id }, { fcmToken });
  if (deviceName && deviceType) {
    await Device.findOneAndUpdate(
      { fcmToken },
      {
        userId: req.user!._id,
        deviceName,
        deviceType,
        isCurrent: true,
        lastSeen: new Date(),
      },
      { upsert: true },
    );
  }
  res.json(new ApiResponse(200, null, "FCM token updated"));
});
