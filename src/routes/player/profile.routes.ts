import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { makeLimiter, userOrIpKey } from '../../middleware/rateLimiters';
import { upload, uploadToCloudinary } from '../../middleware/multer.middleware';
import {
  getProfile,
  updateProfile,
  uploadAvatar,
  requestPhoneUpdateOtp,
  confirmPhoneUpdate,
  getNotifications,
  markNotificationsRead,
  markNotificationRead,
  getMilestones,
  getReferral,
  getFavorites,
  addFavorite,
  removeFavorite,
  getOffers,
} from '../../controllers/player/profile.controller';
import {
  getSecuritySettings,
  toggle2FA,
  toggleBiometric,
  listDevices,
  revokeDevice,
  revokeAllDevices,
} from '../../controllers/owner/security.controller';

const router = Router();

// Public offer list — available to both guests and logged-in players
router.get('/offers', getOffers);

router.use(verifyAuthToken);

router.get('/', getProfile);
router.put('/', updateProfile);
const uploads = makeLimiter('profile-upload', { windowMs: 60 * 60 * 1000, max: 20, keyGenerator: userOrIpKey });
const phoneOtpRequests = makeLimiter('phone-update-otp', { windowMs: 60 * 60 * 1000, max: 5, keyGenerator: userOrIpKey });

router.post('/avatar', uploads, upload.single('avatar'), uploadToCloudinary('avatars'), uploadAvatar);

router.post('/phone/request-otp', phoneOtpRequests, requestPhoneUpdateOtp);
router.put('/phone/confirm', confirmPhoneUpdate);

router.get('/security', getSecuritySettings);
router.put('/security/2fa', toggle2FA);
router.put('/security/biometric', toggleBiometric);
router.get('/security/devices', listDevices);
router.delete('/security/devices/:deviceId', revokeDevice);
router.post('/security/devices/revoke-all', revokeAllDevices);

router.get('/notifications', getNotifications);
router.put('/notifications/read', markNotificationsRead);
router.put('/notifications/:id/read', markNotificationRead);

router.get('/milestones', getMilestones);
router.get('/referral', getReferral);

router.get('/favorites', getFavorites);
router.post('/favorites/:venueId', addFavorite);
router.delete('/favorites/:venueId', removeFavorite);

export default router;
