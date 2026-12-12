import { AppError } from '../middleware/errorHandler.js';
import { normalizeFitnessGoal } from '../domain/fitnessGoals.js';

const activityFactors = [
  { maxWeeklyHours: 1.5, factor: 1.2, label: 'low (up to 1.5 training hours/week)' },
  { maxWeeklyHours: 3.5, factor: 1.375, label: 'light (over 1.5 to 3.5 training hours/week)' },
  { maxWeeklyHours: 6, factor: 1.55, label: 'moderate (over 3.5 to 6 training hours/week)' },
  { maxWeeklyHours: 8.5, factor: 1.725, label: 'high (over 6 to 8.5 training hours/week)' },
  { maxWeeklyHours: Infinity, factor: 1.9, label: 'very high (over 8.5 training hours/week)' },
];

const roundTo = (value, places = 1) => Number(value.toFixed(places));

/**
 * Project estimate. REE equation source: Mifflin et al. 1990, PMID 2305711,
 * DOI 10.1093/ajcn/51.2.241. It was derived in adults ages 19-78.
 * Activity tiers, goal adjustments and macro split are explicit project rules,
 * not clinical guidance or a validated prescription.
 */
export function calculateDailyNutrition({ age, gender, height, weight, daysPerWeek, hoursPerSession, goal }) {
  const numericInputs = { age, height, weight, daysPerWeek, hoursPerSession };
  const missing = Object.entries(numericInputs).filter(([, value]) => !Number.isFinite(value)).map(([field]) => field);
  if (!String(gender ?? '').trim()) missing.push('gender');
  if (!String(goal ?? '').trim()) missing.push('goal');
  if (missing.length) throw new AppError(`Missing nutrition inputs: ${missing.join(', ')}.`, 422, 'NUTRITION_INPUT_REQUIRED');
  if (age < 19 || age > 78 || height < 100 || height > 260 || weight < 30 || weight > 300) {
    throw new AppError('The project estimate requires an adult profile within its configured age, height, and weight ranges.', 422, 'NUTRITION_PROFILE_UNSUPPORTED');
  }
  const normalizedGender = String(gender).trim().toLowerCase();
  let genderConstant;
  if (['male', 'man', 'm'].includes(normalizedGender)) genderConstant = 5;
  else if (['female', 'woman', 'f'].includes(normalizedGender)) genderConstant = -161;
  else throw new AppError('The selected resting-energy equation requires a profile gender value of male or female; no value was inferred.', 422, 'NUTRITION_GENDER_UNSUPPORTED');
  const normalizedGoal = normalizeFitnessGoal(goal);
  if (!['general-fitness', 'weight-management', 'muscle-gain', 'athletic-performance'].includes(normalizedGoal)) {
    throw new AppError('Unsupported fitness goal for nutrition estimates.', 400, 'UNSUPPORTED_NUTRITION_GOAL');
  }
  if (!Number.isInteger(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7 || hoursPerSession < 0.25 || hoursPerSession > 12) {
    throw new AppError('Training frequency and session duration are outside supported ranges.', 422, 'NUTRITION_TRAINING_INPUT_INVALID');
  }

  const restingEnergyKcal = 10 * weight + 6.25 * height - 5 * age + genderConstant;
  const weeklyTrainingHours = daysPerWeek * hoursPerSession;
  const activityTier = activityFactors.find(({ maxWeeklyHours }) => weeklyTrainingHours <= maxWeeklyHours);
  const maintenanceCaloriesKcal = restingEnergyKcal * activityTier.factor;
  const goalAdjustments = { 'general-fitness': 0, 'weight-management': -300, 'muscle-gain': 250, 'athletic-performance': 100 };
  const calorieAdjustmentKcal = goalAdjustments[normalizedGoal];
  const targetCaloriesKcal = Math.round((maintenanceCaloriesKcal + calorieAdjustmentKcal) / 10) * 10;
  if (targetCaloriesKcal < 1000 || targetCaloriesKcal > 6000) {
    throw new AppError('The calculated calorie estimate is outside the configured plan-generation range.', 422, 'CALORIE_ESTIMATE_OUT_OF_RANGE');
  }

  // Active-adult protein estimate uses a project point within the 1.4-2.0 g/kg range
  // in the ISSN position stand (PMID 28642676); it is not an individual prescription.
  const proteinGramsPerKg = ['muscle-gain', 'athletic-performance'].includes(normalizedGoal) ? 1.6 : 1.4;
  const targetProteinGrams = roundTo(weight * proteinGramsPerKg);
  const targetFatGrams = roundTo((targetCaloriesKcal * 0.25) / 9);
  const targetCarbohydrateGrams = roundTo(Math.max(0, (targetCaloriesKcal - targetProteinGrams * 4 - targetFatGrams * 9) / 4));
  return {
    restingEnergyKcal: Math.round(restingEnergyKcal),
    maintenanceCaloriesKcal: Math.round(maintenanceCaloriesKcal),
    weeklyTrainingHours: roundTo(weeklyTrainingHours, 2),
    activityFactor: activityTier.factor,
    activityTier: activityTier.label,
    calorieAdjustmentKcal,
    targetCaloriesKcal,
    targetProteinGrams,
    targetCarbohydrateGrams,
    targetFatGrams,
    proteinGramsPerKg,
    macroEnergySplit: { proteinCalories: Math.round(targetProteinGrams * 4), fatPercent: 25, carbohydrateCalories: Math.round(targetCarbohydrateGrams * 4) },
    calculationLabel: 'Project estimate only; not medical nutrition therapy or a prescription.',
  };
}
