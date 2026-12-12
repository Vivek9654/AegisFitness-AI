import mongoose from 'mongoose';
import { FITNESS_GOALS } from '../domain/fitnessGoals.js';

export const activityNames = ['cricket', 'football', 'basketball', 'badminton', 'tennis', 'swimming', 'running', 'cycling', 'gym', 'yoga', 'martial-arts'];
export const activityCategories = ['team-sport', 'racket-sport', 'aquatic', 'endurance', 'fitness', 'combat-sport'];
export const fitnessGoals = [
  ...FITNESS_GOALS.map(({ id }) => id),
  'performance', 'Muscle Gain', 'Weight Loss', 'Improve Endurance', 'General Fitness',
  'weight-loss', 'improve-endurance',
];

const activitySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  activityName: { type: String, enum: activityNames, required: true },
  activityCategory: { type: String, enum: activityCategories, required: true },
  fitnessGoal: { type: String, enum: fitnessGoals, required: true },
  classificationExplanation: { type: String, required: true, maxlength: 240 },
  daysPerWeek: { type: Number, required: true, min: 1, max: 7 },
  hoursPerSession: { type: Number, required: true, min: 0.25, max: 12 },
  experienceYears: { type: Number, required: true, min: 0, max: 100 },
  previousInjury: { type: Boolean, required: true },
  skillLevel: { type: String, enum: ['beginner', 'intermediate', 'advanced'], required: true },
  availableEquipment: [{ type: String, trim: true, lowercase: true, maxlength: 60 }],
  preferredTrainingLocation: { type: String, enum: ['home', 'gym', 'outdoors', 'other'] },
}, { timestamps: true, versionKey: false });

activitySchema.index({ userId: 1, createdAt: -1 });

export default mongoose.models.Activity ?? mongoose.model('Activity', activitySchema);
