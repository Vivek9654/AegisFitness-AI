import { z } from 'zod';
import { FITNESS_GOAL_INPUTS, normalizeFitnessGoal } from '../domain/fitnessGoals.js';
import { ALLERGENS } from '../domain/nutritionMetadata.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid record ID.');
const positiveNumber = z.coerce.number().finite().positive();
const allergenListSchema = z.array(z.enum(ALLERGENS)).max(10);
export const fitnessGoalSchema = z.string().trim().min(1).max(100)
  .refine((value) => FITNESS_GOAL_INPUTS.includes(value) || normalizeFitnessGoal(value) !== null, 'Choose a supported fitness goal.')
  .transform((value) => normalizeFitnessGoal(value));

const passwordSchema = z.string().min(12, 'Password must be at least 12 characters.').max(72, 'Password must be no more than 72 characters.').refine(
  (value) => Buffer.byteLength(value, 'utf8') <= 72,
  'Password must not exceed 72 UTF-8 bytes.',
);

export const registrationSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: passwordSchema,
  isAdult: z.boolean(),
  age: z.coerce.number().int().min(1).max(120).optional(),
  gender: z.string().trim().min(1).max(40).optional(),
  height: positiveNumber.max(260).optional(),
  weight: positiveNumber.max(500).optional(),
  goal: fitnessGoalSchema.optional(),
  lifestyle: z.string().trim().min(1).max(100).optional(),
  dietPreference: z.enum(['vegetarian', 'non-vegetarian', 'vegan', 'other']).optional(),
  allergenExclusions: allergenListSchema.optional(),
}).strict();

export const ageSelectionSchema = z.object({ isAdult: z.boolean() }).strict();

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(72),
}).strict();

const beforeAegisFitSchema = z.object({
  weightKg: z.number().finite().min(20).max(500).optional(),
  bodyFatPercent: z.number().finite().min(1).max(75).optional(),
  waistCm: z.number().finite().min(1).max(500).optional(),
  chestCm: z.number().finite().min(1).max(500).optional(),
  hipCm: z.number().finite().min(1).max(500).optional(),
  date: z.string().datetime().refine((value) => Date.parse(value) <= Date.now(), 'Baseline date cannot be in the future.'),
  notes: z.string().trim().max(500).optional(),
}).strict().refine((value) => ['weightKg', 'bodyFatPercent', 'waistCm', 'chestCm', 'hipCm'].some((field) => value[field] !== undefined), 'Add at least one baseline measurement.');

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  age: z.coerce.number().int().min(1).max(120).optional(),
  gender: z.string().trim().min(1).max(40).optional(),
  height: positiveNumber.max(260).optional(),
  weight: positiveNumber.max(500).optional(),
  goal: fitnessGoalSchema.optional(),
  lifestyle: z.string().trim().min(1).max(100).optional(),
  dietPreference: z.enum(['vegetarian', 'non-vegetarian', 'vegan', 'other']).optional(),
  allergenExclusions: allergenListSchema.optional(),
  beforeAegisFit: beforeAegisFitSchema.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Provide at least one profile field.');

