import test from 'node:test';
import assert from 'node:assert/strict';
import { FITNESS_GOALS, normalizeFitnessGoal } from '../src/domain/fitnessGoals.js';
import { assertGenericAiPrompt, isAiProviderEligible } from '../src/services/aiProviderPolicy.js';
import { calculateDailyNutrition } from '../src/services/nutritionCalculationService.js';
import { assessmentCreateSchema, fitnessGoalSchema, profileUpdateSchema, registrationSchema } from '../src/validators/requestSchemas.js';
import { selectEligibleCandidates } from '../src/services/workoutRecommendationService.js';
import Activity, { fitnessGoals as storedFitnessGoals } from '../src/models/Activity.js';
import { rankProducts } from '../src/services/productCatalogService.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const exercises = JSON.parse(await readFile(fileURLToPath(new URL('../data/exercises.json', import.meta.url)), 'utf8'));

test('the approved ten canonical fitness goal IDs are stable and normalized', () => {
  assert.deepEqual(FITNESS_GOALS.map(({ id }) => id), [
    'general-fitness', 'weight-management', 'muscle-gain', 'strength', 'endurance-cardio',
    'mobility-flexibility', 'athletic-performance', 'weight-gain', 'balance-coordination',
    'consistency-habit-building',
  ]);
  for (const { id } of FITNESS_GOALS) {
    assert.equal(fitnessGoalSchema.parse(id), id);
    assert.equal(normalizeFitnessGoal(id), id);
  }
});

test('legacy goal labels and existing IDs are accepted and written as canonical IDs', () => {
  const cases = [
    ['Muscle Gain', 'muscle-gain'], ['Weight Loss', 'weight-management'],
    ['Improve Endurance', 'endurance-cardio'], ['General Fitness', 'general-fitness'],
    ['performance', 'athletic-performance'], ['weight-loss', 'weight-management'],
  ];
  for (const [input, expected] of cases) assert.equal(fitnessGoalSchema.parse(input), expected);
  assert.equal(profileUpdateSchema.parse({ goal: 'Weight Loss' }).goal, 'weight-management');
  assert.equal(registrationSchema.parse({ name: 'Goal User', email: 'goal@example.test', password: 'long-enough-password-123', isAdult: true, goal: 'Muscle Gain' }).goal, 'muscle-gain');
  for (const id of FITNESS_GOALS.map(({ id }) => id)) assert.ok(storedFitnessGoals.includes(id));
  for (const oldValue of ['Muscle Gain', 'Weight Loss', 'Improve Endurance', 'General Fitness', 'performance']) assert.ok(storedFitnessGoals.includes(oldValue));
});

test('assessment validation accepts all canonical goals and compatibility values, but rejects unknown goals', () => {
  const base = { activityName: 'gym', daysPerWeek: 3, hoursPerSession: 1, experienceYears: 0, previousInjury: false, availableEquipment: [] };
  for (const { id } of FITNESS_GOALS) {
    const parsed = assessmentCreateSchema.safeParse({ ...base, fitnessGoal: id });
    assert.equal(parsed.success, true, id);
    assert.equal(parsed.data.fitnessGoal, id);
  }
  assert.equal(assessmentCreateSchema.parse({ ...base, fitnessGoal: 'Improve Endurance' }).fitnessGoal, 'endurance-cardio');
  assert.equal(assessmentCreateSchema.safeParse({ ...base, fitnessGoal: 'medical-treatment' }).success, false);
  assert.equal(fitnessGoalSchema.safeParse('unknown-goal').success, false);
});

test('catalog-backed workout eligibility has safe deterministic goal mappings', () => {
  const assessment = { activityName: 'gym', activityCategory: 'fitness', skillLevel: 'beginner', daysPerWeek: 3, hoursPerSession: 1, availableEquipment: [] };
  for (const { id } of FITNESS_GOALS) {
    const eligible = selectEligibleCandidates(exercises, { ...assessment, fitnessGoal: id });
    assert.ok(eligible.length > 0, `${id} should map to at least one existing catalog goal tag`);
  }
  assert.deepEqual(selectEligibleCandidates(exercises, { ...assessment, fitnessGoal: 'unsupported' }), []);
});

test('product recommendations normalize legacy goals and do not match everything for unknown goals', () => {
  const products = [
    { _id: 'a', name: 'Tagged strength', activityTypes: [], skillLevels: [], recommendationTags: ['strength'], status: 'active', available: true },
    { _id: 'b', name: 'Untaged', activityTypes: [], skillLevels: [], recommendationTags: [], status: 'active', available: true },
  ];
  const ranked = rankProducts(products, { activityName: 'gym', fitnessGoal: 'Muscle Gain', availableEquipment: [] });
  assert.ok(ranked[0].reasons.some((reason) => /goal tag/.test(reason)));
  const unknown = rankProducts(products, { activityName: 'gym', fitnessGoal: 'unsupported', availableEquipment: [] });
  assert.ok(unknown.every(({ score }) => score === 0));
});

test('assessment model validates canonical and legacy stored goal values without a database connection', async () => {
  const base = {
    userId: '507f1f77bcf86cd799439011', activityName: 'gym', activityCategory: 'fitness',
    classificationExplanation: 'Test classification', daysPerWeek: 3, hoursPerSession: 1,
    experienceYears: 0, previousInjury: false, skillLevel: 'beginner',
  };
  for (const fitnessGoal of ['athletic-performance', 'weight-gain', 'Improve Endurance']) {
    await new Activity({ ...base, fitnessGoal }).validate();
  }
});

test('unsupported nutrition goals and ages remain explicit errors at equation boundaries', () => {
  const base = { gender: 'female', height: 165, weight: 60, daysPerWeek: 3, hoursPerSession: 1, goal: 'general-fitness' };
  for (const age of [1, 17, 18, 79, 120]) {
    assert.throws(() => calculateDailyNutrition({ ...base, age }), { code: 'NUTRITION_PROFILE_UNSUPPORTED' });
  }
  assert.doesNotThrow(() => calculateDailyNutrition({ ...base, age: 19 }));
  assert.throws(() => calculateDailyNutrition({ ...base, age: 30, goal: 'weight-gain' }), { code: 'UNSUPPORTED_NUTRITION_GOAL' });
});

test('AI-provider policy denies under-18 users and permits only generic or synthetic request classes', () => {
  assert.equal(isAiProviderEligible({ age: 17, isAdult: true }), false);
  assert.equal(isAiProviderEligible({ age: 18, isAdult: true }), true);
  assert.equal(isAiProviderEligible({ age: 25, isAdult: false }), false);
  assert.equal(isAiProviderEligible({ age: 25 }), false);
  assert.equal(isAiProviderEligible({}), false);
  assert.equal(assertGenericAiPrompt({ age: 18, isAdult: true, dataClass: 'generic' }), true);
  assert.equal(assertGenericAiPrompt({ age: 18, isAdult: true, dataClass: 'synthetic-demo' }), true);
  assert.equal(assertGenericAiPrompt({ age: 18, isAdult: true, dataClass: 'personal-profile' }), false);
  assert.equal(assertGenericAiPrompt({ age: 17, isAdult: true, dataClass: 'generic' }), false);
});
