import { Router } from 'express';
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
  updatePushToken,
  updateFcmToken, // deprecated alias
} from '../controllers/auth.controller';

const router = Router();

router.post('/send-otp', validateRequest({ body: SendEmailOtpRequestSchema }), sendOtp);
router.post('/verify-otp', validateRequest({ body: VerifyEmailOtpRequestSchema }), verifyOtp);
router.post('/phone/send-otp', validateRequest({ body: SendPhoneOtpRequestSchema }), sendPhoneOtp);
router.post('/phone/verify-otp', validateRequest({ body: VerifyPhoneOtpRequestSchema }), verifyPhoneOtp);
router.post('/logout', verifyAuthToken, logout);

// New push token endpoint (replaces /fcm-token)
router.put('/push-token', verifyAuthToken, validateRequest({ body: UpdatePushTokenRequestSchema }), updatePushToken);

// Deprecated — kept for client backward compatibility during migration
router.put('/fcm-token', verifyAuthToken, validateRequest({ body: UpdateFcmTokenRequestSchema }), updateFcmToken);

export default router;
