import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import Food from '../src/models/Food.js';
import { nutritionDataStatus, nutritionProvenance, matchesAllergenExclusions } from '../src/domain/nutritionMetadata.js';
import { hasSourcedNutrition, matchesDietPreference, serializeFood } from '../src/services/foodCatalogService.js';
import { findSupportedSubstitutions } from '../src/services/dietRecommendationService.js';
import { dietGenerateSchema, foodListQuerySchema, profileUpdateSchema } from '../src/validators/requestSchemas.js';

const foods = JSON.parse(await readFile(fileURLToPath(new URL('../data/foods.json', import.meta.url)), 'utf8'));

test('catalog distinguishes source-backed ingredients from incomplete prepared dishes without inventing values', () => {
  assert.equal(foods.length, 24);
  assert.equal(foods.filter(hasSourcedNutrition).length, 7);
  assert.ok(foods.filter(({ foodCategory }) => foodCategory === 'prepared-dish').every((food) => !hasSourcedNutrition(food)));
  const sourced = foods.filter(hasSourcedNutrition);
  assert.ok(sourced.every(({ nutrition }) => nutrition.status === 'source-backed' && nutrition.provenance?.url && nutrition.provenance?.entryCode));
  const incomplete = foods.find(({ slug }) => slug === 'dal-rice');
  assert.equal(nutritionDataStatus(incomplete), 'incomplete');
  assert.equal(hasSourcedNutrition({ nutrition: { status: 'estimated', source: 'source', servingDescription: 'basis', servingSizeGrams: 100, caloriesKcal: 100, proteinGrams: 3, carbohydrateGrams: 10, fatGrams: 2 } }), false);
  assert.equal(hasSourcedNutrition({ nutrition: { source: 'unlinked reference', servingDescription: 'per 100g', servingSizeGrams: 100, caloriesKcal: 100, proteinGrams: 3, carbohydrateGrams: 10, fatGrams: 2 } }), false);
});

test('food serialization exposes provenance, quality, allergen coverage, and price availability', () => {
  const food = foods.find(({ slug }) => slug === 'lentil-dal-dry');
  const serialized = serializeFood({ ...food, _id: 'food-id' });
  assert.equal(serialized.nutritionDataStatus, 'source-backed');
  assert.equal(serialized.nutritionProvenance.publisher, 'ICMR-NIN');
  assert.equal(serialized.nutritionProvenance.entryCode, 'B013');
  assert.equal(nutritionProvenance({ nutrition: { source: 'ICMR-NIN, Indian Food Composition Tables 2017, Table 1; https://example.test/ifct Food code B013.' } }).entryCode, 'B013');
  assert.equal(serialized.price.status, 'unavailable');
  assert.equal(serialized.allergenDataStatus, 'partial');
});

test('food model allows explicitly incomplete values but requires traceable source-backed data and complete prices', async () => {
  const base = { slug: 'quality-check', name: 'Quality Check', dietTypes: ['vegetarian'], mealTypes: ['breakfast'] };
  const incomplete = new Food({ ...base, nutrition: { status: 'incomplete', caloriesKcal: 150 } });
  await incomplete.validate();

  const verified = new Food({ ...base, nutrition: {
    status: 'source-backed', source: 'ICMR-NIN IFCT 2017', servingSizeGrams: 100, servingDescription: 'per 100 g dry',
    caloriesKcal: 330, proteinGrams: 20, carbohydrateGrams: 50, fatGrams: 3,
    provenance: { publisher: 'ICMR-NIN', title: 'IFCT 2017', url: 'https://example.test/ifct', table: 'Table 1', entryCode: 'B001' },
  } });
  await verified.validate();
  verified.price = { amount: 30, currency: 'INR', quantity: 1, unit: 'kg' };
  await assert.rejects(verified.validate(), (error) => Boolean(error.errors['price.source']) && Boolean(error.errors['price.observedAt']));
});

test('validated profile allergen exclusions and query/generation inputs accept only supported tags', () => {
  assert.deepEqual(profileUpdateSchema.parse({ allergenExclusions: ['milk', 'peanuts'] }).allergenExclusions, ['milk', 'peanuts']);
  assert.equal(profileUpdateSchema.safeParse({ allergenExclusions: ['medical-condition'] }).success, false);
  assert.deepEqual(foodListQuerySchema.parse({ excludeAllergens: 'milk,wheat' }).excludeAllergens, ['milk', 'wheat']);
  assert.equal(foodListQuerySchema.safeParse({ excludeAllergens: 'milk,not-an-allergen' }).success, false);
  assert.deepEqual(dietGenerateSchema.parse({ allergenExclusions: ['egg'] }).allergenExclusions, ['egg']);
});

test('diet and allergen eligibility remain independent hard filters', () => {
  const paneer = foods.find(({ slug }) => slug === 'paneer-bhurji-roti');
  const wheat = foods.find(({ slug }) => slug === 'wheat-atta-raw');
  assert.equal(matchesDietPreference(paneer, 'vegan'), false);
  assert.equal(matchesDietPreference(wheat, 'vegan'), true);
  assert.equal(matchesAllergenExclusions(paneer, ['milk']), false);
  assert.equal(matchesAllergenExclusions({ allergens: ['milk'], allergenDataStatus: 'complete' }, ['milk']), false);
  assert.equal(matchesAllergenExclusions({ allergens: [], allergenDataStatus: 'complete' }, ['milk']), true);
  assert.equal(matchesAllergenExclusions({ allergens: [], allergenDataStatus: 'partial' }, ['milk']), false);
  assert.equal(matchesAllergenExclusions({ allergens: ['nuts-unspecified'], allergenDataStatus: 'complete' }, ['peanuts']), false);
});

test('substitutions use same-group sourced foods and retain diet, allergen, and meal filters', () => {
  const base = (overrides) => ({
    slug: 'pulse-a', name: 'Pulse A', substitutionGroup: 'dry-pulse', mealTypes: ['lunch'],
    dietTypes: ['vegetarian', 'vegan'], allergenDataStatus: 'complete', allergens: [],
    nutrition: { status: 'source-backed', source: 'source url https://example.test/nutrition', servingDescription: 'per 100 g dry', servingSizeGrams: 100, caloriesKcal: 300, proteinGrams: 20, carbohydrateGrams: 50, fatGrams: 2 },
    ...overrides,
  });
  const selected = base({});
  const safePulse = base({ slug: 'pulse-b', name: 'Pulse B' });
  const allergenPulse = base({ slug: 'pulse-milk', allergens: ['milk'] });
  const incompletePulse = base({ slug: 'pulse-unknown', allergenDataStatus: 'unknown' });
  const differentMeal = base({ slug: 'pulse-breakfast', mealTypes: ['breakfast'] });
  const nonVeganPulse = base({ slug: 'pulse-non-vegan', dietTypes: ['vegetarian'] });
  const otherGroup = base({ slug: 'cereal', substitutionGroup: 'dry-cereal' });
  const results = findSupportedSubstitutions(selected, [selected, safePulse, allergenPulse, incompletePulse, differentMeal, nonVeganPulse, otherGroup], 'lunch', 'vegan', ['milk']);
  assert.deepEqual(results.map(({ foodSlug }) => foodSlug), ['pulse-b']);
  assert.match(results[0].note, /recalculate/i);
});
