import mongoose from 'mongoose';
import { Slot } from '../models/Slot.model';
import { Booking } from '../models/Booking.model';
import { Venue } from '../models/Venue.model';
import { Pitch } from '../models/Pitch.model';
import { PlatformConfig } from '../models/PlatformConfig.model';
import { User } from '../models/User.model';
import { Referral } from '../models/Referral.model';
import { PointHistory } from '../models/PointHistory.model';
import { Promotion } from '../models/Promotion.model';
import { ConflictError, NotFoundError } from '../utils/ApiError';
import { hasSlotStarted } from '../utils/dhakaTime';
import { emitSlotUpdate } from '../socket/slot.socket';
import { sendNotification } from './notification.service';
import { resolveCoupon } from './coupon.service';
import { emailService } from './email.service';
import { Types } from 'mongoose';
import { splitCommission } from '../utils/money';

/**
 * Awards referral points when a referee completes their first booking.
 *
 * Updated: Creates a PointHistory record (source of truth) in addition to
 * incrementing the cached User.totalPoints field.
 */
async function rewardReferralOnFirstBooking(playerId: Types.ObjectId, bookingId: Types.ObjectId): Promise<void> {
  const player = await User.findById(playerId).select('referredBy totalBookings').lean();
  if (!player?.referredBy || player.totalBookings !== 1) return;

  const referral = await Referral.findOne({ referrerUid: player.referredBy, refereeUid: playerId, status: 'pending' });
  if (!referral) return;

  const config = await PlatformConfig.findOne().lean();
  const rewardAmount = config?.referralRewardBDT ?? 20;

  referral.status = 'rewarded';
  referral.rewardAmount = rewardAmount;
  referral.rewardedAt = new Date();
  await referral.save();

  // Write to PointHistory — this is the source of truth
  await PointHistory.create({
    userId: player.referredBy,
    amount: rewardAmount,
    type: 'referral_reward',
    description: `Referral reward: your referral completed their first booking`,
    referralId: referral._id,
    bookingId,
    createdBy: playerId, // The player whose action triggered this
  });

  // Update cached totalPoints on User (not source of truth — only for display/milestones)
  await User.findByIdAndUpdate(player.referredBy, { $inc: { totalPoints: rewardAmount } });

  sendNotification(
    player.referredBy as Types.ObjectId,
    'booking_confirmed',
    'Referral Reward Earned!',
    `You earned ${rewardAmount} points because your referral completed their first booking.`
  ).catch(() => {});
}

function generateRef(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  let ref = 'BK-';
  for (let i = 0; i < 6; i++) ref += chars[Math.floor(Math.random() * chars.length)];
  return ref;
}

interface CreateBookingInput {
  playerId: Types.ObjectId;
  slotId: string;
  paymentMethod: 'bkash' | 'nagad' | 'card' | 'cash';
  couponCode?: string;
}

export async function createBooking(input: CreateBookingInput) {
  const config = await PlatformConfig.findOne().lean();
  const expiryMinutes = config?.paymentExpiryMinutes ?? 15;
  const commissionRate = config?.commissionRate ?? 0.15;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const slot = await Slot.findOne({ _id: input.slotId, status: 'available' }).session(session);
    if (!slot) throw new ConflictError('SLOT_NOT_AVAILABLE', 'Slot is no longer available');
    if (hasSlotStarted(slot)) throw new ConflictError('SLOT_IN_PAST', 'This slot has already started');

    const [venue, pitch] = await Promise.all([
      Venue.findById(slot.venueId).lean(),
      Pitch.findById(slot.pitchId).lean(),
    ]);
    if (!venue) throw new NotFoundError('Venue not found');
    if (!pitch) throw new NotFoundError('Pitch not found');

    const reservedUntil = new Date(Date.now() + expiryMinutes * 60 * 1000);
    slot.status = 'reserved';
    slot.reservedBy = input.playerId;
    slot.reservedUntil = reservedUntil;
    await slot.save({ session });

    let discountAmount = 0;
    let appliedCode: string | undefined;
    if (input.couponCode) {
      const { promotion, discountAmount: amount } = await resolveCoupon({
        code: input.couponCode,
        venue,
        slot: { _id: slot._id as Types.ObjectId, price: slot.price },
      });

      const incremented = await Promotion.findOneAndUpdate(
        {
          _id: promotion._id,
          $expr: { $or: [{ $lte: ['$maxUses', 0] }, { $lt: ['$usedCount', '$maxUses'] }] },
        },
        { $inc: { usedCount: 1 } },
        { session }
      );
      if (!incremented) throw new ConflictError('COUPON_EXHAUSTED', 'Coupon usage limit reached');

      discountAmount = amount;
      appliedCode = promotion.code;
    }

    const priceAfterDiscount = slot.price - discountAmount;
    // Whole taka: the fee is rounded once and the owner's share is the remainder, so the parts add up exactly.
    const { platformFee, ownerPayout } = splitCommission(priceAfterDiscount, commissionRate);

    const [booking] = await Booking.create(
      [
        {
          bookingRef: generateRef(),
          playerId: input.playerId,
          venueId: venue._id,
          pitchId: pitch._id,
          slotId: slot._id,
          venueName: venue.name,
          venueAddress: venue.address,
          pitchName: pitch.name,
          date: slot.date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          totalAmount: priceAfterDiscount,
          platformFee,
          ownerPayout,
          couponCode: appliedCode,
          discountAmount,
          status: 'pending_payment',
          paymentStatus: 'unpaid',
          paymentMethod: input.paymentMethod,
          paymentExpiry: reservedUntil,
          isManual: false,
        },
      ],
      { session }
    );

    slot.bookingId = booking._id as Types.ObjectId;
    await slot.save({ session });

    await session.commitTransaction();

    emitSlotUpdate(venue._id.toString(), slot._id.toString(), 'reserved', slot.date);

    return booking;
  } catch (err) {
    await session.abortTransaction().catch(() => {});
    // Two players racing for the same slot: the loser's transaction aborts with a write conflict.
    // That is a normal 'someone else got it' outcome, not a server error.
    const e = err as { code?: number; hasErrorLabel?: (l: string) => boolean };
    if (e?.code === 112 || e?.hasErrorLabel?.('TransientTransactionError')) {
      throw new ConflictError('SLOT_NOT_AVAILABLE', 'Slot is no longer available');
    }
    throw err;
  } finally {
    session.endSession();
  }
}

