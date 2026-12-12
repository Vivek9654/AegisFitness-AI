import Activity from '../models/Activity.js';
import DietPlan from '../models/DietPlan.js';
import Injury from '../models/Injury.js';
import Progress from '../models/Progress.js';
import Recommendation from '../models/Recommendation.js';
import User from '../models/User.js';
import Workout from '../models/Workout.js';
import { AppError } from '../middleware/errorHandler.js';
import { calculateActivitySummary, calculateCurrentStreak, calculateProgressTrends, serializeProgress } from './progressService.js';
import { serializeUser } from './authService.js';
import { normalizeFitnessGoal } from '../domain/fitnessGoals.js';
import { buildProgressAnalytics } from './progressAnalytics.js';

const dayKey = (value) => new Date(value).toISOString().slice(0, 10);

/** A conservative, transparent extrapolation from real measurement intervals and recent stored activity. */
export function buildProgressPreview({ records, fitnessGoal, latestDietPlan, now = new Date() }) {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const recentWeights = records
    .filter((entry) => Number.isFinite(entry.weightKg) && new Date(entry.date) >= cutoff && new Date(entry.date) <= now)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const recentActivity = records.filter((entry) => entry.completed && new Date(entry.date) >= cutoff && new Date(entry.date) <= now);
  const current = recentWeights.at(-1);
  const currentDietPlan = latestDietPlan && new Date(latestDietPlan.createdAt) >= cutoff;
  if (!fitnessGoal || !currentDietPlan || !current || recentActivity.length < 5 || recentWeights.length < 3 || new Date(current.date) < new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)) {
    return { available: false, reason: 'Record more activity and recent measurements, and save a current diet plan, to generate a meaningful preview.' };
  }

  const monthlyChanges = [];
  for (let index = 1; index < recentWeights.length; index += 1) {
    const previous = recentWeights[index - 1];
    const next = recentWeights[index];
    const days = (new Date(next.date) - new Date(previous.date)) / 86_400_000;
    if (days >= 3) monthlyChanges.push(((next.weightKg - previous.weightKg) / days) * 30);
  }
  if (!monthlyChanges.length || new Date(current.date) - new Date(recentWeights[0].date) < 14 * 86_400_000) {
    return { available: false, reason: 'Record measurements across at least two weeks to generate a data-based preview.' };
  }

  const projected = monthlyChanges.map((change) => current.weightKg + change);
  const low = Math.min(...projected);
  const high = Math.max(...projected);
  return {
    available: true,
    metric: 'weightKg',
    unit: 'kg',
    current: current.weightKg,
    currentDate: current.date,
    projectedRange: { low: Number(low.toFixed(1)), high: Number(high.toFixed(1)) },
    horizonDays: 30,
    method: 'The range extrapolates the smallest and largest observed 30-day-equivalent changes between recent, user-entered weight records. It is not a trained model and does not account for future behavior.',
    label: 'Projected estimate — not an actual result.',
  };
}

function eventForProgress(entry) {
  const activityName = entry.activityName ?? (entry.activityType === 'running' ? 'Running' : entry.activityType === 'yoga' ? 'Yoga' : entry.activityType === 'gym' ? 'Gym' : 'Progress');
  const details = [entry.distanceKm != null && `${entry.distanceKm} km`, entry.durationMinutes != null && `${entry.durationMinutes} min`].filter(Boolean).join(' · ');
  return { id: `progress-${entry._id}`, type: entry.activityType ?? 'progress', title: entry.completed ? `${activityName} completed` : `${activityName} progress recorded`, detail: details || 'Progress record saved', date: entry.createdAt ?? entry.date };
}

