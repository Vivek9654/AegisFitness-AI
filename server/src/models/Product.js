import mongoose from 'mongoose';

const offerSchema = new mongoose.Schema({
  vendor: { type: String, required: true, trim: true, maxlength: 80 },
  price: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR', enum: ['INR'] },
  isSimulated: { type: Boolean, default: true },
}, { _id: false });

const productSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  type: { type: String, enum: ['equipment', 'accessory', 'apparel', 'other'], default: 'equipment', index: true },
  status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
  available: { type: Boolean, default: true, index: true },
  activityTypes: [{ type: String, lowercase: true, trim: true }],
  skillLevels: [{ type: String, enum: ['beginner', 'intermediate', 'advanced'] }],
  offers: [offerSchema],
  basePrice: { type: Number, required: true, min: 0 },
  recommendationTags: [{ type: String, lowercase: true, trim: true }],
}, { timestamps: true, versionKey: false });

productSchema.index({ category: 1, activityTypes: 1, basePrice: 1 });
productSchema.index({ name: 'text' });

export default mongoose.models.Product ?? mongoose.model('Product', productSchema);
