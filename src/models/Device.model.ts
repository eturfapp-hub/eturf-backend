import { Schema, model, Document, Types } from 'mongoose';

// ─── Interface ────────────────────────────────────────────────────────────────

export interface IDevice extends Document {
  userId: Types.ObjectId;
  /**
   * Client-generated unique identifier for the physical device.
   * e.g. android_id, iOS identifierForVendor, or browser fingerprint.
   * Used for deduplication across sessions.
   */
  deviceId: string;
  /** Platform of the device */
  platform: 'android' | 'ios' | 'web';
  /** FCM / APNs push notification token (replaces fcmToken) */
  pushToken?: string;
  /** App version string for debugging & compatibility tracking */
  appVersion?: string;
  lastSeen: Date;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Schema ──────────────────────────────────────────────────────────────────

const deviceSchema = new Schema<IDevice>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    deviceId: {
      type: String,
      required: true,
    },
    platform: {
      type: String,
      enum: ['android', 'ios', 'web'],
      required: true,
    },
    pushToken: {
      type: String,
      sparse: true,
    },
    appVersion: {
      type: String,
    },
    lastSeen: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

// ─── Indexes ─────────────────────────────────────────────────────────────────

// One device entry per (user, deviceId) pair
deviceSchema.index({ userId: 1, deviceId: 1 }, { unique: true });

// Look up device by pushToken (for notification routing)
deviceSchema.index({ pushToken: 1 }, { sparse: true });

// ─── Model ───────────────────────────────────────────────────────────────────

export const Device = model<IDevice>('Device', deviceSchema);
