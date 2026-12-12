const validDate = (value) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};

const utcStartOfDay = (value) => new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
const dateKey = (value) => validDate(value)?.toISOString().slice(0, 10) ?? null;
const round = (value, digits = 2) => Number(value.toFixed(digits));
const finite = (value) => typeof value === 'number' && Number.isFinite(value);

function periodBounds(now, days) {
  const end = new Date(now);
  const start = utcStartOfDay(end);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { start, end };
}

function durationMinutes(record) {
  if (finite(record.durationMinutes) && record.durationMinutes >= 0) return { value: record.durationMinutes, source: 'session' };
  const seconds = (record.exerciseLogs ?? []).flatMap(({ sets = [] }) => sets)
    .filter((set) => set.completed === true && finite(set.durationSeconds) && set.durationSeconds >= 0)
    .reduce((sum, set) => sum + set.durationSeconds, 0);
  return seconds > 0 ? { value: seconds / 60, source: 'exercise-sets' } : null;
}

function inRange(record, start, end) {
  const date = validDate(record.date);
  return date && date >= start && date <= end;
}

function summarizePeriod(records, start, end) {
  const rows = records.filter((record) => inRange(record, start, end));
  const completed = rows.filter(({ completed }) => completed === true);
  const incomplete = rows.filter(({ completed }) => completed === false);
  const dateSet = new Set(completed.map(({ date }) => dateKey(date)).filter(Boolean));
  const durations = completed.map(durationMinutes).filter(Boolean);
  const workoutRows = rows.filter(({ workoutId }) => Boolean(workoutId));
  const completedWorkoutRows = workoutRows.filter(({ completed }) => completed === true);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    timezone: 'UTC',
    progressRecordCount: rows.length,
    completedSessionCount: completed.length,
    incompleteSessionCount: incomplete.length,
    unknownCompletionStatusCount: rows.length - completed.length - incomplete.length,
    completionRatePercent: completed.length + incomplete.length ? round((completed.length / (completed.length + incomplete.length)) * 100) : null,
    workoutLinkedRecordCount: workoutRows.length,
    completedWorkoutLinkedRecordCount: completedWorkoutRows.length,
    workoutLinkedCompletionRatePercent: workoutRows.some(({ completed }) => completed === false)
      || completedWorkoutRows.length
      ? round((completedWorkoutRows.length / workoutRows.length) * 100)
      : null,
    completedActivityDays: dateSet.size,
    durationMinutes: round(durations.reduce((sum, item) => sum + item.value, 0)),
    durationRecordCount: durations.length,
    durationSourceCounts: {
      sessionDuration: durations.filter(({ source }) => source === 'session').length,
      exerciseSetDuration: durations.filter(({ source }) => source === 'exercise-sets').length,
    },
    recordedDistanceKm: round(completed.reduce((sum, row) => sum + (finite(row.distanceKm) && row.distanceKm >= 0 ? row.distanceKm : 0), 0)),
  };
}

function measurementPoints(records, start, end) {
  const values = new Map();
  for (const record of records) {
    if (!inRange(record, start, end)) continue;
    const date = validDate(record.date);
    const pairs = [
      ...(finite(record.weightKg) ? [['weightKg', record.weightKg]] : []),
      ...(finite(record.bodyFatPercent) ? [['bodyFatPercent', record.bodyFatPercent]] : []),
      ...Object.entries(record.measurements instanceof Map ? Object.fromEntries(record.measurements) : (record.measurements ?? {})).filter(([, value]) => finite(value)),
    ];
    for (const [metric, value] of pairs) {
      if (!values.has(metric)) values.set(metric, []);
      values.get(metric).push({ date: date.toISOString(), value });
    }
  }
  return Object.fromEntries([...values].map(([metric, points]) => {
    points.sort((a, b) => a.date.localeCompare(b.date));
    const first = points[0]; const latest = points.at(-1); const previous = points.at(-2) ?? null;
    return [metric, {
      sampleCount: points.length,
      first,
      latest,
      previous,
      change: previous ? round(latest.value - previous.value, 4) : null,
      percentChange: previous && previous.value !== 0 ? round(((latest.value - previous.value) / Math.abs(previous.value)) * 100) : null,
      sufficientForChange: points.length >= 2,
      points,
    }];
  }));
}