export async function getDashboard(userId, now = new Date()) {
  const [user, assessment, workout, dietPlan, progressEntries, progressRecordCount, assessmentCount, workoutCount, dietPlanCount, activeInjuries, recentWorkouts, recentDiets, recentInjuries, recentRecommendations] = await Promise.all([
    User.findById(userId).select('name email age gender height weight goal lifestyle dietPreference beforeAegisFit createdAt updatedAt').lean(),
    Activity.findOne({ userId }).sort({ createdAt: -1 }).lean(),
    Workout.findOne({ userId }).sort({ createdAt: -1 }).populate('days.mainWorkout', 'slug name estimatedMinutes category muscleGroup difficulty equipment').lean(),
    DietPlan.findOne({ userId }).sort({ createdAt: -1 }).lean(),
    Progress.find({ userId }).sort({ date: -1, _id: -1 }).limit(1000).populate('exerciseLogs.exerciseId', 'name slug').lean(),
    Progress.countDocuments({ userId }),
    Activity.countDocuments({ userId }),
    Workout.countDocuments({ userId }),
    DietPlan.countDocuments({ userId }),
    Injury.find({ userId, status: { $in: ['current', 'limitation'] } }).select('bodyPart status').lean(),
    Workout.find({ userId }).sort({ createdAt: -1 }).limit(5).select('goal createdAt').lean(),
    DietPlan.find({ userId }).sort({ createdAt: -1 }).limit(5).select('goal createdAt').lean(),
    Injury.find({ userId }).sort({ updatedAt: -1 }).limit(5).select('bodyPart updatedAt').lean(),
    Recommendation.find({ userId }).sort({ createdAt: -1 }).limit(5).select('type createdAt').lean(),
  ]);
  if (!user) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');

  const chronologicalProgress = [...progressEntries].sort((a, b) => new Date(a.date) - new Date(b.date) || String(a._id).localeCompare(String(b._id)));
  const trends = calculateProgressTrends(chronologicalProgress);
  const latestProgress = chronologicalProgress.at(-1) ?? null;
  const latestProgressData = latestProgress ? serializeProgress(latestProgress) : null;
  const profile = serializeUser(user);
  const normalizedGoal = normalizeFitnessGoal(assessment?.fitnessGoal ?? user.goal);
  const { briefing, analytics } = buildProgressAnalytics({ records: progressEntries, fitnessGoal: normalizedGoal, assessment, now, totalRecordCount: progressRecordCount, recordLimit: 1000 });
  const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7));
  const trainingDays = new Set(chronologicalProgress.filter((entry) => entry.completed && new Date(entry.date) >= weekStart && new Date(entry.date) <= now).map((entry) => dayKey(entry.date))).size;
  const firstWorkoutDay = workout?.days?.[0];

  const events = [
    ...progressEntries.map(eventForProgress),
    ...recentWorkouts.map((entry) => ({ id: `workout-${entry._id}`, type: 'workout-plan', title: 'Workout plan generated', detail: entry.goal, date: entry.createdAt })),
    ...recentDiets.map((entry) => ({ id: `diet-${entry._id}`, type: 'diet-plan', title: 'Diet plan generated', detail: entry.goal, date: entry.createdAt })),
    ...recentInjuries.map((entry) => ({ id: `injury-${entry._id}`, type: 'injury', title: 'Injury restriction updated', detail: entry.bodyPart, date: entry.updatedAt })),
    ...recentRecommendations.map((entry) => ({ id: `recommendation-${entry._id}`, type: 'recommendation', title: 'Recommendation generated', detail: entry.type, date: entry.createdAt })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 12);

  return {
    profile: {
      id: profile.id, name: profile.name, age: profile.age, gender: profile.gender,
      height: profile.height, weight: profile.weight, goal: profile.goal,
      dietPreference: profile.dietPreference, beforeAegisFit: profile.beforeAegisFit,
    },
    fitnessGoal: normalizedGoal,
    latestAssessment: assessment ? {
      id: String(assessment._id), activityName: assessment.activityName,
      activityCategory: assessment.activityCategory, fitnessGoal: normalizeFitnessGoal(assessment.fitnessGoal),
      skillLevel: assessment.skillLevel, daysPerWeek: assessment.daysPerWeek,
      hoursPerSession: assessment.hoursPerSession, availableEquipment: assessment.availableEquipment ?? [],
      createdAt: assessment.createdAt,
    } : null,
    latestWorkout: workout ? {
      id: String(workout._id), goal: normalizeFitnessGoal(workout.goal), skillLevel: workout.skillLevel,
      trainingDayCount: workout.days.length,
      exerciseCount: workout.days.reduce((total, day) => total + (day.mainWorkout?.length ?? 0), 0),
      estimatedDurationMinutes: workout.days.map(({ estimatedDurationMinutes }) => estimatedDurationMinutes),
      firstDay: firstWorkoutDay ? { name: firstWorkoutDay.day, exerciseNames: (firstWorkoutDay.mainWorkout ?? []).map(({ name }) => name).filter(Boolean), estimatedDurationMinutes: firstWorkoutDay.estimatedDurationMinutes } : null,
      createdAt: workout.createdAt,
    } : null,
    latestDietPlan: dietPlan ? {
      id: String(dietPlan._id), goal: normalizeFitnessGoal(dietPlan.goal), dietType: dietPlan.dietType,
      mealCount: dietPlan.meals.length, nutrition: dietPlan.nutrition,
      meals: dietPlan.meals.map(({ mealType, items }) => ({ mealType, itemCount: items.length, foodNames: items.map(({ foodNameSnapshot }) => foodNameSnapshot) })),
      createdAt: dietPlan.createdAt,
    } : null,
    progress: {
      recordCount: progressRecordCount,
      latest: latestProgressData,
      trends: trends.metrics,
      recent: progressEntries.slice(0, 10).map(serializeProgress),
    },
    activitySummary: calculateActivitySummary(progressEntries, now),
    trainingDaysThisWeek: trainingDays,
    currentStreakDays: calculateCurrentStreak(progressEntries, now),
    recentActivities: events,
    progressPreview: buildProgressPreview({ records: chronologicalProgress, fitnessGoal: normalizeFitnessGoal(assessment?.fitnessGoal ?? user.goal), latestDietPlan: dietPlan, now }),
    dailyBriefing: briefing,
    analytics,
    safety: { activeRestrictionCount: activeInjuries.length, activeRestrictions: activeInjuries.map(({ bodyPart, status }) => ({ bodyPart, status })) },
    activityCounts: { assessments: assessmentCount, workouts: workoutCount, dietPlans: dietPlanCount, progressRecords: progressRecordCount, activeRestrictions: activeInjuries.length },
  };
}
