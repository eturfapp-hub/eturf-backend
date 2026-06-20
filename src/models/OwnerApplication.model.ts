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
  landmarks?: string;
  status: 'pending' | 'approved' | 'rejected' | 'modifications_requested';
  adminNote?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  submittedAt: Date;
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
  },
  { timestamps: true }
);

export const OwnerApplication = model<IOwnerApplication>('OwnerApplication', ownerApplicationSchema);
