import { createClient } from 'redis';
import { env } from './env.js';

let pubClient = null;
let subClient = null;
let rateLimitClient = null;
let redisReady = false;

export async function initRedis() {
  if (!env.REDIS_URL) {
    console.warn(
      '[redis] REDIS_URL not set — running in single-instance mode (in-memory rate limiter fallback enabled for local dev).'
    );
    return null;
  }

  try {
    const baseOptions = {
      url: env.REDIS_URL,
      socket: {
        reconnectStrategy: (retries) => {
          if (retries > 5) return new Error('Redis reconnect limit reached');
          return Math.min(retries * 200, 2000);
        },
      },
    };

    pubClient = createClient(baseOptions);
    subClient = pubClient.duplicate();
    rateLimitClient = pubClient.duplicate();

    for (const [label, client] of [
      ['pub', pubClient],
      ['sub', subClient],
      ['rate', rateLimitClient],
    ]) {
      client.on('error', (err) => {
        console.error(`[redis:${label}] error:`, err.message);
      });
    }

    await Promise.all([pubClient.connect(), subClient.connect(), rateLimitClient.connect()]);
    redisReady = true;
    console.log('[redis] Connected pub/sub and rate-limit clients');
    return { pubClient, subClient, rateLimitClient };
  } catch (err) {
    console.warn(
      `[redis] Failed to connect (${err.message}) — degrading gracefully to single-instance mode.`
    );
    await closeRedis();
    return null;
  }
}

export function getRedisClients() {
  if (!redisReady) return null;
  return { pubClient, subClient, rateLimitClient };
}

export function isRedisEnabled() {
  return redisReady && Boolean(rateLimitClient);
}

export async function closeRedis() {
  redisReady = false;
  const clients = [pubClient, subClient, rateLimitClient].filter(Boolean);
  pubClient = null;
  subClient = null;
  rateLimitClient = null;
  await Promise.allSettled(
    clients.map((client) => (client.isOpen ? client.quit() : Promise.resolve()))
  );
}

