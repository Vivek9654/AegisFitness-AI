import test from 'node:test';
import assert from 'node:assert/strict';
import { connectTestDatabase, disconnectTestDatabase } from './helpers/testDatabase.js';
import User from '../src/models/User.js';
import Activity from '../src/models/Activity.js';
import Workout from '../src/models/Workout.js';
import DietPlan from '../src/models/DietPlan.js';
import Progress from '../src/models/Progress.js';
import app from '../src/app.js';

test('Atlas progress CRUD, ownership, dashboard summaries, and empty history', { skip: process.env.RUN_PHASE8_DB_INTEGRATION !== '1' && 'Use the guarded Phase 8 test runner.' }, async (context) => {
  await connectTestDatabase({ expectedDatabaseName: 'aegisfit_phase8_test' });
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
      await Promise.all([
        Progress.deleteMany({ userId: { $in: userIds } }), Workout.deleteMany({ userId: { $in: userIds } }),
        DietPlan.deleteMany({ userId: { $in: userIds } }), Activity.deleteMany({ userId: { $in: userIds } }),
        User.deleteMany({ _id: { $in: userIds } }),
      ]);
    }
    await disconnectTestDatabase();
  });

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const register = async (kind) => {
    const response = await call('/api/auth/register', undefined, 'POST', {
      name: `Phase Eight ${kind}`, email: `phase8-${kind}-${suffix}@example.test`, password: 'phase-eight-integration-password', isAdult: true,
      age: 30, gender: 'male', height: 175, weight: 75, dietPreference: 'vegan',
    });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  };
  const owner = await register('owner');
  userIds.push(owner.user.id);
  const other = await register('other');
  userIds.push(other.user.id);
  assert.equal((await call('/api/progress', undefined)).status, 401);
  const assessmentBody = { activityName: 'badminton', daysPerWeek: 3, hoursPerSession: 1, experienceYears: 2, previousInjury: false, fitnessGoal: 'muscle-gain', availableEquipment: ['resistance band'] };
  assert.equal((await call('/api/assessments', owner.token, 'POST', assessmentBody)).status, 201);
  const workoutResponse = await call('/api/workouts/generate', owner.token, 'POST', {});
  assert.equal(workoutResponse.status, 201);
  const workout = (await workoutResponse.json()).data;
  const dietResponse = await call('/api/diet/generate', owner.token, 'POST', { dietType: 'vegan' });
  assert.equal(dietResponse.status, 201);

  const earlier = '2026-02-01T00:00:00.000Z';
  const later = '2026-03-01T00:00:00.000Z';
  let response = await call('/api/progress', owner.token, 'POST', { workoutId: workout._id, completed: true, repetitions: 20, durationMinutes: 45, weightKg: 80, measurements: { waistCm: 90 }, date: earlier });
  assert.equal(response.status, 201);
  const first = (await response.json()).data;
  assert.equal(first.weightKg, 80);
  assert.equal(first.measurements.waistCm, 90);
  assert.equal(first.userId, undefined);
  response = await call('/api/progress', owner.token, 'POST', { completed: false, weightKg: 76, measurements: { waistCm: 85 }, date: later });
  assert.equal(response.status, 201);
  const second = (await response.json()).data;
  assert.equal(second.weightKg, 76);

  response = await call(`/api/progress/${first.id}`, other.token);
  assert.equal(response.status, 404);
  response = await call(`/api/progress/${first.id}`, other.token, 'PUT', { weightKg: 70 });
  assert.equal(response.status, 404);
  response = await call(`/api/progress/${first.id}`, other.token, 'DELETE');
  assert.equal(response.status, 404);
  response = await call('/api/progress', other.token);
  assert.deepEqual((await response.json()).data, []);

  response = await call(`/api/progress/${first.id}`, owner.token);
  assert.equal(response.status, 200);
  response = await call(`/api/progress/${first.id}`, owner.token, 'PUT', { weightKg: 78, repetitions: 24 });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.weightKg, 78);
  response = await call('/api/progress?limit=10', owner.token);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.length, 2);
  response = await call('/api/progress', owner.token, 'POST', { completed: true, weightKg: 900 });
  assert.equal(response.status, 400);
  response = await call('/api/progress', owner.token, 'POST', { completed: true, date: '2099-01-01T00:00:00.000Z' });
  assert.equal(response.status, 400);

  response = await call('/api/dashboard', owner.token);
  assert.equal(response.status, 200);
  const dashboard = (await response.json()).data;
  assert.equal(dashboard.profile.name, 'Phase Eight owner');
  assert.equal(dashboard.latestAssessment.activityName, 'badminton');
  assert.ok(dashboard.latestWorkout.id);
  assert.ok(dashboard.latestDietPlan.id);
  assert.equal(dashboard.progress.recordCount, 2);
  assert.equal(dashboard.progress.latest.weightKg, 76);
  assert.equal(dashboard.progress.trends.weightKg.change, -2);
  assert.equal(dashboard.progress.trends.weightKg.percentChange, -2.56);
  assert.deepEqual(dashboard.activityCounts, { assessments: 1, workouts: 1, dietPlans: 1, progressRecords: 2, activeRestrictions: 0 });

  response = await call('/api/progress', owner.token, 'DELETE');
  assert.equal(response.status, 404);
  response = await call(`/api/progress/${first.id}`, owner.token, 'DELETE');
  assert.equal(response.status, 200);
  response = await call(`/api/progress/${second.id}`, owner.token, 'DELETE');
  assert.equal(response.status, 200);
  response = await call('/api/dashboard', owner.token);
  const empty = (await response.json()).data;
  assert.equal(empty.progress.recordCount, 0);
  assert.equal(empty.progress.latest, null);
  assert.deepEqual(empty.progress.trends, {});
  assert.deepEqual(empty.progress.recent, []);
  response = await call('/api/health');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).database, 'connected');
});
