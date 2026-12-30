import 'dotenv/config';
import { z } from 'zod';
import { DEFAULTS } from './defaults.js';

const booleanFromString = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return ['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase());
  return value;
}, z.boolean());

const baseUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => /^https?:\/\//i.test(value), 'Must start with http:// or https://')
  .pipe(z.url())
  .transform((value) => value.replace(/\/+$/, ''));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(DEFAULTS.PORT),
  GEOCODING_BASE_URL: baseUrlSchema.default(DEFAULTS.GEOCODING_BASE_URL),
  FORECAST_BASE_URL: baseUrlSchema.default(DEFAULTS.FORECAST_BASE_URL),
  UPSTREAM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(DEFAULTS.UPSTREAM_TIMEOUT_MS),
  CACHE_TTL_SECONDS: z.coerce.number().int().min(0).max(3600).default(DEFAULTS.CACHE_TTL_SECONDS),
  CACHE_MAX_ENTRIES: z.coerce.number().int().min(10).max(2000).default(DEFAULTS.CACHE_MAX_ENTRIES),
  CORS_ORIGINS: z.string().default(DEFAULTS.CORS_ORIGINS),
  TRUST_PROXY: booleanFromString.default(DEFAULTS.TRUST_PROXY),
  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(DEFAULTS.RATE_LIMIT_WINDOW_MINUTES),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).max(10000).default(DEFAULTS.RATE_LIMIT_MAX),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

const data = parsed.data;
const corsOrigins = data.CORS_ORIGINS.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (data.NODE_ENV === 'production' && (corsOrigins.length === 0 || corsOrigins.includes('*'))) {
  throw new Error('CORS_ORIGINS must be an explicit allowlist in production');
}

export const env = Object.freeze({
  ...data,
  CORS_ORIGINS: corsOrigins,
  CACHE_TTL_MS: data.CACHE_TTL_SECONDS * 1000,
  IS_PRODUCTION: data.NODE_ENV === 'production',
});
