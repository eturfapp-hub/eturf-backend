import { Schema, model, Document, Types } from 'mongoose';

// ─── Staff Permissions ────────────────────────────────────────────────────────
// Permissions are stored here (per-venue assignment), NOT on the User model.

export type StaffPermission =
  | 'manage_profile'   // Edit venue details, upload cover/gallery photos
  | 'manage_pitches'   // Create, update, or disable pitches
  | 'request_pricing'  // Submit price change requests for admin approval
  | 'view_financials'  // View revenue reports for the assigned venue (payouts stay owner-only)
  | 'manage_reviews'   // View and respond to player reviews
  | 'manage_promotions'; // Reserved: coupons are owner-only at launch, so this token is not grantable

export const STAFF_PERMISSIONS: StaffPermission[] = [
  'manage_profile',
  'manage_pitches',
  'request_pricing',
  'view_financials',
  'manage_reviews',
  'manage_promotions',
];

// ─── Staff Assignment Status ──────────────────────────────────────────────────

export type StaffAssignmentStatus = 'invited' | 'active' | 'suspended' | 'removed';

// ─── Interface ────────────────────────────────────────────────────────────────

export interface IStaffAssignment extends Document {
  staffId: Types.ObjectId;      // References User (the staff member)
  venueId: Types.ObjectId;      // References Venue (which venue this assignment is for)
  invitedBy: Types.ObjectId;    // References User (the owner who created this assignment)
  permissions: StaffPermission[];
  status: StaffAssignmentStatus;
  joinedAt?: Date;
  removedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Schema ──────────────────────────────────────────────────────────────────

const staffAssignmentSchema = new Schema<IStaffAssignment>(
  {
    staffId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    venueId: {
      type: Schema.Types.ObjectId,
      ref: 'Venue',
      required: true,
      index: true,
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    permissions: {
      type: [String],
      enum: STAFF_PERMISSIONS,
      default: [],
    },
    status: {
      type: String,
      enum: ['invited', 'active', 'suspended', 'removed'],
      default: 'invited',
      index: true,
    },
    joinedAt: { type: Date },
    removedAt: { type: Date },
  },
  { timestamps: true }
);

// ─── Indexes ─────────────────────────────────────────────────────────────────

// One staff member can only have one active assignment per venue
staffAssignmentSchema.index({ staffId: 1, venueId: 1 }, { unique: true });

// Look up all active staff for a venue
staffAssignmentSchema.index({ venueId: 1, status: 1 });

// Look up all assignments a staff member holds
staffAssignmentSchema.index({ staffId: 1, status: 1 });

// ─── Model ───────────────────────────────────────────────────────────────────

export const StaffAssignment = model<IStaffAssignment>('StaffAssignment', staffAssignmentSchema);
