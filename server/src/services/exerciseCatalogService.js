import mongoose from 'mongoose';
import Exercise from '../models/Exercise.js';
import { AppError } from '../middleware/errorHandler.js';
import { EXERCISE_GOAL_TERMS, normalizeFitnessGoal } from '../domain/fitnessGoals.js';

export async function listExercises(filters) {
  const query = {};
  if (filters.category) query.category = filters.category;
  if (filters.muscleGroup) query.muscleGroup = new RegExp(`^${escapeRegex(filters.muscleGroup)}$`, 'i');
  if (filters.difficulty) query.difficulty = filters.difficulty;
  if (filters.activity) query.activityTypes = filters.activity;
  if (filters.goal) query.goals = { $in: EXERCISE_GOAL_TERMS[normalizeFitnessGoal(filters.goal)] ?? [] };
  if (filters.equipment) query.equipment = filters.equipment.toLowerCase();
  if (filters.search) query.name = new RegExp(escapeRegex(filters.search), 'i');
  const [items, total] = await Promise.all([
    Exercise.find(query).select('-poseRules -__v').sort({ name: 1 }).skip(filters.offset).limit(filters.limit).lean(),
    Exercise.countDocuments(query),
  ]);
  return { items, total, limit: filters.limit, offset: filters.offset };
}

export async function getExercise(key) {
  const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key.toLowerCase() };
  const exercise = await Exercise.findOne(query).select('-poseRules -__v').lean();
  if (!exercise) throw new AppError('Exercise was not found.', 404, 'EXERCISE_NOT_FOUND');
  return exercise;
}

function escapeRegex(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
