import mongoose from 'mongoose';
import Food from '../models/Food.js';
import { AppError } from '../middleware/errorHandler.js';
import { matchesAllergenExclusions as checkAllergens, nutritionDataStatus, nutritionProvenance } from '../domain/nutritionMetadata.js';

const nutrientFields = ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams'];

export function hasSourcedNutrition(food) {
  if (nutritionDataStatus(food) !== 'source-backed') return false;
  return Boolean((food?.nutrition?.provenance?.url?.trim() || /https?:\/\/\S+/i.test(food?.nutrition?.source ?? ''))
    && food?.nutrition?.source?.trim() && food.nutrition.servingDescription?.trim()
    && Number.isFinite(food.nutrition.servingSizeGrams) && food.nutrition.servingSizeGrams > 0
    && nutrientFields.every((field) => Number.isFinite(food.nutrition[field]) && food.nutrition[field] >= 0));
}

function matchesDietPreference(food, dietType) {
  if (!dietType || dietType === 'other' || dietType === 'non-vegetarian') return true;
  if (dietType === 'vegan') return food.dietTypes?.includes('vegan') ?? false;
  return food.dietTypes?.some((type) => ['vegetarian', 'vegan'].includes(type)) ?? false;
}

export function serializeFood(food) {
  const calculable = hasSourcedNutrition(food);
  const dataStatus = nutritionDataStatus(food);
  const priceAvailable = Number.isFinite(food?.price?.amount) && food.price.amount >= 0
    && Number.isFinite(food?.price?.quantity) && food.price.quantity > 0
    && food.price.unit?.trim() && food.price.currency?.trim() && food.price.source?.trim()
    && food.price.observedAt && Number.isFinite(new Date(food.price.observedAt).getTime());
  return {
    id: String(food._id ?? food.id),
    slug: food.slug,
    name: food.name,
    foodCategory: food.foodCategory ?? 'prepared-dish',
    dietTypes: food.dietTypes ?? [],
    mealTypes: food.mealTypes ?? [],
    cuisine: food.cuisine ?? 'Indian',
    description: food.description,
    nutrition: food.nutrition ?? {},
    nutritionDataStatus: dataStatus,
    nutritionProvenance: nutritionProvenance(food),
    availableForCalculation: calculable,
    nutritionAvailability: calculable ? 'complete-sourced-values' : dataStatus === 'estimated' ? 'estimated-not-for-quantitative-use' : 'not-available-for-quantitative-use',
    allergens: food.allergens ?? [],
    allergenDataStatus: food.allergenDataStatus ?? 'unknown',
    price: priceAvailable
      ? { status: 'available', amount: food.price.amount, currency: food.price.currency, quantity: food.price.quantity, unit: food.price.unit, source: food.price.source, observedAt: food.price.observedAt }
      : { status: 'unavailable' },
  };
}

export async function listFoods(filters) {
  const query = {};
  if (filters.dietType === 'vegan') query.dietTypes = 'vegan';
  if (filters.dietType === 'vegetarian') query.dietTypes = { $in: ['vegetarian', 'vegan'] };
  if (filters.mealType) query.mealTypes = filters.mealType;
  if (filters.foodCategory) query.foodCategory = filters.foodCategory;
  if (filters.search) query.name = new RegExp(filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const records = await Food.find(query).sort({ name: 1 }).lean();
  const preferenceFiltered = records.filter((food) => matchesDietPreference(food, filters.dietType));
  const allergenFiltered = preferenceFiltered.filter((food) => checkAllergens(food, filters.excludeAllergens ?? []));
  const readinessFiltered = filters.calculable === 'true'
    ? allergenFiltered.filter(hasSourcedNutrition)
    : filters.calculable === 'false' ? allergenFiltered.filter((food) => !hasSourcedNutrition(food)) : allergenFiltered;
  return {
    items: readinessFiltered.slice(filters.offset, filters.offset + filters.limit).map(serializeFood),
    total: readinessFiltered.length,
    limit: filters.limit,
    offset: filters.offset,
  };
}

export async function getFood(foodKey) {
  const query = mongoose.isValidObjectId(foodKey) ? { _id: foodKey } : { slug: foodKey.toLowerCase() };
  const food = await Food.findOne(query).lean();
  if (!food) throw new AppError('Food item was not found.', 404, 'FOOD_NOT_FOUND');
  return serializeFood(food);
}

export const matchesAllergenExclusions = checkAllergens;
export { matchesDietPreference };