export function summarizeExercisePerformance(records, { start = new Date(0), end = new Date() } = {}) {
  const groups = new Map();
  for (const record of records) {
    if (record.completed !== true || !inRange(record, start, end)) continue;
    const date = validDate(record.date).toISOString();
    for (const log of record.exerciseLogs ?? []) {
      const id = String(log.exerciseId?._id ?? log.exerciseId ?? '');
      if (!id || log.completed !== true) continue;
      const allSets = log.sets ?? [];
      if (!allSets.length || allSets.some((set) => set.completed !== true)) continue;
      const sets = allSets;
      const group = groups.get(id) ?? { exerciseId: id, exerciseName: log.exerciseId?.name ?? null, exerciseSlug: log.exerciseId?.slug ?? null, sessionMap: new Map() };
      const session = group.sessionMap.get(date) ?? { date, repetitions: null, durationSeconds: null, loadedSetValues: [], units: new Set(), allSetsHaveRepetitions: true };
      const repSets = sets.filter((set) => Number.isInteger(set.repetitions) && set.repetitions >= 0);
      if (repSets.length) {
        session.repetitions = (session.repetitions ?? 0) + repSets.reduce((sum, set) => sum + set.repetitions, 0);
      } else session.allSetsHaveRepetitions = false;
      const durations = sets.filter((set) => finite(set.durationSeconds) && set.durationSeconds >= 0);
      if (durations.length) session.durationSeconds = (session.durationSeconds ?? 0) + durations.reduce((sum, set) => sum + set.durationSeconds, 0);
      for (const set of sets) if (finite(set.loadValue) && set.loadValue >= 0 && ['kg', 'lb'].includes(set.loadUnit)) {
        session.loadedSetValues.push(set.loadValue);
        session.units.add(set.loadUnit);
      }
      group.sessionMap.set(date, session);
      groups.set(id, group);
    }
  }
  return [...groups.values()].map(({ exerciseId, exerciseName, exerciseSlug, sessionMap }) => {
    const sessions = [...sessionMap.values()].sort((a, b) => a.date.localeCompare(b.date));
    const series = (field, include) => {
      const points = sessions.filter(include).map((session) => ({ date: session.date, value: session[field] }));
      const previous = points.at(-2) ?? null; const latest = points.at(-1) ?? null;
      return { sampleCount: points.length, points, previous, latest, change: previous && latest ? round(latest.value - previous.value, 2) : null, sufficientForTrend: points.length >= 2 };
    };
    const repetitionTrend = series('repetitions', (session) => session.allSetsHaveRepetitions && finite(session.repetitions));
    const durationTrend = series('durationSeconds', (session) => finite(session.durationSeconds));
    const loadPoints = sessions.filter((session) => session.loadedSetValues.length && session.units.size === 1).map((session) => ({
      date: session.date,
      value: round(session.loadedSetValues.reduce((sum, value) => sum + value, 0) / session.loadedSetValues.length, 2),
      unit: [...session.units][0],
    }));
    const compatibleUnit = loadPoints.at(-1)?.unit;
    const comparableLoads = loadPoints.filter(({ unit }) => unit === compatibleUnit);
    const loadPrevious = comparableLoads.at(-2) ?? null; const loadLatest = comparableLoads.at(-1) ?? null;
    return {
      exerciseId,
      exerciseName,
      exerciseSlug,
      recordedSessionCount: sessions.length,
      repetitionTrend,
      durationTrend,
      averageLoadTrend: {
        sampleCount: comparableLoads.length,
        unit: compatibleUnit ?? null,
        points: comparableLoads,
        previous: loadPrevious,
        latest: loadLatest,
        change: loadPrevious && loadLatest ? round(loadLatest.value - loadPrevious.value, 2) : null,
        sufficientForTrend: comparableLoads.length >= 2,
      },
      limitations: sessions.length < 2 ? ['At least two completed exercise records are needed to compare performance.'] : [],
    };
  }).sort((a, b) => a.exerciseId.localeCompare(b.exerciseId));
}

