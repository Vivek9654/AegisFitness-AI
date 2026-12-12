import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProgressAnalytics, summarizeExercisePerformance } from '../src/services/progressAnalytics.js';

const now = new Date('2026-10-09T12:00:00.000Z');

test('empty history returns explicit briefing, empty trends, and unavailable goal comparison', () => {
  const { briefing, analytics } = buildProgressAnalytics({ records: [], fitnessGoal: 'muscle-gain', assessment: null, now });
  assert.equal(briefing.status, 'insufficient-recorded-data');
  assert.deepEqual(briefing.recordedFacts, []);
  assert.deepEqual(briefing.estimates, []);
  assert.ok(briefing.recommendations.some((item) => item.includes('completed sessions')));
  assert.equal(analytics.periods.last7Days.completedSessionCount, 0);
  assert.equal(analytics.goalProgress.available, false);
  assert.deepEqual(analytics.measurementTrends.allLoadedRecords, {});
});

test('period windows use inclusive UTC date boundaries and ignore future or invalid dates', () => {
  const records = [
    { date: '2026-10-03T00:00:00.000Z', completed: true, durationMinutes: 20 },
    { date: '2026-10-02T23:59:59.999Z', completed: true, durationMinutes: 90 },
    { date: '2026-10-09T10:00:00.000Z', completed: false },
    { date: '2026-10-10T00:00:00.000Z', completed: true, durationMinutes: 99 },
    { date: 'not-a-date', completed: true, durationMinutes: 50 },
  ];
  const { analytics } = buildProgressAnalytics({ records, fitnessGoal: null, now });
  const week = analytics.periods.last7Days;
  assert.equal(week.start, '2026-10-03T00:00:00.000Z');
  assert.equal(week.end, now.toISOString());
  assert.equal(week.progressRecordCount, 2);
  assert.equal(week.completedSessionCount, 1);
  assert.equal(week.incompleteSessionCount, 1);
  assert.equal(week.durationMinutes, 20);
  assert.equal(analytics.dataQuality.ignoredInvalidOrFutureDateRecordCount, 2);
  assert.equal(analytics.periods.last30Days.start, '2026-09-10T00:00:00.000Z');
});

test('exercise performance aggregates only completed comparable recorded logs', () => {
  const records = [1, 2, 3].map((day) => ({
    date: `2026-10-0${day}T10:00:00.000Z`,
    completed: true,
    exerciseLogs: [{
      exerciseId: { _id: 'exercise-1', name: 'Band Row', slug: 'band-row' },
      completed: true,
      sets: [
        { setNumber: 1, repetitions: 8 + day, loadValue: 5, loadUnit: 'kg', durationSeconds: 20, completed: true },
        { setNumber: 2, repetitions: 8 + day, loadValue: 5, loadUnit: 'kg', durationSeconds: 20, completed: true },
      ],
    }],
  }));
  records.push({ date: '2026-10-04T10:00:00.000Z', completed: true, exerciseLogs: [{ exerciseId: 'exercise-1', completed: true, sets: [{ setNumber: 1, repetitions: 999, completed: false }] }] });
  const [summary] = summarizeExercisePerformance(records, { start: new Date('2026-10-01T00:00:00.000Z'), end: now });
  assert.equal(summary.exerciseName, 'Band Row');
  assert.equal(summary.recordedSessionCount, 3);
  assert.equal(summary.repetitionTrend.latest.value, 22);
  assert.equal(summary.repetitionTrend.change, 2);
  assert.equal(summary.durationTrend.latest.value, 40);
  assert.equal(summary.averageLoadTrend.latest.value, 5);
  assert.equal(summary.repetitionTrend.sufficientForTrend, true);
});

test('exercise trends stay unavailable when there are too few comparable records or units differ', () => {
  const records = [
    { date: '2026-10-01T10:00:00.000Z', completed: true, exerciseLogs: [{ exerciseId: 'e', completed: true, sets: [{ setNumber: 1, repetitions: 10, loadValue: 10, loadUnit: 'kg', completed: true }] }] },
    { date: '2026-10-02T10:00:00.000Z', completed: true, exerciseLogs: [{ exerciseId: 'e', completed: true, sets: [{ setNumber: 1, repetitions: 10, loadValue: 20, loadUnit: 'lb', completed: true }] }] },
  ];
  const [summary] = summarizeExercisePerformance(records, { start: new Date('2026-09-01T00:00:00.000Z'), end: now });
  assert.equal(summary.repetitionTrend.sufficientForTrend, true);
  assert.equal(summary.averageLoadTrend.sampleCount, 1);
  assert.equal(summary.averageLoadTrend.sufficientForTrend, false);
});

test('goal progress reports recorded activity frequency, not overall fitness attainment', () => {
  const records = [
    { date: '2026-10-05T08:00:00.000Z', completed: true },
    { date: '2026-10-05T19:00:00.000Z', completed: true },
    { date: '2026-10-07T08:00:00.000Z', completed: true },
    { date: '2026-10-08T08:00:00.000Z', completed: false },
  ];
  const { analytics } = buildProgressAnalytics({ records, fitnessGoal: 'muscle-gain', assessment: { daysPerWeek: 4 }, now });
  assert.equal(analytics.goalProgress.completedActivityDays, 2);
  assert.equal(analytics.goalProgress.assessedTrainingDays, 4);
  assert.equal(analytics.goalProgress.percentOfWeeklyFrequency, 50);
  assert.equal(analytics.goalProgress.status, 'weekly-frequency-in-progress');
  assert.match(analytics.goalProgress.explanation, /does not measure overall fitness-goal attainment/);
});

test('structured report facts separate actual records from recommendations and explain limitations', () => {
  const { briefing, analytics } = buildProgressAnalytics({ records: [{ date: '2026-10-08T10:00:00.000Z', completed: true, durationMinutes: 32, weightKg: 75 }], fitnessGoal: 'weight-management', assessment: { daysPerWeek: 3 }, now });
  assert.equal(briefing.status, 'based-on-recorded-data');
  assert.ok(briefing.recordedFacts.every(({ type }) => type === 'recorded-fact'));
  assert.deepEqual(briefing.estimates, []);
  assert.ok(Array.isArray(briefing.recommendations));
  assert.equal(analytics.periods.last7Days.durationMinutes, 32);
  assert.equal(analytics.measurementTrends.last30Days.weightKg.sufficientForChange, false);
  assert.ok(analytics.limitations.some((item) => item.includes('causation')));
  assert.equal(analytics.schemaVersion, 1);
});
