import { Schema, model, Document, Types } from 'mongoose';
import { MONEY_FIELD } from '../utils/money';

export interface IPitch extends Document {
  venueId: Types.ObjectId;
  name: string;
  type: '5-a-side' | '7-a-side' | '11-a-side';
  surface: 'artificial' | 'grass' | 'futsal';
  defaultDayRate: number;
  defaultNightRate: number;
  isActive: boolean;
}

const pitchSchema = new Schema<IPitch>(
  {
    venueId: { type: Schema.Types.ObjectId, ref: 'Venue', required: true, index: true },
    name: { type: String, required: true },
    type: { type: String, enum: ['5-a-side', '7-a-side', '11-a-side'], default: '5-a-side' },
    surface: { type: String, enum: ['artificial', 'grass', 'futsal'], default: 'artificial' },
    defaultDayRate: { ...MONEY_FIELD, default: 0 },
    defaultNightRate: { ...MONEY_FIELD, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

pitchSchema.index({ venueId: 1, isActive: 1 });

export const Pitch = model<IPitch>('Pitch', pitchSchema);
