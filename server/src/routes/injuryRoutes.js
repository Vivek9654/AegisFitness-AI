import { Router } from 'express';
import { getInjuries, getInjuryRules, postInjury, putInjury, removeInjury } from '../controllers/injuryController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { injuryCreateSchema, injuryIdParamsSchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate);
router.get('/rules', getInjuryRules);
router.post('/', validateRequest(injuryCreateSchema), postInjury);
router.get('/', getInjuries);
router.put('/:id', validateRequest(injuryIdParamsSchema, 'params'), validateRequest(injuryCreateSchema), putInjury);
router.delete('/:id', validateRequest(injuryIdParamsSchema, 'params'), removeInjury);
export default router;
