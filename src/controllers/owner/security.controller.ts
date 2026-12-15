import { Request, Response } from 'express';
import { User } from '../../models/User.model';
import { Device } from '../../models/Device.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { NotFoundError } from '../../utils/ApiError';
import { revokeUserSessions } from '../../services/session.service';

export const getSecuritySettings = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).select('twoFaEnabled biometricEnabled phone').lean();
  res.json(new ApiResponse(200, {
    twoFaEnabled: user?.twoFaEnabled ?? false,
    biometricEnabled: user?.biometricEnabled ?? false,
    phone: user?.phone,
  }));
});

export const toggle2FA = asyncHandler(async (req: Request, res: Response) => {
  const { enabled } = req.body as { enabled: boolean };
  const user = await User.findByIdAndUpdate(
    req.user!._id,
    { twoFaEnabled: enabled },
    { returnDocument: 'after' }
  ).lean();
  res.json(new ApiResponse(200, { twoFaEnabled: user?.twoFaEnabled }));
});

export const toggleBiometric = asyncHandler(async (req: Request, res: Response) => {
  const { enabled } = req.body as { enabled: boolean };
  const user = await User.findByIdAndUpdate(
    req.user!._id,
    { biometricEnabled: enabled },
    { returnDocument: 'after' }
  ).lean();
  res.json(new ApiResponse(200, { biometricEnabled: user?.biometricEnabled }));
});

export const listDevices = asyncHandler(async (req: Request, res: Response) => {
  const devices = await Device.find({ userId: req.user!._id }).sort({ lastSeen: -1 }).lean();
  res.json(new ApiResponse(200, { devices }));
});

export const revokeDevice = asyncHandler(async (req: Request, res: Response) => {
  const result = await Device.findOneAndDelete({ _id: req.params.deviceId, userId: req.user!._id });
  if (!result) throw new NotFoundError('Device not found');
  // Signing a device out must end its sessions, not just stop its push notifications.
  await revokeUserSessions(req.user!._id, result.deviceId);
  res.json(new ApiResponse(200, null, 'Device revoked'));
});

export const revokeAllDevices = asyncHandler(async (req: Request, res: Response) => {
  // Removed: User.findByIdAndUpdate fcmToken $unset — fcmToken no longer exists on User
  await Device.deleteMany({ userId: req.user!._id });
  await revokeUserSessions(req.user!._id);
  res.json(new ApiResponse(200, null, 'All devices signed out'));
});
