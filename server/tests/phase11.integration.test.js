import test from 'node:test';
import assert from 'node:assert/strict';
import { connectTestDatabase, disconnectTestDatabase } from './helpers/testDatabase.js';
import User from '../src/models/User.js';
import Product from '../src/models/Product.js';
import Cart from '../src/models/Cart.js';
import Activity from '../src/models/Activity.js';
import Recommendation from '../src/models/Recommendation.js';
import app from '../src/app.js';

test('Phase 11 Atlas product catalog, recommendations, and owned server-priced cart endpoints', { skip: process.env.RUN_PHASE11_DB_INTEGRATION !== '1' && 'Use the guarded Phase 11 test runner.' }, async (context) => {
  await connectTestDatabase({ expectedDatabaseName: 'aegisfit_phase11_test' });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const userIds = [];
  const productIds = [];
  const call = (path, token, method = 'GET', body) => fetch(`${base}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  context.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    for (const userId of userIds) {
      await Promise.all([Cart.deleteMany({ userId }), Recommendation.deleteMany({ userId }), Activity.deleteMany({ userId }), User.deleteOne({ _id: userId })]);
    }
    await Product.deleteMany({ _id: { $in: productIds } });
    await disconnectTestDatabase();
  });
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const register = async (kind) => {
    const response = await call('/api/auth/register', undefined, 'POST', { name: `Phase Eleven ${kind}`, email: `phase11-${kind}-${suffix}@example.test`, password: 'phase-eleven-integration-password', isAdult: true });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  };
  const owner = await register('owner'); userIds.push(owner.user.id);
  const other = await register('other'); userIds.push(other.user.id);
  const product = await Product.create({ slug: `phase11-band-${suffix}`, name: 'Phase 11 Resistance Band', category: 'Fitness Equipment', type: 'equipment', status: 'active', available: true, activityTypes: ['gym'], skillLevels: ['beginner', 'intermediate'], basePrice: 100, offers: [{ vendor: 'Test vendor', price: 123.45, isSimulated: true }], recommendationTags: ['strength', 'muscle-gain'] });
  productIds.push(product._id);

  for (const path of ['/api/products', `/api/products/${product.slug}`, '/api/cart']) assert.equal((await call(path)).status, 401);
  assert.equal((await call('/api/recommendations/products', undefined, 'POST')).status, 401);
  let response = await call(`/api/products?category=Fitness%20Equipment&activityType=gym&skillLevel=beginner&maxPrice=200&search=Resistance&limit=1&offset=0`, owner.token);
  assert.equal(response.status, 200);
  let listing = (await response.json()).data;
  assert.equal(listing.pagination.total, 1);
  assert.equal(listing.items[0].slug, product.slug);
  response = await call(`/api/products/${product.slug}`, owner.token);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.basePrice, 100);
  assert.equal((await call('/api/products?limit=0', owner.token)).status, 400);
  assert.equal((await call('/api/products/not-a-valid-key!', owner.token)).status, 400);

  response = await call('/api/assessments', owner.token, 'POST', { activityName: 'gym', daysPerWeek: 3, hoursPerSession: 1, experienceYears: 0, previousInjury: false, fitnessGoal: 'muscle-gain', availableEquipment: [] });
  assert.equal(response.status, 201);
  response = await call('/api/recommendations/products', owner.token, 'POST');
  assert.equal(response.status, 201);
  const recommendations = (await response.json()).data;
  assert.equal(recommendations.recommendation.type, 'equipment');
  assert.ok(recommendations.products.some((item) => item.slug === product.slug && item.score > 0 && item.reasons.length));
  assert.equal((await call('/api/recommendations/products', other.token, 'POST')).status, 409);

  response = await call('/api/cart', owner.token);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.subtotal, 0);
  assert.equal((await call('/api/cart', owner.token, 'POST', { productId: String(product._id), vendor: 'Test vendor', quantity: 0 })).status, 400);
  assert.equal((await call('/api/cart', owner.token, 'POST', { productId: String(product._id), vendor: 'Test vendor', quantity: 1, unitPrice: 1 })).status, 400);
  assert.equal((await call('/api/cart', owner.token, 'POST', { productId: '000000000000000000000000', vendor: 'Test vendor', quantity: 1 })).status, 404);
  assert.equal((await call('/api/cart', owner.token, 'POST', { productId: String(product._id), vendor: 'Unknown vendor', quantity: 1 })).status, 400);
  response = await call('/api/cart', owner.token, 'POST', { productId: String(product._id), vendor: 'Test vendor', quantity: 2 });
  assert.equal(response.status, 201);
  let cart = (await response.json()).data;
  assert.equal(cart.items[0].unitPrice, 123.45, 'cart prices come from the stored offer, not client input');
  assert.equal(cart.items[0].isSimulatedPrice, true);
  assert.equal(cart.subtotal, 246.9);
  assert.equal(cart.totalQuantity, 2);
  response = await call('/api/cart', owner.token, 'POST', { productId: String(product._id), vendor: 'Test vendor', quantity: 3 });
  cart = (await response.json()).data;
  assert.equal(cart.items.length, 1, 'duplicate product/vendor adds merge');
  assert.equal(cart.items[0].quantity, 5);
  const itemId = cart.items[0].id;
  assert.equal((await call(`/api/cart/${itemId}`, other.token, 'PUT', { quantity: 1 })).status, 404);
  assert.equal((await call(`/api/cart/${itemId}`, owner.token, 'PUT', { quantity: 1.5 })).status, 400);
  response = await call(`/api/cart/${itemId}`, owner.token, 'PUT', { quantity: 4 });
  cart = (await response.json()).data;
  assert.equal(cart.subtotal, 493.8);
  assert.equal((await call(`/api/cart/${itemId}`, other.token, 'DELETE')).status, 404);
  response = await call(`/api/cart/${itemId}`, owner.token, 'DELETE');
  assert.equal((await response.json()).data.totalQuantity, 0);
  await call('/api/cart', owner.token, 'POST', { productId: String(product._id), vendor: 'Test vendor', quantity: 1 });
  response = await call('/api/cart', owner.token, 'DELETE');
  assert.equal((await response.json()).data.items.length, 0);
  response = await call('/api/health');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).database, 'connected');
});
