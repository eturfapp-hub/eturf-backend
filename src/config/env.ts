import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

// Secrets that appear in docs/examples must never be accepted as real signing keys.
const KNOWN_PLACEHOLDER_SECRETS = [
  'change_me_in_production',
  'changeme',
  'change_me',
  'secret',
  'your-secret',
  'your_jwt_secret',
];

const envSchema = z.object({
  PORT: z.string().default('4000'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // ET-028: minimum level written by the structured logger (default: debug in development, info in production, silent in tests).
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional(),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  // Local dev: point to the downloaded JSON file. Production: base64-encode the JSON.
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_BASE64: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().min(1, 'CLOUDINARY_CLOUD_NAME is required'),
  CLOUDINARY_API_KEY: z.string().min(1, 'CLOUDINARY_API_KEY is required'),
  CLOUDINARY_API_SECRET: z.string().min(1, 'CLOUDINARY_API_SECRET is required'),
  // Browser origins allowed by CORS (ET-031). FRONTEND_URL may be a comma-separated list; CORS_ORIGINS adds more.
  // In production only these are allowed (no localhost, no wildcard). Native app requests are unaffected.
  FRONTEND_URL: z.string().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().optional(),
  // Global API requests per minute per client IP (default 100). Security-sensitive routes have their own, stricter limiters.
  RATE_LIMIT_GLOBAL_MAX: z.string().regex(/^\d+$/, 'RATE_LIMIT_GLOBAL_MAX must be a number').optional(),
  // The interactive API docs (/docs, /openapi.json) are off in production unless this is 'true'.
  ENABLE_API_DOCS: z.enum(['true', 'false']).optional(),
  API_BACKEND_URL: z.string().default('http://localhost:4000'),
  JWT_SECRET: z
    // zod 4: `error` replaces required_error/invalid_type_error; the message applies only when the value is missing.
    .string({ error: (issue) => (issue.input === undefined ? 'JWT_SECRET is required' : undefined) })
    .min(32, 'JWT_SECRET must be at least 32 characters (generate: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))")')
    .refine((v) => !KNOWN_PLACEHOLDER_SECRETS.includes(v.trim().toLowerCase()), 'JWT_SECRET must not be a placeholder value'),
  // Number of reverse-proxy hops in front of the API (e.g. '1' behind one load balancer), or
  // unset when the API is directly exposed. Required for correct per-client rate limiting.
  TRUST_PROXY: z.string().regex(/^\d+$/, 'TRUST_PROXY must be a number of hops').optional(),
  // 32 random bytes as 64 hex chars. Required for admin sign-in (encrypts admin TOTP secrets at rest). Keep it separate from JWT_SECRET.
  TOTP_ENCRYPTION_KEY: z
    .string()
    .transform((v) => (v.trim() === '' ? undefined : v.trim())) // a blank line in .env means 'not set'
    .pipe(
      z
        .string()
        .regex(/^[0-9a-fA-F]{64}$/, 'TOTP_ENCRYPTION_KEY must be 64 hex characters (generate: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))")')
        .optional()
    )
    .optional(),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.string().default('587'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

// Fail closed: never run with defaults/fallbacks when configuration is invalid
// (a silent fallback here previously allowed a public JWT secret in production).
if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(z.flattenError(parsed.error).fieldErrors);
  if (process.env.VERCEL !== '1') {
    process.exit(1);
  }
  throw new Error('Invalid environment configuration');
}

export type Env = z.infer<typeof envSchema>;

export const env: Env = parsed.data;
