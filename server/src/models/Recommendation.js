import mongoose from 'mongoose';

const recommendationItemSchema = new mongoose.Schema({
  itemType: { type: String, enum: ['exercise', 'food', 'product'], required: true },
  itemId: { type: mongoose.Schema.Types.ObjectId, required: true },
  rank: { type: Number, required: true, min: 1 },
  score: { type: Number, min: 0 },
  reasons: [{ type: String, trim: true, maxlength: 240 }],
  safetyNotes: [{ type: String, trim: true, maxlength: 240 }],
}, { _id: false });

const recommendationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['workout', 'diet', 'equipment'], required: true },
  items: [recommendationItemSchema],
  inputSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });

recommendationSchema.index({ userId: 1, type: 1, createdAt: -1 });

export default mongoose.models.Recommendation ?? mongoose.model('Recommendation', recommendationSchema);
