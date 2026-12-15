import { Schema, model, Document } from 'mongoose';

export interface IOtp extends Document {
  email?: string;
  phone?: string;
  /** HMAC of the code (never the plaintext code). See services/otp.service.ts */
  otp: string;
  /** Failed/used verification attempts for the current code. */
  attempts: number;
  lastSentAt?: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const otpSchema = new Schema<IOtp>(
  {
    email: { type: String, index: true },
    phone: { type: String, index: true },
    otp: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    lastSentAt: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// TTL index to automatically remove expired documents from MongoDB
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Otp = model<IOtp>('Otp', otpSchema);
