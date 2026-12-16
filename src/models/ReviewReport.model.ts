import { Schema, model, Document, Types } from 'mongoose';

export const REVIEW_PHOTO_REPORT_REASONS = ['inappropriate', 'not_this_venue', 'personal_info', 'spam', 'other'] as const;
export type ReviewPhotoReportReason = (typeof REVIEW_PHOTO_REPORT_REASONS)[number];

export interface IReviewReport extends Document {
  reviewId: Types.ObjectId;
  venueId: Types.ObjectId;
  reporterId: Types.ObjectId;
  /** The photo being reported (one of the review's highlightPhotos at the time). */
  photoUrl: string;
  reason: ReviewPhotoReportReason;
  note: string;
  status: 'open' | 'actioned' | 'dismissed';
  handledBy?: Types.ObjectId;
  handledAt?: Date;
  createdAt: Date;
}

const reviewReportSchema = new Schema<IReviewReport>(
  {
    reviewId: { type: Schema.Types.ObjectId, ref: 'Review', required: true },
    venueId: { type: Schema.Types.ObjectId, ref: 'Venue', required: true },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    photoUrl: { type: String, required: true },
    reason: { type: String, enum: REVIEW_PHOTO_REPORT_REASONS, required: true },
    note: { type: String, default: '', maxlength: 300 },
    status: { type: String, enum: ['open', 'actioned', 'dismissed'], default: 'open' },
    handledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    handledAt: { type: Date },
  },
  { timestamps: true }
);

// A person reports a given photo once; reporting again is refused instead of inflating the count.
reviewReportSchema.index({ reviewId: 1, reporterId: 1, photoUrl: 1 }, { unique: true });
// The admin queue: open reports, oldest first.
reviewReportSchema.index({ status: 1, createdAt: 1 });

export const ReviewReport = model<IReviewReport>('ReviewReport', reviewReportSchema);
