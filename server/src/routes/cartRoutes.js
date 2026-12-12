import { Router } from 'express';
import { deleteCart, deleteCartItem, getCart, postCartItem, putCartItem } from '../controllers/cartController.js';
import { authenticate } from '../middleware/authenticate.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { cartItemIdSchema, cartItemSchema, cartQuantitySchema } from '../validators/requestSchemas.js';

const router = Router();
router.use(authenticate);
router.get('/', getCart);
router.post('/', validateRequest(cartItemSchema), postCartItem);
router.put('/:itemId', validateRequest(cartItemIdSchema, 'params'), validateRequest(cartQuantitySchema), putCartItem);
router.delete('/:itemId', validateRequest(cartItemIdSchema, 'params'), deleteCartItem);
router.delete('/', deleteCart);
export default router;
