import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.model';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';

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
    const decoded = jwt.verify(token, env.JWT_SECRET) as {
      userId?: string;
      role: string;
      email?: string;
      amr?: string[];
      purpose?: string;
    };

    // Short-lived step-up tokens (e.g. the admin 2FA challenge) are not sessions.
    if (decoded.purpose || !decoded.userId) {
      next(new ApiError(401, 'Invalid token'));
      return;
    }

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

    // Update lastSeen on every authenticated request
    await User.updateOne({ _id: user._id }, { lastSeen: new Date() });

    req.user = {
      _id: user._id as any,
      firebaseUid: user.firebaseUid || '',
      role: user.role as any,
      phone: user.phone || '',
    };
    next();
  } catch (err: any) {
    console.error('[verifyAuthToken] Token verification failed:', err?.message);
    next(new ApiError(401, 'Invalid or expired token', [], 'TOKEN_INVALID'));
  }
}

// Keep verifyFirebaseToken as an alias for compatibility during migration
export const verifyFirebaseToken = verifyAuthToken;
