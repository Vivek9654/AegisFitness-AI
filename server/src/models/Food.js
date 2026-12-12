import mongoose from 'mongoose';

const foodSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  foodCategory: { type: String, enum: ['prepared-dish', 'cereal', 'pulse', 'protein', 'fruit', 'vegetable', 'other'], default: 'prepared-dish' },
  dietTypes: [{ type: String, enum: ['vegetarian', 'non-vegetarian', 'vegan'] }],
  mealTypes: [{ type: String, enum: ['breakfast', 'lunch', 'snack', 'dinner'] }],
  cuisine: { type: String, default: 'Indian', trim: true },
  description: { type: String, trim: true, maxlength: 500 },
  nutrition: {
    source: { type: String, trim: true, maxlength: 500 },
    servingSizeGrams: { type: Number, min: 1, max: 1000 },
    caloriesKcal: { type: Number, min: 0, max: 900 },
    proteinGrams: { type: Number, min: 0, max: 100 },
    carbohydrateGrams: { type: Number, min: 0, max: 100 },
    fatGrams: { type: Number, min: 0, max: 100 },
    servingDescription: { type: String, trim: true, maxlength: 200 },
    status: { type: String, enum: ['source-backed', 'estimated', 'incomplete'] },
    provenance: {
      publisher: { type: String, trim: true, maxlength: 160 },
      title: { type: String, trim: true, maxlength: 200 },
      url: { type: String, trim: true, maxlength: 500 },
      table: { type: String, trim: true, maxlength: 100 },
      entryCode: { type: String, trim: true, maxlength: 60 },
      method: { type: String, trim: true, maxlength: 500 },
    },
  },
  allergens: [{ type: String, enum: ['milk', 'egg', 'fish', 'crustaceans', 'wheat', 'peanuts', 'tree-nuts', 'soy', 'sesame', 'mustard', 'nuts-unspecified'] }],
  allergenDataStatus: { type: String, enum: ['complete', 'partial', 'unknown'], default: 'unknown' },
  substitutionGroup: { type: String, trim: true, lowercase: true, maxlength: 80 },
  price: {
    amount: { type: Number, min: 0 },
    currency: { type: String, trim: true, uppercase: true, maxlength: 3 },
    quantity: { type: Number, min: 0 },
    unit: { type: String, trim: true, maxlength: 40 },
    source: { type: String, trim: true, maxlength: 500 },
    observedAt: { type: Date },
  },
}, { timestamps: true, versionKey: false });

foodSchema.pre('validate', function requireNutritionSourceForValues() {
  const values = this.nutrition;
  const hasAmounts = ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams']
    .some((field) => values?.[field] !== undefined && values[field] !== null);
  if (hasAmounts && values?.status !== 'incomplete' && !values?.source) {
    this.invalidate('nutrition.source', 'A reference source is required when nutrient values are provided.');
  }
  if (hasAmounts) {
    const completeRequired = values?.status !== 'incomplete';
    const requiredFields = completeRequired
      ? ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams', 'servingDescription', 'servingSizeGrams']
      : [];
    for (const field of requiredFields) {
      if (values?.[field] === undefined || values[field] === null || values[field] === '') {
        this.invalidate(`nutrition.${field}`, 'Complete nutrient values and serving basis are required for quantitative use.');
      }
    }
    if (values?.status === 'source-backed' && !values?.provenance?.url) {
      this.invalidate('nutrition.provenance.url', 'Source-backed data requires a traceable source URL.');
    }
    if (values?.status === 'estimated' && !values?.provenance?.method) {
      this.invalidate('nutrition.provenance.method', 'Estimated data requires a recorded estimation method.');
    }
  }
  const price = this.price;
  const hasPrice = ['amount', 'currency', 'quantity', 'unit', 'source', 'observedAt']
    .some((field) => price?.[field] !== undefined && price[field] !== null && price[field] !== '');
  if (hasPrice) {
    for (const field of ['amount', 'currency', 'quantity', 'unit', 'source', 'observedAt']) {
      if (price?.[field] === undefined || price[field] === null || price[field] === '') {
        this.invalidate(`price.${field}`, 'Price comparisons require amount, currency, unit basis, source, and observation date.');
      }
    }
  }
});

foodSchema.index({ dietTypes: 1, mealTypes: 1, foodCategory: 1 });

export default mongoose.models.Food ?? mongoose.model('Food', foodSchema);
