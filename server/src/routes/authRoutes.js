import { Router } from 'express';
import { login, logout, register } from '../controllers/authController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authRateLimiter } from '../middleware/authRateLimiter.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { loginSchema, registrationSchema } from '../validators/requestSchemas.js';

const router = Router();

router.post('/register', authRateLimiter, validateRequest(registrationSchema), register);
router.post('/login', authRateLimiter, validateRequest(loginSchema), login);
router.post('/logout', authenticate, logout);

export default router;
