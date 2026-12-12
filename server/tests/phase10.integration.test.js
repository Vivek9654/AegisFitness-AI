import test from 'node:test';
import assert from 'node:assert/strict';
import { connectTestDatabase, disconnectTestDatabase } from './helpers/testDatabase.js';
import User from '../src/models/User.js';
import Injury from '../src/models/Injury.js';
import app from '../src/app.js';

const point = (x, y) => ({ x, y, z: 0, visibility: 0.99, presence: 0.99 });
function squatFrame(degrees, index = 0) {
  const landmarks = Array.from({ length: 33 }, () => ({ ...point(0.5, 0.5), visibility: 0, presence: 0 }));
  const set = (index, x, y) => { landmarks[index] = point(x, y); };
  const radians = degrees * Math.PI / 180;
  set(23, 0.5, 0.2); set(25, 0.5, 0.5); set(27, 0.5 + Math.sin(radians) * 0.3, 0.5 - Math.cos(radians) * 0.3); set(11, 0.32, 0.18);
  return { timestampMs: Date.now() + index, imageWidth: 480, imageHeight: 480, poses: [landmarks] };
}

test('Atlas vision analysis endpoint processes supported frames and blocks conflicting project restrictions', { skip: process.env.RUN_PHASE10_DB_INTEGRATION !== '1' && 'Use the guarded Phase 10 test runner.' }, async (context) => {
  await connectTestDatabase({ expectedDatabaseName: 'aegisfit_phase10_test' });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const userIds = [];
  const call = (path, token, method = 'GET', body) => fetch(`${base}${path}`, {
    method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  context.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    for (const userId of userIds) { await Injury.deleteMany({ userId }); await User.deleteOne({ _id: userId }); }
    await disconnectTestDatabase();
  });
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const register = async (kind) => {
    const response = await call('/api/auth/register', undefined, 'POST', { name: `Phase Ten ${kind}`, email: `phase10-${kind}-${suffix}@example.test`, password: 'phase-ten-integration-password', isAdult: true });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  };
  const owner = await register('owner'); userIds.push(owner.user.id);
  const other = await register('other'); userIds.push(other.user.id);
  const frames = [170, 150, 140, 110, 90, 110, 135, 165, 170].map((angle, index) => squatFrame(angle, index));
  let response = await call('/api/vision/analyze', owner.token, 'POST', { exercise: 'squat', frames });
  assert.equal(response.status, 200);
  const analysis = (await response.json()).data;
  assert.equal(analysis.analysisStatus, 'analyzed');
  assert.equal(analysis.poseDetection.validFrameCount, 9);
  assert.equal(analysis.repetitionCount, 1);
  assert.equal(analysis.form.status, 'project-checks-passed');
  assert.equal(analysis.exercise.key, 'squat');
  assert.ok(Array.isArray(analysis.safetyWarnings));

  response = await call('/api/vision/analyze', owner.token, 'POST', { exercise: 'deadlift', frames });
  assert.equal(response.status, 422);
  response = await call('/api/vision/analyze', owner.token, 'POST', { exercise: 'squat', frames: [{ ...frames[0], poses: [] }] });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.poseDetection.status, 'person-not-detected');
  response = await call('/api/vision/analyze', owner.token, 'POST', { exercise: 'squat', frames: [{ ...frames[0], imageBase64: 'untrusted-image-path' }] });
  assert.equal(response.status, 400);

  response = await call('/api/injuries', owner.token, 'POST', { bodyPart: 'knee', ruleKey: 'user-selected-knee-flexion-restriction', status: 'current' });
  assert.equal(response.status, 201);
  response = await call('/api/vision/analyze', owner.token, 'POST', { exercise: 'squat', frames });
  assert.equal(response.status, 200);
  const blocked = (await response.json()).data;
  assert.equal(blocked.analysisStatus, 'blocked-by-project-restriction');
  assert.equal(blocked.currentMovementState, 'blocked');
  assert.match(blocked.safetyWarnings[0].reason, /knee/i);
  response = await call('/api/vision/analyze', owner.token, 'POST', { exercise: 'bicep-curl', frames });
  assert.equal(response.status, 200);
  const unmapped = (await response.json()).data;
  assert.equal(unmapped.analysisStatus, 'blocked-restriction-mapping-unavailable');
  assert.match(unmapped.safetyWarnings[0].message, /mapping is configured/i);

  response = await call('/api/vision/analyze', other.token, 'POST', { exercise: 'squat', frames: [{ ...frames[0], poses: [] }] });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.poseDetection.status, 'person-not-detected');
  response = await call('/api/health');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).database, 'connected');
});
