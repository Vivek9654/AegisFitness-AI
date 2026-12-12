import test from 'node:test';
import assert from 'node:assert/strict';
import User from '../src/models/User.js';
import app from '../src/app.js';
import { ageSelectionSchema, profileUpdateSchema, registrationSchema } from '../src/validators/requestSchemas.js';
import { serializeUser } from '../src/services/authService.js';

const baseRegistration = { name: 'Synthetic User', email: 'age@example.test', password: 'safe-example-passphrase-42' };

test('registration requires an explicit boolean age selection and accepts both answers', () => {
  assert.equal(registrationSchema.safeParse(baseRegistration).success, false);
  assert.equal(registrationSchema.safeParse({ ...baseRegistration, isAdult: true }).success, true);
  assert.equal(registrationSchema.safeParse({ ...baseRegistration, isAdult: false }).success, true);
  assert.equal(registrationSchema.safeParse({ ...baseRegistration, isAdult: 'true' }).success, false);
});

test('legacy user records remain valid without an age selection', () => {
  const legacy = new User({ name: 'Legacy User', email: 'legacy@example.test', passwordHash: 'a'.repeat(60) });
  assert.equal(legacy.validateSync(), undefined);
  assert.equal(serializeUser(legacy).isAdult, undefined);
});

test('profile serialization returns the saved answer without sensitive fields', () => {
  for (const isAdult of [true, false]) {
    const result = serializeUser({ _id: 'synthetic-user', name: 'Test', email: 'test@example.test', isAdult, passwordHash: 'private-hash', tokenVersion: 9 });
    assert.equal(result.isAdult, isAdult);
    assert.equal('passwordHash' in result, false);
    assert.equal('tokenVersion' in result, false);
  }
});

test('existing-user age-selection input accepts only a boolean and no extra fields', () => {
  assert.equal(ageSelectionSchema.safeParse({ isAdult: true }).success, true);
  assert.equal(ageSelectionSchema.safeParse({ isAdult: false }).success, true);
  assert.equal(ageSelectionSchema.safeParse({ isAdult: 'false' }).success, false);
  assert.equal(ageSelectionSchema.safeParse({ isAdult: true, userId: 'forged' }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ isAdult: false }).success, false, 'the general profile update route cannot rewrite this one-time answer');
});

test('existing-user age-selection endpoint requires authentication before account lookup', async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/profile/age-selection`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ isAdult: true }),
  });
  assert.equal(response.status, 401);
});
