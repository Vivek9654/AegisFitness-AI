import { Router } from 'express';
import { postVisionAnalysis } from '../controllers/visionController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { visionAnalyzeSchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate);
router.post('/analyze', validateRequest(visionAnalyzeSchema), postVisionAnalysis);
export default router;
