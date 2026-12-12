import Progress from '../models/Progress.js';
import Workout from '../models/Workout.js';
import Exercise from '../models/Exercise.js';
import { AppError } from '../middleware/errorHandler.js';

const idOf = (value) => String(value?._id ?? value?.id ?? value);

export function serializeProgress(entry) {
  const measurements = entry.measurements instanceof Map
    ? Object.fromEntries(entry.measurements)
    : (entry.measurements ?? {});
  return {
    id: idOf(entry),
    workoutId: entry.workoutId ? idOf(entry.workoutId) : null,
    exerciseSession: entry.exerciseSession ? {
      sessionId: entry.exerciseSession.sessionId,
      exerciseId: idOf(entry.exerciseSession.exerciseId),
      startedAt: entry.exerciseSession.startedAt,
      finishedAt: entry.exerciseSession.finishedAt,
      durationSeconds: entry.exerciseSession.durationSeconds,
      completed: entry.exerciseSession.completed,
    } : null,
    exerciseLogs: (entry.exerciseLogs ?? []).map((log) => ({
      exerciseId: idOf(log.exerciseId),
      completed: log.completed,
      recordedAt: log.recordedAt ?? null,
      sets: (log.sets ?? []).map((set) => ({
        setNumber: set.setNumber,
        repetitions: set.repetitions ?? null,
        loadValue: set.loadValue ?? null,
        loadUnit: set.loadUnit ?? null,
        durationSeconds: set.durationSeconds ?? null,
        completed: set.completed,
        recordedAt: set.recordedAt ?? null,
      })),
    })),
    activityType: entry.activityType ?? (entry.workoutId ? 'gym' : 'other'),
    activityName: entry.activityName ?? null,
    completed: entry.completed,
    repetitions: entry.repetitions ?? null,
    durationMinutes: entry.durationMinutes ?? null,
    distanceKm: entry.distanceKm ?? null,
    paceMinutesPerKm: entry.activityType === 'running' && entry.distanceKm > 0 && entry.durationMinutes > 0
      ? Number((entry.durationMinutes / entry.distanceKm).toFixed(2))
      : null,
    notes: entry.notes ?? null,
    yogaPose: entry.yogaPose ?? null,
    postureStatus: entry.postureStatus ?? null,
    postureFeedback: entry.postureFeedback ?? [],
    weightKg: entry.weightKg ?? null,
    bodyFatPercent: entry.bodyFatPercent ?? null,
    measurements,
    analysisResult: entry.analysisResult ?? null,
    date: entry.date,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

async function ensureOwnedWorkout(userId, workoutId) {
  if (!workoutId) return null;
  const workout = await Workout.findOne({ _id: workoutId, userId }).select('days.mainWorkout').lean();
  if (!workout) throw new AppError('Workout was not found.', 404, 'WORKOUT_NOT_FOUND');
  return workout;
}

export async function createProgress(userId, input) {
  const workout = await ensureOwnedWorkout(userId, input.workoutId);
  assertWorkoutExerciseOwnership(workout, input.exerciseLogs);
  let data = { ...input };
  if (input.exerciseSession) {
    const { exerciseId, sessionId, finishedAt, durationSeconds } = input.exerciseSession;
    const existing = await Progress.findOne({ userId, 'exerciseSession.sessionId': sessionId }).lean();
    if (existing) {
      if (String(existing.exerciseSession?.exerciseId) === String(exerciseId)) return serializeProgress(existing);
      throw new AppError('This session identifier was already used for a different record.', 409, 'SESSION_ID_CONFLICT');
    }
    const exercise = await Exercise.findById(exerciseId).select('name').lean();
    if (!exercise) throw new AppError('Exercise was not found.', 404, 'EXERCISE_NOT_FOUND');
    if (input.workoutId) assertWorkoutExerciseOwnership(workout, [{ exerciseId }]);
    data = {
      ...input,
      activityType: input.activityType ?? 'gym',
      activityName: exercise.name,
      date: finishedAt,
      durationMinutes: Number((durationSeconds / 60).toFixed(4)),
      exerciseSession: { ...input.exerciseSession, exerciseId },
    };
  }
  let entry;
  try {
    entry = await Progress.create({ ...data, userId });
  } catch (error) {
    if (error?.code === 11000 && input.exerciseSession?.sessionId) {
      const existing = await Progress.findOne({ userId, 'exerciseSession.sessionId': input.exerciseSession.sessionId }).lean();
      if (existing && String(existing.exerciseSession?.exerciseId) === String(input.exerciseSession.exerciseId)) return serializeProgress(existing);
    }
    throw error;
  }
  return serializeProgress(entry);
}

export async function listProgress(userId, { limit = 50, before, after } = {}) {
  const filter = { userId };
  if (before || after) filter.date = { ...(before ? { $lte: before } : {}), ...(after ? { $gte: after } : {}) };
  const entries = await Progress.find(filter).sort({ date: -1, _id: -1 }).limit(limit).lean();
  return entries.map(serializeProgress);
}

export async function getProgress(userId, progressId) {
  const entry = await Progress.findOne({ _id: progressId, userId }).lean();
  if (!entry) throw new AppError('Progress record was not found.', 404, 'PROGRESS_NOT_FOUND');
  return serializeProgress(entry);
}

export async function updateProgress(userId, progressId, input) {
  const existingRecord = await Progress.findOne({ _id: progressId, userId }).select('workoutId exerciseSession').lean();
  if (!existingRecord) throw new AppError('Progress record was not found.', 404, 'PROGRESS_NOT_FOUND');
  if (existingRecord.exerciseSession) throw new AppError('Completed timer sessions are immutable. Delete the record if it must be removed.', 409, 'EXERCISE_SESSION_IMMUTABLE');
  const existing = input.exerciseLogs ? existingRecord : null;
  if (input.exerciseLogs && !existing) throw new AppError('Progress record was not found.', 404, 'PROGRESS_NOT_FOUND');
  const workout = await ensureOwnedWorkout(userId, input.workoutId ?? existing?.workoutId);
  assertWorkoutExerciseOwnership(workout, input.exerciseLogs);
  const entry = await Progress.findOneAndUpdate(
    { _id: progressId, userId },
    { $set: input },
    { new: true, runValidators: true },
  ).lean();
  if (!entry) throw new AppError('Progress record was not found.', 404, 'PROGRESS_NOT_FOUND');
  return serializeProgress(entry);
}

export function assertWorkoutExerciseOwnership(workout, exerciseLogs) {
  if (!exerciseLogs?.length) return;
  const workoutExerciseIds = new Set((workout?.days ?? []).flatMap((day) => (day.mainWorkout ?? []).map((id) => String(id?._id ?? id))));
  for (const log of exerciseLogs) {
    if (!workoutExerciseIds.has(String(log.exerciseId))) {
      throw new AppError('Exercise records must refer to an exercise included in the owned workout.', 422, 'EXERCISE_NOT_IN_WORKOUT');
    }
  }
}

export async function deleteProgress(userId, progressId) {
  const entry = await Progress.findOneAndDelete({ _id: progressId, userId }).lean();
  if (!entry) throw new AppError('Progress record was not found.', 404, 'PROGRESS_NOT_FOUND');
  return { id: idOf(entry), deleted: true };
}

function valuesFor(entry) {
  const values = {};
  if (typeof entry.weightKg === 'number') values.weightKg = entry.weightKg;
  if (typeof entry.bodyFatPercent === 'number') values.bodyFatPercent = entry.bodyFatPercent;
  const measurements = entry.measurements instanceof Map ? Object.fromEntries(entry.measurements) : entry.measurements;
  if (measurements && typeof measurements === 'object') {
    for (const [key, value] of Object.entries(measurements)) if (typeof value === 'number' && Number.isFinite(value)) values[key] = value;
  }
  return values;
}

/** Summarizes recorded measurement values; changes are latest minus previous, never inferred. */
export function calculateProgressTrends(records) {
  const chronological = [...records].sort((a, b) => new Date(a.date) - new Date(b.date) || idOf(a).localeCompare(idOf(b)));
  const metricNames = new Set(chronological.flatMap((entry) => Object.keys(valuesFor(entry))));
  const trends = {};
  for (const metric of metricNames) {
    const points = chronological.flatMap((entry) => {
      const value = valuesFor(entry)[metric];
      return value === undefined ? [] : [{ date: entry.date, value }];
    });
    const latest = points.at(-1) ?? null;
    const previous = points.at(-2) ?? null;
    const change = latest && previous ? Number((latest.value - previous.value).toFixed(4)) : null;
    trends[metric] = {
      latest,
      previous,
      change,
      percentChange: previous && previous.value !== 0 ? Number((((latest.value - previous.value) / Math.abs(previous.value)) * 100).toFixed(2)) : null,
      points,
    };
  }
  const latestRecord = chronological.at(-1) ?? null;
  return {
    recordCount: records.length,
    latestRecordDate: latestRecord?.date ?? null,
    metrics: trends,
  };
}

const ACTIVITY_TYPES = ['gym', 'running', 'yoga', 'other'];
const activityTypeOf = (entry) => entry.activityType ?? (entry.workoutId ? 'gym' : 'other');
const sum = (entries, field) => entries.reduce((total, entry) => total + (Number.isFinite(entry[field]) ? entry[field] : 0), 0);

/** Summaries use only completed, stored progress records; no estimate is filled in. */
export function calculateActivitySummary(records, now = new Date()) {
  const completed = records.filter((entry) => entry.completed);
  const weeklyStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const daysSinceMonday = (weeklyStart.getUTCDay() + 6) % 7;
  weeklyStart.setUTCDate(weeklyStart.getUTCDate() - daysSinceMonday);
  const weekly = completed.filter((entry) => new Date(entry.date) >= weeklyStart);
  const summarize = (entries) => {
    const byType = Object.fromEntries(ACTIVITY_TYPES.map((type) => {
      const matching = entries.filter((entry) => activityTypeOf(entry) === type);
      const distanceKm = Number(sum(matching, 'distanceKm').toFixed(2));
      const durationMinutes = sum(matching, 'durationMinutes');
      return [type, {
        sessions: matching.length,
        durationMinutes,
        distanceKm,
        paceMinutesPerKm: distanceKm > 0 ? Number((durationMinutes / distanceKm).toFixed(2)) : null,
        goodAlignmentSessions: matching.filter((entry) => entry.postureStatus === 'good-alignment').length,
      }];
    }));
    return {
      sessions: entries.length,
      durationMinutes: sum(entries, 'durationMinutes'),
      byType,
    };
  };
  return { allTime: summarize(completed), weekly: summarize(weekly) };
}

/** Counts the consecutive UTC activity dates through today or the previous day. */
export function calculateCurrentStreak(records, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const todayKey = today.toISOString().slice(0, 10);
  const dates = new Set(records.filter((entry) => entry.completed).map((entry) => new Date(entry.date).toISOString().slice(0, 10)).filter((day) => day <= todayKey));
  if (!dates.has(todayKey)) today.setUTCDate(today.getUTCDate() - 1);
  if (!dates.has(today.toISOString().slice(0, 10))) return 0;
  let streak = 0;
  while (dates.has(today.toISOString().slice(0, 10))) {
    streak += 1;
    today.setUTCDate(today.getUTCDate() - 1);
  }
  return streak;
}
