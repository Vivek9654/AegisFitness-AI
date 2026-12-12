import Activity from '../models/Activity.js';
import Exercise from '../models/Exercise.js';
import Injury from '../models/Injury.js';
import InjuryRule from '../models/InjuryRule.js';
import Workout from '../models/Workout.js';
import Progress from '../models/Progress.js';
import { AppError } from '../middleware/errorHandler.js';
import { filterExercisesByInjury } from './injurySafetyFilter.js';
import { EXERCISE_GOAL_TERMS, normalizeFitnessGoal } from '../domain/fitnessGoals.js';
import { buildProgressionSuggestions, buildWeeklySelections } from './workoutProgression.js';

const goalExact = {
  'general-fitness': 'general fitness', 'weight-management': 'weight management',
  'muscle-gain': 'strength', strength: 'strength', 'endurance-cardio': 'performance',
  'mobility-flexibility': 'mobility', 'athletic-performance': 'performance',
  'weight-gain': 'strength', 'balance-coordination': 'balance',
  'consistency-habit-building': 'general fitness',
};
const activityFamilies = {
  'team-sport': ['cricket', 'football', 'basketball'],
  'racket-sport': ['badminton', 'tennis'],
  aquatic: ['swimming'], endurance: ['running', 'cycling'], fitness: ['gym', 'yoga'], 'combat-sport': ['martial-arts'],
};

const normalize = (value) => {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized.endsWith('fitness') ? normalized : normalized.replace(/s$/, '');
};

export function selectEligibleCandidates(exercises, assessment) {
  const equipment = new Set((assessment.availableEquipment ?? []).map(normalize));
  const sessionMinutes = Math.floor(assessment.hoursPerSession * 60);
  const mainMinutes = sessionMinutes - 6;
  const goal = normalizeFitnessGoal(assessment.fitnessGoal);
  const allowedGoals = EXERCISE_GOAL_TERMS[goal] ?? [];
  const familyActivities = activityFamilies[assessment.activityCategory] ?? [];
  return exercises.filter((exercise) => {
    const goals = (exercise.goals ?? []).map(normalize);
    const compatibleActivity = exercise.activityTypes?.includes(assessment.activityName)
      || exercise.activityTypes?.some((activity) => familyActivities.includes(activity));
    const compatibleSkill = exercise.skillLevels?.includes(assessment.skillLevel);
    const hasEquipment = (exercise.equipment ?? []).every((required) => equipment.has(normalize(required)));
    return compatibleActivity && compatibleSkill && goals.some((goal) => allowedGoals.includes(goal))
      && hasEquipment && exercise.estimatedMinutes <= mainMinutes;
  });
}

export function rankSafeCandidates(safeExercises, assessment) {
  const mainMinutes = Math.floor(assessment.hoursPerSession * 60) - 6;
  const goal = normalizeFitnessGoal(assessment.fitnessGoal);
  return safeExercises.map((exercise) => {
    const reasons = [];
    const normalizedGoals = exercise.goals.map(normalize);
    const exactGoal = goalExact[goal];
    const goalScore = exactGoal && normalizedGoals.includes(exactGoal) ? 40 : 25;
    reasons.push(exactGoal && normalizedGoals.includes(exactGoal) ? 'Matches the selected fitness goal.' : `Compatible with ${goal?.replaceAll('-', ' ') ?? 'the supported fitness goal'}.`);
    const activityScore = exercise.activityTypes.includes(assessment.activityName) ? 30 : 20;
    reasons.push(exercise.activityTypes.includes(assessment.activityName) ? 'Matches the selected activity.' : `Supports the ${assessment.activityCategory.replaceAll('-', ' ')} activity category.`);
    const skillScore = exercise.difficulty === assessment.skillLevel ? 20 : 15;
    reasons.push(`Suitable for ${assessment.skillLevel} experience.`);
    const equipmentScore = exercise.equipment.length ? 8 : 10;
    reasons.push(exercise.equipment.length ? 'Required equipment is available.' : 'No equipment required.');
    const timeScore = Math.max(1, 10 - Math.floor((exercise.estimatedMinutes / mainMinutes) * 5));
    reasons.push(`Estimated ${exercise.estimatedMinutes} minutes fits the session time.`);
    return { exercise, score: goalScore + activityScore + skillScore + equipmentScore + timeScore, reasons };
  }).sort((a, b) => b.score - a.score || a.exercise.slug.localeCompare(b.exercise.slug));
}

