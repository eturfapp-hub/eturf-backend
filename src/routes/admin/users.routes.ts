import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listUsersAdmin,
  getUserAdmin,
  blockUserAdmin,
  unblockUserAdmin,
  createUserAdmin,
} from '../../controllers/admin/users.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listUsersAdmin);
router.post('/', createUserAdmin);
router.get('/:userId', getUserAdmin);
router.put('/:userId/block', blockUserAdmin);
router.put('/:userId/unblock', unblockUserAdmin);

export default router;
