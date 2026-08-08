import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { upload, uploadToCloudinary } from '../../middleware/multer.middleware';
import {
  getProfile,
  updateProfile,
  uploadAvatar,
  requestPhoneUpdateOtp,
  confirmPhoneUpdate,
  getNotifications,
  markNotificationsRead,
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

// Public — promotional offers are marketing content, not gated behind login (unlike everything below).
router.get('/offers', getOffers);

router.use(verifyAuthToken);

router.get('/', getProfile);
router.put('/', updateProfile);
router.post('/avatar', upload.single('avatar'), uploadToCloudinary('avatars'), uploadAvatar);

router.post('/phone/request-otp', requestPhoneUpdateOtp);
router.put('/phone/confirm', confirmPhoneUpdate);

router.get('/security', getSecuritySettings);
router.put('/security/2fa', toggle2FA);
router.put('/security/biometric', toggleBiometric);
router.get('/security/devices', listDevices);
router.delete('/security/devices/:deviceId', revokeDevice);
router.post('/security/devices/revoke-all', revokeAllDevices);

router.get('/notifications', getNotifications);
router.put('/notifications/read', markNotificationsRead);

router.get('/milestones', getMilestones);
router.get('/referral', getReferral);

router.get('/favorites', getFavorites);
router.post('/favorites/:venueId', addFavorite);
router.delete('/favorites/:venueId', removeFavorite);

export default router;
