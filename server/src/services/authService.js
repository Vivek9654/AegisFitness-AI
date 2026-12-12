import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { getJwtLifetime, getJwtSecret } from '../config/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { normalizeFitnessGoal } from '../domain/fitnessGoals.js';

const BCRYPT_ROUNDS = 12;
const dummyPasswordHash = bcrypt.hashSync(randomBytes(32).toString('hex'), BCRYPT_ROUNDS);

export function serializeUser(user) {
  const baseline = user.beforeAegisFit;
  const hasBaseline = Boolean(baseline?.date && ['weightKg', 'bodyFatPercent', 'waistCm', 'chestCm', 'hipCm'].some((field) => Number.isFinite(Number(baseline[field]))));
  return {
    id: user.id ?? String(user._id),
    name: user.name,
    email: user.email,
    ...(typeof user.isAdult === 'boolean' ? { isAdult: user.isAdult } : {}),
    age: user.age,
    gender: user.gender,
    height: user.height,
    weight: user.weight,
    goal: normalizeFitnessGoal(user.goal),
    lifestyle: user.lifestyle,
    dietPreference: user.dietPreference,
    allergenExclusions: user.allergenExclusions ?? [],
    ...(hasBaseline ? { beforeAegisFit: {
      weightKg: baseline.weightKg,
      bodyFatPercent: baseline.bodyFatPercent,
      waistCm: baseline.waistCm,
      chestCm: baseline.chestCm,
      hipCm: baseline.hipCm,
      date: baseline.date,
      notes: baseline.notes,
    } } : {}),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function issueToken(user) {
  return jwt.sign(
    { tv: user.tokenVersion },
    getJwtSecret(),
    { algorithm: 'HS256', subject: user.id, expiresIn: getJwtLifetime() },
  );
}

export async function registerUser(input) {
  const existing = await User.exists({ email: input.email });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409, 'EMAIL_ALREADY_REGISTERED');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await User.create({
    name: input.name,
    email: input.email,
    passwordHash,
    isAdult: input.isAdult,
    age: input.age,
    gender: input.gender,
    height: input.height,
    weight: input.weight,
    goal: input.goal,
    lifestyle: input.lifestyle,
    dietPreference: input.dietPreference,
    allergenExclusions: input.allergenExclusions,
  });

  return { user: serializeUser(user), token: issueToken(user) };
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash +tokenVersion');
  const passwordHash = user?.passwordHash ?? dummyPasswordHash;
  const passwordMatches = await bcrypt.compare(password, passwordHash);
  if (!user || !passwordMatches) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  return { user: serializeUser(user), token: issueToken(user) };
}

export async function logoutUser({ userId, tokenVersion }) {
  const result = await User.updateOne(
    { _id: userId, tokenVersion },
    { $inc: { tokenVersion: 1 } },
  );
  if (result.modifiedCount !== 1) {
    throw new AppError('The authentication token is invalid or expired.', 401, 'AUTHENTICATION_ERROR');
  }
}
