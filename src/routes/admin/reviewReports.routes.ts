import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { listReviewReports, resolveReviewReport } from '../../controllers/admin/reviewReports.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/', listReviewReports);
router.put('/:reportId/resolve', resolveReviewReport);

export default router;
