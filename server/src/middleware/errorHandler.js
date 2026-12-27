import { env } from '../config/env.js';

export class AppError extends Error {
  constructor(statusCode, message, code = 'error', details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
    code: 'not_found',
  });
}

export function errorHandler(err, _req, res, _next) {
  // Handle malformed JSON bodies cleanly
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Invalid JSON payload',
      code: 'invalid_json',
    });
  }

  if (err instanceof AppError) {
    const body = { error: err.message, code: err.code };
    if (err.details) body.details = err.details;
    return res.status(err.statusCode).json(body);
  }

  // PostgreSQL unique violation
  if (err?.code === '23505') {
    return res.status(409).json({
      error: 'Resource already exists',
      code: 'conflict',
    });
  }

  // PostgreSQL invalid input syntax
  if (err?.code === '22P02') {
    return res.status(400).json({
      error: 'Invalid input syntax',
      code: 'invalid_input',
    });
  }

  console.error('[server] Unhandled error:', err);
  const message =
    env.NODE_ENV === 'production' ? 'Internal server error' : err?.message || 'Internal server error';
  return res.status(500).json({ error: message, code: 'internal_error' });
}

