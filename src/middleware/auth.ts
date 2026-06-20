import { Request, Response, NextFunction } from 'express';
import { auth } from '../config/firebase';
import { User } from '../models/User.model';

export async function verifyFirebaseToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = await auth.verifyIdToken(token);
    const user = await User.findOne({ firebaseUid: decoded.uid }).lean();
    if (!user) {
      res.status(401).json({ error: 'User not found. Please complete registration.' });
      return;
    }
    if (user.isBlocked) {
      res.status(403).json({ error: 'Account suspended. Contact support.' });
      return;
    }
    req.user = {
      _id: user._id as any,
      firebaseUid: user.firebaseUid,
      role: user.role,
      phone: user.phone,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}