/** History adjustments are deterministic and run only on candidates already passed through injury filtering. */
export function rankAdaptiveCandidates(safeExercises, assessment, history = {}) {
  const base = rankSafeCandidates(safeExercises, assessment);
  const hasHistory = Boolean(history.hasHistory);
  return base.map((entry) => {
    const key = String(entry.exercise._id ?? entry.exercise.id ?? entry.exercise.slug);
    const usage = history.exerciseUsage?.[key] ?? 0;
    const completedUsage = history.completedExerciseUsage?.[key] ?? 0;
    const historyPenalty = Math.min(24, usage * 8 + completedUsage * 6);
    const noveltyBonus = hasHistory && usage === 0 ? 3 : 0;
    const reasons = [...entry.reasons];
    if (hasHistory) {
      reasons.push(usage === 0 ? 'Not used in the recent workout history; favored when otherwise suitable.' : `Recent-use adjustment: ${usage} recent workout(s) included this exercise.`);
      if (completedUsage > 0) reasons.push(`Recorded completion history: ${completedUsage} linked completed workout(s) included this exercise.`);
    }
    return { ...entry, baseScore: entry.score, historyPenalty, noveltyBonus, score: Math.max(0, entry.score - historyPenalty + noveltyBonus), reasons };
  }).sort((a, b) => b.score - a.score || a.exercise.slug.localeCompare(b.exercise.slug));
}

async function getWorkoutHistoryContext(userId, adaptive) {
  if (!adaptive) return { hasHistory: false, exerciseUsage: {}, completedExerciseUsage: {}, snapshot: null };
  const previous = await Workout.find({ userId }).sort({ createdAt: -1 }).limit(5).select('days.mainWorkout createdAt').lean();
  const usage = new Map();
  for (const workout of previous) {
    for (const day of workout.days ?? []) for (const exerciseId of day.mainWorkout ?? []) {
      const key = String(exerciseId);
      usage.set(key, (usage.get(key) ?? 0) + 1);
    }
  }
  const recentIds = previous.map(({ _id }) => _id);
  const completedLogs = recentIds.length
    ? await Progress.find({ userId, completed: true, workoutId: { $in: recentIds } }).select('workoutId').lean()
    : [];
  const progressRecords = await Progress.find({ userId }).sort({ date: -1, _id: -1 }).limit(10)
    .select('date workoutId completed repetitions durationMinutes weightKg measurements').lean();
  const completedWorkoutIds = new Set(completedLogs.map(({ workoutId }) => String(workoutId)));
  const completedUsage = new Map();
  for (const workout of previous) if (completedWorkoutIds.has(String(workout._id))) {
    for (const day of workout.days ?? []) for (const exerciseId of day.mainWorkout ?? []) {
      const key = String(exerciseId);
      completedUsage.set(key, (completedUsage.get(key) ?? 0) + 1);
    }
  }
  const toRecord = (map) => Object.fromEntries(map);
  return {
    hasHistory: previous.length > 0,
    exerciseUsage: toRecord(usage),
    completedExerciseUsage: toRecord(completedUsage),
    snapshot: {
      historyAvailable: previous.length > 0,
      recentWorkoutCount: previous.length,
      recentWorkoutIds: previous.map(({ _id }) => String(_id)),
      completedWorkoutCount: completedWorkoutIds.size,
      recentExerciseUsage: toRecord(usage),
      completedExerciseUsage: toRecord(completedUsage),
      recentRecordedProgress: progressRecords.map(({ date, workoutId, completed, repetitions, durationMinutes, weightKg, measurements }) => ({
        date, workoutId: workoutId ? String(workoutId) : null, completed,
        ...(repetitions !== undefined ? { repetitions } : {}),
        ...(durationMinutes !== undefined ? { durationMinutes } : {}),
        ...(weightKg !== undefined ? { weightKg } : {}),
        ...(measurements ? { measurements: measurements instanceof Map ? Object.fromEntries(measurements) : measurements } : {}),
      })),
      scoring: 'Base goal/activity/skill/equipment/time score; subtract up to 24 points for recent reuse; add 3 points to unused candidates when workout history exists. Completed-use penalties are stronger. This is a project rule, not a trained model.',
    },
  };
}

