import { Router } from 'express';
import { verifyFirebaseToken } from '../middleware/auth';
import { verifyOtp, logout, updateFcmToken } from '../controllers/auth.controller';

const router = Router();

router.post('/verify-otp', verifyOtp);
router.post('/logout', verifyFirebaseToken, logout);
router.put('/fcm-token', verifyFirebaseToken, updateFcmToken);

export default router;
