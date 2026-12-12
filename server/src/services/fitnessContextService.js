import Activity from '../models/Activity.js';
import DietPlan from '../models/DietPlan.js';
import Injury from '../models/Injury.js';
import Progress from '../models/Progress.js';
import User from '../models/User.js';
import Workout from '../models/Workout.js';
import { getDashboard } from './dashboardService.js';

const MAX_ASSESSMENTS = 12;
const MAX_WORKOUTS = 12;
const MAX_DIET_PLANS = 12;
const MAX_PROGRESS_RECORDS = 180;
const HISTORY_DAYS = 180;
const dateIso = (value) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toISOString() : null;
const finiteOrNull = (value) => Number.isFinite(value) ? value : null;
const cleanText = (value, max = 240) => typeof value === 'string' ? value.trim().slice(0, max) : null;
const objectFromMap = (value) => value instanceof Map ? Object.fromEntries(value) : (value && typeof value === 'object' ? value : {});

function mapAssessment(item) {
  return {
    date: dateIso(item.createdAt), goal: item.fitnessGoal ?? null,
    activity: item.activityName ?? null, category: item.activityCategory ?? null,
    skillLevel: item.skillLevel ?? null, daysPerWeek: finiteOrNull(item.daysPerWeek),
    sessionHours: finiteOrNull(item.hoursPerSession), experienceYears: finiteOrNull(item.experienceYears),
    equipment: (item.availableEquipment ?? []).map((value) => cleanText(value, 80)).filter(Boolean),
    preferredLocation: item.preferredTrainingLocation ?? null,
  };
}

function mapExercise(exercise) {
  if (!exercise) return null;
  return {
    name: cleanText(exercise.name, 120), slug: cleanText(exercise.slug, 120), category: exercise.category ?? null,
    muscleGroup: cleanText(exercise.muscleGroup, 80), difficulty: exercise.difficulty ?? null,
    equipment: (exercise.equipment ?? []).map((value) => cleanText(value, 80)).filter(Boolean),
    estimatedMinutes: finiteOrNull(exercise.estimatedMinutes),
  };
}

function mapWorkout(item) {
  return {
    date: dateIso(item.createdAt), goal: item.goal ?? null, skillLevel: item.skillLevel ?? null,
    days: (item.days ?? []).map((day) => ({
      name: cleanText(day.day, 30), estimatedMinutes: finiteOrNull(day.estimatedDurationMinutes),
      exercises: (day.mainWorkout ?? []).map(mapExercise).filter(Boolean),
    })),
  };
}

function mapNutrition(item) {
  return {
    date: dateIso(item.createdAt), goal: item.goal ?? null, dietPreference: item.dietType ?? null,
    meals: (item.meals ?? []).map((meal) => ({
      type: meal.mealType,
      foods: (meal.items ?? []).map((food) => ({
        name: cleanText(food.foodNameSnapshot, 120), servingGrams: finiteOrNull(food.servingGrams),
        nutrition: {
          caloriesKcal: finiteOrNull(food.nutrition?.caloriesKcal),
          proteinGrams: finiteOrNull(food.nutrition?.proteinGrams),
          carbohydrateGrams: finiteOrNull(food.nutrition?.carbohydrateGrams),
          fatGrams: finiteOrNull(food.nutrition?.fatGrams),
        },
        dataSource: cleanText(food.source, 300),
        dataStatus: food.source && ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams'].every((key) => Number.isFinite(food.nutrition?.[key])) ? 'complete-values-with-source' : 'incomplete-or-unverified',
      })),
    })),
  };
}

function mapProgress(item) {
  const measurements = objectFromMap(item.measurements);
  return {
    date: dateIso(item.date), activityType: item.activityType ?? null,
    activityName: cleanText(item.activityName, 80), completed: item.completed,
    durationMinutes: finiteOrNull(item.durationMinutes), distanceKm: finiteOrNull(item.distanceKm),
    weightKg: finiteOrNull(item.weightKg), bodyFatPercent: finiteOrNull(item.bodyFatPercent),
    measurements: Object.fromEntries(Object.entries(measurements).filter(([, value]) => Number.isFinite(value))),
    exerciseLogs: (item.exerciseLogs ?? []).map((log) => ({
      exercise: mapExercise(log.exerciseId), completed: log.completed,
      recordedAt: dateIso(log.recordedAt),
      sets: (log.sets ?? []).map((set) => ({
        setNumber: finiteOrNull(set.setNumber),
        repetitions: finiteOrNull(set.repetitions), load: finiteOrNull(set.loadValue), loadUnit: set.loadUnit ?? null,
        durationSeconds: finiteOrNull(set.durationSeconds), completed: set.completed, recordedAt: dateIso(set.recordedAt),
      })),
    })),
    exerciseSession: item.exerciseSession ? {
      exercise: mapExercise(item.exerciseSession.exerciseId),
      startedAt: dateIso(item.exerciseSession.startedAt),
      finishedAt: dateIso(item.exerciseSession.finishedAt),
      durationSeconds: finiteOrNull(item.exerciseSession.durationSeconds),
      completed: item.exerciseSession.completed === true,
    } : null,
  };
}

