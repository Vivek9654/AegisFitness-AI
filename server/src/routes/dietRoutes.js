import { Router } from 'express';
import { getDietHistory, getDietPlanById, postDietPlan } from '../controllers/dietController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { dietGenerateSchema, dietPlanListQuerySchema, dietPlanParamsSchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate);
router.post('/generate', validateRequest(dietGenerateSchema), postDietPlan);
router.get('/', validateRequest(dietPlanListQuerySchema, 'query'), getDietHistory);
router.get('/:dietPlanId', validateRequest(dietPlanParamsSchema, 'params'), getDietPlanById);
export default router;
