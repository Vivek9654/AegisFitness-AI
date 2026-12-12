import Recommendation from '../models/Recommendation.js';
import User from '../models/User.js';
import { AppError } from '../middleware/errorHandler.js';
import { generateWorkout } from './workoutRecommendationService.js';
import { generateDietPlan } from './dietRecommendationService.js';

const idOf = (value) => String(value?._id ?? value?.id ?? value);

export async function createWorkoutRecommendation(userId) {
  const workout = await generateWorkout(userId, { adaptive: true });
  const profile = await User.findById(userId).select('age gender height weight goal dietPreference').lean();
  const ranked = new Map((workout.recommendationSnapshot?.rankingFactors ?? []).map((entry) => [entry.exerciseId, entry]));
  const selectedItems = [];
  const seen = new Set();
  for (const day of workout.days ?? []) for (const exercise of day.mainWorkout ?? []) {
    const id = idOf(exercise);
    if (seen.has(id)) continue;
    seen.add(id);
    const details = ranked.get(id);
    selectedItems.push({ itemType: 'exercise', itemId: exercise._id, rank: selectedItems.length + 1, score: details?.score ?? 0, reasons: details?.reasons ?? [], safetyNotes: workout.safetyNotes ?? [] });
  }
  const recommendation = await Recommendation.create({
    userId, type: 'workout', items: selectedItems,
    inputSnapshot: {
      recommendationVersion: 'phase9-adaptive-workout-v1', workoutId: String(workout._id),
      profileContext: profile ? { age: profile.age, gender: profile.gender, heightCm: profile.height, weightKg: profile.weight, goal: profile.goal, dietPreference: profile.dietPreference } : null,
      workoutSnapshot: workout.recommendationSnapshot,
      selectedItems: selectedItems.map((item) => {
        const exercise = (workout.days ?? []).flatMap(({ mainWorkout }) => mainWorkout ?? []).find((entry) => idOf(entry) === idOf(item.itemId));
        return { itemId: idOf(item.itemId), slug: exercise?.slug, name: exercise?.name, rank: item.rank, score: item.score, reasons: item.reasons };
      }),
    },
  });
  return { recommendation: recommendation.toObject(), workout };
}

export async function createDietRecommendation(userId, input = {}) {
  const dietPlan = await generateDietPlan(userId, input, { adaptive: true });
  const scoringByMeal = new Map((dietPlan.inputSnapshot?.adaptation?.scoring ?? []).map((entry) => [entry.mealType, entry]));
  const selectedItems = [];
  const seen = new Set();
  const selectedSnapshot = [];
  for (const meal of dietPlan.meals ?? []) for (const item of meal.items ?? []) {
    const food = item.foodId;
    const foodId = idOf(food);
    const key = `${meal.mealType}:${foodId}`;
    const scoreData = scoringByMeal.get(meal.mealType);
    const objectiveScore = scoreData?.objectiveScore ?? 0;
    const usage = scoreData?.selectedFoods?.find((selected) => selected.foodId === foodId)?.priorPlanAndEarlierMealUseCount ?? 0;
    const reasons = [
      `Eligible for the selected ${dietPlan.dietType} dietary preference.`,
      'Uses catalog nutrition values with a recorded source.',
      `Selected by minimizing the meal calorie/protein target error${usage ? ` with a prior-use adjustment based on ${usage} prior-plan or earlier-meal selection(s)` : ''}.`,
    ];
    if (!seen.has(key)) {
      seen.add(key);
      selectedItems.push({ itemType: 'food', itemId: food?._id ?? foodId, rank: selectedItems.length + 1, score: Number((100 / (1 + Math.max(0, objectiveScore))).toFixed(2)), reasons });
    }
    selectedSnapshot.push({ mealType: meal.mealType, foodId, name: item.foodNameSnapshot, servingGrams: item.servingGrams, source: item.source, score: objectiveScore, reasons });
  }
  const recommendation = await Recommendation.create({
    userId, type: 'diet', items: selectedItems,
    inputSnapshot: {
      recommendationVersion: 'phase9-adaptive-diet-v1', dietPlanId: String(dietPlan._id),
      dietPlanSnapshot: dietPlan.inputSnapshot,
      selectedItems: selectedSnapshot,
      scoringFactors: ['diet preference and sourced nutrition eligibility are hard filters', 'weighted relative calorie and protein target error', 'previous diet-plan food reuse penalty', 'large-serving penalty'],
    },
  });
  return { recommendation: recommendation.toObject(), dietPlan };
}

export async function listRecommendations(userId, { type, limit = 50 } = {}) {
  return Recommendation.find({ userId, ...(type ? { type } : {}) }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
}

export async function getRecommendation(userId, recommendationId) {
  const recommendation = await Recommendation.findOne({ _id: recommendationId, userId }).lean();
  if (!recommendation) throw new AppError('Recommendation was not found.', 404, 'RECOMMENDATION_NOT_FOUND');
  return recommendation;
}
