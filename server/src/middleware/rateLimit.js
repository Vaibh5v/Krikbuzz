import { getRedisClients } from '../config/redis.js';
import { AppError } from './errorHandler.js';

// In-memory sliding window store (ONLY used as fallback in local dev / tests when Redis is absent)
const memoryBuckets = new Map();

// Periodic cleanup so the in-memory fallback never leaks memory
const cleanupTimer = setInterval(() => {
  const cutoff = Date.now() - 120_000;
  for (const [key, timestamps] of memoryBuckets.entries()) {
    const kept = timestamps.filter((t) => t > cutoff);
    if (kept.length === 0) {
      memoryBuckets.delete(key);
    } else {
      memoryBuckets.set(key, kept);
    }
  }
}, 60_000);
if (cleanupTimer.unref) cleanupTimer.unref();

/**
 * Distributed sliding-window rate limiter using Redis ZSET when available,
 * with a clearly documented in-memory fallback for single-node local development.
 */
export async function checkSlidingWindowLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const windowStart = now - windowMs;
  const redis = getRedisClients();

  if (redis?.rateLimitClient) {
    const client = redis.rateLimitClient;
    const redisKey = `rl:${key}`;
    const member = `${now}-${Math.random().toString(36).slice(2, 10)}`;

    const multi = client.multi();
    multi.zRemRangeByScore(redisKey, 0, windowStart);
    multi.zCard(redisKey);
    multi.zAdd(redisKey, { score: now, value: member });
    multi.pExpire(redisKey, windowMs + 1000);
    const results = await multi.exec();

    const currentCount = Number(results?.[1] ?? 0);
    if (currentCount >= maxRequests) {
      // Remove the speculatively added entry so blocked attempts don't extend the block unfairly
      await client.zRem(redisKey, member);
      return { allowed: false, remaining: 0, source: 'redis' };
    }
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - currentCount - 1),
      source: 'redis',
    };
  }

  // Single-instance in-memory fallback (dev/test only)
  const existing = (memoryBuckets.get(key) || []).filter((t) => t > windowStart);
  if (existing.length >= maxRequests) {
    memoryBuckets.set(key, existing);
    return { allowed: false, remaining: 0, source: 'memory' };
  }
  existing.push(now);
  memoryBuckets.set(key, existing);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.length),
    source: 'memory',
  };
}

export function resetMemoryRateLimits() {
  memoryBuckets.clear();
}

export function createRateLimiter({
  namespace,
  maxRequests,
  windowMs,
  keyFn = (req) => req.user?.id || req.ip || 'anonymous',
  message = 'Too many requests, please try again shortly.',
}) {
  return async (req, res, next) => {
    try {
      const key = `${namespace}:${keyFn(req)}`;
      const result = await checkSlidingWindowLimit(key, maxRequests, windowMs);
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      if (!result.allowed) {
        return next(new AppError(429, message, 'rate_limited'));
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

