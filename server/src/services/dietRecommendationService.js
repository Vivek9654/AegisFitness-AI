import Activity from '../models/Activity.js';
import DietPlan from '../models/DietPlan.js';
import Food from '../models/Food.js';
import User from '../models/User.js';
import Progress from '../models/Progress.js';
import { AppError } from '../middleware/errorHandler.js';
import { hasSourcedNutrition, matchesAllergenExclusions, matchesDietPreference } from './foodCatalogService.js';
import { calculateDailyNutrition } from './nutritionCalculationService.js';
import { normalizeFitnessGoal } from '../domain/fitnessGoals.js';
import { nutritionProvenance } from '../domain/nutritionMetadata.js';

const mealDistribution = [
  { mealType: 'breakfast', share: 0.25 },
  { mealType: 'lunch', share: 0.35 },
  { mealType: 'snack', share: 0.10 },
  { mealType: 'dinner', share: 0.30 },
];
const servingOptions = [25, 50, 75, 100, 125, 150];

export function findSupportedSubstitutions(food, candidates, mealType, dietType, allergenExclusions = []) {
  const groupFor = (entry) => entry?.substitutionGroup
    ?? (entry?.foodCategory === 'pulse' ? 'dry-pulse' : entry?.foodCategory === 'cereal' ? 'dry-cereal' : null);
  const substitutionGroup = groupFor(food);
  if (!substitutionGroup) return [];
  return candidates.filter((candidate) => candidate.slug !== food.slug
    && groupFor(candidate) === substitutionGroup
    && candidate.mealTypes?.includes(mealType)
    && matchesDietPreference(candidate, dietType)
    && matchesAllergenExclusions(candidate, allergenExclusions)
    && hasSourcedNutrition(candidate))
    .map((candidate) => ({
      foodId: candidate._id,
      foodName: candidate.name,
      foodSlug: candidate.slug,
      source: candidate.nutrition.source,
      servingSizeGrams: candidate.nutrition.servingSizeGrams,
      note: 'Supported catalog alternative; recalculate the portion from this food’s own sourced nutrient values.',
    }));
}

function entryNutrition(food, servingGrams) {
  const scale = servingGrams / food.nutrition.servingSizeGrams;
  return {
    caloriesKcal: Number((food.nutrition.caloriesKcal * scale).toFixed(2)),
    proteinGrams: Number((food.nutrition.proteinGrams * scale).toFixed(2)),
    carbohydrateGrams: Number((food.nutrition.carbohydrateGrams * scale).toFixed(2)),
    fatGrams: Number((food.nutrition.fatGrams * scale).toFixed(2)),
  };
}

function planMeal(foods, mealType, share, targets, goal, priorUsage, allergenExclusions, dietType) {
  const candidates = foods.filter((food) => food.mealTypes?.includes(mealType));
  if (!candidates.length) throw new AppError(`No sourced foods are available for ${mealType}.`, 422, 'MEAL_CATALOG_INSUFFICIENT');
  const calorieTarget = targets.targetCaloriesKcal * share;
  const proteinTarget = targets.targetProteinGrams * share;
  const proteinWeight = ['muscle-gain', 'athletic-performance'].includes(goal) ? 0.55 : 0.35;
  let best;
  const combinations = candidates.map((food) => [food]);
  for (let i = 0; i < candidates.length; i += 1) {
    for (let j = i + 1; j < candidates.length; j += 1) combinations.push([candidates[i], candidates[j]]);
  }
  for (const combination of combinations) {
    for (const firstServing of servingOptions) {
      const secondServings = combination.length === 1 ? [0] : servingOptions;
      for (const secondServing of secondServings) {
        const servings = combination.length === 1 ? [firstServing] : [firstServing, secondServing];
        const values = combination.map((food, index) => entryNutrition(food, servings[index]));
        const calories = values.reduce((sum, item) => sum + item.caloriesKcal, 0);
        const protein = values.reduce((sum, item) => sum + item.proteinGrams, 0);
        const calorieError = Math.abs(calories - calorieTarget) / Math.max(calorieTarget, 1);
        const proteinError = Math.abs(protein - proteinTarget) / Math.max(proteinTarget, 1);
        const reusePenalty = combination.reduce((sum, food) => sum + (priorUsage.get(food.slug) ?? 0) * 0.025, 0);
        const servingPenalty = servings.reduce((sum, grams) => sum + (grams > 125 ? (grams - 125) / 1000 : 0), 0);
        const score = calorieError * (1 - proteinWeight) + proteinError * proteinWeight + reusePenalty + servingPenalty;
        if (!best || score < best.score) best = { score, combination, servings, values, calories, protein };
      }
    }
  }
  const selectedPriorUsage = best.combination.map((food) => ({ foodId: String(food._id), foodName: food.name, priorPlanAndEarlierMealUseCount: priorUsage.get(food.slug) ?? 0 }));
  best.combination.forEach((food) => priorUsage.set(food.slug, (priorUsage.get(food.slug) ?? 0) + 1));
  return {
    meal: {
      mealType,
      foods: best.combination.map(({ _id }) => _id),
      items: best.combination.map((food, index) => ({
        foodId: food._id,
        foodNameSnapshot: food.name,
        foodSlugSnapshot: food.slug,
        servingGrams: best.servings[index],
        servingDescription: `${best.servings[index]} g dry/raw edible portion; weigh before cooking.`,
        nutrition: best.values[index],
        source: food.nutrition.source,
        provenance: nutritionProvenance(food),
        substitutions: findSupportedSubstitutions(food, foods, mealType, dietType, allergenExclusions),
      })),
      totals: {
      caloriesKcal: Number(best.values.reduce((sum, item) => sum + item.caloriesKcal, 0).toFixed(2)),
      proteinGrams: Number(best.values.reduce((sum, item) => sum + item.proteinGrams, 0).toFixed(2)),
      carbohydrateGrams: Number(best.values.reduce((sum, item) => sum + item.carbohydrateGrams, 0).toFixed(2)),
      fatGrams: Number(best.values.reduce((sum, item) => sum + item.fatGrams, 0).toFixed(2)),
      },
    },
    selection: {
      mealType,
      objectiveScore: Number(best.score.toFixed(4)),
      selectedFoods: selectedPriorUsage,
      objective: 'Minimize weighted relative calorie and protein target error plus a 0.025 penalty per prior/current-plan use and a small large-serving penalty. Lower is better; values are project heuristics, not model accuracy.',
    },
  };
}

