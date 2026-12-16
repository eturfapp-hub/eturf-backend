import { Review } from '../models/Review.model';
import { Booking } from '../models/Booking.model';
import { Venue } from '../models/Venue.model';
import { ConflictError, NotFoundError } from '../utils/ApiError';
import mongoose, { Types } from 'mongoose';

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

/** Review, booking flag and the venue's averages change together or not at all. */
export async function submitReview(input: SubmitReviewInput) {
  return mongoose.connection.transaction((session) => submitReviewIn(input, session));
}

async function submitReviewIn(input: SubmitReviewInput, session: mongoose.ClientSession) {
  const booking = await Booking.findOne({ _id: input.bookingId, playerId: input.playerId }).session(session);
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

  const [review] = await Review.create([{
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
  }], { session });

  booking.hasReview = true;
  await booking.save({ session });

  // Recalculate the venue's averages in the database instead of loading every review into memory.
  const [stats] = await Review.aggregate([
    { $match: { venueId: booking.venueId } },
    { $group: {
      _id: null,
      count: { $sum: 1 },
      overall: { $avg: '$overallRating' },
      authenticity: { $avg: '$authenticityRating' },
      visibility: { $avg: '$visibilityRating' },
      hygiene: { $avg: '$hygieneRating' },
      facility: { $avg: '$facilityRating' },
      service: { $avg: '$serviceRating' },
    } },
  ]).session(session);
  const round = (n: number) => parseFloat(n.toFixed(2));

  await Venue.findByIdAndUpdate(booking.venueId, {
    avgRating: round(stats.overall),
    avgAuthenticityRating: round(stats.authenticity),
    avgVisibilityRating: round(stats.visibility),
    avgHygieneRating: round(stats.hygiene),
    avgFacilityRating: round(stats.facility),
    avgServiceRating: round(stats.service),
    totalReviews: stats.count,
  }, { session });

  return review;
}
