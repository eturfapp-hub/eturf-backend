import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { auth } from '../config/firebase';
import { User } from '../models/User.model';
import { Device } from '../models/Device.model';

const verifyOtpSchema = z.object({
  fcmToken: z.string().optional(),
  deviceName: z.string().optional(),
  deviceType: z.enum(['ios', 'android', 'web']).optional(),
  referralCode: z.string().optional(),
});

function generateReferralCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'PITCH-';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  code += '-';
  for (let i = 0; i < 2; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export async function verifyOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Firebase ID token' });
      return;
    }
    const token = authHeader.split(' ')[1];
    const decoded = await auth.verifyIdToken(token);

    const body = verifyOtpSchema.parse(req.body);

    let referredBy = undefined;
    if (body.referralCode) {
      const referrer = await User.findOne({ referralCode: body.referralCode }).lean();
      if (referrer) referredBy = referrer._id;
    }

    const user = await User.findOneAndUpdate(
      { firebaseUid: decoded.uid },
      {
        $setOnInsert: {
          firebaseUid: decoded.uid,
          phone: decoded.phone_number ?? '',
          referralCode: generateReferralCode(),
          referredBy,
        },
        ...(body.fcmToken ? { $set: { fcmToken: body.fcmToken, lastSeen: new Date() } } : {}),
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
        { upsert: true }
      );
      await Device.updateMany(
        { userId: user._id, fcmToken: { $ne: body.fcmToken } },
        { isCurrent: false }
      );
    }

    res.json({ user, role: user.role });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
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

export async function updateFcmToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { fcmToken, deviceName, deviceType } = req.body as {
      fcmToken: string;
      deviceName?: string;
      deviceType?: 'ios' | 'android' | 'web';
    };
    await User.updateOne({ _id: req.user!._id }, { fcmToken });
    if (deviceName && deviceType) {
      await Device.findOneAndUpdate(
        { fcmToken },
        { userId: req.user!._id, deviceName, deviceType, isCurrent: true, lastSeen: new Date() },
        { upsert: true }
      );
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}
