import mongoose from 'mongoose';

const exerciseSetLogSchema = new mongoose.Schema({
  setNumber: { type: Number, required: true, min: 1, max: 30 },
  repetitions: { type: Number, min: 0, max: 100000 },
  loadValue: { type: Number, min: 0, max: 1000 },
  loadUnit: { type: String, enum: ['kg', 'lb'] },
  durationSeconds: { type: Number, min: 0, max: 86400 },
  completed: { type: Boolean, required: true },
  recordedAt: { type: Date, default: Date.now },
}, { _id: false });

const exerciseLogSchema = new mongoose.Schema({
  exerciseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', required: true },
  sets: { type: [exerciseSetLogSchema], required: true, validate: [(items) => items.length > 0, 'At least one set record is required.'] },
  completed: { type: Boolean, required: true },
  recordedAt: { type: Date, default: Date.now },
}, { _id: false });

const exerciseSessionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, trim: true, maxlength: 36 },
  exerciseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', required: true },
  startedAt: { type: Date, required: true },
  finishedAt: { type: Date, required: true },
  durationSeconds: { type: Number, required: true, min: 1, max: 86400 },
  completed: { type: Boolean, required: true, enum: [true] },
}, { _id: false });

const progressSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  workoutId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workout' },
  exerciseLogs: { type: [exerciseLogSchema], default: undefined },
  exerciseSession: { type: exerciseSessionSchema, default: undefined },
  activityType: { type: String, enum: ['gym', 'running', 'yoga', 'other'], default: 'other', index: true },
  activityName: { type: String, trim: true, maxlength: 80 },
  completed: { type: Boolean, required: true },
  repetitions: { type: Number, min: 0 },
  durationMinutes: { type: Number, min: 0, max: 1440 },
  distanceKm: { type: Number, min: 0.1, max: 500 },
  notes: { type: String, trim: true, maxlength: 500 },
  yogaPose: { type: String, enum: ['downward-facing-dog', 'warrior-ii', 'tree-pose', 'cobra-pose', 'childs-pose'] },
  postureStatus: { type: String, enum: ['good-alignment', 'needs-adjustment', 'insufficient-landmarks'] },
  postureFeedback: [{ type: String, trim: true, maxlength: 200 }],
  weightKg: { type: Number, min: 20, max: 500 },
  bodyFatPercent: { type: Number, min: 1, max: 75 },
  measurements: { type: Map, of: { type: Number, min: 0 } },
  analysisResult: { type: mongoose.Schema.Types.Mixed },
  date: { type: Date, default: Date.now, index: true },
}, { timestamps: true, versionKey: false });

progressSchema.index({ userId: 1, date: -1 });
progressSchema.index({ userId: 1, activityType: 1, date: -1 });
progressSchema.index({ userId: 1, 'exerciseSession.sessionId': 1 }, {
  unique: true,
  partialFilterExpression: { 'exerciseSession.sessionId': { $type: 'string' } },
});

export default mongoose.models.Progress ?? mongoose.model('Progress', progressSchema);
