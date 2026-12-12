import mongoose from 'mongoose';

const injurySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  bodyPart: { type: String, required: true, trim: true, maxlength: 80 },
  ruleKey: { type: String, trim: true, lowercase: true },
  status: { type: String, enum: ['current', 'previous', 'limitation'], required: true },
  severity: { type: String, enum: ['self-reported-mild', 'self-reported-moderate', 'self-reported-severe', 'not-specified'], default: 'not-specified' },
  restrictions: [{ type: String, trim: true, lowercase: true, maxlength: 80 }],
  alternatives: [{ type: String, trim: true, maxlength: 120 }],
  reportedAt: { type: Date, default: Date.now },
}, { timestamps: true, versionKey: false });

injurySchema.index({ userId: 1, status: 1 });

export default mongoose.models.Injury ?? mongoose.model('Injury', injurySchema);
