import { Schema, model, Document } from 'mongoose';

export interface IPlatformConfig extends Document {
  commissionRate: number;
  paymentExpiryMinutes: number;
  nightRateStartHour: number;
  referralRewardBDT: number;
  /** Most referral rewards one referrer can earn; 0 means no limit (ET-047). */
  referralMaxRewardsPerReferrer: number;
  maxReviewPhotos: number;
  /** Spending points on a booking (ET-084). Off by default: an admin turns it on and sets the value. */
  pointsRedemptionEnabled: boolean;
  /** Taka one point is worth (whole taka). */
  pointsTakaValue: number;
  /** Most of a booking's price points can cover, in percent. */
  pointsMaxPercentPerBooking: number;
  /** The bKash / Nagad numbers players send their online payment to, and the note shown beside them (D-22). */
  paymentBkashNumber: string;
  paymentNagadNumber: string;
  paymentInstructions: string;
  /** How long an admin has to check a submitted payment before the booking is released, in hours. */
  paymentReviewHours: number;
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
    pointsRedemptionEnabled: { type: Boolean, default: false },
    pointsTakaValue: { type: Number, default: 1, min: 1, validate: { validator: Number.isInteger, message: 'pointsTakaValue must be a whole number' } },
    pointsMaxPercentPerBooking: { type: Number, default: 20, min: 0, max: 100 },
    paymentBkashNumber: { type: String, default: '', trim: true, maxlength: 20 },
    paymentNagadNumber: { type: String, default: '', trim: true, maxlength: 20 },
    paymentInstructions: { type: String, default: '', trim: true, maxlength: 300 },
    paymentReviewHours: { type: Number, default: 24, min: 1, max: 168 },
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
