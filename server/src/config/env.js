import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env first, then allow server/.env overrides if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgres://postgres:postgres@localhost:5432/krikbuzz_live'),
  REDIS_URL: z.string().optional().default(''),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('dev-only-insecure-secret-change-in-production'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(14).default(10),
  ADMIN_NAME: z.string().default('Match Admin'),
  ADMIN_EMAIL: z.string().email().optional().default('admin@krikbuzz.live'),
  ADMIN_PASSWORD: z.string().optional().default(''),
  DEMO_SIMULATOR_AUTOSTART: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  DEMO_SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(250).max(10000).default(2500),
  AI_PROVIDER: z.enum(['gemini', 'groq', 'openrouter', 'none']).default('none'),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(8000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  AI_COMMENTARY_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().default('llama-3.1-8b-instant'),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_MODEL: z.string().default('meta-llama/llama-3.1-8b-instruct:free'),
  MODERATION_MODE: z.enum(['auto', 'ai', 'local_filter']).default('auto'),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = parsed.data;

if (env.NODE_ENV === 'production' && env.JWT_SECRET.startsWith('dev-only-insecure')) {
  throw new Error('Production requires an explicit strong JWT_SECRET');
}

export function getAllowedOrigins() {
  return env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function isAiProviderConfigured() {
  if (env.AI_PROVIDER === 'gemini') return Boolean(env.GEMINI_API_KEY);
  if (env.AI_PROVIDER === 'groq') return Boolean(env.GROQ_API_KEY);
  if (env.AI_PROVIDER === 'openrouter') return Boolean(env.OPENROUTER_API_KEY);
  return false;
}

