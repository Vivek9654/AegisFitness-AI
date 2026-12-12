import mongoose from 'mongoose';

const exerciseSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, enum: ['strength', 'cardio', 'mobility', 'core', 'skill-practice'], required: true },
  difficulty: { type: String, enum: ['beginner', 'intermediate', 'advanced'], required: true },
  muscleGroup: { type: String, required: true, trim: true, maxlength: 80 },
  estimatedMinutes: { type: Number, required: true, min: 1, max: 120, default: 10 },
  activityTypes: [{ type: String, trim: true, lowercase: true }],
  goals: [{ type: String, trim: true, lowercase: true }],
  equipment: [{ type: String, trim: true, maxlength: 80 }],
  skillLevels: [{ type: String, enum: ['beginner', 'intermediate', 'advanced'] }],
  contraindications: [{ type: String, trim: true, lowercase: true }],
  instructions: { type: String, required: true, trim: true, maxlength: 1200 },
  poseRules: { type: mongoose.Schema.Types.Mixed, default: undefined },
}, { timestamps: true, versionKey: false });

exerciseSchema.index({ activityTypes: 1, difficulty: 1 });
exerciseSchema.index({ category: 1, muscleGroup: 1 });
exerciseSchema.index({ name: 'text', muscleGroup: 'text' });

export default mongoose.models.Exercise ?? mongoose.model('Exercise', exerciseSchema);
