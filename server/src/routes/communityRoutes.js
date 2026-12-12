import { Router } from 'express';
import { achievements, leaderboard } from '../controllers/communityController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { leaderboardQuerySchema } from '../validators/requestSchemas.js';

const router = Router();
router.get('/leaderboard', authenticate, validateRequest(leaderboardQuerySchema, 'query'), leaderboard);
router.get('/achievements', authenticate, achievements);
export default router;
