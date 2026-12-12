import { Router } from 'express';
import { getFoodByKey, getFoods } from '../controllers/foodController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { foodKeySchema, foodListQuerySchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate);
router.get('/', validateRequest(foodListQuerySchema, 'query'), getFoods);
router.get('/:foodKey', validateRequest(foodKeySchema, 'params'), getFoodByKey);
export default router;
