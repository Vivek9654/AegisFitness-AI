import { Router } from 'express';
import { deleteCoachConsent, getCoachProviderStatus, getCoachReport, postCoachChat, putCoachConsent } from '../controllers/coachController.js';
import { authenticate } from '../middleware/authenticate.js';
import { coachRateLimiter } from '../middleware/coachRateLimiter.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { coachChatSchema, coachConsentSchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate, coachRateLimiter);
router.get('/status', getCoachProviderStatus);
router.get('/report', getCoachReport);
router.post('/chat', validateRequest(coachChatSchema), postCoachChat);
router.put('/consent', validateRequest(coachConsentSchema), putCoachConsent);
router.delete('/consent', deleteCoachConsent);
export default router;
