import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { getPointsRedemptionRules, setPointsRedemptionRules } from '../../controllers/admin/platformConfig.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/points-redemption', getPointsRedemptionRules);
router.put('/points-redemption', setPointsRedemptionRules);

export default router;
