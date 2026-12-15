import { Schema, model, Document, Types } from 'mongoose';

export type PromotionScope = 'global' | 'owner' | 'venue' | 'slot';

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
  scope: PromotionScope;
  // Denormalized owner, set for every non-global scope so an owner's coupons
  // (across all their venues) can be listed with a single ownerId query.
  ownerId?: Types.ObjectId;
  venueId?: Types.ObjectId;
  slotId?: Types.ObjectId;
  isPublic: boolean;
}

const promotionSchema = new Schema<IPromotion>(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
    discount: {
      type: Number,
      required: true,
      validate: {
        validator(this: any, v: number) {
          return Number.isFinite(v) && v > 0 && (this.type !== 'percentage' || v <= 100) && (this.type !== 'fixed' || Number.isInteger(v));
        },
        message: 'discount must be greater than 0, at most 100 for a percentage coupon, and a whole number of taka for a fixed coupon',
      },
    },
    type: { type: String, enum: ['percentage', 'fixed'], required: true },
    maxUses: { type: Number, default: 0 },
    usedCount: { type: Number, default: 0 },
    expiresAt: Date,
    isActive: { type: Boolean, default: true },
    scope: { type: String, enum: ['global', 'owner', 'venue', 'slot'], required: true, default: 'global' },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    venueId: { type: Schema.Types.ObjectId, ref: 'Venue', index: true },
    slotId: { type: Schema.Types.ObjectId, ref: 'Slot' },
    isPublic: { type: Boolean, default: true },
  },
  { timestamps: true }
);

promotionSchema.index({ ownerId: 1, scope: 1 });

export const Promotion = model<IPromotion>('Promotion', promotionSchema);
