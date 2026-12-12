import mongoose from 'mongoose';

const workoutDaySchema = new mongoose.Schema({
  day: { type: String, required: true, trim: true, maxlength: 30 },
  warmUp: { type: String, required: true, trim: true, maxlength: 500 },
  mainWorkout: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Exercise' }],
  selectionReasons: [{
    exerciseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', required: true },
    score: { type: Number, required: true, min: 0 },
    reasons: [{ type: String, required: true, trim: true, maxlength: 200 }],
  }],
  coolDown: { type: String, required: true, trim: true, maxlength: 500 },
  estimatedDurationMinutes: { type: Number, required: true, min: 1, max: 720 },
  note: { type: String, trim: true, maxlength: 500 },
}, { _id: false });

const workoutSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', required: true },
  skillLevel: { type: String, enum: ['beginner', 'intermediate', 'advanced'], required: true },
  goal: { type: String, required: true, trim: true, maxlength: 100 },
  days: { type: [workoutDaySchema], required: true, validate: [(items) => items.length > 0, 'At least one workout day is required.'] },
  safetyNotes: [{ type: String, trim: true, maxlength: 300 }],
  recommendationSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true, versionKey: false });

workoutSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.models.Workout ?? mongoose.model('Workout', workoutSchema);
