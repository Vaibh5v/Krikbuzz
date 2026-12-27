import { AppError } from './errorHandler.js';

export function validateBody(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      return next(new AppError(400, details[0]?.message || 'Invalid request body', 'validation_error', details));
    }
    req.validatedBody = parsed.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'query',
        message: issue.message,
      }));
      return next(new AppError(400, details[0]?.message || 'Invalid query parameters', 'validation_error', details));
    }
    req.validatedQuery = parsed.data;
    return next();
  };
}

