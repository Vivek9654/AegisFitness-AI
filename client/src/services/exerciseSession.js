export function elapsedSeconds(session, now = Date.now()) {
  if (!session) return 0;
  const runningMs = session.status === 'active' && session.resumedAt ? Math.max(0, now - Date.parse(session.resumedAt)) : 0;
  return Math.floor((session.accumulatedMs + runningMs) / 1000);
}

export function startSession(exercise, workoutId = null, now = new Date(), sessionId = crypto.randomUUID()) {
  const startedAt = now.toISOString();
  return { sessionId, exerciseId: exercise._id ?? exercise.id, exerciseName: exercise.name, instructions: exercise.instructions ?? '', workoutId, startedAt, accumulatedMs: 0, resumedAt: startedAt, status: 'active' };
}

export function formatElapsed(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainder = safe % 60;
  return hours ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}` : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export function pauseSession(session, now = new Date()) {
  return { ...session, accumulatedMs: session.accumulatedMs + Math.max(0, now.getTime() - Date.parse(session.resumedAt)), resumedAt: null, status: 'paused' };
}

export function resumeSession(session, now = new Date()) {
  return { ...session, resumedAt: now.toISOString(), status: 'active' };
}

export function finishSession(session, now = new Date()) {
  const elapsed = elapsedSeconds(session, now.getTime());
  return { ...session, accumulatedMs: elapsed * 1000, resumedAt: null, finishedAt: now.toISOString(), durationSeconds: elapsed, status: 'saving' };
}

export function cancelSession(session, now = new Date()) {
  return { ...session, accumulatedMs: elapsedSeconds(session, now.getTime()) * 1000, resumedAt: null, cancelledAt: now.toISOString(), status: 'cancelled' };
}

export function buildExerciseSessionProgressPayload(session) {
  return {
    ...(session.workoutId ? { workoutId: session.workoutId } : {}),
    activityType: 'gym',
    completed: true,
    exerciseSession: {
      sessionId: session.sessionId,
      exerciseId: session.exerciseId,
      startedAt: session.startedAt,
      finishedAt: session.finishedAt,
      durationSeconds: session.durationSeconds,
      completed: true,
    },
  };
}
