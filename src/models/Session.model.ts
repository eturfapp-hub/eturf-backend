import { Schema, model, Document, Types } from 'mongoose';

/**
 * A server-side login session (ET-037). The access token (a short-lived JWT) carries this document's
 * id as `sid`; revoking the session (logout, "sign out device", blocked account) invalidates every
 * access token for it immediately. The refresh token is stored only as a SHA-256 hash and rotates
 * on every use; presenting an already-rotated token revokes the whole session (token theft).
 */
export interface ISession extends Document {
  userId: Types.ObjectId;
  deviceId?: string;
  refreshHash?: string;
  prevRefreshHash?: string;
  rotatedAt?: Date;
  expiresAt: Date;
  revokedAt?: Date | null;
  lastUsedAt: Date;
  createdAt: Date;
}

const sessionSchema = new Schema<ISession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    deviceId: { type: String },
    refreshHash: { type: String },
    prevRefreshHash: { type: String },
    rotatedAt: { type: Date },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

sessionSchema.index({ userId: 1, revokedAt: 1 });
sessionSchema.index({ userId: 1, deviceId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // expired sessions are deleted by MongoDB

export const Session = model<ISession>('Session', sessionSchema);
