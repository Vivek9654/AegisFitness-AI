import mongoose from 'mongoose';
import Activity from '../models/Activity.js';
import User from '../models/User.js';
import { AppError } from '../middleware/errorHandler.js';
import { normalizeFitnessGoal } from '../domain/fitnessGoals.js';

const activityCategoriesByName = Object.freeze({
  cricket: 'team-sport',
  football: 'team-sport',
  basketball: 'team-sport',
  badminton: 'racket-sport',
  tennis: 'racket-sport',
  swimming: 'aquatic',
  running: 'endurance',
  cycling: 'endurance',
  gym: 'fitness',
  yoga: 'fitness',
  'martial-arts': 'combat-sport',
});

export function classifyActivity(activityName) {
  const category = activityCategoriesByName[activityName];
  if (!category) throw new AppError('Unsupported activity.', 400, 'UNSUPPORTED_ACTIVITY');
  return { activityName, category };
}

/**
 * Transparent project rule; thresholds are implementation defaults, not validated
 * fitness standards or measured classification performance.
 */
export function classifySkillLevel({ experienceYears, daysPerWeek }) {
  if (experienceYears >= 3 && daysPerWeek >= 4) {
    return {
      skillLevel: 'advanced',
      explanation: 'At least 3 years of experience and training at least 4 days per week.',
    };
  }
  if (experienceYears >= 1 && daysPerWeek >= 2) {
    return {
      skillLevel: 'intermediate',
      explanation: 'At least 1 year of experience and training at least 2 days per week, without meeting the advanced rule.',
    };
  }
  return {
    skillLevel: 'beginner',
    explanation: 'The submitted experience and weekly frequency do not meet the configured intermediate rule.',
  };
}

function serializeAssessment(assessment) {
  return {
    id: assessment.id ?? String(assessment._id),
    activityName: assessment.activityName,
    activityCategory: assessment.activityCategory,
    fitnessGoal: normalizeFitnessGoal(assessment.fitnessGoal),
    daysPerWeek: assessment.daysPerWeek,
    hoursPerSession: assessment.hoursPerSession,
    experienceYears: assessment.experienceYears,
    previousInjury: assessment.previousInjury,
    skillLevel: assessment.skillLevel,
    classificationExplanation: assessment.classificationExplanation,
    availableEquipment: assessment.availableEquipment ?? [],
    preferredTrainingLocation: assessment.preferredTrainingLocation,
    createdAt: assessment.createdAt,
    updatedAt: assessment.updatedAt,
  };
}

export async function submitAssessment(userId, input) {
  const { category } = classifyActivity(input.activityName);
  const fitnessGoal = normalizeFitnessGoal(input.fitnessGoal);
  if (!fitnessGoal) throw new AppError('Choose a supported fitness goal.', 400, 'UNSUPPORTED_FITNESS_GOAL');
  const classification = classifySkillLevel(input);
  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const user = await User.findById(userId).session(session);
      if (!user) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');

      if (input.profile) Object.assign(user, input.profile);
      user.goal = fitnessGoal;
      await user.save({ session });

      const [assessment] = await Activity.create([{
        userId,
        activityName: input.activityName,
        activityCategory: category,
        fitnessGoal,
        daysPerWeek: input.daysPerWeek,
        hoursPerSession: input.hoursPerSession,
        experienceYears: input.experienceYears,
        previousInjury: input.previousInjury,
        skillLevel: classification.skillLevel,
        classificationExplanation: classification.explanation,
        availableEquipment: input.availableEquipment,
        preferredTrainingLocation: input.preferredTrainingLocation,
      }], { session });

      result = serializeAssessment(assessment);
    });
  } finally {
    await session.endSession();
  }

  return result;
}

export async function listAssessments(userId, limit = 50) {
  const assessments = await Activity.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean();
  return assessments.map(serializeAssessment);
}

export async function getAssessment(userId, assessmentId) {
  const assessment = await Activity.findOne({ _id: assessmentId, userId }).lean();
  if (!assessment) throw new AppError('Assessment was not found.', 404, 'ASSESSMENT_NOT_FOUND');
  return serializeAssessment(assessment);
}
