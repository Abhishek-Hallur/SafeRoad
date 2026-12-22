import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireFirebaseIdentity } from '../middleware/firebaseIdentity.js';
import { requireRoles } from '../middleware/rbac.js';
import { authEndpointLimiter } from '../middleware/rateLimiters.js';
import { uploadImage } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { z } from 'zod';
import {
  loginSchema,
  registerSchema,
  updateProfileSchema
} from '../validators/auth.validator.js';

const router = Router();

router.post('/firebase/migrate', authEndpointLimiter, validate({ body: loginSchema }), authController.migrateFirebaseAccount);
router.post('/firebase/session', authEndpointLimiter, requireFirebaseIdentity, authController.firebaseSession);
router.post('/register', authEndpointLimiter, requireFirebaseIdentity, validate({ body: registerSchema }), authController.register);
router.post('/passkeys/authentication/options', authEndpointLimiter, validate({ body: z.object({ email: z.string().email().max(254) }) }), authController.passkeyAuthenticationOptions);
router.post('/passkeys/authentication/verify', authEndpointLimiter, validate({ body: z.object({ email: z.string().email().max(254), challengeToken: z.string().min(20).max(2000), credential: z.record(z.unknown()) }) }), authController.passkeyAuthenticationVerify);
router.post('/passkeys/trip/options', requireAuth, requireRoles('driver'), authEndpointLimiter, validate({ body: z.object({ tripId: z.string().min(1).max(64), action: z.enum(['start', 'complete']) }) }), authController.tripPasskeyOptions);
router.get('/passkeys', requireAuth, requireRoles('driver'), authController.listPasskeys);
router.post('/passkeys/registration/options', requireAuth, requireRoles('driver'), authController.passkeyRegistrationOptions);
router.post('/passkeys/registration/verify', requireAuth, requireRoles('driver'), validate({ body: z.object({ challengeToken: z.string().min(20).max(2000), credential: z.record(z.unknown()), name: z.string().trim().max(60).optional() }) }), authController.savePasskey);
router.delete('/passkeys/:credentialId', requireAuth, requireRoles('driver'), validate({ params: z.object({ credentialId: z.string().min(10).max(256) }) }), authController.removePasskey);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);
router.get('/me', requireAuth, authController.getMe);
router.get('/approval-status', requireAuth, authController.getApprovalStatus);
router.patch('/me', requireAuth, validate({ body: updateProfileSchema }), authController.updateMe);
router.post('/me/avatar', requireAuth, uploadImage.single('avatar'), authController.uploadAvatar);
router.delete('/me/avatar', requireAuth, authController.deleteAvatar);
export default router;
