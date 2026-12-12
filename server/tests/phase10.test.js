import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { analyzePoseFrames } from '../src/services/vision/visionAnalysisService.js';
import { evaluateForm } from '../src/services/vision/formRules.js';
import { calculateJointAngle, measureExercise } from '../src/services/vision/poseGeometry.js';
import { RepCounter } from '../src/services/vision/repCounter.js';
import { visionAnalyzeSchema } from '../src/validators/requestSchemas.js';

const point = (x, y) => ({ x, y, z: 0, visibility: 0.99, presence: 0.99 });

function frameFor(exercise, angle, { bodyLineDegrees = 180, poseCount = 1, visibility = 0.99 } = {}) {
  const landmarks = Array.from({ length: 33 }, () => ({ ...point(0.5, 0.5), visibility: 0, presence: 0 }));
  const set = (index, x, y) => { landmarks[index] = point(x, y); landmarks[index].visibility = visibility; };
  const setJoint = (proximal, vertex, distal, requestedAngle) => {
    const radians = requestedAngle * Math.PI / 180;
    set(vertex, 0.5, 0.5);
    set(proximal, 0.5, 0.2);
    set(distal, 0.5 + Math.sin(radians) * 0.3, 0.5 - Math.cos(radians) * 0.3);
  };
  if (exercise === 'squat') {
    setJoint(23, 25, 27, angle);
    set(11, 0.32, 0.18);
  } else if (exercise === 'push-up') {
    setJoint(11, 13, 15, angle);
    const radians = bodyLineDegrees * Math.PI / 180;
    set(23, 0.5, 0.5);
    set(11, 0.2, 0.5);
    set(27, 0.5 + Math.cos(radians) * 0.3, 0.5 + Math.sin(radians) * 0.3);
  } else {
    setJoint(11, 13, 15, angle);
  }
  return { imageWidth: 480, imageHeight: 480, poses: Array.from({ length: poseCount }, () => landmarks) };
}

test('vision input validation allows bounded pose frames and rejects malformed sequences', () => {
  const valid = { exercise: 'squat', frames: [{ ...frameFor('squat', 170), timestampMs: 1 }] };
  assert.equal(visionAnalyzeSchema.safeParse(valid).success, true);
  assert.equal(visionAnalyzeSchema.safeParse({ exercise: 'squat', frames: [] }).success, false);
  assert.equal(visionAnalyzeSchema.safeParse({ exercise: 'squat', frames: [{ poses: [], imageWidth: 1, imageHeight: 1 }] }).success, false);
  assert.equal(visionAnalyzeSchema.safeParse({ ...valid, frames: [valid.frames[0], { ...valid.frames[0], timestampMs: 1 }] }).success, false);
  assert.equal(visionAnalyzeSchema.safeParse({ ...valid, frames: [{ ...valid.frames[0], imageWidth: 99999 }] }).success, false);
  assert.equal(visionAnalyzeSchema.safeParse({ ...valid, unexpected: true }).success, false);
});

test('joint angle calculation and reliable landmark selection reject incomplete/low-visibility data', () => {
  assert.equal(calculateJointAngle(point(0, 0), point(0, 1), point(1, 1)), 90);
  assert.equal(calculateJointAngle(point(0, 0), point(0, 0), point(1, 1)), null);
  assert.equal(measureExercise('squat', []).status, 'unreliable-landmarks');
  assert.equal(measureExercise('squat', []).status, 'unreliable-landmarks');
  const oneSide = frameFor('squat', 160).poses[0];
  oneSide[25].visibility = 0.1;
  assert.equal(measureExercise('squat', oneSide).status, 'unreliable-landmarks');
});

test('squat state machine counts complete cycles once and ignores partial or duplicated poses', () => {
  const counter = new RepCounter('squat');
  for (const angle of [170, 140, 90, 120, 165, 165]) counter.update(angle);
  assert.deepEqual(counter.snapshot(), { repetitions: 1, state: 'standing' });
  for (const angle of [140, 155]) counter.update(angle);
  assert.equal(counter.snapshot().repetitions, 1);
  counter.loseTracking();
  counter.update(90); counter.update(165);
  assert.equal(counter.snapshot().repetitions, 1);
  for (const angle of [140, 90, 120, 165]) counter.update(angle);
  assert.equal(counter.snapshot().repetitions, 2);
});

test('push-up and curl state machines use their exercise-specific state transitions', () => {
  const pushUp = new RepCounter('push-up');
  for (const angle of [160, 130, 80, 112, 160]) pushUp.update(angle);
  assert.deepEqual(pushUp.snapshot(), { repetitions: 1, state: 'up' });
  const curl = new RepCounter('bicep-curl');
  for (const angle of [160, 120, 45, 90, 155]) curl.update(angle);
  assert.deepEqual(curl.snapshot(), { repetitions: 1, state: 'extended' });
});

test('frame analysis handles missing, ambiguous, partial, and valid pose sequences', () => {
  const noPerson = analyzePoseFrames('squat', [{ imageWidth: 480, imageHeight: 480, poses: [] }]);
  assert.equal(noPerson.poseDetection.status, 'person-not-detected');
  assert.equal(noPerson.form.status, 'check-unavailable');
  const ambiguous = analyzePoseFrames('squat', [frameFor('squat', 170, { poseCount: 2 })]);
  assert.equal(ambiguous.poseDetection.status, 'ambiguous-pose');
  const incomplete = analyzePoseFrames('squat', [{ imageWidth: 480, imageHeight: 480, poses: [[]] }]);
  assert.equal(incomplete.poseDetection.status, 'required-landmarks-unreliable');
  const frames = [170, 150, 140, 110, 90, 110, 135, 165, 170].map((angle) => frameFor('squat', angle));
  const result = analyzePoseFrames('squat', frames);
  assert.equal(result.analysisStatus, 'analyzed');
  assert.equal(result.repetitionCount, 1);
  assert.equal(result.form.status, 'project-checks-passed');
  assert.equal(result.form.measuredValues.minimumPrimaryAngleDegrees, 100);
  assert.ok(result.limitations.length > 0);
});

test('form rules report supported depth, body-line, and partial-cycle issues', () => {
  const squat = evaluateForm('squat', { minPrimary: 130 }, 'descending', 4);
  assert.ok(squat.issues.some(({ code }) => code === 'squat-depth-not-reached'));
  const pushUp = evaluateForm('push-up', { minPrimary: 130, minBodyLine: 120 }, 'ascending', 4);
  assert.ok(pushUp.issues.some(({ code }) => code === 'push-up-depth-not-reached'));
  assert.ok(pushUp.issues.some(({ code }) => code === 'body-line-deviation'));
  assert.ok(pushUp.issues.some(({ code }) => code === 'incomplete-push-up-cycle'));
});

test('vision endpoint rejects unauthenticated requests', async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/vision/analyze`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ exercise: 'squat', frames: [] }),
  });
  assert.equal(response.status, 401);
});
