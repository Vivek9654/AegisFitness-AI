import mongoose from 'mongoose';

const cartItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  vendor: { type: String, required: true, trim: true, maxlength: 80 },
  quantity: { type: Number, required: true, min: 1, max: 99 },
  unitPrice: { type: Number, required: true, min: 0 },
  isSimulatedPrice: { type: Boolean, default: true },
}, { _id: true });

const cartSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  items: [cartItemSchema],
  updatedAt: { type: Date, default: Date.now },
}, { timestamps: true, versionKey: false });

cartSchema.virtual('total').get(function calculateTotal() {
  return this.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
});

export default mongoose.models.Cart ?? mongoose.model('Cart', cartSchema);
