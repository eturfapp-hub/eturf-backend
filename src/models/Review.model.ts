import { Schema, model, Document, Types } from 'mongoose';

export interface IReview extends Document {
  playerId: Types.ObjectId;
  playerName: string;
  playerPhoto?: string;
  bookingId: Types.ObjectId;
  venueId: Types.ObjectId;
  matchType: string;
  matchDate: string;
  isVerifiedBooking: boolean;
  authenticityRating: number;
  visibilityRating: number;
  hygieneRating: number;
  facilityRating: number;
  serviceRating: number;
  overallRating: number;
  comment: string;
  highlightPhotos: string[];
  ownerResponse?: {
    comment: string;
    respondedAt: Date;
  };
  createdAt: Date;
}

const reviewSchema = new Schema<IReview>(
  {
    playerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    playerName: { type: String, required: true },
    playerPhoto: String,
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
    venueId: { type: Schema.Types.ObjectId, ref: 'Venue', required: true, index: true },
    matchType: { type: String, default: '5v5 Match' },
    matchDate: { type: String, required: true },
    isVerifiedBooking: { type: Boolean, default: true },
    authenticityRating: { type: Number, min: 1, max: 5, required: true },
    visibilityRating: { type: Number, min: 1, max: 5, required: true },
    hygieneRating: { type: Number, min: 1, max: 5, required: true },
    facilityRating: { type: Number, min: 1, max: 5, required: true },
    serviceRating: { type: Number, min: 1, max: 5, required: true },
    overallRating: { type: Number, min: 1, max: 5, index: true },
    comment: { type: String, default: '' },
    highlightPhotos: { type: [String], default: [] },
    ownerResponse: {
      comment: { type: String },
      respondedAt: { type: Date },
    },
  },
  { timestamps: true }
);

reviewSchema.index({ playerId: 1 });
reviewSchema.index({ venueId: 1, createdAt: -1 }); // venue review list, newest first

export const Review = model<IReview>('Review', reviewSchema);
