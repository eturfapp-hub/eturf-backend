import { Schema, model, Document, Types } from 'mongoose';
import { MONEY_FIELD } from '../utils/money';

export type PayoutStatus = 'unpaid' | 'queued' | 'disbursed';

export interface IPayoutMethodSnapshot {
  type: string;
  accountNumber: string;
}

export interface IPayout extends Document {
  payoutRef: string;
  ownerId: Types.ObjectId;
  ownerName: string;
  ownerPhone?: string;
  venueName: string;
  period: string;
  totalBookings: number;
  grossBookingValue: number;
  platformCommission: number;
  netPayoutAmount: number;
  payoutMethod: IPayoutMethodSnapshot;
  status: PayoutStatus;
  calculatedAt: Date;
  disbursedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const payoutSchema = new Schema<IPayout>(
  {
    payoutRef: { type: String, required: true, unique: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    ownerName: { type: String, required: true },
    ownerPhone: { type: String },
    venueName: { type: String, required: true },
    period: { type: String, required: true },
    totalBookings: { type: Number, required: true, default: 0 },
    grossBookingValue: { ...MONEY_FIELD, required: true, default: 0 },
    platformCommission: { ...MONEY_FIELD, required: true, default: 0 },
    netPayoutAmount: { ...MONEY_FIELD, required: true, default: 0 },
    payoutMethod: {
      type: { type: String, required: true },
      accountNumber: { type: String, required: true },
    },
    status: {
      type: String,
      enum: ['unpaid', 'queued', 'disbursed'],
      default: 'unpaid',
      index: true,
    },
    calculatedAt: { type: Date, default: Date.now },
    disbursedAt: { type: Date },
  },
  { timestamps: true }
);

payoutSchema.index({ ownerId: 1, status: 1 }); // owner balance / queued-payout lookups

export const Payout = model<IPayout>('Payout', payoutSchema);
