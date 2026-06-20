import { Review } from '../models/Review.model';
import { Booking } from '../models/Booking.model';
import { Venue } from '../models/Venue.model';
import { ConflictError, NotFoundError } from '../middleware/errorHandler';
import { Types } from 'mongoose';

interface SubmitReviewInput {
  playerId: Types.ObjectId;
  playerName: string;
  playerPhoto?: string;
  bookingId: string;
  authenticityRating: number;
  visibilityRating: number;
  hygieneRating: number;
  facilityRating: number;
  serviceRating: number;
  comment: string;
  highlightPhotos?: string[];
}

export async function submitReview(input: SubmitReviewInput) {
  const booking = await Booking.findOne({ _id: input.bookingId, playerId: input.playerId });
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.status !== 'completed') {
    throw new ConflictError('NOT_COMPLETED', 'Can only review completed bookings');
  }
  if (booking.hasReview) {
    throw new ConflictError('ALREADY_REVIEWED', 'You have already reviewed this booking');
  }

  const overallRating = parseFloat(
    (
      (input.authenticityRating +
        input.visibilityRating +
        input.hygieneRating +
        input.facilityRating +
        input.serviceRating) /
      5
    ).toFixed(2)
  );

  const review = await Review.create({
    playerId: input.playerId,
    playerName: input.playerName,
    playerPhoto: input.playerPhoto,
    bookingId: booking._id,
    venueId: booking.venueId,
    matchType: '5v5 Match',
    matchDate: booking.date,
    isVerifiedBooking: true,
    authenticityRating: input.authenticityRating,
    visibilityRating: input.visibilityRating,
    hygieneRating: input.hygieneRating,
    facilityRating: input.facilityRating,
    serviceRating: input.serviceRating,
    overallRating,
    comment: input.comment,
    highlightPhotos: input.highlightPhotos ?? [],
  });

  booking.hasReview = true;
  await booking.save();

  // Recalculate all 6 avg fields on the venue
  const allReviews = await Review.find({ venueId: booking.venueId }).lean();
  const count = allReviews.length;
  const avg = (field: keyof typeof allReviews[0]) =>
    parseFloat((allReviews.reduce((s, r) => s + (r[field] as number), 0) / count).toFixed(2));

  await Venue.findByIdAndUpdate(booking.venueId, {
    avgRating: avg('overallRating'),
    avgAuthenticityRating: avg('authenticityRating'),
    avgVisibilityRating: avg('visibilityRating'),
    avgHygieneRating: avg('hygieneRating'),
    avgFacilityRating: avg('facilityRating'),
    avgServiceRating: avg('serviceRating'),
    totalReviews: count,
  });

  return review;
}
