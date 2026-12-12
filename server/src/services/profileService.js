import User from '../models/User.js';
import { AppError } from '../middleware/errorHandler.js';
import { serializeUser } from './authService.js';

export async function getUserProfile(userId) {
  const user = await User.findById(userId);
  if (!user) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');
  return serializeUser(user);
}

export async function updateUserProfile(userId, changes) {
  const user = await User.findById(userId);
  if (!user) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');
  Object.assign(user, changes);
  if (changes.allergenExclusions) user.allergenExclusions = [...new Set(changes.allergenExclusions)];
  await user.save();
  return serializeUser(user);
}

export async function setUserAgeSelection(userId, isAdult) {
  const user = await User.findOneAndUpdate(
    { _id: userId, $or: [{ isAdult: { $exists: false } }, { isAdult: null }] },
    { $set: { isAdult } },
    { new: true, runValidators: true },
  );
  if (user) return serializeUser(user);

  const exists = await User.exists({ _id: userId });
  if (!exists) throw new AppError('User account was not found.', 404, 'USER_NOT_FOUND');
  throw new AppError('Your age selection has already been saved and cannot be changed.', 409, 'AGE_SELECTION_ALREADY_SET');
}
