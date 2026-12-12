import test from 'node:test';
import assert from 'node:assert/strict';
import { connectPhase6TestDatabase, disconnectPhase6TestDatabase } from './helpers/phase6TestDatabase.js';
import User from '../src/models/User.js';
import Activity from '../src/models/Activity.js';
import Injury from '../src/models/Injury.js';
import Workout from '../src/models/Workout.js';
import app from '../src/app.js';

test('injury CRUD, ownership, and generated workout safety integration', { skip: process.env.RUN_PHASE6_DB_INTEGRATION !== '1' && 'Use the guarded Phase 6 test runner to execute database tests.' }, async (context) => {
  await connectPhase6TestDatabase();
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const userIds = [];
  const call = (path, token, method = 'GET', body) => fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const register = async (email, name) => {
    const response = await call('/api/auth/register', undefined, 'POST', { name, email, password: 'phase-six-integration-password', isAdult: true });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  };
  context.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (userIds.length) {
      await Workout.deleteMany({ userId: { $in: userIds } });
      await Injury.deleteMany({ userId: { $in: userIds } });
      await Activity.deleteMany({ userId: { $in: userIds } });
      await User.deleteMany({ _id: { $in: userIds } });
    }
    await disconnectPhase6TestDatabase();
  });

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const owner = await register(`phase6-owner-${stamp}@example.test`, 'Phase Six Owner');
  userIds.push(owner.user.id);
  const other = await register(`phase6-other-${stamp}@example.test`, 'Phase Six Other');
  userIds.push(other.user.id);
  const assessment = {
    activityName: 'badminton', daysPerWeek: 3, hoursPerSession: 1, experienceYears: 2,
    previousInjury: true, fitnessGoal: 'muscle-gain', availableEquipment: ['resistance band'],
  };
  assert.equal((await call('/api/assessments', owner.token, 'POST', assessment)).status, 201);

  const kneeInput = { bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', status: 'current' };
  let response = await call('/api/injuries', owner.token, 'POST', kneeInput);
  assert.equal(response.status, 201);
  const knee = (await response.json()).data;
  assert.ok(knee.restrictions.includes('avoid-knee-flexion'));
  assert.equal('userId' in knee, false);
  response = await call('/api/injuries', owner.token);
  assert.equal(response.status, 200);
  assert.ok((await response.json()).data.some(({ id }) => id === knee.id));
  response = await call('/api/injuries', other.token);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).data, []);
  assert.equal((await call(`/api/injuries/${knee.id}`, other.token, 'PUT', kneeInput)).status, 404);
  assert.equal((await call(`/api/injuries/${knee.id}`, other.token, 'DELETE')).status, 404);
  assert.equal((await call('/api/injuries/not-an-id', owner.token, 'DELETE')).status, 400);
  assert.equal((await call('/api/injuries', owner.token, 'POST', { bodyPart: 'knee', ruleKey: 'unknown-rule', status: 'current' })).status, 400);
  assert.equal((await call('/api/injuries', owner.token, 'POST', { bodyPart: 'knee', restrictions: ['unknown-tag'], status: 'current' })).status, 400);

  const wristInput = { bodyPart: 'wrist', ruleKey: 'user-selected-wrist-extension-restriction', status: 'limitation' };
  response = await call('/api/injuries', owner.token, 'POST', wristInput);
  assert.equal(response.status, 201);
  const wrist = (await response.json()).data;
  response = await call(`/api/injuries/${wrist.id}`, owner.token, 'PUT', { ...wristInput, status: 'previous' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.status, 'previous');
  response = await call(`/api/injuries/${wrist.id}`, owner.token, 'PUT', wristInput);
  assert.equal(response.status, 200);

  response = await call('/api/workouts/generate', owner.token, 'POST', {});
  assert.equal(response.status, 201);
  const workout = (await response.json()).data;
  const selectedSlugs = workout.days.flatMap(({ mainWorkout }) => mainWorkout.map(({ slug }) => slug));
  assert.ok(!selectedSlugs.includes('bodyweight-squat'));
  assert.ok(!selectedSlugs.includes('wall-push-up'));
  const squatDecision = workout.recommendationSnapshot.excludedUnsafe.find(({ exerciseName }) => exerciseName === 'Bodyweight Squat');
  assert.ok(squatDecision.reasons.some((reason) => reason.includes('knee')));
  assert.ok(squatDecision.safeAlternatives.some(({ slug }) => slug === 'resistance-band-row'));
  assert.ok(!squatDecision.safeAlternatives.some(({ slug }) => slug === 'wall-push-up'));

  const shortAssessment = { ...assessment, hoursPerSession: 0.25, experienceYears: 0, availableEquipment: [] };
  assert.equal((await call('/api/assessments', owner.token, 'POST', shortAssessment)).status, 201);
  response = await call('/api/workouts/generate', owner.token, 'POST', {});
  assert.equal(response.status, 422);
  assert.equal((await response.json()).error.code, 'NO_SAFE_EXERCISES');

  response = await call(`/api/injuries/${wrist.id}`, owner.token, 'DELETE');
  assert.equal(response.status, 200);
  response = await call('/api/injuries', owner.token);
  assert.ok(!(await response.json()).data.some(({ id }) => id === wrist.id));
  response = await call('/api/health');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).database, 'connected');
});
