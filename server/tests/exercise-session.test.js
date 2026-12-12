import test from 'node:test';
import assert from 'node:assert/strict';
import Progress from '../src/models/Progress.js';
import Exercise from '../src/models/Exercise.js';
import { AppError } from '../src/middleware/errorHandler.js';
import { createProgress } from '../src/services/progressService.js';
import { progressCreateSchema, progressUpdateSchema } from '../src/validators/requestSchemas.js';
import { buildFitnessContext, buildLocalActivityHistoryAnswer } from '../src/services/fitnessContextService.js';
import { buildProgressAnalytics } from '../src/services/progressAnalytics.js';

const finishedPayload = {
  activityType: 'gym', completed: true,
  exerciseSession: {
    sessionId: '8f14e45f-ea2f-4cf0-ae1a-7e9501d00c51', exerciseId: '507f1f77bcf86cd799439011',
    startedAt: '2026-10-11T10:00:00.000Z', finishedAt: '2026-10-11T10:00:42.000Z', durationSeconds: 42, completed: true,
  },
};

test('session create validation accepts actual timestamps and rejects invalid timing or updates', () => {
  assert.equal(progressCreateSchema.safeParse(finishedPayload).success, true);
  assert.equal(progressCreateSchema.safeParse({ ...finishedPayload, userId: '507f1f77bcf86cd799439099' }).success, false);
  assert.equal(progressCreateSchema.safeParse({ ...finishedPayload, exerciseSession: { ...finishedPayload.exerciseSession, durationSeconds: 0 } }).success, false);
  assert.equal(progressCreateSchema.safeParse({ ...finishedPayload, exerciseSession: { ...finishedPayload.exerciseSession, finishedAt: finishedPayload.exerciseSession.startedAt } }).success, false);
  assert.equal(progressUpdateSchema.safeParse({ exerciseSession: finishedPayload.exerciseSession }).success, false);
});

test('server assigns authenticated ownership, catalog name and timer-derived summary; retry is idempotent', async () => {
  const oldFindOne = Progress.findOne; const oldCreate = Progress.create; const oldFindExercise = Exercise.findById;
  let created = null; let createCalls = 0;
  try {
    Progress.findOne = () => ({ lean: async () => created });
    Exercise.findById = () => ({ select: () => ({ lean: async () => ({ _id: finishedPayload.exerciseSession.exerciseId, name: 'Squat' }) }) });
    Progress.create = async (data) => { createCalls += 1; created = { ...data, _id: 'progress-1', date: data.date, createdAt: data.date, updatedAt: data.date }; return created; };
    const first = await createProgress('user-from-auth', { ...finishedPayload, activityName: 'Untrusted exercise name' });
    const retry = await createProgress('user-from-auth', { ...finishedPayload, exerciseSession: { ...finishedPayload.exerciseSession, durationSeconds: 41, finishedAt: '2026-10-11T10:00:43.000Z' } });
    assert.equal(createCalls, 1);
    assert.equal(first.id, retry.id);
    assert.equal(retry.exerciseSession.durationSeconds, 42);
    assert.equal(created.userId, 'user-from-auth');
    assert.equal(created.activityName, 'Squat');
    assert.equal(created.durationMinutes, 0.7);
    assert.equal(created.exerciseSession.durationSeconds, 42);
    assert.equal('exerciseLogs' in created, false);
  } finally {
    Progress.findOne = oldFindOne; Progress.create = oldCreate; Exercise.findById = oldFindExercise;
  }
});

test('a referenced workout must belong to the authenticated user', async () => {
  const Workout = (await import('../src/models/Workout.js')).default;
  const oldFindOne = Workout.findOne;
  try {
    Workout.findOne = () => ({ select: () => ({ lean: async () => null }) });
    await assert.rejects(() => createProgress('user-a', { ...finishedPayload, workoutId: '507f1f77bcf86cd799439012' }), (error) => error instanceof AppError && error.code === 'WORKOUT_NOT_FOUND');
  } finally { Workout.findOne = oldFindOne; }
});

test('completed timer sessions are visible to local Coach answers as actual saved exercise history', () => {
  const context = buildFitnessContext({
    generatedAt: new Date('2026-10-11T12:00:00.000Z'),
    user: { goal: 'general-fitness' },
    progressRecords: [{
      date: new Date('2026-10-11T10:00:42.000Z'), activityType: 'gym', activityName: 'Squat', completed: true, durationMinutes: 0.7,
      exerciseSession: { exerciseId: { name: 'Squat', slug: 'squat', category: 'strength', difficulty: 'beginner', estimatedMinutes: 8 }, startedAt: new Date('2026-10-11T10:00:00Z'), finishedAt: new Date('2026-10-11T10:00:42Z'), durationSeconds: 42, completed: true },
    }],
  });
  const answer = buildLocalActivityHistoryAnswer(context, 'When did I last complete squats?');
  assert.match(answer, /Squat \(completed, 42 recorded timer seconds\)/);
  assert.match(answer, /42 recorded timer seconds/);
});

test('timer duration contributes to dashboard analytics from saved progress fields', () => {
  const { analytics } = buildProgressAnalytics({
    records: [{ date: '2026-10-11T10:00:42.000Z', completed: true, durationMinutes: 0.7, exerciseSession: { durationSeconds: 42 } }],
    fitnessGoal: null,
    now: new Date('2026-10-11T12:00:00.000Z'),
  });
  assert.equal(analytics.periods.last7Days.completedSessionCount, 1);
  assert.equal(analytics.periods.last7Days.durationMinutes, 0.7);
});
