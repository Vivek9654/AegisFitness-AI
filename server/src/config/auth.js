import { AppError } from '../middleware/errorHandler.js';

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new AppError('JWT_SECRET must be configured with at least 32 bytes.', 500, 'AUTH_CONFIGURATION_ERROR');
  }
  return secret;
}

export function getJwtLifetime() {
  const lifetime = process.env.JWT_EXPIRES_IN || '1d';
  if (!/^\d+[smhd]$/.test(lifetime)) {
    throw new AppError('JWT_EXPIRES_IN must use seconds, minutes, hours, or days (for example: 1d).', 500, 'AUTH_CONFIGURATION_ERROR');
  }
  return lifetime;
}

export function assertAuthConfiguration() {
  getJwtSecret();
  getJwtLifetime();
}
