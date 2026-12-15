import { Router } from 'express';
import { makeLimiter } from '../middleware/rateLimiters';
import { verifyAuthToken } from '../middleware/auth';
import { validateRequest } from '../validators/validateRequest';
import {
  SendEmailOtpRequestSchema,
  VerifyEmailOtpRequestSchema,
  SendPhoneOtpRequestSchema,
  VerifyPhoneOtpRequestSchema,
  UpdatePushTokenRequestSchema,
  UpdateFcmTokenRequestSchema, // deprecated alias
} from '../schemas/auth.schema';
import {
  sendOtp,
  verifyOtp,
  sendPhoneOtp,
  verifyPhoneOtp,
  logout,
  verifyAdminTotp,
  refreshToken,
  updatePushToken,
  updateFcmToken, // deprecated alias
} from '../controllers/auth.controller';

const router = Router();

// ─── OTP abuse protection ─────────────────────────────────────────────────────
// Per-code attempt limits are enforced in the database (services/otp.service.ts). These limiters add
// request-level throttling. NOTE: the default store is in-memory (per process); use a shared store
// when running more than one instance (tracked as ET-030).
const identifierOf = (req: { body?: any }): string => {
  const b = req.body ?? {};
  const raw = typeof b.email === 'string' ? b.email : typeof b.phoneNumber === 'string' ? `${b.countryCode ?? ''}${b.phoneNumber}` : 'unknown';
  return raw.toLowerCase().replace(/\s+/g, '').slice(0, 120);
};

// 10 code requests per hour per email/phone, 20 per 15 minutes per client IP
const otpSendPerIdentifier = makeLimiter('otp-send-id', { windowMs: 60 * 60 * 1000, max: 10, keyGenerator: (req) => `id:${identifierOf(req)}` });
const otpSendPerIp = makeLimiter('otp-send-ip', { windowMs: 15 * 60 * 1000, max: 20 });
// 40 verification requests per 15 minutes per client IP, 30 per 15 minutes per email/phone
const otpVerifyPerIp = makeLimiter('otp-verify-ip', { windowMs: 15 * 60 * 1000, max: 40 });
const otpVerifyPerIdentifier = makeLimiter('otp-verify-id', { windowMs: 15 * 60 * 1000, max: 30, keyGenerator: (req) => `id:${identifierOf(req)}` });

router.post('/send-otp', otpSendPerIp, otpSendPerIdentifier, validateRequest({ body: SendEmailOtpRequestSchema }), sendOtp);
router.post('/verify-otp', otpVerifyPerIp, otpVerifyPerIdentifier, validateRequest({ body: VerifyEmailOtpRequestSchema }), verifyOtp);
router.post('/phone/send-otp', otpSendPerIp, otpSendPerIdentifier, validateRequest({ body: SendPhoneOtpRequestSchema }), sendPhoneOtp);
router.post('/phone/verify-otp', otpVerifyPerIp, otpVerifyPerIdentifier, validateRequest({ body: VerifyPhoneOtpRequestSchema }), verifyPhoneOtp);
// Admin second factor: tight per-IP limit on top of the per-account attempt lock in the database.
const adminTotpPerIp = makeLimiter('admin-totp-ip', { windowMs: 15 * 60 * 1000, max: 20 });
router.post('/admin/verify-totp', adminTotpPerIp, verifyAdminTotp);
const refreshPerIp = makeLimiter('refresh-ip', { windowMs: 15 * 60 * 1000, max: 60 });
router.post('/refresh', refreshPerIp, refreshToken);
router.post('/logout', verifyAuthToken, logout);

// New push token endpoint (replaces /fcm-token)
router.put('/push-token', verifyAuthToken, validateRequest({ body: UpdatePushTokenRequestSchema }), updatePushToken);

// Deprecated — kept for client backward compatibility during migration
router.put('/fcm-token', verifyAuthToken, validateRequest({ body: UpdateFcmTokenRequestSchema }), updateFcmToken);

export default router;
