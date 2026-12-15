import crypto from 'crypto';
import { Otp } from '../models/Otp.model';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

export type OtpTarget = { email: string } | { phone: string };

const targetKey = (t: OtpTarget): string => ('email' in t ? `email:${t.email}` : `phone:${t.phone}`);

/** 6-digit code from a cryptographically secure source (never Math.random). */
export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Codes are stored as an HMAC bound to the target, so a database leak does not
 * reveal valid codes and a code for one identifier cannot be replayed for another.
 */
export function hashOtp(code: string, target: OtpTarget): string {
  const key = crypto.createHash('sha256').update(`otp-v1:${env.JWT_SECRET}`).digest();
  return crypto.createHmac('sha256', key).update(`${targetKey(target)}:${code}`).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false; // e.g. a legacy plaintext record
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

const INVALID = () => new ApiError(400, 'Invalid or expired OTP', [], 'OTP_INVALID');

/**
 * Creates (or replaces) the OTP for a target and returns the plaintext code so the
 * caller can deliver it. The plaintext is never stored or logged here.
 * Enforces the resend cooldown using the time the last code was SENT.
 */
export async function issueOtp(
  target: OtpTarget,
  cooldownSeconds: number = OTP_RESEND_COOLDOWN_SECONDS
): Promise<string> {
  const existing = await Otp.findOne(target).lean();
  if (existing) {
    const lastSent = new Date(existing.lastSentAt ?? existing.createdAt).getTime();
    const remaining = cooldownSeconds - Math.floor((Date.now() - lastSent) / 1000);
    if (remaining > 0) {
      throw new ApiError(429, `Please wait ${remaining}s before requesting another code`, [], 'OTP_COOLDOWN');
    }
  }

  const code = generateOtpCode();
  await Otp.findOneAndUpdate(
    target,
    {
      $set: {
        otp: hashOtp(code, target),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        attempts: 0,
        lastSentAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
  return code;
}

/**
 * Verifies a submitted code and consumes it. Throws a generic 400 for every failure
 * (unknown, expired, wrong, locked) so callers cannot tell them apart.
 *
 * Every attempt is counted ATOMICALLY before the comparison, so parallel guesses cannot
 * exceed OTP_MAX_ATTEMPTS per issued code; the code is deleted once the limit is reached
 * or when it is used successfully (single use, even under concurrent submissions).
 */
export async function verifyAndConsumeOtp(target: OtpTarget, submitted: string): Promise<void> {
  const record = await Otp.findOneAndUpdate(
    { ...target, expiresAt: { $gt: new Date() }, attempts: { $not: { $gte: OTP_MAX_ATTEMPTS } } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!record) throw INVALID();

  if (safeEqualHex(record.otp, hashOtp(submitted, target))) {
    const { deletedCount } = await Otp.deleteOne({ _id: record._id });
    if (deletedCount === 1) return; // we consumed it
    throw INVALID(); // someone else consumed it first
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) await Otp.deleteOne({ _id: record._id });
  throw INVALID();
}

/**
 * There is no SMS provider integrated yet. Outside development, phone OTPs must fail
 * loudly instead of reporting a success that never delivered a code.
 */
export function assertPhoneDeliveryAvailable(): void {
  if (env.NODE_ENV !== 'development') {
    throw new ApiError(503, 'Phone verification is not available yet', [], 'SMS_NOT_CONFIGURED');
  }
}

/** Development-only convenience: prints the code locally. Never runs in test/production. */
export function logPhoneOtpForDevelopment(phone: string, code: string): void {
  if (env.NODE_ENV === 'development') {
    console.log(`[DEV ONLY] Phone OTP for ${phone}: ${code}`);
  }
}
