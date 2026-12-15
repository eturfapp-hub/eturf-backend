import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { User, IUser } from '../models/User.model';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { issueSession } from './session.service';
import {
  decryptTotpSecret,
  isTotpConfigured,
  verifyTotp,
} from './totp.service';

/**
 * Admin sign-in is two steps. Step 1 is the normal email/phone code, but for an admin it only
 * yields a short-lived CHALLENGE (never a session). Step 2 exchanges the challenge plus an
 * authenticator-app code for an admin session that is marked amr:['otp','totp'] and lasts 8 hours.
 * verifyAuthToken refuses any admin token that lacks the 'totp' marker.
 */
export const ADMIN_CHALLENGE_TTL_SECONDS = 5 * 60;
export const ADMIN_TOTP_MAX_ATTEMPTS = 5;
export const ADMIN_TOTP_LOCK_MS = 15 * 60 * 1000;
const CHALLENGE_PURPOSE = 'admin-2fa';

const INVALID = () => new ApiError(401, 'Invalid code', [], 'ADMIN_2FA_INVALID');

/** Called after the admin has proved control of their email/phone. Returns the challenge to send back. */
export async function startAdminChallenge(user: Pick<IUser, '_id'>) {
  if (!isTotpConfigured()) {
    throw new ApiError(503, 'Admin sign-in is not available: two-factor is not configured on the server.', [], 'ADMIN_2FA_UNAVAILABLE');
  }
  const enrolled = await User.exists({ _id: user._id, 'adminTotp.secretEnc': { $exists: true } });
  if (!enrolled) {
    throw new ApiError(403, 'Two-factor authentication is not set up for this admin account. Ask a server operator to enrol it.', [], 'ADMIN_2FA_NOT_ENROLLED');
  }
  const challengeToken = jwt.sign({ purpose: CHALLENGE_PURPOSE, uid: String(user._id) }, env.JWT_SECRET, {
    expiresIn: ADMIN_CHALLENGE_TTL_SECONDS,
  });
  return { requiresTotp: true as const, challengeToken, expiresInSeconds: ADMIN_CHALLENGE_TTL_SECONDS };
}

function readChallenge(token: string): string {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as { purpose?: string; uid?: string };
    if (decoded.purpose !== CHALLENGE_PURPOSE || !decoded.uid) throw INVALID();
    return decoded.uid;
  } catch {
    throw new ApiError(401, 'Sign-in step expired. Start again.', [], 'ADMIN_2FA_CHALLENGE_EXPIRED');
  }
}

export const ADMIN_SESSION_SECONDS = 8 * 60 * 60;

/** Admin session: revocable server-side, not refreshable (a new sign-in with the second factor is required). */
export async function issueAdminSession(user: Pick<IUser, '_id' | 'role' | 'email'>): Promise<string> {
  const session = await issueSession(user, { refreshable: false, amr: ['otp', 'totp'], absoluteTtlSeconds: ADMIN_SESSION_SECONDS });
  return session.token;
}

/**
 * Verifies the authenticator code for a challenge and returns the admin and a session token.
 *
 * Every attempt is counted atomically BEFORE the code is checked, so parallel guesses cannot
 * exceed ADMIN_TOTP_MAX_ATTEMPTS; the account is then locked for 15 minutes. A code that was
 * already accepted (same or older time-step) is refused, so a shoulder-surfed or intercepted
 * code is useless.
 */
export async function completeAdminTotpLogin(challengeToken: string, code: string) {
  const userId = new Types.ObjectId(readChallenge(challengeToken));
  const now = new Date();

  const rec = await User.findOneAndUpdate(
    {
      _id: userId,
      role: 'admin',
      status: 'active',
      'adminTotp.secretEnc': { $exists: true },
      $or: [{ 'adminTotp.lockedUntil': { $exists: false } }, { 'adminTotp.lockedUntil': { $lte: now } }],
    },
    { $inc: { 'adminTotp.failedAttempts': 1 }, $unset: { 'adminTotp.lockedUntil': '' } },
    { returnDocument: 'after' }
  ).select('+adminTotp');

  if (!rec || !rec.adminTotp) {
    const locked = await User.exists({ _id: userId, 'adminTotp.lockedUntil': { $gt: now } });
    if (locked) throw new ApiError(429, 'Too many attempts. Try again in 15 minutes.', [], 'ADMIN_2FA_LOCKED');
    throw INVALID();
  }

  if (rec.adminTotp.failedAttempts > ADMIN_TOTP_MAX_ATTEMPTS) {
    await User.updateOne(
      { _id: userId },
      { $set: { 'adminTotp.lockedUntil': new Date(now.getTime() + ADMIN_TOTP_LOCK_MS), 'adminTotp.failedAttempts': 0 } }
    );
    throw new ApiError(429, 'Too many attempts. Try again in 15 minutes.', [], 'ADMIN_2FA_LOCKED');
  }

  const step = verifyTotp(decryptTotpSecret(rec.adminTotp.secretEnc), code);
  if (step === null) throw INVALID();

  // Accept only a step newer than the last accepted one (atomic, so two parallel requests with the same code: one wins).
  const accepted = await User.updateOne(
    { _id: userId, 'adminTotp.lastUsedStep': { $lt: step } },
    {
      $set: { 'adminTotp.lastUsedStep': step, 'adminTotp.failedAttempts': 0, lastLoginAt: now, lastSeen: now },
      $inc: { loginCount: 1 },
    }
  );
  if (accepted.modifiedCount !== 1) throw INVALID();

  const user = await User.findById(userId).lean();
  if (!user) throw INVALID();
  return { user, token: await issueAdminSession(user as unknown as IUser), role: user.role };
}
