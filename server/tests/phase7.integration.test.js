import test from 'node:test';
import assert from 'node:assert/strict';
import { connectTestDatabase, disconnectTestDatabase } from './helpers/testDatabase.js';
import User from '../src/models/User.js';
import Activity from '../src/models/Activity.js';
import DietPlan from '../src/models/DietPlan.js';
import app from '../src/app.js';

test('Atlas food catalog and personalized diet endpoints persist owner-scoped plans', { skip: process.env.RUN_PHASE7_DB_INTEGRATION !== '1' && 'Use the guarded Phase 7 test runner.' }, async (context) => {
  await connectTestDatabase({ expectedDatabaseName: 'aegisfit_phase7_test' });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const userIds = [];
  const call = (path, token, method = 'GET', body) => fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  context.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (userIds.length) {
      await DietPlan.deleteMany({ userId: { $in: userIds } });
      await Activity.deleteMany({ userId: { $in: userIds } });
      await User.deleteMany({ _id: { $in: userIds } });
    }
    await disconnectTestDatabase();
  });

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const register = async (kind) => {
    const response = await call('/api/auth/register', undefined, 'POST', {
      name: `Phase Seven ${kind}`, email: `phase7-${kind}-${suffix}@example.test`, password: 'phase-seven-integration-password', isAdult: true,
      age: 30, gender: 'male', height: 175, weight: 75, dietPreference: 'vegan',
    });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  };
  const owner = await register('owner');
  userIds.push(owner.user.id);
  const other = await register('other');
  userIds.push(other.user.id);
  const assessment = {
    activityName: 'gym', daysPerWeek: 4, hoursPerSession: 1, experienceYears: 2,
    previousInjury: false, fitnessGoal: 'muscle-gain', availableEquipment: [],
  };
  assert.equal((await call('/api/assessments', owner.token, 'POST', assessment)).status, 201);

  let response = await call('/api/foods?dietType=vegan&calculable=true', owner.token);
  assert.equal(response.status, 200);
  const calculable = (await response.json()).data;
  assert.ok(calculable.items.length >= 7);
  assert.ok(calculable.items.every(({ availableForCalculation, dietTypes }) => availableForCalculation && dietTypes.includes('vegan')));
  response = await call('/api/foods/oats-porridge', owner.token);
  assert.equal(response.status, 200);
  const unquantifiedDish = (await response.json()).data;
  assert.equal(unquantifiedDish.availableForCalculation, false);
  response = await call('/api/foods/lentil-dal-dry', owner.token);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.availableForCalculation, true);
  response = await call('/api/foods?dietType=vegan&calculable=false', owner.token);
  assert.equal(response.status, 200);
  assert.ok((await response.json()).data.items.every(({ availableForCalculation }) => !availableForCalculation));

  response = await call('/api/diet/generate', owner.token, 'POST', { goal: 'muscle-gain', dietType: 'vegan' });
  assert.equal(response.status, 201);
  const plan = (await response.json()).data;
  assert.equal(plan.meals.length, 4);
  assert.equal(plan.dietType, 'vegan');
  assert.equal(plan.inputSnapshot.assessment.activityName, 'gym');
  assert.equal(plan.inputSnapshot.calculations.calculationLabel.includes('Project estimate'), true);
  assert.ok(plan.meals.every(({ items }) => items.length > 0));
  assert.ok(plan.meals.flatMap(({ items }) => items).every(({ foodId, servingGrams, source }) => foodId?.nutrition?.source && servingGrams > 0 && source));
  assert.ok(plan.meals.flatMap(({ items }) => items).every(({ foodNameSnapshot }) => !['Oats Porridge', 'Paneer Bhurji with Roti'].includes(foodNameSnapshot)));
  const sum = (field) => Number(plan.meals.reduce((total, meal) => total + meal.totals[field], 0).toFixed(2));
  assert.equal(plan.nutrition.caloriesKcal, sum('caloriesKcal'));
  assert.equal(plan.nutrition.proteinGrams, sum('proteinGrams'));
  assert.ok(plan.nutrition.targetCaloriesKcal > 0 && plan.nutrition.targetProteinGrams > 0);

  response = await call('/api/diet?limit=10', owner.token);
  assert.equal(response.status, 200);
  assert.ok((await response.json()).data.some(({ _id }) => _id === plan._id));
  response = await call(`/api/diet/${plan._id}`, owner.token);
  assert.equal(response.status, 200);
  assert.ok((await response.json()).data.inputSnapshot.selectedFoods.length > 0);
  response = await call(`/api/diet/${plan._id}`, other.token);
  assert.equal(response.status, 404);
  response = await call('/api/diet/generate', owner.token, 'POST', { dietType: 'invalid' });
  assert.equal(response.status, 400);
  for (const [path, method] of [['/api/foods', 'GET'], ['/api/foods/lentil-dal-dry', 'GET'], ['/api/diet', 'GET'], ['/api/diet/generate', 'POST']]) {
    response = await call(path, undefined, method, method === 'POST' ? {} : undefined);
    assert.equal(response.status, 401);
  }
  response = await call('/api/health');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).database, 'connected');
});
