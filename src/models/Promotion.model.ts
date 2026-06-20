import { Schema, model, Document } from 'mongoose';

export interface IPromotion extends Document {
  code: string;
  title: string;
  subtitle: string;
  discount: number;
  type: 'percentage' | 'fixed';
  maxUses: number;
  usedCount: number;
  expiresAt?: Date;
  isActive: boolean;
}

const promotionSchema = new Schema<IPromotion>(
  {
    code: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
    discount: { type: Number, required: true },
    type: { type: String, enum: ['percentage', 'fixed'], required: true },
    maxUses: { type: Number, default: 0 },
    usedCount: { type: Number, default: 0 },
    expiresAt: Date,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Promotion = model<IPromotion>('Promotion', promotionSchema);
