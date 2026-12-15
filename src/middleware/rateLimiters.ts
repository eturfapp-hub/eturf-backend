import type { Request } from 'express';
import rateLimit, { type Options } from 'express-rate-limit';
import { env } from '../config/env';
import { MongoRateLimitStore } from '../utils/mongoRateLimitStore';

export const tooMany = { statusCode: 429, success: false, message: 'Too many requests. Please try again later.' };

/**
 * Shared (MongoDB) counters in production so limits hold across instances; in-memory elsewhere
 * (dev/tests) unless RATE_LIMIT_STORE=mongo. See docs in MongoRateLimitStore.
 */
const useSharedStore = env.NODE_ENV === 'production' || process.env.RATE_LIMIT_STORE === 'mongo';

/** Per signed-in user when there is one (so a shared NAT/office IP is not punished), otherwise per client IP. */
export const userOrIpKey = (req: Request): string => (req.user?._id ? `u:${String(req.user._id)}` : `ip:${req.ip}`);

type LimiterOptions = Pick<Options, 'windowMs' | 'max'> & Partial<Pick<Options, 'keyGenerator' | 'skipSuccessfulRequests' | 'message'>>;

/**
 * Security-sensitive limiter (auth, OTP, refresh, money, uploads). `name` namespaces its counters in the
 * shared store, so two limiters keyed by the same IP never share a bucket.
 */
export function makeLimiter(name: string, opts: LimiterOptions) {
  return rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    message: tooMany,
    ...opts,
    ...(useSharedStore ? { store: new MongoRateLimitStore(name) } : {}),
  });
}