/** Pure, allowlisted context assembly. Input rows are synthetic/testable and output contains no IDs/raw documents. */
export function buildFitnessContext({ user, assessments = [], workouts = [], dietPlans = [], progressRecords = [], injuries = [], analytics, generatedAt = new Date() } = {}) {
  const assessmentHistory = assessments.slice(0, MAX_ASSESSMENTS).map(mapAssessment);
  const workoutHistory = workouts.slice(0, MAX_WORKOUTS).map(mapWorkout);
  const nutritionHistory = dietPlans.slice(0, MAX_DIET_PLANS).map(mapNutrition);
  const recentProgress = progressRecords.slice(0, MAX_PROGRESS_RECORDS).map(mapProgress);
  const dates = recentProgress.map(({ date }) => date).filter(Boolean);
  const missingFields = [];
  if (!user?.goal && !assessmentHistory.some(({ goal }) => goal)) missingFields.push('fitness goal');
  if (!assessmentHistory.length) missingFields.push('fitness assessment and training preferences');
  if (!workoutHistory.length) missingFields.push('saved workout plans');
  if (!nutritionHistory.length) missingFields.push('saved nutrition plans');
  if (!recentProgress.length) missingFields.push('progress and activity history');
  if (!recentProgress.some(({ weightKg, measurements }) => weightKg != null || Object.keys(measurements).length)) missingFields.push('weight or body measurements');
  const sortedDates = [...dates].sort();
  return {
    schemaVersion: 1,
    generatedAt: new Date(generatedAt).toISOString(),
    dateRange: { start: sortedDates[0] ?? null, end: sortedDates.at(-1) ?? null, historyDays: HISTORY_DAYS },
    profile: {
      goal: user?.goal ?? assessmentHistory[0]?.goal ?? null,
      gender: user?.gender ?? null,
      heightCm: finiteOrNull(user?.height),
      currentProfileWeightKg: finiteOrNull(user?.weight),
      dietPreference: user?.dietPreference ?? assessmentHistory[0]?.dietPreference ?? null,
      allergenExclusions: (user?.allergenExclusions ?? []).map((item) => cleanText(item, 40)).filter(Boolean),
    },
    assessments: assessmentHistory,
    workoutPlans: workoutHistory,
    nutritionPlans: nutritionHistory,
    progressHistory: recentProgress,
    analytics: analytics ?? null,
    safetyRestrictions: injuries.filter(({ status }) => status === 'current' || status === 'limitation').map((item) => ({
      status: item.status, bodyPart: cleanText(item.bodyPart, 80),
      restrictions: (item.restrictions ?? []).map((value) => cleanText(value, 80)).filter(Boolean),
    })),
    dataQuality: {
      progressRowsReturned: progressRecords.length,
      progressHistoryTruncated: progressRecords.length >= MAX_PROGRESS_RECORDS,
      assessmentsTruncated: assessments.length > MAX_ASSESSMENTS,
      workoutsTruncated: workouts.length > MAX_WORKOUTS,
      nutritionPlansTruncated: dietPlans.length > MAX_DIET_PLANS,
      dateRangeAvailable: dates.length > 0,
      missingFields,
      note: 'Only allowlisted fields are included; free-text notes, account identifiers, credentials, photos, and raw database documents are omitted.',
    },
  };
}

/** Query filters shared by the loader and its database-independent ownership tests. */
export function fitnessContextQueryFilters(userId, cutoff, now) {
  return {
    assessments: { userId }, workouts: { userId }, dietPlans: { userId },
    progressRecords: { userId, date: { $gte: cutoff, $lte: now } },
    injuries: { userId, status: { $in: ['current', 'limitation'] } },
  };
}