export function buildProgressAnalytics({ records = [], fitnessGoal = null, assessment = null, now = new Date(), totalRecordCount = records.length, recordLimit = null }) {
  const safeRecords = records.filter((record) => {
    const date = validDate(record.date);
    return date && date <= now;
  });
  const week = periodBounds(now, 7);
  const month = periodBounds(now, 30);
  const weekly = summarizePeriod(safeRecords, week.start, week.end);
  const monthly = summarizePeriod(safeRecords, month.start, month.end);
  const weeklyTarget = assessment?.daysPerWeek;
  const goalProgress = Number.isInteger(weeklyTarget) && weeklyTarget > 0 ? {
    available: true,
    fitnessGoal,
    measure: 'completed-activity-days-versus-assessed-weekly-training-days',
    periodStart: weekly.start,
    periodEnd: weekly.end,
    completedActivityDays: weekly.completedActivityDays,
    assessedTrainingDays: weeklyTarget,
    percentOfWeeklyFrequency: Math.min(100, round((weekly.completedActivityDays / weeklyTarget) * 100)),
    status: weekly.completedActivityDays >= weeklyTarget ? 'weekly-frequency-reached' : 'weekly-frequency-in-progress',
    explanation: 'This compares recorded completed activity dates with the training frequency in the latest assessment. It does not measure overall fitness-goal attainment.',
  } : { available: false, fitnessGoal, reason: 'Submit an assessment with a weekly training frequency to compare recorded activity days.' };
  const weeklyRows = safeRecords.filter((record) => inRange(record, week.start, week.end));
  const latestRecentRecord = [...weeklyRows].sort((a, b) => validDate(b.date) - validDate(a.date))[0] ?? null;
  const hasMeasurement = safeRecords.some((record) => finite(record.weightKg) || finite(record.bodyFatPercent) || Object.values(record.measurements instanceof Map ? Object.fromEntries(record.measurements) : (record.measurements ?? {})).some(finite));
  const facts = [];
  if (weekly.completedSessionCount) facts.push({ type: 'recorded-fact', key: 'completed-sessions', text: `${weekly.completedSessionCount} completed progress session(s) are recorded in the last 7 days.` });
  if (weekly.durationRecordCount) facts.push({ type: 'recorded-fact', key: 'duration', text: `${weekly.durationMinutes} minutes are recorded for completed sessions in the last 7 days.` });
  if (latestRecentRecord) facts.push({ type: 'recorded-fact', key: 'latest-record', text: `The most recent progress record in this period is dated ${validDate(latestRecentRecord.date).toISOString()}.` });
  const suggestions = [];
  if (!weeklyRows.length) suggestions.push('Record completed sessions and their duration to build a useful weekly summary.');
  if (!hasMeasurement) suggestions.push('Record a measurement when useful; measurement trends remain unavailable until values are saved.');
  if (!weekly.completedSessionCount) suggestions.push('No completed sessions are recorded in this 7-day period. Unlogged activity is not counted.');
  const briefing = {
    generatedAt: now.toISOString(),
    period: { start: weekly.start, end: weekly.end, timezone: 'UTC' },
    recordedFacts: facts,
    estimates: [],
    recommendations: suggestions,
    status: facts.length ? 'based-on-recorded-data' : 'insufficient-recorded-data',
  };
  const allStart = new Date(0);
  const allEnd = new Date(now);
  const structuredSummary = {
    schemaVersion: 1,
    generatedAt: now.toISOString(),
    fitnessGoal,
    periods: { last7Days: weekly, last30Days: monthly },
    goalProgress,
    measurementTrends: {
      last7Days: measurementPoints(safeRecords, week.start, week.end),
      last30Days: measurementPoints(safeRecords, month.start, month.end),
      allLoadedRecords: measurementPoints(safeRecords, allStart, allEnd),
    },
    exercisePerformance: {
      last7Days: summarizeExercisePerformance(safeRecords, week),
      last30Days: summarizeExercisePerformance(safeRecords, month),
      allLoadedRecords: summarizeExercisePerformance(safeRecords, { start: allStart, end: allEnd }),
    },
    dataQuality: {
      analyzedRecordCount: safeRecords.length,
      totalStoredRecordCount: totalRecordCount,
      analysisRecordLimit: recordLimit,
      historyTruncated: Number.isFinite(totalRecordCount) && totalRecordCount > records.length,
      ignoredInvalidOrFutureDateRecordCount: records.length - safeRecords.length,
      missingMeasurements: !hasMeasurement,
      sampleSizeNote: 'Change/trend values require at least two comparable recorded observations; otherwise they are null or marked insufficient.',
    },
    limitations: [
      'Summaries use only stored user-entered progress and exercise records.',
      'Recorded patterns do not establish causation, medical improvement, or future outcomes.',
      'Overall fitness-goal attainment cannot be scored because personal outcome targets are not stored.',
    ],
  };
  return { briefing, analytics: structuredSummary };
}