function sumMeals(meals) {
  return ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams'].reduce((totals, field) => {
    totals[field] = Number(meals.reduce((sum, meal) => sum + meal.totals[field], 0).toFixed(2));
    return totals;
  }, {});
}

export async function generateDietPlan(userId, input = {}, { adaptive = false } = {}) {
  const [user, assessment, latestRecordedWeight] = await Promise.all([
    User.findById(userId).select('age gender height weight goal dietPreference allergenExclusions').lean(),
    Activity.findOne({ userId }).sort({ createdAt: -1 }).lean(),
    adaptive ? Progress.findOne({ userId, weightKg: { $exists: true } }).sort({ date: -1, _id: -1 }).select('weightKg date').lean() : null,
  ]);
  if (!user) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');
  if (!assessment) throw new AppError('Submit a fitness assessment before generating a diet plan.', 409, 'ASSESSMENT_REQUIRED');
  const goal = normalizeFitnessGoal(input.goal ?? assessment.fitnessGoal);
  if (!goal) throw new AppError('The saved fitness goal is unsupported. Submit an assessment with a supported goal.', 422, 'UNSUPPORTED_FITNESS_GOAL');
  const dietType = input.dietType ?? user.dietPreference;
  const allergenExclusions = [...new Set(input.allergenExclusions ?? user.allergenExclusions ?? [])];
  if (!dietType) throw new AppError('Set a dietary preference in the profile or provide one for this plan.', 422, 'DIETARY_PREFERENCE_REQUIRED');
  const calculationWeight = latestRecordedWeight?.weightKg ?? user.weight;
  const targets = calculateDailyNutrition({
    age: user.age, gender: user.gender, height: user.height, weight: calculationWeight,
    daysPerWeek: assessment.daysPerWeek, hoursPerSession: assessment.hoursPerSession, goal,
  });

  const catalog = await Food.find({}).sort({ slug: 1 }).lean();
  const dietCompatibleFoods = catalog.filter((food) => matchesDietPreference(food, dietType));
  const allergenCompatibleFoods = dietCompatibleFoods.filter((food) => matchesAllergenExclusions(food, allergenExclusions));
  if (allergenExclusions.length && !allergenCompatibleFoods.length) {
    throw new AppError('The catalog has no foods with complete allergen declarations for the selected exclusions. No meal was generated.', 422, 'ALLERGEN_DATA_UNAVAILABLE');
  }
  const quantitativeFoods = allergenCompatibleFoods.filter(hasSourcedNutrition);
  if (!quantitativeFoods.length) {
    throw new AppError('No dietary-compatible foods have complete sourced nutrition values.', 422, 'NUTRITION_DATA_UNAVAILABLE');
  }
  const priorUsage = new Map();
  const previousPlans = adaptive
    ? await DietPlan.find({ userId }).sort({ createdAt: -1 }).limit(5).select('meals.items.foodId meals.foods').lean()
    : [];
  if (adaptive) {
    const foodById = new Map(quantitativeFoods.map((food) => [String(food._id), food]));
    for (const plan of previousPlans) {
      for (const meal of plan.meals ?? []) {
        const priorFoods = [...(meal.items ?? []).map(({ foodId }) => foodId), ...(meal.foods ?? [])];
        for (const id of priorFoods) {
          const food = foodById.get(String(id));
          if (food) priorUsage.set(food.slug, (priorUsage.get(food.slug) ?? 0) + 1);
        }
      }
    }
  }
  const historyFoodUsage = Object.fromEntries(priorUsage);
  const mealResults = mealDistribution.map(({ mealType, share }) => planMeal(quantitativeFoods, mealType, share, targets, goal, priorUsage, allergenExclusions, dietType));
  const meals = mealResults.map(({ meal }) => meal);
  const selectionScoring = mealResults.map(({ selection }) => selection);
  const totals = sumMeals(meals);
  const calorieCoverage = totals.caloriesKcal / targets.targetCaloriesKcal;
  const proteinCoverage = totals.proteinGrams / targets.targetProteinGrams;
  const notes = [targets.calculationLabel, 'Food amounts use sourced dry/raw ingredient values and stated gram portions; prepared-dish values are not inferred.', 'This project output is not medical nutrition treatment. Check ingredient labels and preparation details before use.'];
  if (allergenExclusions.length) notes.push('Only catalog items marked with complete allergen declarations passed the selected exclusions; catalog declarations do not assess cross-contact or replace package-label checks.');
  if (calorieCoverage < 0.8 || calorieCoverage > 1.2 || proteinCoverage < 0.8) {
    notes.push('Available sourced foods do not closely cover the calculated daily targets; the displayed totals are the selected foods only.');
  }
  const plan = await DietPlan.create({
    userId,
    goal,
    dietType,
    allergenExclusions,
    meals,
    nutrition: {
      source: 'Per-item IFCT 2017 sources shown on each serving; meal and daily totals are calculated from those sourced values.',
      ...totals,
      targetCaloriesKcal: targets.targetCaloriesKcal,
      targetProteinGrams: targets.targetProteinGrams,
      targetCarbohydrateGrams: targets.targetCarbohydrateGrams,
      targetFatGrams: targets.targetFatGrams,
    },
    inputSnapshot: {
      generatedAt: new Date().toISOString(),
      profile: { age: user.age, gender: user.gender, heightCm: user.height, weightKg: user.weight },
      ...(adaptive ? { progressContext: latestRecordedWeight ? { weightKg: latestRecordedWeight.weightKg, recordedAt: latestRecordedWeight.date, usedForNutritionCalculation: true } : { weightKg: null, usedForNutritionCalculation: false } } : {}),
      assessment: { activityName: assessment.activityName, activityCategory: assessment.activityCategory, skillLevel: assessment.skillLevel, daysPerWeek: assessment.daysPerWeek, hoursPerSession: assessment.hoursPerSession, fitnessGoal: normalizeFitnessGoal(assessment.fitnessGoal) },
      requestedGoal: goal,
      dietType,
      allergenExclusions,
      calculations: targets,
      selectedFoods: meals.flatMap(({ items }) => items.map(({ foodId, foodNameSnapshot, servingGrams, source }) => ({ foodId: String(foodId), foodName: foodNameSnapshot, servingGrams, source }))),
      ...(adaptive ? {
        adaptation: {
          historyAvailable: previousPlans.length > 0,
          previousDietPlansConsidered: previousPlans.length,
          recentFoodUse: historyFoodUsage,
          scoring: selectionScoring,
          note: 'Only existing diet plans and source-qualified catalog nutrition were used. Dietary preference and sourced-data eligibility remain hard filters; prior-use adjustments only affect selection among eligible combinations.',
        },
      } : {}),
      totals,
      targetCoverage: { caloriesRatio: Number(calorieCoverage.toFixed(3)), proteinRatio: Number(proteinCoverage.toFixed(3)) },
      notes,
    },
  });
  return getDietPlan(userId, String(plan._id));
}

const foodProjection = 'slug name foodCategory dietTypes nutrition';

export async function listDietPlans(userId, limit) {
  return DietPlan.find({ userId }).sort({ createdAt: -1 }).limit(limit)
    .populate('meals.items.foodId', foodProjection).populate('meals.foods', foodProjection).lean();
}

export async function getDietPlan(userId, dietPlanId) {
  const plan = await DietPlan.findOne({ _id: dietPlanId, userId })
    .populate('meals.items.foodId', foodProjection).populate('meals.foods', foodProjection).lean();
  if (!plan) throw new AppError('Diet plan was not found.', 404, 'DIET_PLAN_NOT_FOUND');
  return plan;
}
