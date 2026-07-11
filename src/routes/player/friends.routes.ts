import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import {
  listFriends,
  sendFriendRequest,
  acceptFriendRequest,
  removeFriend,
  listPendingRequests,
  declineFriendRequest,
  blockUser,
  unblockUser,
} from '../../controllers/player/friends.controller';

const router = Router();
router.use(verifyAuthToken);

router.get('/', listFriends);
router.get('/requests', listPendingRequests);
router.post('/request/:userId', sendFriendRequest);
router.put('/:friendshipId/accept', acceptFriendRequest);
router.put('/:friendshipId/decline', declineFriendRequest);
router.delete('/:friendshipId', removeFriend);
router.post('/block/:userId', blockUser);
router.delete('/:friendshipId/block', unblockUser);

export default router;
