import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { findUserById } from '../repositories/userRepository.js';
import { AppError } from './errorHandler.js';

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

export async function requireAuth(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next(new AppError(401, 'Authentication required', 'unauthorized'));
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      return next(new AppError(401, 'Invalid or expired authentication token', 'invalid_token'));
    }

    const user = await findUserById(payload.sub);
    if (!user) {
      return next(new AppError(401, 'Account no longer exists', 'unauthorized'));
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) return next();
    const payload = verifyToken(token);
    const user = await findUserById(payload.sub);
    if (user) req.user = user;
  } catch {
    // Optional auth ignores invalid tokens and treats the request as anonymous.
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required', 'unauthorized'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'Insufficient permissions for this action', 'forbidden'));
    }
    return next();
  };
}

