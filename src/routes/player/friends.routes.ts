import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { makeLimiter, userOrIpKey } from '../../middleware/rateLimiters';
import {
  listFriends,
  sendFriendRequest,
  acceptFriendRequest,
  removeFriend,
  listPendingRequests,
  declineFriendRequest,
  blockUser,
  unblockUser,
  lookupByReferralCode,
} from '../../controllers/player/friends.controller';

const router = Router();
router.use(verifyAuthToken);

// Looking up codes must not become a way to enumerate players: 30 tries per 15 minutes per signed-in user.
const lookupLimiter = makeLimiter('friend-lookup', { windowMs: 15 * 60 * 1000, max: 30, keyGenerator: userOrIpKey });
const requestLimiter = makeLimiter('friend-request', { windowMs: 60 * 60 * 1000, max: 30, keyGenerator: userOrIpKey });

router.get('/', listFriends);
router.get('/requests', listPendingRequests);
router.get('/lookup', lookupLimiter, lookupByReferralCode);
router.post('/request/:userId', requestLimiter, sendFriendRequest);
router.put('/:friendshipId/accept', acceptFriendRequest);
router.put('/:friendshipId/decline', declineFriendRequest);
router.delete('/:friendshipId', removeFriend);
router.post('/block/:userId', blockUser);
router.delete('/:friendshipId/block', unblockUser);

export default router;
