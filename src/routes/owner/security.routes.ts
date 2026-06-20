import { Router } from 'express';
import { verifyFirebaseToken } from '../../middleware/auth';
import { requireRole } from '../../middleware/role';
import {
  getSecuritySettings,
  toggle2FA,
  toggleBiometric,
  listDevices,
  revokeDevice,
  revokeAllDevices,
} from '../../controllers/owner/security.controller';

const router = Router();
router.use(verifyFirebaseToken, requireRole('owner', 'admin'));

router.get('/', getSecuritySettings);
router.put('/2fa', toggle2FA);
router.put('/biometric', toggleBiometric);
router.get('/devices', listDevices);
router.delete('/devices/:deviceId', revokeDevice);
router.post('/devices/revoke-all', revokeAllDevices);

export default router;
