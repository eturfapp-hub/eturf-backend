import { Router } from 'express';
import { verifyAuthToken } from '../middleware/auth';
import { validateRequest } from '../validators/validateRequest';
import {
  SendEmailOtpRequestSchema,
  VerifyEmailOtpRequestSchema,
  SendPhoneOtpRequestSchema,
  VerifyPhoneOtpRequestSchema,
  UpdateFcmTokenRequestSchema,
} from '../schemas/auth.schema';
import {
  sendOtp,
  verifyOtp,
  sendPhoneOtp,
  verifyPhoneOtp,
  logout,
  updateFcmToken,
} from '../controllers/auth.controller';

const router = Router();

router.post('/send-otp', validateRequest({ body: SendEmailOtpRequestSchema }), sendOtp);
router.post('/verify-otp', validateRequest({ body: VerifyEmailOtpRequestSchema }), verifyOtp);
router.post('/phone/send-otp', validateRequest({ body: SendPhoneOtpRequestSchema }), sendPhoneOtp);
router.post('/phone/verify-otp', validateRequest({ body: VerifyPhoneOtpRequestSchema }), verifyPhoneOtp);
router.post('/logout', verifyAuthToken, logout);
router.put('/fcm-token', verifyAuthToken, validateRequest({ body: UpdateFcmTokenRequestSchema }), updateFcmToken);

export default router;
