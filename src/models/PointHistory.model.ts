import { Schema, model, Document, Types } from 'mongoose';

// ─── Point Event Types ────────────────────────────────────────────────────────

export type PointHistoryType =
  | 'booking_reward'   // Points awarded after a confirmed booking
  | 'referral_reward'  // Points awarded when a referral completes their first booking
  | 'admin_grant'      // Manual grant by an admin
  | 'redemption'       // Points spent on a booking
  | 'redemption_return'; // Points given back because that booking was cancelled or expired

// ─── Interface ────────────────────────────────────────────────────────────────

export interface IPointHistory extends Document {
  userId: Types.ObjectId;       // The user whose points changed
  amount: number;               // Positive = credit, Negative = debit
  type: PointHistoryType;
  description: string;          // Human-readable reason
  bookingId?: Types.ObjectId;   // Optional — which booking triggered this event
  referralId?: Types.ObjectId;  // Optional — which referral triggered this event
  /**
   * Who created this record.
   * For system events (booking, referral): the system userId placeholder or the booking playerId.
   * For admin grants: the admin's userId.
   */
  createdBy: Types.ObjectId;
  createdAt: Date;
}

// ─── Schema ──────────────────────────────────────────────────────────────────

const pointHistorySchema = new Schema<IPointHistory>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    type: {
      type: String,
      enum: ['booking_reward', 'referral_reward', 'admin_grant', 'redemption', 'redemption_return'],
      required: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      index: true,
      sparse: true,
    },
    referralId: {
      type: Schema.Types.ObjectId,
      ref: 'Referral',
      sparse: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    // Disable updatedAt — point history is immutable once written
  }
);

// ─── Indexes ─────────────────────────────────────────────────────────────────

// Paginate a user's point history by date
pointHistorySchema.index({ userId: 1, createdAt: -1 });
// A referral can pay out at most once, whatever the application code does (ET-047).
pointHistorySchema.index(
  { referralId: 1 },
  { unique: true, partialFilterExpression: { type: 'referral_reward', referralId: { $type: 'objectId' } }, name: 'referral_reward_once' }
);

// ─── Model ───────────────────────────────────────────────────────────────────

export const PointHistory = model<IPointHistory>('PointHistory', pointHistorySchema);
