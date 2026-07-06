import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.model';
import { env } from '../config/env';

export async function verifyAuthToken(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return;
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as {
      userId: string;
      role: string;
      email?: string;
    };

    const user = await User.findById(decoded.userId).lean();
    if (!user) {
      res
        .status(401)
        .json({ error: "User not found. Please complete registration." });
      return;
    }
    if (user.isBlocked) {
      res.status(403).json({ error: "Account suspended. Contact support." });
      return;
    }
    req.user = {
      _id: user._id as any,
      firebaseUid: user.firebaseUid || '',
      role: user.role,
      phone: user.phone || '',
    };
    next();
  } catch (err: any) {
    console.error("[verifyAuthToken] Token verification failed:", err?.message);
    res.status(401).json({ error: "Invalid or expired token", code: "TOKEN_INVALID" });
  }
}

// Keep verifyFirebaseToken as an alias for compatibility during migration
export const verifyFirebaseToken = verifyAuthToken;
