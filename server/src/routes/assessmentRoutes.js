import { Router } from 'express';
import { createAssessment, getAssessmentById, getAssessments } from '../controllers/assessmentController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { assessmentCreateSchema, assessmentListQuerySchema, assessmentParamsSchema } from '../validators/requestSchemas.js';

const router = Router();

router.use(authenticate);
router.post('/', validateRequest(assessmentCreateSchema), createAssessment);
router.get('/', validateRequest(assessmentListQuerySchema, 'query'), getAssessments);
router.get('/:assessmentId', validateRequest(assessmentParamsSchema, 'params'), getAssessmentById);

export default router;
