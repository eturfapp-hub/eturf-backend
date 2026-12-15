import { Schema, model, Document, Types } from 'mongoose';
import { MONEY_FIELD } from '../utils/money';

export type RefundStatus = 'pending' | 'approved' | 'rejected';

export interface IRefund extends Document {
  refundRef: string;
  bookingId: Types.ObjectId;
  bookingRef: string;
  playerId: Types.ObjectId;
  playerName: string;
  playerPhone: string;
  venueName: string;
  amount: number;
  reasonCategory: string;
  reasonDetails?: string;
  evidencePhotos?: string[];
  status: RefundStatus;
  adminNote?: string;
  approvedAt?: Date;
  rejectedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const refundSchema = new Schema<IRefund>(
  {
    refundRef: { type: String, required: true, unique: true, index: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    bookingRef: { type: String, required: true, index: true },
    playerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    playerName: { type: String, required: true },
    playerPhone: { type: String, required: true },
    venueName: { type: String, required: true },
    amount: { ...MONEY_FIELD, required: true },
    reasonCategory: { type: String, required: true },
    reasonDetails: { type: String },
    evidencePhotos: [{ type: String }],
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    adminNote: { type: String },
    approvedAt: { type: Date },
    rejectedAt: { type: Date },
  },
  { timestamps: true }
);

export const Refund = model<IRefund>('Refund', refundSchema);
