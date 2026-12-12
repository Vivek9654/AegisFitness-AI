import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/auth.js';
import { AppError } from './errorHandler.js';
import User from '../models/User.js';

export async function authenticate(request, _response, next) {
  const authorization = request.get('authorization');
  const match = authorization?.match(/^Bearer ([A-Za-z0-9._-]{1,4096})$/);
  if (!match) {
    return next(new AppError('Authentication is required.', 401, 'AUTHENTICATION_REQUIRED'));
  }

  try {
    const payload = jwt.verify(match[1], getJwtSecret(), { algorithms: ['HS256'] });
    if (typeof payload !== 'object' || typeof payload.sub !== 'string' || !Number.isInteger(payload.tv)) {
      throw new AppError('The authentication token is invalid or expired.', 401, 'AUTHENTICATION_ERROR');
    }

    const user = await User.findById(payload.sub).select('_id role +tokenVersion');
    if (!user || user.tokenVersion !== payload.tv) {
      throw new AppError('The authentication token is invalid or expired.', 401, 'AUTHENTICATION_ERROR');
    }

    request.auth = { userId: user.id, role: user.role, tokenVersion: user.tokenVersion };
    return next();
  } catch (error) {
    if (error instanceof AppError) return next(error);
    return next(error);
  }
}
