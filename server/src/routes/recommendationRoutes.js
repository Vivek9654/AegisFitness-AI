import { Router } from 'express';
import { getRecommendationById, getRecommendationHistory, postDietRecommendation, postProductRecommendation, postWorkoutRecommendation } from '../controllers/recommendationController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { recommendationGenerateSchema, recommendationListQuerySchema, recommendationParamsSchema, workoutGenerateSchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate);
router.post('/workout', validateRequest(workoutGenerateSchema), postWorkoutRecommendation);
router.post('/diet', validateRequest(recommendationGenerateSchema), postDietRecommendation);
router.post('/products', postProductRecommendation);
router.get('/', validateRequest(recommendationListQuerySchema, 'query'), getRecommendationHistory);
router.get('/:recommendationId', validateRequest(recommendationParamsSchema, 'params'), getRecommendationById);
export default router;
