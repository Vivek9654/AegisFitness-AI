import { Router } from 'express';
import { getProductDetails, getProducts } from '../controllers/productController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { productParamsSchema, productQuerySchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate);
router.get('/', validateRequest(productQuerySchema, 'query'), getProducts);
router.get('/:productKey', validateRequest(productParamsSchema, 'params'), getProductDetails);
export default router;
