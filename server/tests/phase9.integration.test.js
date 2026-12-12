import test from 'node:test';
import assert from 'node:assert/strict';
import { connectTestDatabase, disconnectTestDatabase } from './helpers/testDatabase.js';
import User from '../src/models/User.js';
import Activity from '../src/models/Activity.js';
import Workout from '../src/models/Workout.js';
import DietPlan from '../src/models/DietPlan.js';
import Injury from '../src/models/Injury.js';
import Progress from '../src/models/Progress.js';
import Recommendation from '../src/models/Recommendation.js';
import app from '../src/app.js';

test('Atlas adaptive workout and diet recommendations persist, adapt from stored history, and enforce ownership', { skip: process.env.RUN_PHASE9_DB_INTEGRATION !== '1' && 'Use the guarded Phase 9 test runner.' }, async (context) => {
  await connectTestDatabase({ expectedDatabaseName: 'aegisfit_phase9_test' });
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
    for (const userId of userIds) {
      await Promise.all([
        Recommendation.deleteMany({ userId }), Progress.deleteMany({ userId }), Injury.deleteMany({ userId }),
        Workout.deleteMany({ userId }), DietPlan.deleteMany({ userId }), Activity.deleteMany({ userId }), User.deleteOne({ _id: userId }),
      ]);
    }
    await disconnectTestDatabase();
  });
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const register = async (kind) => {
    const response = await call('/api/auth/register', undefined, 'POST', {
      name: `Phase Nine ${kind}`, email: `phase9-${kind}-${suffix}@example.test`, password: 'phase-nine-integration-password', isAdult: true,
      age: 30, gender: 'male', height: 175, weight: 75, dietPreference: 'vegan',
    });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  };
  const owner = await register('owner');
  userIds.push(owner.user.id);
  const other = await register('other');
  userIds.push(other.user.id);
  for (const path of ['/api/recommendations', '/api/recommendations/workout', '/api/recommendations/diet']) {
    const response = await call(path, undefined, path.endsWith('/workout') || path.endsWith('/diet') ? 'POST' : 'GET', path.endsWith('/workout') || path.endsWith('/diet') ? {} : undefined);
    assert.equal(response.status, 401);
  }

  const assessment = { activityName: 'gym', daysPerWeek: 3, hoursPerSession: 2, experienceYears: 0, previousInjury: false, fitnessGoal: 'muscle-gain', availableEquipment: [] };
  assert.equal((await call('/api/assessments', owner.token, 'POST', assessment)).status, 201);
  let response = await call('/api/recommendations/workout', owner.token, 'POST', {});
  assert.equal(response.status, 201);
  let firstWorkoutRecommendation = (await response.json()).data;
  assert.equal(firstWorkoutRecommendation.recommendation.type, 'workout');
  assert.equal(firstWorkoutRecommendation.recommendation.inputSnapshot.workoutSnapshot.adaptation.historyAvailable, false);
  assert.ok(firstWorkoutRecommendation.recommendation.items.length > 0);
  assert.ok(firstWorkoutRecommendation.recommendation.items.every(({ reasons }) => reasons.length > 0));
  const firstWorkoutId = firstWorkoutRecommendation.workout._id;
  const firstExerciseIds = firstWorkoutRecommendation.recommendation.items.map(({ itemId }) => String(itemId));

  assert.equal((await call('/api/progress', owner.token, 'POST', { workoutId: firstWorkoutId, completed: true, durationMinutes: 55, weightKg: 73, measurements: { waistCm: 88 }, date: new Date(Date.now() - 86400000).toISOString() })).status, 201);
  response = await call('/api/recommendations/workout', owner.token, 'POST', {});
  assert.equal(response.status, 201);
  const nextWorkoutRecommendation = (await response.json()).data;
  const workoutAdaptation = nextWorkoutRecommendation.recommendation.inputSnapshot.workoutSnapshot.adaptation;
  assert.equal(workoutAdaptation.historyAvailable, true);
  assert.equal(workoutAdaptation.recentWorkoutCount, 1);
  assert.equal(workoutAdaptation.completedWorkoutCount, 1);
  assert.equal(workoutAdaptation.recentRecordedProgress[0].weightKg, 73);
  const nextExerciseIds = nextWorkoutRecommendation.recommendation.items.map(({ itemId }) => String(itemId));
  assert.ok(nextExerciseIds.some((id) => !firstExerciseIds.includes(id)), 'history scoring should favor an unused suitable exercise when available');

  const dietProgress = await call('/api/progress', owner.token, 'POST', { completed: false, weightKg: 72, date: new Date().toISOString() });
  assert.equal(dietProgress.status, 201);
  response = await call('/api/recommendations/diet', owner.token, 'POST', {});
  assert.equal(response.status, 201);
  let dietRecommendation = (await response.json()).data;
  assert.equal(dietRecommendation.recommendation.type, 'diet');
  assert.equal(dietRecommendation.dietPlan.inputSnapshot.progressContext.weightKg, 72);
  assert.equal(dietRecommendation.dietPlan.inputSnapshot.progressContext.usedForNutritionCalculation, true);
  assert.equal(dietRecommendation.dietPlan.inputSnapshot.adaptation.historyAvailable, false);
  assert.ok(dietRecommendation.recommendation.items.every(({ reasons }) => reasons.length >= 2));
  const allowedFoodIds = new Set((await (await call('/api/foods?dietType=vegan&calculable=true', owner.token)).json()).data.items.map(({ id, _id }) => String(id ?? _id)));
  for (const item of dietRecommendation.recommendation.items) assert.ok(allowedFoodIds.has(String(item.itemId)));

  response = await call('/api/recommendations/diet', owner.token, 'POST', {});
  assert.equal(response.status, 201);
  dietRecommendation = (await response.json()).data;
  assert.equal(dietRecommendation.dietPlan.inputSnapshot.adaptation.historyAvailable, true);
  assert.equal(dietRecommendation.dietPlan.inputSnapshot.adaptation.previousDietPlansConsidered, 1);
  assert.ok(dietRecommendation.dietPlan.inputSnapshot.adaptation.scoring.every(({ objectiveScore, objective }) => Number.isFinite(objectiveScore) && objective.includes('Lower is better')));

  response = await call('/api/recommendations?limit=20', owner.token);
  assert.equal(response.status, 200);
  const history = (await response.json()).data;
  assert.equal(history.length, 4);
  const recommendationId = history[0]._id;
  assert.equal((await call(`/api/recommendations/${recommendationId}`, other.token)).status, 404);
  assert.equal((await call(`/api/recommendations/${recommendationId}`, owner.token)).status, 200);
  assert.equal(await (await call('/api/recommendations?type=workout', owner.token)).json().then(({ data }) => data.every(({ type }) => type === 'workout')), true);
  response = await call('/api/recommendations/invalid-id', owner.token);
  assert.equal(response.status, 400);
  response = await call('/api/recommendations/diet', owner.token, 'POST', { goal: 'invalid' });
  assert.equal(response.status, 400);
  response = await call('/api/health');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).database, 'connected');
});
