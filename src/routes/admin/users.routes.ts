import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  listUsersAdmin,
  getUserAdmin,
  blockUserAdmin,
  unblockUserAdmin,
  suspendUserAdmin,
  deleteUserAdmin,
  createUserAdmin,
} from '../../controllers/admin/users.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listUsersAdmin);
router.post('/', createUserAdmin);
router.get('/:userId', getUserAdmin);
router.put('/:userId/block', blockUserAdmin);
router.put('/:userId/unblock', unblockUserAdmin);
router.put('/:userId/suspend', suspendUserAdmin);
router.delete('/:userId', deleteUserAdmin); // Soft delete

export default router;
