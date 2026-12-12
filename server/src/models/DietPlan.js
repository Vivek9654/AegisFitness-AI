import mongoose from 'mongoose';

const mealSchema = new mongoose.Schema({
  mealType: { type: String, enum: ['breakfast', 'lunch', 'snack', 'dinner'], required: true },
  // `foods` remains for compatibility with any earlier plan records.
  foods: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Food', required: true }],
  items: [{
    foodId: { type: mongoose.Schema.Types.ObjectId, ref: 'Food', required: true },
    foodNameSnapshot: { type: String, required: true, trim: true, maxlength: 120 },
    foodSlugSnapshot: { type: String, trim: true, maxlength: 120 },
    servingGrams: { type: Number, required: true, min: 1, max: 500 },
    servingDescription: { type: String, required: true, trim: true, maxlength: 200 },
    nutrition: {
      caloriesKcal: { type: Number, required: true, min: 0, max: 4500 },
      proteinGrams: { type: Number, required: true, min: 0, max: 500 },
      carbohydrateGrams: { type: Number, required: true, min: 0, max: 500 },
      fatGrams: { type: Number, required: true, min: 0, max: 500 },
    },
    source: { type: String, required: true, trim: true, maxlength: 500 },
    provenance: {
      publisher: { type: String, trim: true, maxlength: 160 },
      title: { type: String, trim: true, maxlength: 200 },
      url: { type: String, trim: true, maxlength: 500 },
      table: { type: String, trim: true, maxlength: 100 },
      entryCode: { type: String, trim: true, maxlength: 60 },
    },
    substitutions: [{
      foodId: { type: mongoose.Schema.Types.ObjectId, ref: 'Food', required: true },
      foodName: { type: String, required: true, trim: true, maxlength: 120 },
      foodSlug: { type: String, required: true, trim: true, maxlength: 120 },
      source: { type: String, required: true, trim: true, maxlength: 500 },
      servingSizeGrams: { type: Number, required: true, min: 1, max: 1000 },
      note: { type: String, required: true, trim: true, maxlength: 240 },
    }],
  }],
  totals: {
    caloriesKcal: { type: Number, min: 0, max: 10000 },
    proteinGrams: { type: Number, min: 0, max: 1000 },
    carbohydrateGrams: { type: Number, min: 0, max: 1000 },
    fatGrams: { type: Number, min: 0, max: 1000 },
  },
}, { _id: false });

const dietPlanSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  goal: { type: String, required: true, trim: true, maxlength: 100 },
  dietType: { type: String, enum: ['vegetarian', 'non-vegetarian', 'vegan', 'other'], required: true },
  allergenExclusions: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
  meals: { type: [mealSchema], required: true, validate: [(items) => items.length > 0, 'At least one meal is required.'] },
  nutrition: {
    source: { type: String, trim: true },
    caloriesKcal: { type: Number, min: 0, max: 10000 },
    proteinGrams: { type: Number, min: 0, max: 1000 },
    carbohydrateGrams: { type: Number, min: 0, max: 1000 },
    fatGrams: { type: Number, min: 0, max: 1000 },
    targetCaloriesKcal: { type: Number, min: 0, max: 10000 },
    targetProteinGrams: { type: Number, min: 0, max: 1000 },
    targetCarbohydrateGrams: { type: Number, min: 0, max: 1000 },
    targetFatGrams: { type: Number, min: 0, max: 1000 },
  },
  inputSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true, versionKey: false });

dietPlanSchema.pre('validate', function requireNutritionSourceForValues() {
  const values = this.nutrition;
  const hasAmounts = ['caloriesKcal', 'proteinGrams', 'carbohydrateGrams', 'fatGrams']
    .some((field) => values?.[field] !== undefined && values[field] !== null);
  if (hasAmounts && !values?.source) {
    this.invalidate('nutrition.source', 'A reference source is required when nutrient values are provided.');
  }
});

dietPlanSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.models.DietPlan ?? mongoose.model('DietPlan', dietPlanSchema);
