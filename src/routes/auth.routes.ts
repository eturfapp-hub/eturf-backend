import { Router } from 'express';
import { verifyAuthToken } from '../middleware/auth';
import {
  sendOtp,
  verifyOtp,
  sendPhoneOtp,
  verifyPhoneOtp,
  logout,
  updateFcmToken,
} from '../controllers/auth.controller';

const router = Router();

router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/phone/send-otp', sendPhoneOtp);
router.post('/phone/verify-otp', verifyPhoneOtp);
router.post('/logout', verifyAuthToken, logout);
router.put('/fcm-token', verifyAuthToken, updateFcmToken);

export default router;
