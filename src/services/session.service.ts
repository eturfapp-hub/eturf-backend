import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { Session } from '../models/Session.model';
import { User, IUser } from '../models/User.model';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days (absolute session lifetime)
/** Two requests refreshing with the same token within this window are a client race, not theft. */
const REFRESH_RACE_WINDOW_MS = 10_000;
const ALG = 'HS256' as const;

export interface AccessClaims {
  userId?: string;
  role: string;
  email?: string;
  sid?: string;
  amr?: string[];
  purpose?: string;
}

const sha256 = (s: string): string => crypto.createHash('sha256').update(s).digest('hex');
const newSecret = (): string => crypto.randomBytes(32).toString('base64url');
const invalid = (code: string, msg = 'Invalid or expired session. Please sign in again.') => new ApiError(401, msg, [], code);

function signAccess(user: Pick<IUser, '_id' | 'role' | 'email'>, sid: string, ttlSeconds: number, amr?: string[]): string {
  return jwt.sign(
    { userId: String(user._id), role: user.role, email: user.email, sid, ...(amr ? { amr } : {}) },
    env.JWT_SECRET,
    { algorithm: ALG, expiresIn: ttlSeconds }
  );
}

export interface IssuedSession {
  token: string;
  refreshToken?: string;
  expiresIn: number;
  sessionId: string;
}

/**
 * Creates a session and its tokens.
 * - refreshable (players/owners): 1h access token + rotating 30-day refresh token.
 * - not refreshable (admin): a single access token that lives as long as the session (absoluteTtlSeconds).
 */
export async function issueSession(
  user: Pick<IUser, '_id' | 'role' | 'email'>,
  opts: { deviceId?: string; refreshable?: boolean; amr?: string[]; absoluteTtlSeconds?: number } = {}
): Promise<IssuedSession> {
  const refreshable = opts.refreshable !== false;
  const lifetime = opts.absoluteTtlSeconds ?? REFRESH_TOKEN_TTL_SECONDS;
  const secret = refreshable ? newSecret() : undefined;

  const session = await Session.create({
    userId: user._id,
    deviceId: opts.deviceId,
    refreshHash: secret ? sha256(secret) : undefined,
    expiresAt: new Date(Date.now() + lifetime * 1000),
  });

  const accessTtl = refreshable ? ACCESS_TOKEN_TTL_SECONDS : lifetime;
  const sid = String(session._id);
  return {
    token: signAccess(user, sid, accessTtl, opts.amr),
    refreshToken: secret ? `${sid}.${secret}` : undefined,
    expiresIn: accessTtl,
    sessionId: sid,
  };
}

/** Verifies an access token (signature, expiry, algorithm) AND that its session is still live. */
export async function authenticateAccessToken(token: string): Promise<AccessClaims & { userId: string; sid: string }> {
  let decoded: AccessClaims;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: [ALG] }) as AccessClaims;
  } catch (err) {
    throw invalid(err instanceof jwt.TokenExpiredError ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID');
  }
  // Step-up tokens (admin 2FA challenge) and tokens from before sessions existed are not sessions.
  if (decoded.purpose || !decoded.userId || !decoded.sid || !Types.ObjectId.isValid(decoded.sid)) {
    throw invalid('TOKEN_INVALID');
  }
  const live = await Session.exists({
    _id: decoded.sid,
    userId: decoded.userId,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!live) throw invalid('SESSION_REVOKED', 'You have been signed out. Please sign in again.');
  return decoded as AccessClaims & { userId: string; sid: string };
}

/** Exchanges a refresh token for a new access token + a NEW refresh token (the old one stops working). */
export async function refreshSession(refreshToken: string): Promise<IssuedSession> {
  const dot = refreshToken.indexOf('.');
  const sid = dot > 0 ? refreshToken.slice(0, dot) : '';
  const secret = dot > 0 ? refreshToken.slice(dot + 1) : '';
  if (!Types.ObjectId.isValid(sid) || secret.length < 20 || secret.length > 200) throw invalid('REFRESH_INVALID');

  const presented = sha256(secret);
  const now = new Date();
  const nextSecret = newSecret();

  const session = await Session.findOneAndUpdate(
    { _id: sid, refreshHash: presented, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { refreshHash: sha256(nextSecret), prevRefreshHash: presented, rotatedAt: now, lastUsedAt: now } },
    { returnDocument: 'after' }
  );

  if (!session) {
    const existing = await Session.findById(sid).lean();
    if (existing && !existing.revokedAt && existing.prevRefreshHash === presented) {
      // A refresh token that was already used. Right after rotation it is a client race (two requests
      // refreshing together); later it means the token leaked: kill the whole session.
      const recent = existing.rotatedAt && now.getTime() - existing.rotatedAt.getTime() < REFRESH_RACE_WINDOW_MS;
      if (!recent) await Session.updateOne({ _id: sid }, { $set: { revokedAt: now } });
      throw invalid(recent ? 'REFRESH_RACE' : 'REFRESH_REUSED');
    }
    throw invalid('REFRESH_INVALID');
  }

  const user = await User.findById(session.userId).select('_id role email status').lean();
  if (!user || user.status !== 'active') {
    await Session.updateOne({ _id: sid }, { $set: { revokedAt: now } });
    throw new ApiError(403, 'This account cannot sign in.', [], 'ACCOUNT_INACTIVE');
  }

  return {
    token: signAccess(user, sid, ACCESS_TOKEN_TTL_SECONDS),
    refreshToken: `${sid}.${nextSecret}`,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    sessionId: sid,
  };
}

export async function revokeSession(sessionId: string | undefined): Promise<void> {
  if (!sessionId || !Types.ObjectId.isValid(sessionId)) return;
  await Session.updateOne({ _id: sessionId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

/** Revokes every live session of a user (optionally only one device's, optionally sparing the caller's own session). */
export async function revokeUserSessions(userId: Types.ObjectId | string, deviceId?: string, exceptSessionId?: string): Promise<number> {
  const res = await Session.updateMany(
    {
      userId,
      revokedAt: null,
      ...(deviceId ? { deviceId } : {}),
      ...(exceptSessionId && Types.ObjectId.isValid(exceptSessionId) ? { _id: { $ne: exceptSessionId } } : {}),
    },
    { $set: { revokedAt: new Date() } }
  );
  return res.modifiedCount;
}
