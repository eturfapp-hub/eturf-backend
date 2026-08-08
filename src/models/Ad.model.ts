import { Schema, model, Document, Types } from 'mongoose';

export type AdTargetType = 'venue' | 'external_link' | 'pitch';

export interface IAd extends Document {
  title: string;
  imageUrl: string;
  targetType: AdTargetType;
  targetId?: Types.ObjectId;
  targetUrl?: string;
  position: string;
  displayOrder: number;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const adSchema = new Schema<IAd>(
  {
    title: { type: String, required: true },
    imageUrl: { type: String, required: true },
    targetType: {
      type: String,
      enum: ['venue', 'external_link', 'pitch'],
      required: true,
    },
    targetId: { type: Schema.Types.ObjectId, ref: 'Venue' },
    targetUrl: { type: String },
    position: { type: String, required: true, default: 'home_hero' },
    displayOrder: { type: Number, required: true, default: 1 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export const Ad = model<IAd>('Ad', adSchema);
