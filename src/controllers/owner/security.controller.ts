import { Request, Response, NextFunction } from 'express';
import { User } from '../../models/User.model';
import { Device } from '../../models/Device.model';
import { NotFoundError } from '../../middleware/errorHandler';

export async function getSecuritySettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await User.findById(req.user!._id).select('twoFaEnabled biometricEnabled phone').lean();
    res.json({
      twoFaEnabled: user?.twoFaEnabled ?? false,
      biometricEnabled: user?.biometricEnabled ?? false,
      phone: user?.phone,
    });
  } catch (err) {
    next(err);
  }
}

export async function toggle2FA(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { enabled } = req.body as { enabled: boolean };
    const user = await User.findByIdAndUpdate(
      req.user!._id,
      { twoFaEnabled: enabled },
      { new: true }
    ).lean();
    res.json({ twoFaEnabled: user?.twoFaEnabled });
  } catch (err) {
    next(err);
  }
}

export async function toggleBiometric(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { enabled } = req.body as { enabled: boolean };
    const user = await User.findByIdAndUpdate(
      req.user!._id,
      { biometricEnabled: enabled },
      { new: true }
    ).lean();
    res.json({ biometricEnabled: user?.biometricEnabled });
  } catch (err) {
    next(err);
  }
}

export async function listDevices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const devices = await Device.find({ userId: req.user!._id }).sort({ lastSeen: -1 }).lean();
    res.json({ devices });
  } catch (err) {
    next(err);
  }
}

export async function revokeDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await Device.findOneAndDelete({ _id: req.params.deviceId, userId: req.user!._id });
    if (!result) throw new NotFoundError('Device not found');
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function revokeAllDevices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await Device.deleteMany({ userId: req.user!._id });
    await User.findByIdAndUpdate(req.user!._id, { $unset: { fcmToken: 1 } });
    res.json({ success: true, message: 'All devices signed out' });
  } catch (err) {
    next(err);
  }
}
