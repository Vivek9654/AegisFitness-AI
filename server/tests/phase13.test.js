import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateActivitySummary, calculateCurrentStreak } from '../src/services/progressService.js';
import { deriveAchievements, getPeriodStart, pointsForActivity } from '../src/services/communityService.js';
import { leaderboardQuerySchema, profileUpdateSchema, progressCreateSchema, progressListQuerySchema } from '../src/validators/requestSchemas.js';
import { buildProgressPreview } from '../src/services/dashboardService.js';

test('Phase 13 activity validation requires positive running inputs and yoga pose selection', () => {
  assert.equal(progressCreateSchema.safeParse({ activityType: 'running', completed: true, distanceKm: 5, durationMinutes: 30, date: '2026-01-01T00:00:00.000Z' }).success, true);
  assert.equal(progressCreateSchema.safeParse({ activityType: 'running', completed: true, distanceKm: 0, durationMinutes: 30 }).success, false);
  assert.equal(progressCreateSchema.safeParse({ activityType: 'running', completed: true, distanceKm: 3 }).success, false);
  assert.equal(progressCreateSchema.safeParse({ activityType: 'yoga', completed: true }).success, false);
  assert.equal(progressCreateSchema.safeParse({ activityType: 'yoga', yogaPose: 'tree-pose', completed: true }).success, true);
  assert.equal(leaderboardQuerySchema.safeParse({ activity: 'yoga', period: 'monthly', limit: '20' }).success, true);
  assert.equal(leaderboardQuerySchema.safeParse({ activity: 'injury', period: 'yearly' }).success, false);
});

test('activity dashboard summary counts only completed stored activities and derives distance/pace', () => {
  const now = new Date('2026-10-07T12:00:00.000Z');
  const result = calculateActivitySummary([
    { activityType: 'running', completed: true, date: '2026-10-05T08:00:00.000Z', distanceKm: 5, durationMinutes: 30 },
    { activityType: 'gym', completed: true, date: '2026-10-06T08:00:00.000Z', durationMinutes: 45 },
    { activityType: 'yoga', completed: false, date: '2026-10-06T18:00:00.000Z', durationMinutes: 20 },
    { workoutId: 'legacy', completed: true, date: '2026-09-20T08:00:00.000Z', durationMinutes: 40 },
  ], now);
  assert.equal(result.weekly.sessions, 2);
  assert.equal(result.weekly.byType.running.distanceKm, 5);
  assert.equal(result.weekly.byType.running.paceMinutesPerKm, 6);
  assert.equal(result.weekly.byType.gym.sessions, 1);
  assert.equal(result.weekly.byType.yoga.sessions, 0);
  assert.equal(result.allTime.sessions, 3);
  assert.equal(result.allTime.byType.gym.sessions, 2);
});

test('leaderboard points and achievements derive from stored completed sessions', () => {
  assert.equal(pointsForActivity({ activityType: 'gym', completed: true }), 10);
  assert.equal(pointsForActivity({ activityType: 'running', completed: true, distanceKm: 3.9 }), 8);
  assert.equal(pointsForActivity({ activityType: 'yoga', completed: false }), 0);
  assert.equal(new Date(getPeriodStart('weekly', new Date('2026-10-07T00:00:00Z'))).toISOString(), '2026-10-05T00:00:00.000Z');
  const dates = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07'];
  const records = dates.map((day, index) => ({ activityType: index === 0 ? 'running' : index === 1 ? 'yoga' : 'gym', completed: true, date: `${day}T08:00:00.000Z`, distanceKm: index === 0 ? 10 : undefined }));
  const badges = deriveAchievements(records);
  assert.equal(badges.find(({ key }) => key === 'first-run').unlocked, true);
  assert.equal(badges.find(({ key }) => key === 'ten-km').unlocked, true);
  assert.equal(badges.find(({ key }) => key === 'first-yoga').unlocked, true);
  assert.equal(badges.find(({ key }) => key === 'five-workouts').unlocked, true);
  assert.equal(badges.find(({ key }) => key === 'seven-day-streak').unlocked, true);
  assert.equal(deriveAchievements([]).every(({ unlocked }) => !unlocked), true);
});

test('current streak counts consecutive recent completed activity dates only', () => {
  const now = new Date('2026-10-07T12:00:00.000Z');
  const records = [
    { completed: true, date: '2026-10-05T08:00:00.000Z' },
    { completed: true, date: '2026-10-06T08:00:00.000Z' },
    { completed: false, date: '2026-10-07T08:00:00.000Z' },
  ];
  assert.equal(calculateCurrentStreak(records, now), 2);
  assert.equal(calculateCurrentStreak([{ completed: true, date: '2026-10-03T08:00:00.000Z' }], now), 0);
  assert.equal(calculateCurrentStreak([], now), 0);
});

test('baseline and body-fat inputs enforce supported bounds and baseline measurements', () => {
  assert.equal(profileUpdateSchema.safeParse({ beforeAegisFit: { date: '2026-10-01T12:00:00.000Z', weightKg: 72.5, notes: 'Starting point' } }).success, true);
  assert.equal(profileUpdateSchema.safeParse({ beforeAegisFit: { date: '2026-10-01T12:00:00.000Z', notes: 'No measurement' } }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ beforeAegisFit: { date: '2026-12-01T12:00:00.000Z', weightKg: 72.5 } }).success, false);
  assert.equal(progressCreateSchema.safeParse({ completed: true, bodyFatPercent: 22.4 }).success, true);
  assert.equal(progressCreateSchema.safeParse({ completed: true, bodyFatPercent: 90 }).success, false);
  assert.equal(progressListQuerySchema.safeParse({ limit: '1000' }).success, true);
});

test('30-day preview stays unavailable without sufficient stored records', () => {
  const now = new Date('2026-10-07T12:00:00.000Z');
  const unavailable = buildProgressPreview({ records: [], fitnessGoal: 'weight-management', latestDietPlan: null, now });
  assert.equal(unavailable.available, false);
  assert.match(unavailable.reason, /Record more activity/);
});

test('30-day preview uses recent measured intervals and actual activity only', () => {
  const now = new Date('2026-10-07T12:00:00.000Z');
  const records = [
    { date: '2026-09-08T12:00:00.000Z', weightKg: 80, completed: true, activityType: 'gym' },
    { date: '2026-09-18T12:00:00.000Z', weightKg: 79, completed: true, activityType: 'running' },
    { date: '2026-10-01T12:00:00.000Z', weightKg: 78.5, completed: true, activityType: 'yoga' },
    { date: '2026-10-02T12:00:00.000Z', completed: true },
    { date: '2026-10-03T12:00:00.000Z', completed: true },
    { date: '2026-10-04T12:00:00.000Z', completed: true },
    { date: '2026-10-05T12:00:00.000Z', completed: true },
  ];
  const preview = buildProgressPreview({ records, fitnessGoal: 'weight-management', latestDietPlan: { createdAt: '2026-10-01T12:00:00.000Z' }, now });
  assert.equal(preview.available, true);
  assert.equal(preview.current, 78.5);
  assert.ok(preview.projectedRange.low < preview.projectedRange.high);
  assert.equal(preview.label, 'Projected estimate — not an actual result.');
  assert.match(preview.method, /observed 30-day-equivalent changes/);
});
