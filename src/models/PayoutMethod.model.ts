import { Schema, model, Document, Types } from 'mongoose';

export interface IPayoutMethod extends Document {
  ownerId: Types.ObjectId;
  type: 'bank' | 'bkash' | 'nagad' | 'upay';
  isActive: boolean;
  isDefault: boolean;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  settlementCycle: string;
  bankName?: string;
  accountHolderName?: string;
  accountNumber?: string;
  routingNumber?: string;
  branchName?: string;
  mfsPhone?: string;
}

const payoutMethodSchema = new Schema<IPayoutMethod>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['bank', 'bkash', 'nagad', 'upay'], required: true },
    isActive: { type: Boolean, default: true },
    isDefault: { type: Boolean, default: false },
    verificationStatus: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
    settlementCycle: { type: String, default: 'Weekly' },
    bankName: String,
    accountHolderName: String,
    accountNumber: String,
    routingNumber: String,
    branchName: String,
    mfsPhone: String,
  },
  { timestamps: true }
);

payoutMethodSchema.index({ ownerId: 1, isActive: 1 });

export const PayoutMethod = model<IPayoutMethod>('PayoutMethod', payoutMethodSchema);
