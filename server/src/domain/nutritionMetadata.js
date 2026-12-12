export const ALLERGENS = Object.freeze([
  'milk', 'egg', 'fish', 'crustaceans', 'wheat', 'peanuts', 'tree-nuts', 'soy', 'sesame', 'mustard',
]);
export const FOOD_ALLERGENS = Object.freeze([...ALLERGENS, 'nuts-unspecified']);

const NUTRIENTS = ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams'];

export function nutritionDataStatus(food) {
  const explicit = food?.nutrition?.status;
  if (explicit === 'estimated' || explicit === 'incomplete') return explicit;
  const nutrition = food?.nutrition ?? {};
  const traceable = Boolean(nutrition.provenance?.url?.trim() || /https?:\/\/\S+/i.test(nutrition.source ?? ''));
  const complete = Boolean(traceable && nutrition.source?.trim() && nutrition.servingDescription?.trim()
    && Number.isFinite(nutrition.servingSizeGrams) && nutrition.servingSizeGrams > 0
    && NUTRIENTS.every((field) => Number.isFinite(nutrition[field]) && nutrition[field] >= 0));
  return complete ? 'source-backed' : 'incomplete';
}

export function nutritionProvenance(food) {
  const saved = food?.nutrition?.provenance;
  if (saved && (saved.url || saved.publisher || saved.entryCode)) return saved;
  const source = food?.nutrition?.source ?? '';
  const url = source.match(/https?:\/\/\S+/i)?.[0];
  if (!url) return null;
  const table = source.match(/(Table\s+\d+)/i)?.[1];
  const entryCode = source.match(/Food code\s+([A-Z0-9]+)/i)?.[1];
  const ifct = /IFCT\s*2017|Indian Food Composition Tables 2017/i.test(source);
  return {
    publisher: ifct ? 'ICMR-NIN' : undefined,
    title: ifct ? 'Indian Food Composition Tables 2017' : undefined,
    url,
    table,
    entryCode,
  };
}

/** Ingredient-level exclusions fail closed when catalog allergen coverage is not complete. */
export function matchesAllergenExclusions(food, exclusions = []) {
  if (!exclusions.length) return true;
  if (food?.allergenDataStatus !== 'complete') return false;
  const present = new Set(food.allergens ?? []);
  if (present.has('nuts-unspecified') && exclusions.some((item) => ['peanuts', 'tree-nuts'].includes(item))) return false;
  return !exclusions.some((allergen) => present.has(allergen));
}

export function normalizeAllergenExclusions(value = []) {
  return [...new Set(value.filter((allergen) => ALLERGENS.includes(allergen)))];
}
