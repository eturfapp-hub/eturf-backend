import { Schema, model, Document, Types } from 'mongoose';
import { MONEY_FIELD } from '../utils/money';

export interface IBooking extends Document {
  bookingRef: string;
  playerId: Types.ObjectId;
  venueId: Types.ObjectId;
  pitchId?: Types.ObjectId;
  slotId?: Types.ObjectId;
  venueName: string;
  venueAddress: string;
  pitchName: string;
  date: string;
  startTime: string;
  endTime: string;
  totalAmount: number;
  platformFee: number;
  ownerPayout: number;
  couponCode?: string;
  discountAmount: number;
  /** Points the player spent on this booking and the taka they saved; the platform's commission pays for it (ET-084). */
  pointsUsed: number;
  pointsDiscount: number;
  status: 'pending_payment' | 'confirmed' | 'cancelled' | 'completed';
  /** 'submitted' = the player sent a transaction ID and an admin has not yet checked it against the money received. */
  paymentStatus: 'unpaid' | 'submitted' | 'paid' | 'refunded';
  /** The venue's payment rule when this booking was made, and the split it produced (D-22). Both stay fixed afterwards. */
  paymentPolicy: 'full' | 'half';
  /** Paid online now. Absent on bookings made before deposits existed, where the whole price was the online amount. */
  depositAmount?: number;
  /** Paid in cash to the venue. The venue collects this itself, so it is taken off what eTurf pays the venue. */
  balanceDue: number;
  /** Transaction ID the player sent for the online payment; unique across bookings so one payment cannot back two bookings. */
  trxId?: string;
  paymentSubmittedAt?: Date;
  /** Why an admin rejected the last submission, shown to the player. */
  paymentNote?: string;
  paymentMethod: 'bkash' | 'nagad' | 'card' | 'cash';
  paymentRef?: string;
  paymentExpiry?: Date;
  cancelledBy?: string;
  cancelReason?: string;
  /** Set when venue staff mark that the players have arrived (ET-086). */
  checkedInAt?: Date;
  checkedInBy?: Types.ObjectId;
  hasReview: boolean;
  payoutId?: Types.ObjectId;
  isManual: boolean;
  category?: 'walk-in' | 'maintenance';
  teamName?: string;
  phone?: string;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    bookingRef: { type: String, required: true, unique: true, index: true },
    playerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    venueId: { type: Schema.Types.ObjectId, ref: 'Venue', required: true, index: true },
    pitchId: { type: Schema.Types.ObjectId, ref: 'Pitch', required: false },
    slotId: { type: Schema.Types.ObjectId, ref: 'Slot', required: false },
    venueName: { type: String, required: true },
    venueAddress: { type: String, required: true },
    pitchName: { type: String, required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    totalAmount: { ...MONEY_FIELD, required: true },
    platformFee: { ...MONEY_FIELD, required: true },
    ownerPayout: { ...MONEY_FIELD, required: true },
    couponCode: String,
    discountAmount: { ...MONEY_FIELD, default: 0 },
    pointsUsed: { type: Number, default: 0, min: 0 },
    pointsDiscount: { ...MONEY_FIELD, default: 0 },
    status: {
      type: String,
      enum: ['pending_payment', 'confirmed', 'cancelled', 'completed'],
      default: 'pending_payment',
      index: true,
    },
    paymentStatus: { type: String, enum: ['unpaid', 'submitted', 'paid', 'refunded'], default: 'unpaid' },
    paymentPolicy: { type: String, enum: ['full', 'half'], default: 'full' },
    depositAmount: { ...MONEY_FIELD },
    balanceDue: { ...MONEY_FIELD, default: 0 },
    trxId: { type: String },
    paymentSubmittedAt: { type: Date },
    paymentNote: { type: String },
    paymentMethod: { type: String, enum: ['bkash', 'nagad', 'card', 'cash'], default: 'bkash' },
    paymentRef: String,
    paymentExpiry: Date,
    cancelledBy: String,
    cancelReason: String,
    checkedInAt: { type: Date },
    checkedInBy: { type: Schema.Types.ObjectId, ref: 'User' },
    hasReview: { type: Boolean, default: false },
    // Set once the booking has been included in an owner payout (prevents double settlement).
    payoutId: { type: Schema.Types.ObjectId, ref: 'Payout', index: true, sparse: true },
    isManual: { type: Boolean, default: false },
    category: { type: String, enum: ['walk-in', 'maintenance'] },
    teamName: String,
    phone: String,
  },
  { timestamps: true }
);

bookingSchema.index({ paymentExpiry: 1 });
// One transaction ID backs one booking. Only the new submit flow sets trxId, so older bookings are unaffected.
bookingSchema.index({ trxId: 1 }, { unique: true, partialFilterExpression: { trxId: { $type: 'string' } }, name: 'trxId_unique' });
bookingSchema.index({ paymentStatus: 1, paymentSubmittedAt: 1 }); // admin review queue
bookingSchema.index({ venueId: 1, date: 1 });       // owner/venue calendar + overlap checks
bookingSchema.index({ playerId: 1, createdAt: -1 }); // "my bookings" list
// A slot can have at most one live booking. Cancelled/completed bookings free it up again.
bookingSchema.index(
  { slotId: 1 },
  {
    unique: true,
    partialFilterExpression: { slotId: { $type: 'objectId' }, status: { $in: ['pending_payment', 'confirmed'] } },
    name: 'slotId_active_unique',
  }
);

export const Booking = model<IBooking>('Booking', bookingSchema);
