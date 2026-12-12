import mongoose from 'mongoose';

const injuryRuleSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, lowercase: true, trim: true },
  displayName: { type: String, required: true, trim: true, maxlength: 100 },
  bodyPart: { type: String, required: true, trim: true, maxlength: 80 },
  exclusionTags: [{ type: String, required: true, lowercase: true, trim: true }],
  alternativeExerciseSlugs: [{ type: String, lowercase: true, trim: true }],
  safetyNote: { type: String, required: true, trim: true, maxlength: 300 },
}, { timestamps: true, versionKey: false });

export default mongoose.models.InjuryRule ?? mongoose.model('InjuryRule', injuryRuleSchema);