/** Pipeline contract: hard safety filtering is complete before ranker receives candidates. */
export function buildSafeRankingPipeline(exercises, injuries, rules, assessment, ranker = rankSafeCandidates) {
  if (!normalizeFitnessGoal(assessment?.fitnessGoal)) {
    throw new AppError('The saved fitness goal is unsupported. Submit an assessment with a supported goal.', 422, 'UNSUPPORTED_FITNESS_GOAL');
  }
  const eligible = selectEligibleCandidates(exercises, assessment);
  const safety = filterExercisesByInjury(eligible, injuries, rules);
  const ranked = ranker(safety.safe, assessment);
  return { eligible, safety, ranked };
}

export function buildSafetyExclusionDecisions(excluded, safeExercises) {
  const safeBySlug = new Map(safeExercises.map((exercise) => [exercise.slug, exercise]));
  return excluded.map(({ exercise, conflicts, reasons, matchedRules }) => {
    const mappedSlugs = [...new Set(matchedRules.flatMap((rule) => rule.alternativeExerciseSlugs ?? []))];
    const safeAlternatives = mappedSlugs.map((slug) => safeBySlug.get(slug)).filter(Boolean);
    return {
      exerciseId: String(exercise._id ?? exercise.id ?? exercise.slug),
      exerciseName: exercise.name,
      conflicts,
      reasons: reasons.length ? reasons : ['Conflicts with a user-selected restriction.'],
      safeAlternatives: safeAlternatives.map(({ _id, id, slug, name }) => ({ exerciseId: String(_id ?? id ?? slug), slug, name })),
      alternativeAvailable: safeAlternatives.length > 0,
      alternativeMessage: safeAlternatives.length ? undefined : 'No supported alternative passed the same activity, goal, skill, equipment, time, and injury filters.',
    };
  });
}

