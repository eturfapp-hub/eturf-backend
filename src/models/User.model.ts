import { Schema, model, Document, Types } from 'mongoose';

export type StaffPermission =
  | 'manage_profile'   // Edit venue details, upload cover/gallery photos
  | 'manage_pitches'   // Create, update, or disable pitches
  | 'request_pricing'  // Submit price change requests for admin approval
  | 'view_financials'; // View payout methods, schedule and report summaries

const STAFF_PERMISSIONS: StaffPermission[] = [
  'manage_profile',
  'manage_pitches',
  'request_pricing',
  'view_financials',
];

export interface IUserAddress {
  street?: string;
  area?: string;
  city?: string;
  landmark?: string;
}

export interface IUser extends Document {
  firebaseUid?: string;
  phone?: string;
  phoneVerified: boolean;
  name: string;
  username?: string;
  profilePhoto?: string;
  email?: string;
  role: 'player' | 'owner' | 'staff' | 'admin';
  employerId?: Types.ObjectId;   // For staff: references their employing Owner's User._id
  permissions?: StaffPermission[]; // Delegated permissions granted by the owner
  city?: string;
  address?: IUserAddress;
  location?: { type: 'Point'; coordinates: [number, number] };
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
    phoneVerified: { type: Boolean, default: false },
    name: { type: String, default: '' },
    username: { type: String, unique: true, sparse: true, index: true, lowercase: true, trim: true },
    profilePhoto: String,
    email: { type: String, unique: true, sparse: true, index: true },
    role: { type: String, enum: ['player', 'owner', 'staff', 'admin'], default: 'player', index: true },
    employerId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    permissions: { type: [String], enum: STAFF_PERMISSIONS, default: [] },
    city: String,
    address: {
      street: String,
      area: String,
      city: String,
      landmark: String,
    },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
    },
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
userSchema.index({ location: '2dsphere' });

export const User = model<IUser>('User', userSchema);
