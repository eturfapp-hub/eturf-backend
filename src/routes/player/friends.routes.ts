import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import {
  listFriends,
  sendFriendRequest,
  acceptFriendRequest,
  removeFriend,
} from '../../controllers/player/friends.controller';

const router = Router();
router.use(verifyFirebaseToken);

router.get('/', listFriends);
router.post('/request/:userId', sendFriendRequest);
router.put('/:friendshipId/accept', acceptFriendRequest);
router.delete('/:friendshipId', removeFriend);

export default router;
