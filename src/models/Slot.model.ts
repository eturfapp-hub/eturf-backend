import { Schema, model, Document, Types } from 'mongoose';
import { MONEY_FIELD } from '../utils/money';

export interface ISlot extends Document {
  pitchId: Types.ObjectId;
  venueId: Types.ObjectId;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  price: number;
  isNightRate: boolean;
  status: 'available' | 'booked' | 'reserved' | 'inactive';
  bookingId?: Types.ObjectId;
  reservedUntil?: Date;
  reservedBy?: Types.ObjectId;
}

const slotSchema = new Schema<ISlot>(
  {
    pitchId: { type: Schema.Types.ObjectId, ref: 'Pitch', required: true },
    venueId: { type: Schema.Types.ObjectId, ref: 'Venue', required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    durationMinutes: { type: Number, default: 60 },
    price: { ...MONEY_FIELD, required: true },
    isNightRate: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['available', 'booked', 'reserved', 'inactive'],
      default: 'available',
    },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking' },
    reservedUntil: Date,
    reservedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

slotSchema.index({ pitchId: 1, date: 1, startTime: 1 }, { unique: true });
slotSchema.index({ venueId: 1, date: 1, status: 1 });
// "next available slot per venue" (venue list): equality on venue+status, then ordered by date/time.
slotSchema.index({ venueId: 1, status: 1, date: 1, startTime: 1 });
slotSchema.index({ status: 1, reservedUntil: 1 });

export const Slot = model<ISlot>('Slot', slotSchema);
