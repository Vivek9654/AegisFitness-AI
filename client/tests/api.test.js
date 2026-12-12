import test from 'node:test';
import assert from 'node:assert/strict';
import { api, ApiError, request } from '../src/services/api.js';

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;
const originalCustomEvent = globalThis.CustomEvent;
function installWindow() {
  const events = [];
  globalThis.window = { location: { origin: 'http://localhost:5173' }, dispatchEvent: (event) => events.push(event.type) };
  globalThis.CustomEvent ??= class CustomEvent extends Event { constructor(type) { super(type); } };
  return events;
}
function response(status, body) { return { ok: status >= 200 && status < 300, status, json: async () => body }; }
test.afterEach(() => { globalThis.fetch = originalFetch; if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow; if (originalCustomEvent === undefined) delete globalThis.CustomEvent; else globalThis.CustomEvent = originalCustomEvent; });

test('central request layer adds bearer auth, serializes query/body, and unwraps API data', async () => {
  installWindow(); let captured;
  globalThis.fetch = async (url, init) => { captured = { url: String(url), init }; return response(201, { data: { id: 'plan-1' } }); };
  const result = await request('/api/progress', { token: 'test-token', method: 'POST', query: { limit: 10, omitted: '' }, body: { completed: true } });
  assert.deepEqual(result, { id: 'plan-1' });
  assert.match(captured.url, /limit=10/);
  assert.doesNotMatch(captured.url, /omitted/);
  assert.equal(captured.init.headers.authorization, 'Bearer test-token');
  assert.deepEqual(JSON.parse(captured.init.body), { completed: true });
});

test('central request layer preserves safe backend validation details', async () => {
  installWindow();
  globalThis.fetch = async () => response(400, { error: { code: 'VALIDATION_ERROR', message: 'Request validation failed.', details: [{ field: 'quantity', message: 'Expected integer' }] } });
  await assert.rejects(request('/api/cart', { method: 'POST', body: {} }), (error) => {
    assert.ok(error instanceof ApiError); assert.equal(error.status, 400); assert.equal(error.code, 'VALIDATION_ERROR'); assert.equal(error.details[0].field, 'quantity'); return true;
  });
});

test('central request layer signals an expired authenticated session', async () => {
  const events = installWindow();
  globalThis.fetch = async () => response(401, { error: { code: 'AUTHENTICATION_ERROR', message: 'The authentication token is invalid or expired.' } });
  await assert.rejects(request('/api/dashboard', { token: 'expired' }), /invalid or expired/i);
  assert.deepEqual(events, ['aegisfit:unauthorized']);
});

test('network failures return a user-facing message without raw details', async () => {
  installWindow(); globalThis.fetch = async () => { throw new Error('socket ECONNREFUSED internal host detail'); };
  await assert.rejects(request('/api/profile'), (error) => { assert.match(error.message, /check your connection/i); assert.doesNotMatch(error.message, /ECONNREFUSED/); return true; });
});

test('endpoint wrappers use existing registration, cart, and progress routes', async () => {
  installWindow(); const captured = [];
  globalThis.fetch = async (url, init) => { captured.push({ url: String(url), init }); return response(200, { data: { ok: true } }); };
  await api.register({ name: 'Test User' });
  await api.setAgeSelection('token', false);
  await api.addCartItem('token', { productId: 'a'.repeat(24), vendor: 'Catalog vendor', quantity: 2 });
  await api.progressRecord('token', 'b'.repeat(24));
  assert.equal(new URL(captured[0].url).pathname, '/api/auth/register');
  assert.equal(new URL(captured[1].url).pathname, '/api/profile/age-selection');
  assert.equal(captured[1].init.headers.authorization, 'Bearer token');
  assert.deepEqual(JSON.parse(captured[1].init.body), { isAdult: false });
  assert.equal(new URL(captured[2].url).pathname, '/api/cart');
  assert.equal(new URL(captured[3].url).pathname, `/api/progress/${'b'.repeat(24)}`);
});

test('progress history requests the supported latest-page size with authentication', async () => {
  installWindow(); let captured;
  globalThis.fetch = async (url, init) => { captured = { url: String(url), init }; return response(200, { data: [] }); };
  await api.progress('progress-token');
  assert.equal(new URL(captured.url).searchParams.get('limit'), '1000');
  assert.equal(captured.init.headers.authorization, 'Bearer progress-token');
});
