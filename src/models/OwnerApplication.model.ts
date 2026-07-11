import { Schema, model, Document, Types } from 'mongoose';

export interface IOwnerApplication extends Document {
  ownerId: Types.ObjectId;
  ownerName: string;
  ownerPhone: string;
  nidName: string;
  nidNumber: string;
  nidFrontPhoto: string;
  nidBackPhoto: string;
  groundName: string;
  turfType: string;
  dimensions: string;
  address: string;
  addressDetails?: {
    street?: string;
    area?: string;
    city?: string;
    landmark?: string;
  };
  location?: { type: 'Point'; coordinates: [number, number] };
  landmarks?: string;
  status: 'pending' | 'approved' | 'rejected' | 'modifications_requested';
  adminNote?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  submittedAt: Date;
  createdVenueId?: Types.ObjectId;
  businessName?: string;
  tradeLicenseNumber?: string;
  taxIdNumber?: string;
  taxDocuments: string[];
}

const ownerApplicationSchema = new Schema<IOwnerApplication>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    ownerName: { type: String, required: true },
    ownerPhone: { type: String, required: true },
    nidName: { type: String, required: true },
    nidNumber: { type: String, required: true },
    nidFrontPhoto: { type: String, required: true },
    nidBackPhoto: { type: String, required: true },
    groundName: { type: String, required: true },
    turfType: { type: String, required: true },
    dimensions: { type: String, required: true },
    address: { type: String, required: true },
    addressDetails: {
      street: String,
      area: String,
      city: String,
      landmark: String,
    },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
    },
    landmarks: String,
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'modifications_requested'],
      default: 'pending',
      index: true,
    },
    adminNote: String,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
    submittedAt: { type: Date, default: Date.now, index: true },
    createdVenueId: { type: Schema.Types.ObjectId, ref: 'Venue' },
    businessName: String,
    tradeLicenseNumber: String,
    taxIdNumber: String,
    taxDocuments: { type: [String], default: [] },
  },
  { timestamps: true }
);

ownerApplicationSchema.index({ location: '2dsphere' });

export const OwnerApplication = model<IOwnerApplication>('OwnerApplication', ownerApplicationSchema);
