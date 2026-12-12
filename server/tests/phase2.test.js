import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';
import * as models from '../src/models/index.js';
import app from '../src/app.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { validateRequest } from '../src/middleware/validateRequest.js';
import { filterExercisesByInjury } from '../src/services/injurySafetyFilter.js';
import { activityCreateSchema, injuryCreateSchema, loginSchema, profileUpdateSchema, registrationSchema } from '../src/validators/requestSchemas.js';
import { serializeUser } from '../src/services/authService.js';

const readData = (name) => readFile(fileURLToPath(new URL(`../data/${name}`, import.meta.url)), 'utf8').then(JSON.parse);

test('all report data models load without opening a database connection', () => {
  for (const name of ['User', 'Activity', 'Exercise', 'Workout', 'Food', 'DietPlan', 'Injury', 'InjuryRule', 'Progress', 'Recommendation', 'Product', 'Cart']) {
    assert.ok(models[name], `${name} model should be importable`);
  }
});

test('request schemas reject missing and invalid required input', () => {
  assert.equal(activityCreateSchema.safeParse({}).success, false);
  assert.equal(injuryCreateSchema.safeParse({ bodyPart: 'knee' }).success, false);
  assert.equal(profileUpdateSchema.safeParse({}).success, false);
  assert.equal(profileUpdateSchema.safeParse({ age: 25, unexpected: true }).success, false);
});

test('authentication schemas enforce password and credential formats', () => {
  const input = { name: 'Aegis Test', email: '  TEST@EXAMPLE.COM ', password: 'safe-example-passphrase-42', isAdult: false };
  const parsed = registrationSchema.safeParse(input);
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.email, 'test@example.com');
  assert.equal(registrationSchema.safeParse({ ...input, role: 'admin' }).success, false);
  assert.equal(registrationSchema.safeParse({ ...input, password: 'short' }).success, false);
  const { isAdult: _answer, ...withoutAnswer } = input;
  assert.equal(registrationSchema.safeParse(withoutAnswer).success, false);
  assert.equal(loginSchema.safeParse({ email: 'invalid', password: 'x' }).success, false);
});

test('user response serialization excludes authentication fields', () => {
  const result = serializeUser({
    _id: 'user-id', name: 'Aegis Test', email: 'test@example.com', passwordHash: 'hash',
    tokenVersion: 8, role: 'admin', age: 25,
  });
  assert.deepEqual(Object.keys(result).sort(), ['age', 'allergenExclusions', 'createdAt', 'dietPreference', 'email', 'gender', 'goal', 'height', 'id', 'lifestyle', 'name', 'updatedAt', 'weight'].sort());
  assert.equal(JSON.stringify(result).includes('hash'), false);
  assert.equal(JSON.stringify(result).includes('tokenVersion'), false);
});

test('food records reject nutrient values without a reference source', async () => {
  const food = new models.Food({
    slug: 'test-food', name: 'Test Food', dietTypes: ['vegetarian'], mealTypes: ['snack'],
    nutrition: { caloriesKcal: 100 },
  });
  await assert.rejects(food.validate(), (error) => Boolean(error.errors['nutrition.source']));
});

test('injury restrictions remove matching candidates before ranking', async () => {
  const [exercises, injuryRules] = await Promise.all([readData('exercises.json'), readData('injuryRules.json')]);
  const { safe, excluded } = filterExercisesByInjury(
    exercises,
    [{ ruleKey: 'user-selected-knee-flexion-restriction', restrictions: [] }],
    injuryRules,
  );
  assert.ok(excluded.some(({ exercise }) => exercise.slug === 'bodyweight-squat'));
  assert.ok(!safe.some((exercise) => exercise.slug === 'bodyweight-squat'));
  assert.ok(safe.some((exercise) => exercise.slug === 'resistance-band-row'));
});

test('seed references are consistent and product offers are marked simulated', async () => {
  const [exercises, foods, products, injuryRules] = await Promise.all([
    readData('exercises.json'), readData('foods.json'), readData('products.json'), readData('injuryRules.json'),
  ]);
  const exerciseSlugs = new Set(exercises.map(({ slug }) => slug));
  assert.ok(foods.some(({ dietTypes }) => dietTypes.includes('vegan')));
  assert.ok(injuryRules.every((rule) => rule.alternativeExerciseSlugs.every((slug) => exerciseSlugs.has(slug))));
  assert.ok(products.every((product) => product.offers.every((offer) => offer.isSimulated === true)));
});

test('health and unknown-route responses use safe status and error shapes', async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${base}/api/health`);
  assert.equal(health.status, 503);
  assert.deepEqual(await health.json(), {
    status: 'unavailable', service: 'aegisfit-api', database: 'disconnected',
  });

  const missing = await fetch(`${base}/api/private-value-not-found`);
  const payload = await missing.json();
  assert.equal(missing.status, 404);
  assert.equal(payload.error.code, 'NOT_FOUND');
  assert.ok(!JSON.stringify(payload).includes('stack'));
});

test('validation middleware returns field errors and server errors hide internal messages', async (context) => {
  const validationApp = express();
  validationApp.use(express.json());
  validationApp.put('/profile', validateRequest(profileUpdateSchema), (request, response) => {
    response.json(request.validated.body);
  });
  validationApp.get('/unexpected', () => {
    throw new Error('secret connection detail');
  });
  validationApp.use(errorHandler);

  const server = validationApp.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const invalid = await fetch(`${base}/profile`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ age: 0 }),
  });
  const invalidPayload = await invalid.json();
  assert.equal(invalid.status, 400);
  assert.equal(invalidPayload.error.code, 'VALIDATION_ERROR');
  assert.ok(invalidPayload.error.details.some(({ field }) => field === 'age'));

  const unexpected = await fetch(`${base}/unexpected`);
  const unexpectedPayload = await unexpected.json();
  assert.equal(unexpected.status, 500);
  assert.equal(unexpectedPayload.error.message, 'An unexpected server error occurred.');
  assert.ok(!JSON.stringify(unexpectedPayload).includes('secret connection detail'));
});