export async function confirmPayment(bookingId: string, playerId: Types.ObjectId, paymentRef?: string) {
  const booking = await Booking.findOne({ _id: bookingId, playerId });
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.status !== 'pending_payment') {
    throw new ConflictError('INVALID_STATUS', 'Booking is not awaiting payment');
  }
  if (booking.paymentExpiry && booking.paymentExpiry < new Date()) {
    throw new ConflictError('PAYMENT_EXPIRED', 'Payment window has expired');
  }

  booking.status = 'confirmed';
  booking.paymentStatus = 'paid';
  if (paymentRef) booking.paymentRef = paymentRef;
  await booking.save();

  await Slot.findByIdAndUpdate(booking.slotId, {
    status: 'booked',
    reservedUntil: null,
    reservedBy: null,
  });

  // Update cached booking count on User (totalBookings is a cached stat only)
  await User.findByIdAndUpdate(playerId, { $inc: { totalBookings: 1 } });

  let receiptEmailSent = false;
  const player = await User.findById(playerId).select('email name').lean().catch((error) => {
    console.error(`[BOOKING EMAIL] Could not load player ${playerId} for receipt ${booking.bookingRef}:`, error);
    return null;
  });
  if (player?.email) {
    receiptEmailSent = await emailService.sendBookingReceipt(player.email, {
      playerName: player.name || 'Player',
      bookingRef: booking.bookingRef,
      venueName: booking.venueName,
      venueAddress: booking.venueAddress,
      pitchName: booking.pitchName,
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      totalAmount: booking.totalAmount,
      paymentMethod: booking.paymentMethod,
      paymentRef: booking.paymentRef,
    });
  } else {
    console.warn(`[BOOKING EMAIL] No email address available for player ${playerId}; receipt ${booking.bookingRef} was not sent.`);
  }

  // Trigger referral reward check (pass bookingId for PointHistory record)
  rewardReferralOnFirstBooking(playerId, booking._id as Types.ObjectId).catch(() => {});

  if (booking.slotId) {
    emitSlotUpdate(booking.venueId.toString(), booking.slotId.toString(), 'booked', booking.date);
  }

  sendNotification(
    playerId,
    'booking_confirmed',
    'Booking Confirmed!',
    `Your slot at ${booking.venueName} on ${booking.date} is confirmed.`,
    { refId: booking.bookingRef, refType: 'booking' }
  ).catch(() => {});

  // Notify the venue owner
  Venue.findById(booking.venueId).lean().then((venue) => {
    if (!venue) return;
    sendNotification(
      venue.ownerId,
      'booking_confirmed',
      'New Booking Received!',
      `A slot at ${booking.venueName} on ${booking.date} (${booking.startTime}–${booking.endTime}) has been booked.`,
      { refId: booking.bookingRef, refType: 'booking' }
    ).catch(() => {});
  }).catch(() => {});

  return { booking, receiptEmailSent };
}

/**
 * Cancels a booking. Fails closed: unless the caller is explicitly acting as an admin,
 * the booking must belong to `cancelledBy` (a player can only cancel their own booking).
 */
export async function cancelBooking(
  bookingId: string,
  cancelledBy: Types.ObjectId,
  reason?: string,
  options: { asAdmin?: boolean } = {}
) {
  const booking = options.asAdmin
    ? await Booking.findById(bookingId)
    : await Booking.findOne({ _id: bookingId, playerId: cancelledBy });
  if (!booking) throw new NotFoundError('Booking not found');
  if (!['pending_payment', 'confirmed'].includes(booking.status)) {
    throw new ConflictError('INVALID_STATUS', 'Booking cannot be cancelled');
  }

  booking.status = 'cancelled';
  booking.cancelledBy = cancelledBy.toString();
  booking.cancelReason = reason ?? '';
  booking.paymentStatus = booking.paymentStatus === 'paid' ? 'refunded' : 'unpaid';
  await booking.save();

  if (booking.slotId) {
    await Slot.findByIdAndUpdate(booking.slotId, {
      status: 'available',
      bookingId: null,
      reservedBy: null,
      reservedUntil: null,
    });

    emitSlotUpdate(booking.venueId.toString(), booking.slotId.toString(), 'available', booking.date);
  }

  sendNotification(
    booking.playerId,
    'booking_cancelled',
    'Booking Cancelled',
    `Your booking at ${booking.venueName} on ${booking.date} has been cancelled.`,
    { refId: booking.bookingRef, refType: 'booking' }
  ).catch(() => {});

  // Notify the venue owner
  Venue.findById(booking.venueId).lean().then((venue) => {
    if (!venue) return;
    sendNotification(
      venue.ownerId,
      'booking_cancelled',
      'Booking Cancelled',
      `A booking at ${booking.venueName} on ${booking.date} (ref: ${booking.bookingRef}) has been cancelled.`,
      { refId: booking.bookingRef, refType: 'booking' }
    ).catch(() => {});
  }).catch(() => {});

  return booking;
}
