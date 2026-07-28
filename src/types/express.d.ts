import { Types } from 'mongoose';
import { StaffPermission } from '../models/User.model';

declare global {
  namespace Express {
    interface Request {
      user?: {
        _id: Types.ObjectId;
        firebaseUid: string;
        role: 'player' | 'owner' | 'staff' | 'admin';
        phone: string;
        employerId?: Types.ObjectId; // Staff only: references owner's _id
        permissions?: StaffPermission[]; // Staff only: granted permission tokens
      };
    }
  }
}
