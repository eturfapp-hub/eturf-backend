import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import {
  listFriends,
  sendFriendRequest,
  acceptFriendRequest,
  removeFriend,
} from '../../controllers/player/friends.controller';

const router = Router();
router.use(verifyAuthToken);

router.get('/', listFriends);
router.post('/request/:userId', sendFriendRequest);
router.put('/:friendshipId/accept', acceptFriendRequest);
router.delete('/:friendshipId', removeFriend);

export default router;
