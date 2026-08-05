import { Types } from 'mongoose';

declare global {
  namespace Express {
    interface Request {
      user?: {
        _id: Types.ObjectId;
        firebaseUid: string;
        role: 'player' | 'owner' | 'staff' | 'admin';
        phone: string;
        // NOTE: Staff permissions are no longer embedded here.
        // Permission checks must query StaffAssignment for the specific venueId.
        // Use requirePermission() middleware in role.ts for this.
      };
    }
  }
}
