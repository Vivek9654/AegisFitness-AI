import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePaceMinutesPerKm, formatPace, getProgressType, runningMetrics } from '../src/services/fitnessActivity.js';
import { aggregateYogaPose, analyzeYogaLandmarks } from '../src/services/yogaRules.js';

test('running pace and totals derive only from completed saved run rows', () => {
  assert.equal(calculatePaceMinutesPerKm(5, 25), 5);
  assert.equal(calculatePaceMinutesPerKm(0, 25), null);
  assert.equal(formatPace(5.5), '5:30 /km');
  assert.equal(formatPace(null), '—');
  assert.equal(getProgressType({ workoutId: 'a' }), 'gym');
  assert.deepEqual(runningMetrics([
    { activityType: 'running', completed: true, distanceKm: 3, durationMinutes: 18 },
    { activityType: 'running', completed: false, distanceKm: 100, durationMinutes: 300 },
    { activityType: 'gym', completed: true, distanceKm: 20, durationMinutes: 90 },
  ]), { sessions: 1, distanceKm: 3, durationMinutes: 18, paceMinutesPerKm: 6 });
});

const syntheticPose = () => {
  const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  Object.assign(pose, {
    11: { x: 0.35, y: 0.35, visibility: 0.95 }, 12: { x: 0.65, y: 0.35, visibility: 0.95 },
    13: { x: 0.35, y: 0.5, visibility: 0.95 }, 14: { x: 0.65, y: 0.5, visibility: 0.95 },
    15: { x: 0.35, y: 0.65, visibility: 0.95 }, 16: { x: 0.65, y: 0.65, visibility: 0.95 },
    23: { x: 0.4, y: 0.5, visibility: 0.95 }, 24: { x: 0.6, y: 0.5, visibility: 0.95 },
    25: { x: 0.4, y: 0.65, visibility: 0.95 }, 26: { x: 0.6, y: 0.65, visibility: 0.95 },
    27: { x: 0.4, y: 0.8, visibility: 0.95 }, 28: { x: 0.6, y: 0.8, visibility: 0.95 },
  });
  return pose;
};

test('yoga frames aggregate visible one-person landmarks and reject unclear captures', () => {
  const pose = syntheticPose(); pose[12] = { ...pose[12], x: 0.7 };
  const result = aggregateYogaPose([{ poses: [pose] }, { poses: [pose] }, { poses: [pose] }]);
  assert.equal(result.length, 33);
  assert.ok(Math.abs(result[12].x - 0.7) < 1e-9);
  assert.equal(aggregateYogaPose([{ poses: [] }, { poses: [pose, pose] }]), null);
  assert.equal(aggregateYogaPose([{ poses: [pose.slice(0, 10)] }]), null);
});

test('yoga guide returns transparent rule feedback and insufficient landmarks state', () => {
  const missing = analyzeYogaLandmarks(syntheticPose(), 'downward-facing-dog');
  assert.equal(missing.status, 'needs-adjustment');
  assert.ok(missing.feedback.some((line) => /hips were not visibly higher/i.test(line)));
  assert.match(missing.ruleSummary, /does not validate technique or safety/i);
  assert.equal(analyzeYogaLandmarks(syntheticPose(), 'cobra-pose').status, 'good-alignment');
  const insufficient = analyzeYogaLandmarks(syntheticPose().map((point) => ({ ...point, visibility: 0.1 })), 'tree-pose');
  assert.equal(insufficient.status, 'insufficient-landmarks');
  assert.equal(analyzeYogaLandmarks(syntheticPose(), 'unknown').status, 'insufficient-landmarks');
});
