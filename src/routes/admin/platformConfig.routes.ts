import { Router } from 'express';
import { verifyAuthToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import { getPointsRedemptionRules, setPointsRedemptionRules, getPaymentSettings, setPaymentSettings } from '../../controllers/admin/platformConfig.controller';

const router = Router();
router.use(verifyAuthToken, requireRole('admin'));

router.get('/points-redemption', getPointsRedemptionRules);
router.put('/points-redemption', setPointsRedemptionRules);
router.get('/payment-settings', getPaymentSettings);
router.put('/payment-settings', setPaymentSettings);

export default router;
