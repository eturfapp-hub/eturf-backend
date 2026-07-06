import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import jwt from "jsonwebtoken";
import { User } from "../models/User.model";
import { Device } from "../models/Device.model";
import { Otp } from "../models/Otp.model";
import { env } from "../config/env";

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

export async function sendOtp(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { email } = sendOtpSchema.parse(req.body);
    const lowercaseEmail = email.toLowerCase();

    // Generate a 6-digit numeric code
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // Expire in 5 minutes
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await Otp.findOneAndUpdate(
      { email: lowercaseEmail },
      { otp, expiresAt },
      { upsert: true, new: true }
    );

    // Print to console for easy developer testing
    console.log(`\n==================================================`);
    console.log(`[OTP SERVICE] Code for ${lowercaseEmail} is: ${otp}`);
    console.log(`==================================================\n`);

    res.json({ success: true, message: "OTP sent successfully to email" });
  } catch (err) {
    next(err);
  }
}

export async function verifyOtp(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = verifyOtpSchema.parse(req.body);
    const lowercaseEmail = body.email.toLowerCase();

    // Verify OTP against the Otp model
    const otpRecord = await Otp.findOne({ email: lowercaseEmail });
    if (!otpRecord) {
      res.status(400).json({ error: "Invalid or expired OTP" });
      return;
    }

    if (otpRecord.otp !== body.otp) {
      res.status(400).json({ error: "Invalid or expired OTP" });
      return;
    }

    if (otpRecord.expiresAt < new Date()) {
      res.status(400).json({ error: "Invalid or expired OTP" });
      return;
    }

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
    const newReferralCode = existingUser
      ? undefined
      : await generateUniqueReferralCode();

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

    if (body.fcmToken && body.deviceName && body.deviceType) {
      await Device.findOneAndUpdate(
        { fcmToken: body.fcmToken },
        {
          userId: user._id,
          deviceName: body.deviceName,
          deviceType: body.deviceType,
          isCurrent: true,
          lastSeen: new Date(),
        },
        { upsert: true },
      );
      await Device.updateMany(
        { userId: user._id, fcmToken: { $ne: body.fcmToken } },
        { isCurrent: false },
      );
    }

    // Generate JWT token from backend
    const token = jwt.sign(
      { userId: user._id, role: user.role, email: user.email },
      env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({ user, role: user.role, token });
  } catch (err) {
    next(err);
  }
}

export async function logout(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { fcmToken } = req.body as { fcmToken?: string };
    if (fcmToken) {
      await Device.deleteOne({ fcmToken });
      await User.updateOne({ _id: req.user!._id }, { $unset: { fcmToken: 1 } });
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function updateFcmToken(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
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
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}
