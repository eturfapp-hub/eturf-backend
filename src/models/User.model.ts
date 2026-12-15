import { Schema, model, Document, Types } from 'mongoose';

// ─── Address ────────────────────────────────────────────────────────────────

export interface IUserAddress {
  street?: string;
  city?: string;
  landmark?: string;
  country?: string; // Added for future international expansion
}

// ─── Avatar ─────────────────────────────────────────────────────────────────

export interface IUserAvatar {
  publicId: string; // Cloudinary/S3 public ID for deletion
  url: string;      // CDN URL
}

// ─── User Status ─────────────────────────────────────────────────────────────

export type UserStatus = 'active' | 'blocked' | 'suspended' | 'pending' | 'deleted';

// ─── User Interface ──────────────────────────────────────────────────────────

export interface IUser extends Document {
  // Identity & Auth
  firebaseUid?: string;
  phone?: string;
  phoneVerified: boolean;
  email?: string;

  // Profile
  name: string;
  username?: string;
  avatar?: IUserAvatar;

  // Role
  role: 'player' | 'owner' | 'staff' | 'admin';

  // Account Status
  status: UserStatus;
  isVerified: boolean;
  deletedAt?: Date;

  // Location & Address
  city?: string;
  address?: IUserAddress;
  location?: { type: 'Point'; coordinates: [number, number] };

  // Statistics (cached — source of truth is Booking / PointHistory collections)
  totalPoints: number;
  totalBookings: number;

  // Login Tracking
  lastSeen: Date;
  lastLoginAt?: Date;
  loginCount: number;

  // Admin second factor (authenticator app). select:false so it never leaks through API responses.
  adminTotp?: {
    secretEnc: string; // AES-256-GCM encrypted base32 secret
    enrolledAt: Date;
    lastUsedStep: number; // last accepted 30 s time-step: stops a code being replayed
    failedAttempts: number;
    lockedUntil?: Date;
  };

  // Preferences
  twoFaEnabled: boolean;
  biometricEnabled: boolean;

  // Referral
  referralCode: string;
  referredBy?: Types.ObjectId;

  // Favorites
  favorites: Types.ObjectId[];

  createdAt: Date;
  updatedAt: Date;
}

// ─── Schema ──────────────────────────────────────────────────────────────────

const userSchema = new Schema<IUser>(
  {
    // Identity & Auth
    firebaseUid: { type: String, unique: true, sparse: true, index: true },
    phone: { type: String, unique: true, sparse: true, index: true, trim: true },
    phoneVerified: { type: Boolean, default: false },
    email: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      lowercase: true,
      trim: true,
    },

    // Profile
    name: {
      type: String,
      default: '',
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name must be at most 100 characters'],
    },
    username: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      lowercase: true,
      trim: true,
      minlength: [3, 'Username must be at least 3 characters'],
      maxlength: [30, 'Username must be at most 30 characters'],
      match: [/^[a-z0-9_]+$/, 'Username may only contain lowercase letters, numbers and underscores'],
    },
    avatar: {
      publicId: { type: String, default: '' },
      url: { type: String, default: '' },
    },

    // Role
    role: {
      type: String,
      enum: ['player', 'owner', 'staff', 'admin'],
      default: 'player',
      index: true,
    },

    // Account Status — replaces the old boolean isBlocked
    status: {
      type: String,
      enum: ['active', 'blocked', 'suspended', 'pending', 'deleted'],
      default: 'active',
      index: true,
    },
    isVerified: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },

    // Location & Address
    city: String,
    address: {
      street: String,
      city: String,
      landmark: String,
      country: String,
    },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
    },

    // Statistics (cached values — never the source of truth)
    totalPoints: { type: Number, default: 0 },
    totalBookings: { type: Number, default: 0 },

    // Login Tracking
    lastSeen: { type: Date, default: Date.now },
    lastLoginAt: { type: Date },
    loginCount: { type: Number, default: 0 },

    adminTotp: {
      type: {
        secretEnc: { type: String, required: true },
        enrolledAt: { type: Date, default: Date.now },
        lastUsedStep: { type: Number, default: 0 },
        failedAttempts: { type: Number, default: 0 },
        lockedUntil: { type: Date },
      },
      select: false,
      _id: false,
    },

    // Preferences
    twoFaEnabled: { type: Boolean, default: false },
    biometricEnabled: { type: Boolean, default: false },

    // Referral
    referralCode: { type: String, unique: true, sparse: true },
    referredBy: { type: Schema.Types.ObjectId, ref: 'User' },

    // Favorites
    favorites: [{ type: Schema.Types.ObjectId, ref: 'Venue' }],
  },
  { timestamps: true }
);

// ─── Indexes ─────────────────────────────────────────────────────────────────

userSchema.index({ city: 1 });
userSchema.index({ location: '2dsphere' });
userSchema.index({ status: 1, role: 1 }); // Compound for admin user-listing queries
userSchema.index({ deletedAt: 1 });        // Support soft-delete filtering

// ─── Model ───────────────────────────────────────────────────────────────────

export const User = model<IUser>('User', userSchema);
