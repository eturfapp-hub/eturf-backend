import { Schema, model, Document } from 'mongoose';

export interface IPlatformConfig extends Document {
  commissionRate: number;
  paymentExpiryMinutes: number;
  nightRateStartHour: number;
  referralRewardBDT: number;
  /** Most referral rewards one referrer can earn; 0 means no limit (ET-047). */
  referralMaxRewardsPerReferrer: number;
  maxReviewPhotos: number;
  reviewSubCategories: string[];
  supportPhone: string;
  maintenanceMode: boolean;
  appVersion: {
    ios: string;
    android: string;
    forceUpdate: boolean;
  };
}

const platformConfigSchema = new Schema<IPlatformConfig>(
  {
    commissionRate: { type: Number, default: 0.15 },
    paymentExpiryMinutes: { type: Number, default: 15 },
    nightRateStartHour: { type: Number, default: 18 },
    referralRewardBDT: { type: Number, default: 20 },
    referralMaxRewardsPerReferrer: { type: Number, default: 10, min: 0 },
    maxReviewPhotos: { type: Number, default: 3 },
    reviewSubCategories: {
      type: [String],
      default: ['Authenticity', 'Visibility', 'Hygiene', 'Facility', 'Service'],
    },
    supportPhone: { type: String, default: '+880' },
    maintenanceMode: { type: Boolean, default: false },
    appVersion: {
      ios: { type: String, default: '1.0.0' },
      android: { type: String, default: '1.0.0' },
      forceUpdate: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

export const PlatformConfig = model<IPlatformConfig>('PlatformConfig', platformConfigSchema);
