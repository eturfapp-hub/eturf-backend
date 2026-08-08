import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { listAuditLogsAdmin } from '../../controllers/admin/auditLogs.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listAuditLogsAdmin);

export default router;