/** Ownership is derived only from verified route identity; every private query filters on that ID. */
export async function getFitnessContext(userId, now = new Date()) {
  const cutoff = new Date(now.getTime() - HISTORY_DAYS * 86_400_000);
  const ownerFilters = fitnessContextQueryFilters(userId, cutoff, now);
  const [user, assessments, workouts, dietPlans, progressRecords, injuries, dashboard] = await Promise.all([
    User.findById(userId).select('goal gender height weight dietPreference allergenExclusions').lean(),
    Activity.find(ownerFilters.assessments).sort({ createdAt: -1 }).limit(MAX_ASSESSMENTS + 1).lean(),
    Workout.find(ownerFilters.workouts).sort({ createdAt: -1 }).limit(MAX_WORKOUTS + 1)
      .populate('days.mainWorkout', 'slug name category muscleGroup difficulty equipment estimatedMinutes').lean(),
    DietPlan.find(ownerFilters.dietPlans).sort({ createdAt: -1 }).limit(MAX_DIET_PLANS + 1).lean(),
    Progress.find(ownerFilters.progressRecords).sort({ date: -1 }).limit(MAX_PROGRESS_RECORDS + 1)
      .populate('exerciseLogs.exerciseId', 'slug name category muscleGroup difficulty equipment estimatedMinutes')
      .populate('exerciseSession.exerciseId', 'slug name category muscleGroup difficulty equipment estimatedMinutes').lean(),
    Injury.find(ownerFilters.injuries).select('status bodyPart restrictions').lean(),
    getDashboard(userId, now),
  ]);
  if (!user) return null;
  const context = buildFitnessContext({ user, assessments, workouts, dietPlans, progressRecords, injuries, analytics: dashboard.analytics, generatedAt: now });
  context.dailyBriefing = dashboard.dailyBriefing;
  context.dataQuality.progressRowsReturned = Math.min(progressRecords.length, MAX_PROGRESS_RECORDS);
  context.dataQuality.progressHistoryTruncated = progressRecords.length > MAX_PROGRESS_RECORDS;
  context.dataQuality.historyCutoff = cutoff.toISOString();
  return context;
}

const addFinite = (total, value) => total + (Number.isFinite(value) ? value : 0);
const trendDirection = (trend) => {
  if (!trend?.sufficientForChange || !Number.isFinite(trend.change)) return 'insufficient comparable records';
  if (trend.change === 0) return 'unchanged';
  return trend.change > 0 ? 'increased' : 'decreased';
};

function requestedProviderTopics(message, task) {
  if (task === 'report') return new Set(['goal', 'training', 'workouts', 'nutrition', 'progress']);
  const text = String(message ?? '').toLowerCase();
  const topics = new Set();
  if (/\b(goal|aim|target|objective)\b/.test(text)) topics.add('goal');
  if (/\b(workout|exercise|training|strength|routine|gym|sets?|reps?|completed|missed|sessions?|did i|when did i|last time|yesterday|today|squat|running)\b/.test(text)) topics.add('training');
  if (/\b(nutrition|diet|meal|food|protein|calorie|macro|carb|fat intake)\b/.test(text)) topics.add('nutrition');
  if (/\b(progress|trend|consistency|activity|streak|improv|measurement|weight|body fat|report|summary)\b/.test(text)) topics.add('progress');
  return topics;
}

