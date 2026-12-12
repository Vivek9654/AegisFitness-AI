import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import Food from '../src/models/Food.js';
import DietPlan from '../src/models/DietPlan.js';
import mongoose from 'mongoose';
import { hasSourcedNutrition, matchesDietPreference } from '../src/services/foodCatalogService.js';
import { calculateDailyNutrition } from '../src/services/nutritionCalculationService.js';
import { dietGenerateSchema, dietPlanListQuerySchema, dietPlanParamsSchema, foodKeySchema, foodListQuerySchema } from '../src/validators/requestSchemas.js';

const foods = JSON.parse(await readFile(fileURLToPath(new URL('../data/foods.json', import.meta.url)), 'utf8'));

test('food catalog filters validate preferences, categories, readiness, search, and pagination', () => {
  assert.equal(foodListQuerySchema.safeParse({ dietType: 'vegan', mealType: 'breakfast', calculable: 'true', limit: '10' }).success, true);
  assert.equal(foodListQuerySchema.safeParse({ dietType: 'carnivore' }).success, false);
  assert.equal(foodListQuerySchema.safeParse({ limit: '-3' }).success, false);
  assert.equal(foodKeySchema.safeParse({ foodKey: 'lentil-dal-dry' }).success, true);
  assert.equal(foodKeySchema.safeParse({ foodKey: 'not a valid id' }).success, false);
  assert.equal(dietPlanParamsSchema.safeParse({ dietPlanId: '507f1f77bcf86cd799439011' }).success, true);
  assert.equal(dietPlanParamsSchema.safeParse({ dietPlanId: 'bad' }).success, false);
  assert.equal(dietPlanListQuerySchema.safeParse({ limit: '100' }).success, true);
  assert.equal(dietGenerateSchema.safeParse({ dietType: 'vegan', goal: 'muscle-gain' }).success, true);
  assert.equal(dietGenerateSchema.safeParse({ dietType: 'invalid', calorieTargetKcal: -200 }).success, false);
});

test('dietary preference filtering excludes incompatible foods before data readiness filtering', () => {
  const paneer = foods.find(({ slug }) => slug === 'paneer-bhurji-roti');
  const atta = foods.find(({ slug }) => slug === 'wheat-atta-raw');
  assert.equal(matchesDietPreference(paneer, 'vegan'), false);
  assert.equal(matchesDietPreference(paneer, 'vegetarian'), true);
  assert.equal(matchesDietPreference(atta, 'vegan'), true);
});

test('food model rejects unsourced and incomplete nutrient data, and allows sourced complete data', async () => {
  const base = { slug: 'test-food', name: 'Test Food', dietTypes: ['vegan'], mealTypes: ['breakfast'] };
  const noSource = new Food({ ...base, nutrition: { caloriesKcal: 100, proteinGrams: 5, carbohydrateGrams: 10, fatGrams: 1, servingSizeGrams: 100, servingDescription: 'per 100 g' } });
  await assert.rejects(noSource.validate(), (error) => Boolean(error.errors['nutrition.source']));
  const incomplete = new Food({ ...base, nutrition: { source: 'reference', caloriesKcal: 100, servingSizeGrams: 100, servingDescription: 'per 100 g' } });
  await assert.rejects(incomplete.validate(), (error) => Boolean(error.errors['nutrition.proteinGrams']));
  const complete = new Food({ ...base, nutrition: { source: 'IFCT 2017', caloriesKcal: 300, proteinGrams: 10, carbohydrateGrams: 50, fatGrams: 4, servingSizeGrams: 100, servingDescription: 'per 100 g dry' } });
  await complete.validate();
  const unsafe = new Food({ ...base, nutrition: { source: 'reference', caloriesKcal: 901, proteinGrams: 10, carbohydrateGrams: 50, fatGrams: 4, servingSizeGrams: 100, servingDescription: 'per 100 g' } });
  await assert.rejects(unsafe.validate(), (error) => Boolean(error.errors['nutrition.caloriesKcal']));
});

test('diet plan model rejects invalid serving sizes and nutrition amounts', async () => {
  const plan = new DietPlan({
    userId: new mongoose.Types.ObjectId(), goal: 'muscle-gain', dietType: 'vegan', inputSnapshot: {},
    meals: [{ mealType: 'breakfast', items: [{
      foodId: new mongoose.Types.ObjectId(), foodNameSnapshot: 'Test item', servingGrams: -5,
      servingDescription: 'per 100 g', source: 'reference',
      nutrition: { caloriesKcal: -1, proteinGrams: 1, carbohydrateGrams: 2, fatGrams: 1 },
    }] }],
    nutrition: { source: 'reference', caloriesKcal: 100 },
  });
  await assert.rejects(plan.validate(), (error) => Boolean(error.errors['meals.0.items.0.servingGrams']));
});

test('nutritional calculator uses deterministic, documented project estimates', () => {
  const input = { age: 30, gender: 'male', height: 180, weight: 80, daysPerWeek: 4, hoursPerSession: 1, goal: 'muscle-gain' };
  const first = calculateDailyNutrition(input);
  const second = calculateDailyNutrition(input);
  assert.deepEqual(first, second);
  assert.equal(first.restingEnergyKcal, Math.round(10 * 80 + 6.25 * 180 - 5 * 30 + 5));
  assert.equal(first.calorieAdjustmentKcal, 250);
  assert.equal(first.targetProteinGrams, 128);
  assert.ok(first.targetCaloriesKcal > first.maintenanceCaloriesKcal);
  const loss = calculateDailyNutrition({ ...input, goal: 'weight-management' });
  assert.equal(loss.calorieAdjustmentKcal, -300);
  assert.equal(loss.targetProteinGrams, 112);
  assert.ok(loss.targetCaloriesKcal < first.targetCaloriesKcal);
  assert.ok(Math.abs(first.targetCaloriesKcal - (first.targetProteinGrams * 4 + first.targetCarbohydrateGrams * 4 + first.targetFatGrams * 9)) <= 15);
  assert.match(first.calculationLabel, /Project estimate only/);
});

test('nutritional calculator rejects missing, unsupported, and unsafe numeric inputs', () => {
  const valid = { age: 30, gender: 'female', height: 165, weight: 60, daysPerWeek: 3, hoursPerSession: 1, goal: 'general-fitness' };
  assert.throws(() => calculateDailyNutrition({ ...valid, age: undefined }), { code: 'NUTRITION_INPUT_REQUIRED' });
  assert.throws(() => calculateDailyNutrition({ ...valid, age: 16 }), { code: 'NUTRITION_PROFILE_UNSUPPORTED' });
  assert.throws(() => calculateDailyNutrition({ ...valid, gender: 'unspecified' }), { code: 'NUTRITION_GENDER_UNSUPPORTED' });
  assert.throws(() => calculateDailyNutrition({ ...valid, weight: 0 }), { code: 'NUTRITION_PROFILE_UNSUPPORTED' });
  assert.throws(() => calculateDailyNutrition({ ...valid, hoursPerSession: 20 }), { code: 'NUTRITION_TRAINING_INPUT_INVALID' });
});

test('seed catalog never marks foods without full source-backed nutrient values calculable', () => {
  const dishes = foods.filter(({ foodCategory }) => foodCategory === 'prepared-dish');
  const sourced = foods.filter(hasSourcedNutrition);
  assert.ok(dishes.length > 0);
  assert.ok(dishes.every((food) => !hasSourcedNutrition(food)));
  assert.ok(sourced.length >= 7);
  assert.ok(sourced.every(({ nutrition }) => nutrition.source && nutrition.servingSizeGrams > 0 && nutrition.servingDescription));
});