export async function generateWorkout(userId, { adaptive = false } = {}) {
  const assessment = await Activity.findOne({ userId }).sort({ createdAt: -1 }).lean();
  if (!assessment) throw new AppError('Submit a fitness assessment before generating a workout.', 409, 'ASSESSMENT_REQUIRED');
  const [exercises, injuries, rules, history] = await Promise.all([
    Exercise.find({}).lean(),
    Injury.find({ userId, status: { $in: ['current', 'limitation'] } }).lean(),
    InjuryRule.find({}).lean(),
    getWorkoutHistoryContext(userId, adaptive),
  ]);
  const ranker = adaptive
    ? (safe, currentAssessment) => rankAdaptiveCandidates(safe, currentAssessment, history)
    : rankSafeCandidates;
  const { eligible, safety, ranked } = buildSafeRankingPipeline(exercises, injuries, rules, assessment, ranker);
  if (!ranked.length) throw new AppError('No safe exercises match this assessment and session. Update equipment or training preferences before retrying.', 422, 'NO_SAFE_EXERCISES');

  const duration = Math.floor(assessment.hoursPerSession * 60);
  const mainBudget = duration - 6;
  // Progression history is queried and evaluated only for exercises that survived the hard injury filter.
  const safeIds = safety.safe.map(({ _id }) => _id);
  const exerciseProgress = safeIds.length
    ? await Progress.find({ userId, completed: true, 'exerciseLogs.exerciseId': { $in: safeIds } }).sort({ date: -1 }).limit(100).select('date exerciseLogs').lean()
    : [];
  const progressionSuggestions = buildProgressionSuggestions(safety.safe, exerciseProgress);
  const excludedUnsafe = buildSafetyExclusionDecisions(safety.excluded, safety.safe);
  const dailyPlan = [];
  const weeklySelections = buildWeeklySelections(ranked, assessment.daysPerWeek, mainBudget);
  if (!weeklySelections.some(({ selected }) => selected.length)) throw new AppError('No safe exercise fits the available training time.', 422, 'NO_SAFE_EXERCISES');
  const fitnessGoal = normalizeFitnessGoal(assessment.fitnessGoal);
  for (let index = 0; index < assessment.daysPerWeek; index += 1) {
    const { selected, usedMinutes } = weeklySelections[index];
    dailyPlan.push({
      day: `Day ${index + 1}`,
      warmUp: 'Begin with 3 minutes of gentle, comfortable movement.',
      mainWorkout: selected.map(({ exercise }) => exercise._id),
      selectionReasons: selected.map(({ exercise, score, reasons }) => ({ exerciseId: exercise._id, score, reasons })),
      coolDown: 'Finish with 3 minutes of gentle movement and stop if you experience pain.',
      estimatedDurationMinutes: 6 + usedMinutes,
      note: selected.length ? 'Use controlled movements and adapt or stop if discomfort occurs.' : 'No distinct safe catalog selection fit this session budget; review assessment time and equipment preferences.',
    });
  }
  const workout = await Workout.create({
    userId, activityId: assessment._id, skillLevel: assessment.skillLevel, goal: fitnessGoal,
    days: dailyPlan,
    safetyNotes: safety.restrictedTags.length ? ['Injury restrictions were applied as hard filters before ranking.', 'This generated plan is informational and does not replace professional care.'] : ['A user-reported injury rule was not active; stop if any movement causes discomfort.'],
    recommendationSnapshot: {
      algorithmVersion: adaptive ? 'phase9-adaptive-rule-based-v1' : 'phase5-rule-based-v1', generatedAt: new Date().toISOString(),
      assessment: { activityName: assessment.activityName, activityCategory: assessment.activityCategory, fitnessGoal, skillLevel: assessment.skillLevel, classificationExplanation: assessment.classificationExplanation, experienceYears: assessment.experienceYears, previousInjury: assessment.previousInjury, daysPerWeek: assessment.daysPerWeek, hoursPerSession: assessment.hoursPerSession, availableEquipment: assessment.availableEquipment ?? [], preferredTrainingLocation: assessment.preferredTrainingLocation ?? null },
      activeInjuryRestrictions: injuries.map(({ _id, bodyPart, ruleKey, status, restrictions }) => ({ injuryId: String(_id), bodyPart, ruleKey, status, restrictions: restrictions ?? [] })),
      appliedInjuryRestrictions: safety.restrictedTags,
      eligibleExerciseIds: eligible.map(({ _id }) => String(_id)),
      excludedUnsafe,
      rankedSafeCandidates: ranked.map(({ exercise, score }) => ({ exerciseId: String(exercise._id), score })),
      ...(adaptive ? { adaptation: history.snapshot, rankingFactors: ranked.map(({ exercise, baseScore, historyPenalty, noveltyBonus, score, reasons }) => ({ exerciseId: String(exercise._id), baseScore, historyPenalty, noveltyBonus, score, reasons })) } : {}),
      sessionBudgetMinutes: duration,
      weeklyPlanRule: 'Each day is selected from the injury-filtered, ranked candidate set. Reuse is penalized so suitable alternatives rotate; safe reuse is allowed when the eligible catalog is limited.',
      progressionSuggestions,
    },
  });
  return Workout.findById(workout._id).populate('days.mainWorkout', 'slug name category muscleGroup difficulty equipment estimatedMinutes instructions').populate('days.selectionReasons.exerciseId', 'slug name').lean();
}

export async function listWorkouts(userId, limit) {
  return Workout.find({ userId }).select('-recommendationSnapshot').sort({ createdAt: -1 }).limit(limit)
    .populate('days.mainWorkout', 'slug name category muscleGroup difficulty estimatedMinutes').lean();
}

export async function getWorkout(userId, workoutId) {
  const workout = await Workout.findOne({ _id: workoutId, userId })
    .populate('days.mainWorkout', 'slug name category muscleGroup difficulty equipment estimatedMinutes instructions')
    .populate('days.selectionReasons.exerciseId', 'slug name').lean();
  if (!workout) throw new AppError('Workout was not found.', 404, 'WORKOUT_NOT_FOUND');
  return workout;
}
