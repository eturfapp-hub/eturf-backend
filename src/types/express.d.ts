import { Types } from 'mongoose';

declare global {
  namespace Express {
    interface Request {
      user?: {
        _id: Types.ObjectId;
        firebaseUid: string;
        role: 'player' | 'owner' | 'admin';
        phone: string;
      };
    }
  }
}
