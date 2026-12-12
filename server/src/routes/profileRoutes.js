import { Router } from 'express';
import { getProfile, setAgeSelection, updateProfile } from '../controllers/profileController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { ageSelectionSchema, profileUpdateSchema } from '../validators/requestSchemas.js';

const router = Router();

router.use(authenticate);
router.get('/', getProfile);
router.put('/', validateRequest(profileUpdateSchema), updateProfile);
router.put('/age-selection', validateRequest(ageSelectionSchema), setAgeSelection);

export default router;
