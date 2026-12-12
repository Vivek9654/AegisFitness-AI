/** Build varied day selections using ranked candidates that have already passed injury filtering. */
export function buildWeeklySelections(rankedSafe, daysPerWeek, mainBudgetMinutes, maxExercises = 3) {
  const usage = new Map();
  const days = [];
  for (let dayIndex = 0; dayIndex < daysPerWeek; dayIndex += 1) {
    const candidates = [...rankedSafe].sort((a, b) => {
      const aKey = String(a.exercise._id ?? a.exercise.id ?? a.exercise.slug);
      const bKey = String(b.exercise._id ?? b.exercise.id ?? b.exercise.slug);
      const aScore = a.score - (usage.get(aKey) ?? 0) * 24;
      const bScore = b.score - (usage.get(bKey) ?? 0) * 24;
      return bScore - aScore || a.exercise.slug.localeCompare(b.exercise.slug);
    });
    const selected = [];
    let usedMinutes = 0;
    for (const entry of candidates) {
      if (selected.length >= maxExercises) break;
      if (usedMinutes + entry.exercise.estimatedMinutes > mainBudgetMinutes) continue;
      selected.push(entry);
      usedMinutes += entry.exercise.estimatedMinutes;
    }
    if (selected.length) {
      for (const { exercise } of selected) {
        const key = String(exercise._id ?? exercise.id ?? exercise.slug);
        usage.set(key, (usage.get(key) ?? 0) + 1);
      }
    }
    days.push({ selected, usedMinutes });
  }
  return days;
}

const usableSet = (set) => set?.completed === true && Number.isInteger(set.repetitions) && set.repetitions >= 0;

/**
 * Conservative, explainable project heuristic. Three recent completed observations with
 * comparable sets and unchanged load are required before suggesting one extra repetition.
 */
export function calculateExerciseProgression(exerciseLogs = []) {
  const records = [...exerciseLogs]
    .filter(({ completed, sets }) => completed === true && Array.isArray(sets) && sets.length > 0 && sets.every(usableSet))
    .sort((a, b) => new Date(a.recordedAt ?? a.date ?? 0) - new Date(b.recordedAt ?? b.date ?? 0));
  if (records.length < 3) return {
    available: false,
    reason: 'Progression suggestion unavailable: three completed exercise records with set and repetition data are needed.',
  };
  const recent = records.slice(-3);
  const signature = (record) => JSON.stringify(record.sets.map(({ repetitions, loadValue = null, loadUnit = null }) => ({ repetitions, loadValue, loadUnit })));
  const shapesMatch = recent.every(({ sets }) => sets.length === recent[0].sets.length);
  const loadsMatch = shapesMatch && recent.every(({ sets }) => sets.every((set, index) =>
    (set.loadValue ?? null) === (recent[0].sets[index].loadValue ?? null)
      && (set.loadUnit ?? null) === (recent[0].sets[index].loadUnit ?? null)));
  const latestTotals = recent.map(({ sets }) => sets.reduce((sum, set) => sum + set.repetitions, 0));
  if (!loadsMatch || latestTotals[2] < latestTotals[1] || latestTotals[1] < latestTotals[0]) return {
    available: false,
    reason: 'Progression suggestion unavailable: the latest three completed records do not show comparable sets with stable or increasing repetitions at the same recorded load.',
  };
  return {
    available: true,
    type: 'repetition-increase',
    addedRepetitionsPerSet: 1,
    loadValue: recent[2].sets[0].loadValue ?? null,
    loadUnit: recent[2].sets[0].loadUnit ?? null,
    reason: 'Project rule: after three comparable completed records with stable or increasing repetitions, consider one additional repetition per set while keeping the recorded load unchanged. This is optional guidance, not a medical or guaranteed result.',
    basedOnRecords: recent.map(({ recordedAt, date }) => recordedAt ?? date ?? null),
  };
}

/** Only safe catalog entries are assessed; callers must pass the injury-filtered safe set. */
export function buildProgressionSuggestions(safeExercises = [], logs = []) {
  return safeExercises.map((exercise) => {
    const id = String(exercise._id ?? exercise.id ?? exercise.slug);
    const exerciseLogs = logs.flatMap((record) => (record.exerciseLogs ?? [])
      .filter((log) => String(log.exerciseId?._id ?? log.exerciseId) === id)
      .map((log) => ({ ...log, recordedAt: log.recordedAt ?? record.date })));
    return {
      exerciseId: id,
      exerciseName: exercise.name,
      ...calculateExerciseProgression(exerciseLogs),
    };
  });
}
