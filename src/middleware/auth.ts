import { Request, Response, NextFunction } from 'express';
import { User } from '../models/User.model';
import { authenticateAccessToken } from '../services/session.service';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';

const LAST_SEEN_WRITE_INTERVAL_MS = 5 * 60 * 1000;

export async function verifyAuthToken(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    next(new ApiError(401, 'Missing or invalid Authorization header'));
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    // Verifies signature (HS256 only), expiry AND that the server-side session is still live.
    // Step-up tokens (admin 2FA challenge) and pre-session tokens are rejected there.
    const decoded = await authenticateAccessToken(token);

    const user = await User.findById(decoded.userId).lean();
    if (!user) {
      next(new ApiError(401, 'User not found. Please complete registration.'));
      return;
    }

    // Replaced isBlocked with status enum check
    if (user.status !== 'active') {
      const messages: Record<string, string> = {
        blocked: 'Your account has been blocked. Contact support.',
        suspended: 'Your account is temporarily suspended. Contact support.',
        pending: 'Your account is pending verification.',
        deleted: 'This account no longer exists.',
      };
      next(new ApiError(403, messages[user.status] ?? 'Account inactive.'));
      return;
    }

    // Admin accounts need the second factor: a token minted without it (including any 30-day
    // admin token issued before two-factor existed) is refused, forcing a full two-step sign-in.
    if (user.role === 'admin' && !decoded.amr?.includes('totp')) {
      next(new ApiError(401, 'Admin sign-in requires two-factor authentication. Please sign in again.', [], 'ADMIN_2FA_REQUIRED'));
      return;
    }

    // lastSeen is informational: write it at most once every few minutes instead of on every request.
    if (!user.lastSeen || Date.now() - new Date(user.lastSeen).getTime() > LAST_SEEN_WRITE_INTERVAL_MS) {
      await User.updateOne({ _id: user._id }, { lastSeen: new Date() });
    }

    req.user = {
      _id: user._id as any,
      firebaseUid: user.firebaseUid || '',
      role: user.role as any,
      phone: user.phone || '',
      sessionId: decoded.sid,
    };
    next();
  } catch (err: any) {
    if (err instanceof ApiError) {
      next(err);
      return;
    }
    logger.debug('token verification failed', { reason: err?.message });
    next(new ApiError(401, 'Invalid or expired token', [], 'TOKEN_INVALID'));
  }
}

// Keep verifyFirebaseToken as an alias for compatibility during migration
export const verifyFirebaseToken = verifyAuthToken;
