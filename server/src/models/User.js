import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254, match: /^\S+@\S+\.\S+$/ },
  passwordHash: { type: String, required: true, minlength: 20, select: false },
  tokenVersion: { type: Number, default: 0, min: 0, select: false },
  // Optional only for accounts created before the self-declared age-band question.
  isAdult: { type: Boolean },
  age: { type: Number, min: 1, max: 120 },
  gender: { type: String, trim: true, maxlength: 40 },
  height: { type: Number, min: 1, max: 260 },
  weight: { type: Number, min: 1, max: 500 },
  goal: { type: String, trim: true, maxlength: 100 },
  lifestyle: { type: String, trim: true, maxlength: 100 },
  dietPreference: { type: String, enum: ['vegetarian', 'non-vegetarian', 'vegan', 'other'] },
  allergenExclusions: [{ type: String, enum: ['milk', 'egg', 'fish', 'crustaceans', 'wheat', 'peanuts', 'tree-nuts', 'soy', 'sesame', 'mustard'] }],
  aiCoachConsent: {
    purpose: { type: String, enum: ['personalized-fitness-coaching'] },
    providerId: { type: String, trim: true, maxlength: 80 },
    policyVersion: { type: String, trim: true, maxlength: 80 },
    grantedAt: { type: Date },
  },
  beforeAegisFit: {
    weightKg: { type: Number, min: 20, max: 500 },
    bodyFatPercent: { type: Number, min: 1, max: 75 },
    waistCm: { type: Number, min: 1, max: 500 },
    chestCm: { type: Number, min: 1, max: 500 },
    hipCm: { type: Number, min: 1, max: 500 },
    date: { type: Date },
    notes: { type: String, trim: true, maxlength: 500 },
  },
  injuryHistory: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Injury' }],
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
}, { timestamps: true, versionKey: false });

export default mongoose.models.User ?? mongoose.model('User', userSchema);
