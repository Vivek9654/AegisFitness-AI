import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExerciseSessionProgressPayload, cancelSession, elapsedSeconds, finishSession, formatElapsed, pauseSession, resumeSession, startSession } from '../src/services/exerciseSession.js';

test('starting creates one active exercise-specific timer', () => {
  const session = startSession({ _id: 'exercise-1', name: 'Squat', instructions: 'Stand tall.' }, 'workout-1', new Date('2026-10-11T10:00:00Z'), 'session-1');
  assert.equal(session.status, 'active');
  assert.equal(session.exerciseId, 'exercise-1');
  assert.equal(session.workoutId, 'workout-1');
  assert.equal(elapsedSeconds(session, Date.parse(session.startedAt) + 5000), 5);
});

test('elapsed time is timestamp-derived and formats past one hour', () => {
  const session = { accumulatedMs: 1250, resumedAt: '2026-10-11T10:00:00.000Z', status: 'active' };
  assert.equal(elapsedSeconds(session, Date.parse(session.resumedAt) + 3723000), 3724);
  assert.equal(formatElapsed(3724), '01:02:04');
  assert.equal(formatElapsed(75), '01:15');
});

test('pause and resume preserve accumulated elapsed duration', () => {
  const initial = { accumulatedMs: 3000, resumedAt: '2026-10-11T10:00:00.000Z', status: 'active' };
  const paused = pauseSession(initial, new Date('2026-10-11T10:00:07.500Z'));
  assert.equal(elapsedSeconds(paused, Date.parse('2026-10-11T10:30:00.000Z')), 10);
  const resumed = resumeSession(paused, new Date('2026-10-11T10:30:00.000Z'));
  assert.equal(elapsedSeconds(resumed, Date.parse('2026-10-11T10:30:02.800Z')), 13);
});

test('finish creates stable progress payload with only recorded session values', () => {
  const session = { sessionId: '8f14e45f-ea2f-4cf0-ae1a-7e9501d00c51', exerciseId: '507f1f77bcf86cd799439011', startedAt: '2026-10-11T10:00:00.000Z', resumedAt: '2026-10-11T10:00:00.000Z', accumulatedMs: 0, status: 'active', workoutId: null };
  const finished = finishSession(session, new Date('2026-10-11T10:00:42.900Z'));
  const payload = buildExerciseSessionProgressPayload(finished);
  assert.equal(finished.durationSeconds, 42);
  assert.equal(payload.exerciseSession.exerciseId, session.exerciseId);
  assert.equal(payload.exerciseSession.durationSeconds, 42);
  assert.equal('repetitions' in payload, false);
  assert.equal('exerciseLogs' in payload, false);
});

test('cancelling freezes elapsed time and does not imply a saved completion', () => {
  const session = { sessionId: 'session-2', startedAt: '2026-10-11T10:00:00.000Z', resumedAt: '2026-10-11T10:00:00.000Z', accumulatedMs: 0, status: 'active' };
  const cancelled = cancelSession(session, new Date('2026-10-11T10:00:05.900Z'));
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(elapsedSeconds(cancelled), 5);
  assert.equal('finishedAt' in cancelled, false);
});
