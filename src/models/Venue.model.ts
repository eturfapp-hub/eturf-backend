import { Schema, model, Document, Types } from 'mongoose';
import { MONEY_FIELD } from '../utils/money';

export interface IVenueAddress {
  street?: string;
  thana?: string;
  district?: string;
  division?: string;
  city?: string;
  landmark?: string;
}

export interface IVenue extends Document {
  ownerId: Types.ObjectId;
  name: string;
  description: string;
  address: string;
  addressDetails?: IVenueAddress;
  location: { type: 'Point'; coordinates: [number, number] };
  // Bangladesh structured address fields
  division?: string;
  district?: string;
  thana?: string;
  street?: string;
  city: string;
  coverImage: string;
  images: string[];
  amenities: string[];
  dayRate: number;
  nightRate: number;
  avgRating: number;
  avgAuthenticityRating: number;
  avgVisibilityRating: number;
  avgHygieneRating: number;
  avgFacilityRating: number;
  avgServiceRating: number;
  totalReviews: number;
  status: 'pending' | 'active' | 'inactive' | 'suspended' | 'rejected';
  isApproved: boolean;
  pitchCount: number;
  occupancyRate: number;
  totalRevenue: number;
  /** How players pay: the whole price online, or about half online and the rest in cash at the venue (D-22). */
  paymentPolicy: 'full' | 'half';
  autoGenerateSlots?: boolean;
  slotStartTime?: string;
  slotEndTime?: string;
  createdAt: Date;
  updatedAt: Date;
}

const venueSchema = new Schema<IVenue>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    address: { type: String, required: true },
    addressDetails: {
      street: String,
      thana: String,
      district: String,
      division: String,
      city: String,
      landmark: String,
    },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
    },
    // Flat Bangladesh address fields for easy querying/filtering
    division: { type: String, default: '', index: true },
    district: { type: String, default: '', index: true },
    thana: { type: String, default: '' },
    street: { type: String, default: '' },
    city: { type: String, required: true, index: true },
    coverImage: { type: String, default: '' },
    images: [String],
    amenities: [String],
    dayRate: { ...MONEY_FIELD, default: 0 },
    nightRate: { ...MONEY_FIELD, default: 0 },
    avgRating: { type: Number, default: 0 },
    avgAuthenticityRating: { type: Number, default: 0 },
    avgVisibilityRating: { type: Number, default: 0 },
    avgHygieneRating: { type: Number, default: 0 },
    avgFacilityRating: { type: Number, default: 0 },
    avgServiceRating: { type: Number, default: 0 },
    totalReviews: { type: Number, default: 0 },
    status: { type: String, enum: ['pending', 'active', 'inactive', 'suspended', 'rejected'], default: 'pending', index: true },
    paymentPolicy: { type: String, enum: ['full', 'half'], default: 'full' },
    isApproved: { type: Boolean, default: false, index: true },
    pitchCount: { type: Number, default: 0 },
    occupancyRate: { type: Number, default: 0 },
    totalRevenue: { ...MONEY_FIELD, default: 0 },
    autoGenerateSlots: { type: Boolean, default: true },
    slotStartTime: { type: String, default: '06:00' },
    slotEndTime: { type: String, default: '00:00' },
  },
  { timestamps: true }
);

venueSchema.index({ location: '2dsphere' });

export const Venue = model<IVenue>('Venue', venueSchema);