const assessmentProfileSchema = z.object({
  age: z.coerce.number().int().min(1).max(120).optional(),
  gender: z.string().trim().min(1).max(40).optional(),
  height: positiveNumber.max(260).optional(),
  weight: positiveNumber.max(500).optional(),
  lifestyle: z.string().trim().min(1).max(100).optional(),
  dietPreference: z.enum(['vegetarian', 'non-vegetarian', 'vegan', 'other']).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Provide at least one profile field.');

export const assessmentCreateSchema = z.object({
  activityName: z.enum(['cricket', 'football', 'basketball', 'badminton', 'tennis', 'swimming', 'running', 'cycling', 'gym', 'yoga', 'martial-arts']),
  daysPerWeek: z.number().int().min(1).max(7),
  hoursPerSession: z.number().min(0.25).max(12),
  experienceYears: z.number().min(0).max(100),
  previousInjury: z.boolean(),
  fitnessGoal: fitnessGoalSchema,
  availableEquipment: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  preferredTrainingLocation: z.enum(['home', 'gym', 'outdoors', 'other']).optional(),
  profile: assessmentProfileSchema.optional(),
}).strict();

export const activityCreateSchema = assessmentCreateSchema;

export const assessmentParamsSchema = z.object({
  assessmentId: objectId,
}).strict();

export const assessmentListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export const injuryCreateSchema = z.object({
  bodyPart: z.string().trim().min(1).max(80),
  ruleKey: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/).optional(),
  status: z.enum(['current', 'previous', 'limitation']),
  severity: z.enum(['self-reported-mild', 'self-reported-moderate', 'self-reported-severe', 'not-specified']).default('not-specified'),
  restrictions: z.array(z.string().trim().toLowerCase().min(1).max(80)).max(20).default([]),
}).strict().refine((value) => Boolean(value.ruleKey || value.restrictions.length), 'Select a project restriction rule or provide at least one restriction.');

export const injuryIdParamsSchema = z.object({ id: objectId }).strict();

export const exerciseListQuerySchema = z.object({
  category: z.enum(['strength', 'cardio', 'mobility', 'core', 'skill-practice']).optional(),
  muscleGroup: z.string().trim().min(1).max(80).optional(),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  activity: z.enum(['cricket', 'football', 'basketball', 'badminton', 'tennis', 'swimming', 'running', 'cycling', 'gym', 'yoga', 'martial-arts']).optional(),
  goal: fitnessGoalSchema.optional(),
  equipment: z.string().trim().min(1).max(60).optional(),
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();

export const exerciseKeySchema = z.object({
  exerciseKey: z.string().regex(/^(?:[a-f\d]{24}|[a-z0-9]+(?:-[a-z0-9]+)*)$/i, 'Must be a valid exercise ID or slug.'),
}).strict();

export const workoutGenerateSchema = z.object({}).strict().default({});

export const workoutListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export const workoutParamsSchema = z.object({
  workoutId: objectId,
}).strict();

export const foodListQuerySchema = z.object({
  dietType: z.enum(['vegetarian', 'non-vegetarian', 'vegan', 'other']).optional(),
  mealType: z.enum(['breakfast', 'lunch', 'snack', 'dinner']).optional(),
  foodCategory: z.enum(['prepared-dish', 'cereal', 'pulse', 'protein', 'fruit', 'vegetable', 'other']).optional(),
  search: z.string().trim().max(100).optional(),
  calculable: z.enum(['true', 'false']).optional(),
  excludeAllergens: z.preprocess((value) => typeof value === 'string' ? value.split(',').filter(Boolean) : [], allergenListSchema),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
}).strict();

export const foodKeySchema = z.object({
  foodKey: z.string().regex(/^(?:[a-f\\d]{24}|[a-z0-9]+(?:-[a-z0-9]+)*)$/i, 'Must be a valid food ID or slug.'),
}).strict();

export const dietGenerateSchema = z.object({
  goal: fitnessGoalSchema.optional(),
  dietType: z.enum(['vegetarian', 'non-vegetarian', 'vegan', 'other']).optional(),
  allergenExclusions: allergenListSchema.optional(),
}).strict().default({});

export const dietPlanParamsSchema = z.object({ dietPlanId: objectId }).strict();

export const dietPlanListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export const recommendationGenerateSchema = z.object({
  goal: fitnessGoalSchema.optional(),
  dietType: z.enum(['vegetarian', 'non-vegetarian', 'vegan', 'other']).optional(),
  allergenExclusions: allergenListSchema.optional(),
}).strict().default({});

export const recommendationListQuerySchema = z.object({
  type: z.enum(['workout', 'diet', 'equipment']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export const recommendationParamsSchema = z.object({ recommendationId: objectId }).strict();

export const coachChatSchema = z.object({
  message: z.string().trim().min(1, 'Enter a message.').max(1000, 'Messages can contain at most 1000 characters.'),
}).strict();

export const coachConsentSchema = z.object({
  consent: z.literal(true, 'Explicit consent is required.'),
  providerId: z.string().trim().min(1).max(80).regex(/^[a-z0-9-]+$/),
  policyVersion: z.string().trim().min(1).max(80),
}).strict();

const poseLandmarkSchema = z.object({
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
  z: z.number().finite().min(-5).max(5).optional(),
  visibility: z.number().finite().min(0).max(1).optional(),
  presence: z.number().finite().min(0).max(1).optional(),
}).strict();

export const visionAnalyzeSchema = z.object({
  exercise: z.string().trim().min(1).max(60),
  frames: z.array(z.object({
    timestampMs: z.number().finite().nonnegative().optional(),
    imageWidth: z.number().int().min(32).max(4096),
    imageHeight: z.number().int().min(32).max(4096),
    poses: z.array(z.array(poseLandmarkSchema).max(33)).max(2),
  }).strict()).min(1).max(120),
}).strict().superRefine(({ frames }, context) => {
  let previous = -1;
  frames.forEach((frame, index) => {
    if (frame.timestampMs === undefined) return;
    if (frame.timestampMs <= previous) context.addIssue({ code: 'custom', path: ['frames', index, 'timestampMs'], message: 'Frame timestamps must increase.' });
    previous = frame.timestampMs;
  });
});

const progressFields = {
  workoutId: objectId.optional(),
  exerciseSession: z.object({
    sessionId: z.string().uuid(),
    exerciseId: objectId,
    startedAt: z.string().datetime().refine((value) => Date.parse(value) <= Date.now(), 'Session start cannot be in the future.'),
    finishedAt: z.string().datetime().refine((value) => Date.parse(value) <= Date.now(), 'Session finish cannot be in the future.'),
    durationSeconds: z.number().int().min(1).max(86400),
    completed: z.literal(true),
  }).strict().optional(),
  exerciseLogs: z.array(z.object({
    exerciseId: objectId,
    sets: z.array(z.object({
      setNumber: z.number().int().min(1).max(30),
      repetitions: z.number().int().min(0).max(100000).optional(),
      loadValue: z.number().finite().min(0).max(1000).optional(),
      loadUnit: z.enum(['kg', 'lb']).optional(),
      durationSeconds: z.number().finite().min(0).max(86400).optional(),
      completed: z.boolean(),
      recordedAt: z.string().datetime().refine((value) => Date.parse(value) <= Date.now(), 'Set timestamp cannot be in the future.').optional(),
    }).strict()).min(1).max(30),
    completed: z.boolean(),
    recordedAt: z.string().datetime().refine((value) => Date.parse(value) <= Date.now(), 'Exercise timestamp cannot be in the future.').optional(),
  }).strict()).max(50).optional(),
  activityType: z.enum(['gym', 'running', 'yoga', 'other']).optional(),
  activityName: z.string().trim().min(1).max(80).optional(),
  completed: z.boolean(),
  repetitions: z.number().int().min(0).max(100000).optional(),
  durationMinutes: z.number().finite().min(0).max(1440).optional(),
  distanceKm: z.number().finite().min(0.1).max(500).optional(),
  notes: z.string().trim().max(500).optional(),
  yogaPose: z.enum(['downward-facing-dog', 'warrior-ii', 'tree-pose', 'cobra-pose', 'childs-pose']).optional(),
  postureStatus: z.enum(['good-alignment', 'needs-adjustment', 'insufficient-landmarks']).optional(),
  postureFeedback: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
  weightKg: z.number().finite().min(20).max(500).optional(),
  bodyFatPercent: z.number().finite().min(1).max(75).optional(),
  measurements: z.record(z.string().trim().min(1).max(60), z.number().finite().min(0).max(500)).refine((value) => Object.keys(value).length <= 20, 'At most 20 measurements are allowed.').optional(),
  analysisResult: z.record(z.string().max(60), z.unknown()).optional(),
  date: z.string().datetime().refine((value) => Date.parse(value) <= Date.now(), 'Date cannot be in the future.').optional(),
};

function validateProgressBody(value, context) {
  if (value.exerciseSession) {
    if (Date.parse(value.exerciseSession.finishedAt) <= Date.parse(value.exerciseSession.startedAt)) context.addIssue({ code: 'custom', path: ['exerciseSession', 'finishedAt'], message: 'Session finish must be after its start.' });
    const wallSeconds = (Date.parse(value.exerciseSession.finishedAt) - Date.parse(value.exerciseSession.startedAt)) / 1000;
    if (value.exerciseSession.durationSeconds > wallSeconds + 1) context.addIssue({ code: 'custom', path: ['exerciseSession', 'durationSeconds'], message: 'Recorded active duration cannot exceed the session elapsed time.' });
    if (value.completed !== true) context.addIssue({ code: 'custom', path: ['completed'], message: 'A saved exercise session must be completed.' });
  }
  value.exerciseLogs?.forEach((log, logIndex) => {
    const setNumbers = new Set();
    log.sets.forEach((set, setIndex) => {
      if (setNumbers.has(set.setNumber)) context.addIssue({ code: 'custom', path: ['exerciseLogs', logIndex, 'sets', setIndex, 'setNumber'], message: 'Set numbers must be unique within an exercise record.' });
      setNumbers.add(set.setNumber);
      if (set.repetitions === undefined && set.durationSeconds === undefined) context.addIssue({ code: 'custom', path: ['exerciseLogs', logIndex, 'sets', setIndex], message: 'Record repetitions or duration for each set.' });
      if (set.loadValue !== undefined && set.loadUnit === undefined) context.addIssue({ code: 'custom', path: ['exerciseLogs', logIndex, 'sets', setIndex, 'loadUnit'], message: 'Choose kg or lb when recording a load.' });
      if (set.loadUnit !== undefined && set.loadValue === undefined) context.addIssue({ code: 'custom', path: ['exerciseLogs', logIndex, 'sets', setIndex, 'loadValue'], message: 'Record a load value when choosing a load unit.' });
    });
  });
  if (value.activityType === 'running') {
    if (!(value.distanceKm > 0)) context.addIssue({ code: 'custom', path: ['distanceKm'], message: 'Running entries need a distance greater than zero.' });
    if (!(value.durationMinutes > 0)) context.addIssue({ code: 'custom', path: ['durationMinutes'], message: 'Running entries need a duration greater than zero.' });
  }
  if (value.activityType === 'yoga' && !value.yogaPose) context.addIssue({ code: 'custom', path: ['yogaPose'], message: 'Select the yoga pose for this session.' });
  for (const key of ['waistCm', 'chestCm', 'hipCm']) {
    if (value.measurements?.[key] !== undefined && value.measurements[key] < 1) context.addIssue({ code: 'custom', path: ['measurements', key], message: `${key} must be greater than zero.` });
  }
}

export const progressCreateSchema = z.object(progressFields).strict().superRefine((value, context) => {
  if (value.exerciseLogs?.length && !value.workoutId) context.addIssue({ code: 'custom', path: ['workoutId'], message: 'Exercise-level records must be linked to a workout.' });
  validateProgressBody(value, context);
});

export const progressUpdateSchema = z.object({
  ...progressFields,
  completed: z.boolean().optional(),
}).strict().superRefine((value, context) => {
  if (!Object.keys(value).length) context.addIssue({ code: 'custom', message: 'Provide at least one progress field.' });
  if (value.exerciseSession) context.addIssue({ code: 'custom', path: ['exerciseSession'], message: 'Exercise timer sessions can only be created when finished.' });
  validateProgressBody(value, context);
});

export const progressParamsSchema = z.object({ progressId: objectId }).strict();
export const progressListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(50),
  before: z.string().datetime().optional(),
  after: z.string().datetime().optional(),
}).strict().refine((value) => !value.before || !value.after || value.after <= value.before, { message: 'after must be earlier than before.' });

export const leaderboardQuerySchema = z.object({
  activity: z.enum(['all', 'workouts', 'running', 'yoga']).default('all'),
  period: z.enum(['weekly', 'monthly']).default('weekly'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export const cartItemSchema = z.object({
  productId: objectId,
  vendor: z.string().trim().min(1).max(80),
  quantity: z.number().int().min(1).max(99),
}).strict();

export const productQuerySchema = z.object({
  category: z.string().trim().min(1).max(80).optional(),
  activityType: z.string().trim().min(1).max(80).optional(),
  skillLevel: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  maxPrice: z.coerce.number().finite().nonnegative().optional(),
  search: z.string().trim().max(100).optional(),
  type: z.enum(['equipment', 'accessory', 'apparel', 'other']).optional(),
  available: z.enum(['true', 'false']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
}).strict();

export const productParamsSchema = z.object({ productKey: z.string().regex(/^(?:[a-f\d]{24}|[a-z0-9]+(?:-[a-z0-9]+)*)$/i) }).strict();
export const cartItemIdSchema = z.object({ itemId: objectId }).strict();
export const cartQuantitySchema = z.object({ quantity: z.number().int().min(1).max(99) }).strict();
