import Exercise from '../models/Exercise.js';
import Injury from '../models/Injury.js';
import InjuryRule from '../models/InjuryRule.js';
import { AppError } from '../middleware/errorHandler.js';

function serializeInjury(injury) {
  return {
    id: String(injury._id),
    bodyPart: injury.bodyPart,
    ruleKey: injury.ruleKey,
    status: injury.status,
    severity: injury.severity,
    restrictions: injury.restrictions ?? [],
    reportedAt: injury.reportedAt,
    createdAt: injury.createdAt,
    updatedAt: injury.updatedAt,
  };
}

async function normalizeAndValidateInput(input) {
  const value = { ...input, bodyPart: input.bodyPart.trim().toLowerCase() };
  let rule;
  if (value.ruleKey) {
    rule = await InjuryRule.findOne({ key: value.ruleKey }).lean();
    if (!rule) throw new AppError('The selected injury restriction rule was not found.', 400, 'UNKNOWN_INJURY_RULE');
    if (rule.bodyPart.toLowerCase() !== value.bodyPart) {
      throw new AppError('The selected rule does not match the injury body part.', 400, 'INJURY_RULE_BODY_PART_MISMATCH');
    }
  }
  const [exerciseTags, allRules] = await Promise.all([Exercise.distinct('contraindications'), InjuryRule.find({}).select('exclusionTags').lean()]);
  const knownTags = new Set([...exerciseTags, ...allRules.flatMap(({ exclusionTags }) => exclusionTags)].map((tag) => String(tag).toLowerCase()));
  const requestedTags = value.restrictions ?? [];
  const unknownTags = requestedTags.filter((tag) => !knownTags.has(tag));
  if (unknownTags.length) {
    throw new AppError(`Unsupported restriction tag: ${unknownTags.join(', ')}.`, 400, 'UNKNOWN_INJURY_RESTRICTION');
  }
  value.restrictions = [...new Set([...requestedTags, ...(rule?.exclusionTags ?? [])])];
  return value;
}

export async function createInjury(userId, input) {
  const value = await normalizeAndValidateInput(input);
  const injury = await Injury.create({ userId, ...value });
  return serializeInjury(injury);
}

export async function listInjuries(userId) {
  const injuries = await Injury.find({ userId }).sort({ createdAt: -1 }).lean();
  return injuries.map(serializeInjury);
}

export async function updateInjury(userId, injuryId, input) {
  const value = await normalizeAndValidateInput(input);
  const injury = await Injury.findOneAndUpdate({ _id: injuryId, userId }, { $set: value }, { new: true, runValidators: true });
  if (!injury) throw new AppError('Injury record was not found.', 404, 'INJURY_NOT_FOUND');
  return serializeInjury(injury);
}

export async function deleteInjury(userId, injuryId) {
  const injury = await Injury.findOneAndDelete({ _id: injuryId, userId });
  if (!injury) throw new AppError('Injury record was not found.', 404, 'INJURY_NOT_FOUND');
}
