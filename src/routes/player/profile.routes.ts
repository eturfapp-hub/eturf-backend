import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import { memUpload, uploadToCloudinary } from '../../middleware/upload';
import {
  getProfile,
  updateProfile,
  uploadAvatar,
  getNotifications,
  markNotificationsRead,
  getMilestones,
  getReferral,
  getFavorites,
  addFavorite,
  removeFavorite,
  getOffers,
} from '../../controllers/player/profile.controller';

const router = Router();
router.use(verifyFirebaseToken);

router.get('/', getProfile);
router.put('/', updateProfile);
router.post('/avatar', memUpload.single('avatar'), uploadToCloudinary('avatars'), uploadAvatar);

router.get('/notifications', getNotifications);
router.put('/notifications/read', markNotificationsRead);

router.get('/milestones', getMilestones);
router.get('/referral', getReferral);

router.get('/favorites', getFavorites);
router.post('/favorites/:venueId', addFavorite);
router.delete('/favorites/:venueId', removeFavorite);

router.get('/offers', getOffers);

export default router;
