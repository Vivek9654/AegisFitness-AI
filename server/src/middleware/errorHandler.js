import mongoose from 'mongoose';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function notFoundHandler(request, _response, next) {
  next(new AppError(`Route not found: ${request.method} ${request.path}`, 404, 'NOT_FOUND'));
}

export function errorHandler(error, _request, response, _next) {
  let statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
  let code = error.code ?? 'INTERNAL_ERROR';
  let message = error.message ?? 'An unexpected error occurred.';
  let details;

  if (error instanceof ZodError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed.';
    details = error.issues.map(({ path, message: issueMessage }) => ({
      field: path.join('.'),
      message: issueMessage,
    }));
  } else if (error instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'The submitted data is invalid.';
    details = Object.values(error.errors).map((item) => ({ field: item.path, message: item.message }));
  } else if (error instanceof mongoose.Error.CastError) {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = `Invalid value for ${error.path}.`;
  } else if (error?.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_RECORD';
    message = 'A record with that unique value already exists.';
  } else if (error instanceof SyntaxError && 'body' in error) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Request body must contain valid JSON.';
  } else if (error?.name === 'TokenExpiredError' || error?.name === 'JsonWebTokenError') {
    statusCode = 401;
    code = 'AUTHENTICATION_ERROR';
    message = 'The authentication token is invalid or expired.';
  } else if (error?.name === 'MongooseServerSelectionError' || error?.name === 'MongoNetworkError') {
    statusCode = 503;
    code = 'DATABASE_UNAVAILABLE';
    message = 'Database service is temporarily unavailable.';
  }

  if (statusCode >= 500 && code === 'INTERNAL_ERROR') {
    console.error('Unhandled API error:', error?.name ?? 'Error');
    code = 'INTERNAL_ERROR';
    message = 'An unexpected server error occurred.';
    details = undefined;
  }

  response.status(statusCode).json({
    error: { code, message, ...(details ? { details } : {}) },
  });
}
