import { Router } from 'express';
import { getProgressHistory, getProgressRecord, postProgress, putProgress, removeProgress } from '../controllers/progressController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { progressCreateSchema, progressListQuerySchema, progressParamsSchema, progressUpdateSchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate);
router.post('/', validateRequest(progressCreateSchema), postProgress);
router.get('/', validateRequest(progressListQuerySchema, 'query'), getProgressHistory);
router.get('/:progressId', validateRequest(progressParamsSchema, 'params'), getProgressRecord);
router.put('/:progressId', validateRequest(progressParamsSchema, 'params'), validateRequest(progressUpdateSchema), putProgress);
router.delete('/:progressId', validateRequest(progressParamsSchema, 'params'), removeProgress);
export default router;
