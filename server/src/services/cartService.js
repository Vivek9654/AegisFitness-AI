import Cart from '../models/Cart.js';
import Product from '../models/Product.js';
import { AppError } from '../middleware/errorHandler.js';

function offerFor(product, vendor) {
  return product.offers.find((offer) => offer.vendor.toLowerCase() === vendor.toLowerCase());
}

async function hydrateCart(cart) {
  const items = [];
  for (const entry of cart.items) {
    const product = await Product.findOne({ _id: entry.productId, status: 'active' }).lean();
    if (!product) continue;
    const offer = offerFor(product, entry.vendor);
    if (!offer) continue;
    entry.unitPrice = offer.price;
    entry.isSimulatedPrice = offer.isSimulated;
    items.push({ id: String(entry._id), product: { id: String(product._id), slug: product.slug, name: product.name, category: product.category, available: product.available }, vendor: offer.vendor, quantity: entry.quantity, unitPrice: offer.price, currency: offer.currency, isSimulatedPrice: offer.isSimulated, lineSubtotal: Number((offer.price * entry.quantity).toFixed(2)) });
  }
  await cart.save();
  return { id: String(cart._id), items, subtotal: Number(items.reduce((sum, item) => sum + item.lineSubtotal, 0).toFixed(2)), totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0), updatedAt: cart.updatedAt };
}

async function getOrCreateCart(userId) {
  let cart = await Cart.findOne({ userId });
  if (!cart) {
    try { cart = await Cart.create({ userId, items: [] }); }
    catch (error) { if (error?.code !== 11000) throw error; cart = await Cart.findOne({ userId }); }
  }
  return cart;
}

async function selectedOffer(productId, vendor) {
  const product = await Product.findOne({ _id: productId, status: 'active', available: true });
  if (!product) throw new AppError('Product is unavailable or was not found.', 404, 'PRODUCT_NOT_AVAILABLE');
  const offer = offerFor(product, vendor);
  if (!offer) throw new AppError('The selected vendor offer is unavailable.', 400, 'OFFER_NOT_AVAILABLE');
  return { product, offer };
}

export async function readCart(userId) { return hydrateCart(await getOrCreateCart(userId)); }

export async function addCartItem(userId, { productId, vendor, quantity }) {
  const { product, offer } = await selectedOffer(productId, vendor);
  const cart = await getOrCreateCart(userId);
  const existing = cart.items.find((entry) => String(entry.productId) === String(product._id) && entry.vendor.toLowerCase() === offer.vendor.toLowerCase());
  if (existing) {
    if (existing.quantity + quantity > 99) throw new AppError('Combined quantity cannot exceed 99.', 400, 'INVALID_QUANTITY');
    existing.quantity += quantity;
    existing.unitPrice = offer.price;
    existing.isSimulatedPrice = offer.isSimulated;
  } else cart.items.push({ productId: product._id, vendor: offer.vendor, quantity, unitPrice: offer.price, isSimulatedPrice: offer.isSimulated });
  cart.updatedAt = new Date();
  await cart.save();
  return hydrateCart(cart);
}

export async function updateCartItem(userId, itemId, quantity) {
  const cart = await Cart.findOne({ userId });
  const item = cart?.items.id(itemId);
  if (!item) throw new AppError('Cart item was not found.', 404, 'CART_ITEM_NOT_FOUND');
  const { offer } = await selectedOffer(item.productId, item.vendor);
  item.quantity = quantity; item.unitPrice = offer.price; item.isSimulatedPrice = offer.isSimulated;
  cart.updatedAt = new Date(); await cart.save();
  return hydrateCart(cart);
}

export async function removeCartItem(userId, itemId) {
  const cart = await Cart.findOne({ userId });
  if (!cart?.items.id(itemId)) throw new AppError('Cart item was not found.', 404, 'CART_ITEM_NOT_FOUND');
  cart.items.pull({ _id: itemId }); cart.updatedAt = new Date(); await cart.save();
  return hydrateCart(cart);
}

export async function clearCart(userId) {
  const cart = await getOrCreateCart(userId); cart.items = []; cart.updatedAt = new Date(); await cart.save();
  return hydrateCart(cart);
}
