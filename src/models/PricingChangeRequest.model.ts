import { Schema, model, Document, Types } from 'mongoose';
import { MONEY_FIELD } from '../utils/money';

export interface IPricingChangeRequest extends Document {
  ownerId: Types.ObjectId;
  venueId: Types.ObjectId;
  currentDayRate: number;
  currentNightRate: number;
  requestedDayRate: number;
  requestedNightRate: number;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const pricingChangeRequestSchema = new Schema<IPricingChangeRequest>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    venueId: { type: Schema.Types.ObjectId, ref: 'Venue', required: true, index: true },
    currentDayRate: { ...MONEY_FIELD, required: true },
    currentNightRate: { ...MONEY_FIELD, required: true },
    requestedDayRate: { ...MONEY_FIELD, required: true },
    requestedNightRate: { ...MONEY_FIELD, required: true },
    reason: String,
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    adminNote: String,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
  },
  { timestamps: true }
);

export const PricingChangeRequest = model<IPricingChangeRequest>('PricingChangeRequest', pricingChangeRequestSchema);
