import { Schema, model, Document, Types } from 'mongoose';

export interface IUser extends Document {
  firebaseUid?: string;
  phone?: string;
  name: string;
  profilePhoto?: string;
  email?: string;
  role: 'player' | 'owner' | 'admin';
  city?: string;
  isVerified: boolean;
  isBlocked: boolean;
  fcmToken?: string;
  referralCode: string;
  referredBy?: Types.ObjectId;
  totalPoints: number;
  totalBookings: number;
  lastSeen: Date;
  currentMatchId?: string;
  hasOwnerAccount: boolean;
  favorites: Types.ObjectId[];
  twoFaEnabled: boolean;
  biometricEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    firebaseUid: { type: String, unique: true, sparse: true, index: true },
    phone: { type: String, unique: true, sparse: true, index: true },
    name: { type: String, default: '' },
    profilePhoto: String,
    email: { type: String, unique: true, sparse: true, index: true },
    role: { type: String, enum: ['player', 'owner', 'admin'], default: 'player', index: true },
    city: String,
    isVerified: { type: Boolean, default: false },
    isBlocked: { type: Boolean, default: false },
    fcmToken: String,
    referralCode: { type: String, unique: true, index: true },
    referredBy: { type: Schema.Types.ObjectId, ref: 'User' },
    totalPoints: { type: Number, default: 0 },
    totalBookings: { type: Number, default: 0 },
    lastSeen: { type: Date, default: Date.now },
    currentMatchId: String,
    hasOwnerAccount: { type: Boolean, default: false },
    favorites: [{ type: Schema.Types.ObjectId, ref: 'Venue' }],
    twoFaEnabled: { type: Boolean, default: false },
    biometricEnabled: { type: Boolean, default: false },
  },
  { timestamps: true }
);

userSchema.index({ city: 1 });

export const User = model<IUser>('User', userSchema);
