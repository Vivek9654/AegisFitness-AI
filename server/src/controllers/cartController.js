import { addCartItem, clearCart, readCart, removeCartItem, updateCartItem } from '../services/cartService.js';

export async function getCart(request, response) { response.json({ data: await readCart(request.auth.userId) }); }
export async function postCartItem(request, response) { response.status(201).json({ data: await addCartItem(request.auth.userId, request.validated.body) }); }
export async function putCartItem(request, response) { response.json({ data: await updateCartItem(request.auth.userId, request.validated.params.itemId, request.validated.body.quantity) }); }
export async function deleteCartItem(request, response) { response.json({ data: await removeCartItem(request.auth.userId, request.validated.params.itemId) }); }
export async function deleteCart(request, response) { response.json({ data: await clearCart(request.auth.userId) }); }