const utcDayStart = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/** Convert relative or ISO date requests to UTC bounds for deterministic filtering. */
export function coachQuestionDateRange(message, referenceDate = new Date()) {
  const text = String(message ?? '').toLowerCase();
  const reference = new Date(referenceDate);
  if (!Number.isFinite(reference.getTime())) return null;
  const today = utcDayStart(reference);
  if (/\byesterday\b/.test(text)) {
    const start = new Date(today); start.setUTCDate(start.getUTCDate() - 1);
    return { start, end: new Date(today.getTime() - 1), label: 'yesterday' };
  }
  if (/\btoday\b/.test(text)) return { start: today, end: reference, label: 'today' };
  const lastDays = text.match(/\b(?:last|past)\s+(\d{1,4})\s+days?\b/);
  if (lastDays) {
    const start = new Date(reference.getTime() - Number(lastDays[1]) * 86_400_000);
    return { start, end: reference, label: `last ${lastDays[1]} days` };
  }
  if (/\b(?:last|past)\s+week\b/.test(text)) {
    const start = new Date(reference.getTime() - 7 * 86_400_000);
    return { start, end: reference, label: 'last 7 days' };
  }
  if (/\b(?:last|past)\s+month\b/.test(text)) {
    const start = new Date(reference.getTime() - 30 * 86_400_000);
    return { start, end: reference, label: 'last 30 days' };
  }
  if (/\bthis week\b/.test(text)) {
    const start = new Date(today); start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    return { start, end: reference, label: 'this week to date' };
  }
  const range = text.match(/\b(?:from\s+)?(\d{4}-\d{2}-\d{2})\s+(?:to|through|until)\s+(\d{4}-\d{2}-\d{2})\b/);
  const single = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const first = range?.[1] ?? single?.[1];
  if (!first) return null;
  const second = range?.[2] ?? first;
  const start = new Date(`${first}T00:00:00.000Z`);
  const end = new Date(`${second}T23:59:59.999Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) return null;
  return { start, end, label: range ? `${first} through ${second} UTC` : `${first} UTC` };
}

const normalizedWords = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean).map((word) => word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word);
const needsActivityHistory = (message) => /\b(?:yesterday|today|last\s+\d+\s+days?|past\s+\d+\s+days?|last\s+(?:week|month)|past\s+(?:week|month)|this week|completed|missed|did i|have i done|how much exercise|last time|when did i|last (?:do|did|perform)|sessions?|exercise log|workout history|activity history|my workouts)\b/i.test(String(message ?? ''));

function selectActivityHistory(context, message, sourceMessage = message) {
  const reference = new Date(context.generatedAt ?? Date.now());
  const range = coachQuestionDateRange(sourceMessage, reference);
  const allRows = context.progressHistory ?? [];
  const dateLikeScope = /\b(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\b|\b\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)?\d{2}\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/i.test(String(sourceMessage ?? ''));
  const unsupportedTimeScope = dateLikeScope && !range;
  const inRange = unsupportedTimeScope ? [] : range ? allRows.filter((row) => row.date && new Date(row.date) >= range.start && new Date(row.date) <= range.end) : allRows;
  const queryWords = new Set(normalizedWords(message));
  const mentionsDetail = /\b(?:sets?|reps?|repetitions?|load|weight|volume|duration|how long)\b/i.test(message);
  const mentionsExercise = /\b(?:exercise|exercises|squat|squats|run|running|lift|lifts|sets?|reps?|load|weight|volume|last time|when did i)\b/i.test(message);
  const exerciseLogs = (row) => [
    ...(row.exerciseLogs ?? []),
    ...(row.exerciseSession?.completed ? [{
      exercise: row.exerciseSession.exercise,
      completed: true,
      recordedAt: row.exerciseSession.finishedAt,
      sets: [],
      sessionDurationSeconds: row.exerciseSession.durationSeconds,
      sessionStartedAt: row.exerciseSession.startedAt,
      sessionFinishedAt: row.exerciseSession.finishedAt,
    }] : []),
  ];
  const exerciseWords = [...new Set(inRange.flatMap((row) => exerciseLogs(row).flatMap((log) => normalizedWords(log.exercise?.name))))];
  const matchingExerciseWords = new Set(exerciseWords.filter((word) => queryWords.has(word)));
  const mustMatchExercise = mentionsExercise && matchingExerciseWords.size > 0;
  const rows = mustMatchExercise ? inRange.filter((row) => exerciseLogs(row).some((log) => normalizedWords(log.exercise?.name).some((word) => matchingExerciseWords.has(word)))) : inRange;
  const records = rows.slice(0, 10).map((row) => {
    const allLogs = exerciseLogs(row);
    const matchingLogs = mustMatchExercise ? allLogs.filter((log) => normalizedWords(log.exercise?.name).some((word) => matchingExerciseWords.has(word))) : allLogs;
    const timedSets = matchingLogs.flatMap((log) => log.sets ?? [])
      .filter((set) => set.completed === true && Number.isFinite(set.durationSeconds));
    const setMinutes = timedSets.reduce((sum, set) => sum + set.durationSeconds, 0) / 60;
    const sessionSeconds = matchingLogs.reduce((sum, log) => sum + (Number.isFinite(log.sessionDurationSeconds) && log.completed ? log.sessionDurationSeconds : 0), 0);
    const durationMinutes = !mustMatchExercise && Number.isFinite(row.durationMinutes) ? row.durationMinutes : sessionSeconds ? Number((sessionSeconds / 60).toFixed(2)) : timedSets.length ? Number(setMinutes.toFixed(2)) : null;
    const includedLogs = matchingLogs.slice(0, 6);
    return {
      date: row.date,
      completion: row.completed === true ? 'completed' : row.completed === false ? 'incomplete' : 'unknown',
      activityType: row.activityType ?? null,
      durationMinutes,
      durationSource: matchingLogs.some((log) => Number.isFinite(log.sessionDurationSeconds)) ? 'completed-exercise-session-timer' : mustMatchExercise ? durationMinutes !== null ? 'sum-of-matching-completed-set-durations' : null : Number.isFinite(row.durationMinutes) ? 'recorded-session-duration' : durationMinutes !== null ? 'sum-of-completed-set-durations' : null,
      distanceKm: Number.isFinite(row.distanceKm) ? row.distanceKm : null,
      linkedToPlannedWorkout: Boolean(row.workoutId),
      exercises: includedLogs.map((log) => {
        const sets = log.sets ?? [];
        const completedSets = sets.filter((set) => set.completed === true);
        const exercise = {
          name: log.exercise?.name ?? null,
          completion: log.completed === true ? 'completed' : log.completed === false ? 'incomplete' : 'unknown',
          ...(Number.isFinite(log.sessionDurationSeconds) ? { durationSeconds: log.sessionDurationSeconds, startedAt: log.sessionStartedAt, finishedAt: log.sessionFinishedAt, recordType: 'exercise-session' } : {}),
          recordedSetCount: sets.length,
          completedSetCount: completedSets.length,
          repetitionTotal: completedSets.length && completedSets.every((set) => Number.isInteger(set.repetitions))
            ? completedSets.reduce((sum, set) => sum + set.repetitions, 0) : null,
        };
        if (mentionsDetail) exercise.sets = sets.slice(0, 6).map((set) => ({
          setNumber: set.setNumber ?? null,
          completion: set.completed === true ? 'completed' : set.completed === false ? 'incomplete' : 'unknown',
          repetitions: Number.isFinite(set.repetitions) ? set.repetitions : null,
          load: Number.isFinite(set.load) ? { value: set.load, unit: set.loadUnit ?? null } : null,
          durationSeconds: Number.isFinite(set.durationSeconds) ? set.durationSeconds : null,
          recordedAt: set.recordedAt ?? null,
        }));
        if (sets.length > 6) exercise.omittedSetCount = sets.length - 6;
        return exercise;
      }),
      omittedExerciseCount: Math.max(0, matchingLogs.length - includedLogs.length),
    };
  });
  const completedRows = rows.filter((row) => row.completed === true);
  const incompleteRows = rows.filter((row) => row.completed === false);
  const durationForRow = (row) => {
    if (!mustMatchExercise && Number.isFinite(row.durationMinutes)) return row.durationMinutes;
    const selectedLogs = mustMatchExercise ? (row.exerciseLogs ?? []).filter((log) => normalizedWords(log.exercise?.name).some((word) => matchingExerciseWords.has(word))) : (row.exerciseLogs ?? []);
    const selectedSession = row.exerciseSession?.completed && (!mustMatchExercise || normalizedWords(row.exerciseSession.exercise?.name).some((word) => matchingExerciseWords.has(word))) ? row.exerciseSession : null;
    if (selectedSession && Number.isFinite(selectedSession.durationSeconds)) return selectedSession.durationSeconds / 60;
    const timed = selectedLogs.flatMap((log) => log.sets ?? []).filter((set) => set.completed === true && Number.isFinite(set.durationSeconds));
    return timed.length ? timed.reduce((sum, set) => sum + set.durationSeconds, 0) / 60 : null;
  };
  const durations = completedRows.map(durationForRow).filter(Number.isFinite);
  const historyStart = new Date(reference.getTime() - HISTORY_DAYS * 86_400_000);
  const availableHistoryStart = context.dateRange?.start ? new Date(context.dateRange.start) : historyStart;
  const historyTruncatedByRecordLimit = context.dataQuality?.progressHistoryTruncated === true;
  const requestedStart = range?.start ?? availableHistoryStart;
  return {
    requestedRange: { label: range?.label ?? 'available history', start: requestedStart.toISOString(), end: (range?.end ?? reference).toISOString(), timezone: 'UTC' },
    availableHistoryStart: availableHistoryStart.toISOString(), historyWindowDays: HISTORY_DAYS,
    historyRecordLimit: MAX_PROGRESS_RECORDS, historyTruncatedByRecordLimit,
    olderHistoryMayBeUnavailable: Boolean(range && range.start < availableHistoryStart) || historyTruncatedByRecordLimit,
    status: unsupportedTimeScope ? 'unsupported-date-format' : records.length ? 'records-found' : 'no-records-in-range', recordCount: records.length, records,
    returnedRecordLimit: 10, omittedRecords: rows.length > records.length,
    limitations: [
      ...(rows.length > records.length ? ['Only the ten most recent matching activity records are listed; counts and recorded-duration sums cover all loaded matching rows.'] : []),
      ...(records.some((row) => row.omittedExerciseCount || row.exercises.some((exercise) => exercise.omittedSetCount)) ? ['Some exercise or set details exceed the per-record response limit and are omitted.'] : []),
      ...(historyTruncatedByRecordLimit ? ['The source query reached its 180-record limit; older matching records may be unavailable.'] : []),
      ...(range && range.start < availableHistoryStart ? ['The requested range starts before the oldest available progress record.'] : []),
    ],
    summary: {
      completedRecordCount: completedRows.length, incompleteRecordCount: incompleteRows.length,
      unknownCompletionStatusCount: rows.length - completedRows.length - incompleteRows.length,
      durationRecordCount: durations.length,
      completedDurationMinutes: durations.length ? Number(durations.reduce((sum, value) => sum + value, 0).toFixed(2)) : null,
      missingDurationRecordCount: completedRows.length - durations.length,
      summaryCoverage: context.dataQuality?.progressHistoryTruncated ? 'retrieval-window-limited' : rows.length > records.length ? 'response-record-limit' : 'all-loaded-matching-records',
    },
    note: records.length ? null : unsupportedTimeScope ? 'The requested date format could not be safely interpreted. Ask for a relative period or use ISO dates such as YYYY-MM-DD; no activity records were selected.' : 'No saved progress or activity records were found in this range; this does not establish that no activity occurred.',
  };
}

export function buildLocalActivityHistoryAnswer(context, message, sourceMessage = message) {
  if (!needsActivityHistory(message)) return null;
  const history = selectActivityHistory(context, message, sourceMessage);
  if (!history.recordCount) return `${history.note}${history.olderHistoryMayBeUnavailable ? ` Records are available only from ${history.availableHistoryStart} onward.` : ''}`;
  const entries = history.records.map((row) => {
    const exercises = row.exercises.map((item) => `${item.name ?? 'Unnamed exercise'} (${item.completion}${item.repetitionTotal === null ? '' : `, ${item.repetitionTotal} recorded repetitions`}${item.durationSeconds == null ? '' : `, ${item.durationSeconds} recorded timer seconds`})`).join(', ');
    return `${row.date}: ${row.completion}${row.activityType ? ` ${row.activityType}` : ''}${row.durationMinutes === null ? '' : `, ${row.durationMinutes} recorded minutes`}${exercises ? `; ${exercises}` : ''}.`;
  });
  const duration = history.summary.durationRecordCount
    ? `Known completed-session duration totals ${history.summary.completedDurationMinutes} minutes across ${history.summary.durationRecordCount} record(s).`
    : 'Duration is unavailable because no completed session in this range has a recorded duration.';
  const limitations = history.limitations.length ? ` Coverage: ${history.limitations.join(' ')}` : '';
  return `${history.recordCount} saved activity record(s) were found for ${history.requestedRange.label} (UTC). ${entries.join(' ')} ${duration}${limitations}${history.olderHistoryMayBeUnavailable ? ` Records before ${history.availableHistoryStart} are outside the available history window.` : ''} This local response uses saved records and does not count unlogged activity.`;
}

function makeWorkoutSummary(context) {
  const plans = context.workoutPlans ?? [];
  const latest = plans[0];
  const latestDays = latest?.days ?? [];
  return {
    savedPlanCount: plans.length,
    latestPlan: latest ? {
      goal: latest.goal ?? null,
      skillLevel: latest.skillLevel ?? null,
      trainingDayCount: latestDays.length,
      exerciseCount: latestDays.reduce((count, day) => count + (day.exercises?.length ?? 0), 0),
      estimatedMinutes: latestDays.reduce((total, day) => addFinite(total, day.estimatedMinutes), 0),
    } : null,
  };
}

function makeNutritionSummary(context, message, originalMessage = message, includeMeals = false) {
  const plans = context.nutritionPlans ?? [];
  const range = coachQuestionDateRange(originalMessage, context.generatedAt ?? new Date());
  const scopedPlans = range ? plans.filter((plan) => plan.date && new Date(plan.date) >= range.start && new Date(plan.date) <= range.end) : plans.slice(0, 1);
  const latest = scopedPlans[0] ?? null;
  if (!latest) return { savedPlanCount: plans.length, latestPlan: null, status: range ? 'no-saved-plan-in-range' : 'no-saved-plan' };
  const query = String(message ?? '').toLowerCase();
  includeMeals ||= /\b(?:meal|meals|food|foods|what (?:is|was|did) .*\b(?:eat|include|contain)|menu)\b/.test(query);
  const requested = [
    ['caloriesKcal', /\bcalorie|energy\b/],
    ['proteinGrams', /\bprotein\b/],
    ['carbohydrateGrams', /\bcarb(?:ohydrate)?s?\b/],
    ['fatGrams', /\bfat\b/],
  ].filter(([, pattern]) => pattern.test(query)).map(([key]) => key);
  const nutrients = requested.length ? requested : ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams'];
  const summarizePlan = (plan) => {
    const foods = (plan.meals ?? []).flatMap((meal) => meal.foods ?? []);
    const sourceBacked = foods.filter((food) => food.dataStatus === 'complete-values-with-source');
    const fullyCovered = foods.length > 0 && sourceBacked.length === foods.length;
    return {
      createdAt: range ? plan.date : undefined,
      goal: plan.goal ?? null,
      dietPreference: plan.dietPreference ?? null,
      mealCount: (plan.meals ?? []).length,
      foodItemCount: foods.length,
      sourceBackedFoodItemCount: sourceBacked.length,
      nutrientTotals: fullyCovered ? Object.fromEntries(nutrients.map((key) => [key, Number(sourceBacked.reduce((sum, food) => addFinite(sum, food.nutrition?.[key]), 0).toFixed(2))])) : null,
      nutrientTotalsStatus: fullyCovered ? 'all food rows have complete values and a recorded source' : 'not calculated because one or more food rows lack complete source-backed values',
      ...(includeMeals ? { meals: (plan.meals ?? []).map((meal) => ({
        type: meal.type,
        foods: meal.foods.map((food) => ({ name: food.name, servingGrams: food.servingGrams, dataStatus: food.dataStatus,
          ...(food.dataStatus === 'complete-values-with-source' ? { nutrition: Object.fromEntries(nutrients.map((key) => [key, food.nutrition?.[key] ?? null])) } : {}) })),
      })) } : {}),
    };
  };
  return {
    savedPlanCount: plans.length,
    status: range ? 'saved-plans-created-in-requested-range' : 'latest-saved-plan',
    plansRepresentSavedPlansNotVerifiedFoodConsumption: true,
    latestPlan: summarizePlan(latest),
    ...(range ? { matchingPlans: scopedPlans.slice(0, MAX_DIET_PLANS).map(summarizePlan), requestedRange: { label: range.label, start: range.start.toISOString(), end: range.end.toISOString(), timezone: 'UTC' } } : {}),
  };
}

function makeProgressSummary(context, message, includeAll = false) {
  const analytics = context.analytics ?? {};
  const periods = analytics.periods ?? {};
  const last7 = periods.last7Days ?? {};
  const last30 = periods.last30Days ?? {};
  const text = String(message ?? '').toLowerCase();
  const broad = includeAll || /\b(?:overall|summari[sz]e|summary|report|my progress|progress report)\b/.test(text);
  const askActivity = broad || /\b(?:consistency|activity|active days?|sessions?|streak|frequency)\b/.test(text);
  const askDuration = broad || /\b(?:duration|how long|minutes?)\b/.test(text);
  const askGoalProgress = broad || /\b(?:goal progress|meeting my goal|weekly target|planned frequency)\b/.test(text);
  const askMeasurementTrend = broad || /\b(?:trend|change|weight|body fat|measurement)\b/.test(text);
  const askExerciseTrend = broad || /\b(?:exercise performance|reps?|load|lift|strength progression)\b/.test(text);
  const summary = {};
  if (broad) summary.recordedProgressEntryCount = context.progressHistory?.length ?? 0;
  if (askActivity) summary.activityConsistency = {
    last7Days: { completedSessions: last7.completedSessionCount ?? null, activeDays: last7.completedActivityDays ?? null },
    last30Days: { completedSessions: last30.completedSessionCount ?? null, activeDays: last30.completedActivityDays ?? null },
  };
  if (askDuration) summary.last30DayRecordedDurationMinutes = last30.durationRecordCount ? last30.durationMinutes : null;
  if (askGoalProgress) summary.weeklyGoalProgress = analytics.goalProgress?.available ? {
    completedActivityDays: analytics.goalProgress.completedActivityDays,
    assessedTrainingDays: analytics.goalProgress.assessedTrainingDays,
    percentOfWeeklyFrequency: analytics.goalProgress.percentOfWeeklyFrequency,
  } : null;
  if (askActivity || broad) summary.workoutLinkedCompletionPercent = last30.workoutLinkedCompletionRatePercent ?? null;
  if (askMeasurementTrend) {
    summary.measurementTrendDirections = {};
    const measurementTrends = analytics.measurementTrends?.last30Days ?? {};
    for (const [key, trend] of Object.entries(measurementTrends)) {
      if (['weightKg', 'bodyFatPercent'].includes(key)) summary.measurementTrendDirections[key] = trendDirection(trend);
    }
  }
  if (askExerciseTrend) {
    const exerciseTrends = analytics.exercisePerformance?.last30Days ?? [];
    summary.comparableExerciseTrendCount = exerciseTrends.filter((item) => item.repetitionTrend?.sufficientForTrend || item.averageLoadTrend?.sufficientForTrend).length;
    if (broad) summary.exercisePerformanceTrends = exerciseTrends.slice(0, 30).map((item) => ({
      exercise: item.exerciseName ?? item.exerciseSlug ?? null,
      recordedSessionCount: item.recordedSessionCount ?? 0,
      repetitions: { sampleCount: item.repetitionTrend?.sampleCount ?? 0, change: item.repetitionTrend?.sufficientForTrend ? item.repetitionTrend.change : null, sufficient: item.repetitionTrend?.sufficientForTrend === true },
      averageLoad: { sampleCount: item.averageLoadTrend?.sampleCount ?? 0, change: item.averageLoadTrend?.sufficientForTrend ? item.averageLoadTrend.change : null, unit: item.averageLoadTrend?.unit ?? null, sufficient: item.averageLoadTrend?.sufficientForTrend === true },
      durationSeconds: { sampleCount: item.durationTrend?.sampleCount ?? 0, change: item.durationTrend?.sufficientForTrend ? item.durationTrend.change : null, sufficient: item.durationTrend?.sufficientForTrend === true },
    }));
  }
  const specificMetric = /\b(?:current|latest|recorded)\s+(?:body\s+)?weight\b|\bwhat(?:'s| is)\s+my\s+weight\b/.test(text)
    ? 'weightKg'
    : /\b(?:current|latest|recorded)\s+body\s+fat\b/.test(text) ? 'bodyFatPercent' : null;
  if (specificMetric) {
    const latestRecord = context.progressHistory?.find((entry) => Number.isFinite(entry[specificMetric]));
    const profileWeight = specificMetric === 'weightKg' ? context.profile?.currentProfileWeightKg : undefined;
    const value = latestRecord?.[specificMetric] ?? profileWeight;
    if (Number.isFinite(value)) summary.explicitlyRequestedCurrentMeasurement = { metric: specificMetric, value };
  }
  return summary;
}

/** Only question-scoped summaries or matching records cross the provider boundary; raw documents never do. */
export function toProviderFitnessContext(context, { message = '', originalMessage = message, task = 'chat' } = {}) {
  const topics = requestedProviderTopics(message, task);
  const result = { schemaVersion: 1, includedTopics: [...topics] };
  if ((topics.has('goal') || topics.has('training') || topics.has('progress')) && context.profile?.goal) result.fitnessGoal = context.profile.goal;
  if (topics.has('training')) {
    const latest = context.assessments?.[0];
    result.trainingProfile = latest ? {
      activity: latest.activity ?? null,
      category: latest.category ?? null,
      skillLevel: latest.skillLevel ?? null,
      daysPerWeek: latest.daysPerWeek ?? null,
      equipment: latest.equipment ?? [],
    } : null;
    result.workoutSummary = makeWorkoutSummary(context);
    if (/\b(?:plan|planned|schedule|what workouts|what exercises are in)\b/i.test(message)) {
      result.plannedWorkoutPlans = (context.workoutPlans ?? []).slice(0, MAX_WORKOUTS).map((plan) => ({
        createdAt: plan.date ?? null, goal: plan.goal ?? null, skillLevel: plan.skillLevel ?? null,
        days: (plan.days ?? []).map((day) => ({ name: day.name, estimatedMinutes: day.estimatedMinutes, exercises: (day.exercises ?? []).map((exercise) => exercise.name).filter(Boolean) })),
        status: 'planned-template-not-proof-of-completion',
      }));
    }
    if (needsActivityHistory(message)) result.actualActivityHistory = selectActivityHistory(context, message, originalMessage);
  }
  if (topics.has('nutrition')) {
    result.dietPreference = context.profile?.dietPreference ?? null;
    result.nutritionSummary = makeNutritionSummary(context, message, originalMessage, task === 'report');
  }
  if (topics.has('progress')) result.progressSummary = makeProgressSummary(context, message, task === 'report');
  result.dataAvailability = {
    missingCategories: topics.has('goal') || topics.size ? (context.dataQuality?.missingFields ?? []) : [],
    summaryOnly: !result.actualActivityHistory && !result.plannedWorkoutPlans && !result.workoutSummary?.latestPlan?.days && !result.nutritionSummary?.latestPlan?.meals,
    exactRecordDatesIncluded: Boolean(result.actualActivityHistory?.recordCount || result.nutritionSummary?.requestedRange),
    detailedExerciseLogsIncluded: Boolean(result.actualActivityHistory && result.actualActivityHistory.records.some((row) => row.exercises.some((exercise) => Array.isArray(exercise.sets)))),
    historyWindowDays: HISTORY_DAYS,
    timezone: 'UTC',
    plannedAndCompletedAreSeparate: Boolean(result.plannedWorkoutPlans || result.actualActivityHistory),
  };
  return result;
}
