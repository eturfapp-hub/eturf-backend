import { Schema, model, Document, Types } from 'mongoose';

export interface IReferral extends Document {
  referrerUid: Types.ObjectId;
  refereeUid: Types.ObjectId;
  code: string;
  rewardAmount: number;
  status: 'pending' | 'rewarded' | 'invalidated';
  rewardedAt?: Date;
}

const referralSchema = new Schema<IReferral>(
  {
    referrerUid: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    refereeUid: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true }, // a user can be referred once
    code: { type: String, required: true },
    rewardAmount: { type: Number, default: 20 },
    status: { type: String, enum: ['pending', 'rewarded', 'invalidated'], default: 'pending' },
    rewardedAt: Date,
  },
  { timestamps: true }
);

export const Referral = model<IReferral>('Referral', referralSchema);
