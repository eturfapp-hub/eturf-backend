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
import { computePaymentPlan } from '../utils/paymentPlan';
import { computePointsRedemption } from '../utils/pointsRedemption';
import { logger } from '../utils/logger';

/**
 * Awards referral points when a referee's first booking is confirmed (ET-047, decision D-12: earn-only, abuse-limited).
 *
 * - The reward is claimed by an atomic pending -> rewarded flip, so two simultaneous confirmations can never pay twice.
 * - The referral flip, the ledger entry (PointHistory, the source of truth) and the cached User.totalPoints
 *   change in ONE transaction: they are all applied or none is.
 * - Limits: a user cannot refer themselves, the referrer's account must be active, and one referrer can earn at most
 *   `PlatformConfig.referralMaxRewardsPerReferrer` rewards (0 = no limit). A referral over the limit is marked
 *   'invalidated' so it is not re-evaluated on every booking.
 * - Points can be earned but not spent: redemption is deliberately not built before launch.
 * - The "paid" gate is only as strong as payment confirmation itself; it becomes real with the payment gateway (ET-015).
 */
export async function rewardReferralOnFirstBooking(playerId: Types.ObjectId, bookingId: Types.ObjectId): Promise<'rewarded' | 'skipped'> {
  const player = await User.findById(playerId).select('referredBy').lean();
  if (!player?.referredBy || String(player.referredBy) === String(playerId)) return 'skipped';

  const referrer = await User.findById(player.referredBy).select('status').lean();
  if (!referrer || referrer.status !== 'active') return 'skipped';

  const config = await PlatformConfig.findOne().lean();
  const rewardAmount = config?.referralRewardBDT ?? 20;
  const cap = config?.referralMaxRewardsPerReferrer ?? 10;

  if (cap > 0 && (await Referral.countDocuments({ referrerUid: player.referredBy, status: 'rewarded' })) >= cap) {
    await Referral.updateOne({ referrerUid: player.referredBy, refereeUid: playerId, status: 'pending' }, { $set: { status: 'invalidated' } });
    return 'skipped';
  }

  let rewarded = false;
  await mongoose.connection.transaction(async (session) => {
    rewarded = false;
    const referral = await Referral.findOneAndUpdate(
      { referrerUid: player.referredBy, refereeUid: playerId, status: 'pending' },
      { $set: { status: 'rewarded', rewardAmount, rewardedAt: new Date() } },
      { session, returnDocument: 'after' }
    );
    if (!referral) return; // already rewarded, invalidated or never referred through a code

    await PointHistory.create(
      [{
        userId: player.referredBy,
        amount: rewardAmount,
        type: 'referral_reward',
        description: 'Referral reward: your referral completed their first booking',
        referralId: referral._id,
        bookingId,
        createdBy: playerId,
      }],
      { session }
    );
    await User.updateOne({ _id: player.referredBy }, { $inc: { totalPoints: rewardAmount } }, { session });
    rewarded = true;
  });
  if (!rewarded) return 'skipped';

  sendNotification(
    player.referredBy as Types.ObjectId,
    'booking_confirmed',
    'Referral Reward Earned!',
    `You earned ${rewardAmount} points because your referral completed their first booking.`
  ).catch(() => {});
  return 'rewarded';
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
  /** Players pay online by bKash or Nagad; cash is only for walk-ins the owner enters (D-22). */
  paymentMethod: 'bkash' | 'nagad';
  couponCode?: string;
  /** Spend as many of the player's points as the rules allow on this booking (ET-084). */
  usePoints?: boolean;
}

/**
 * Gives one use of a coupon back. A booking holds a coupon use while it is pending or confirmed, so
 * every way a booking ends (cancel, expiry) must return it, otherwise abandoned bookings slowly use
 * up a limited coupon. Call inside the same transaction that cancels the booking.
 */
export async function releaseCouponUse(code: string | undefined | null, session: mongoose.ClientSession): Promise<void> {
  if (!code) return;
  await Promotion.updateOne({ code: code.trim().toUpperCase(), usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }, { session });
}

/**
 * Gives back the points a booking spent. Every way a booking ends (cancel by the player, by the owner or an admin,
 * or the payment expiring) calls this inside the transaction that ends it; those transitions are guarded so each
 * booking ends once, which makes the return happen once.
 */
export async function releasePointsUse(
  booking: { _id: Types.ObjectId | unknown; playerId: Types.ObjectId; pointsUsed?: number },
  session: mongoose.ClientSession
): Promise<void> {
  const points = booking.pointsUsed ?? 0;
  if (points < 1) return;
  await User.updateOne({ _id: booking.playerId }, { $inc: { totalPoints: points } }, { session });
  await PointHistory.create(
    [{ userId: booking.playerId, amount: points, type: 'redemption_return' as const, description: 'Points returned: booking not completed', bookingId: booking._id as Types.ObjectId, createdBy: booking.playerId }],
    { session }
  );
}

/**
 * Every state change below runs in one MongoDB transaction through `mongoose.connection.transaction`,
 * which also retries it when it loses a write conflict to a concurrent request. Two taps on "pay", a
 * cancel racing a payment, or the expiry job racing either therefore resolve to exactly one winner.
 * The callbacks can run more than once, so sockets, notifications and emails happen only after commit.
 */
export async function createBooking(input: CreateBookingInput) {
  if (input.paymentMethod !== 'bkash' && input.paymentMethod !== 'nagad') {
    throw new ConflictError('PAYMENT_METHOD_UNAVAILABLE', 'Pay online with bKash or Nagad');
  }
  const config = await PlatformConfig.findOne().lean();
  const expiryMinutes = config?.paymentExpiryMinutes ?? 15;
  const commissionRate = config?.commissionRate ?? 0.15;
  const redemption = {
    enabled: config?.pointsRedemptionEnabled ?? false,
    takaPerPoint: config?.pointsTakaValue ?? 1,
    maxPercentPerBooking: config?.pointsMaxPercentPerBooking ?? 20,
  };

  const { booking, venueId, slotId, slotDate } = await mongoose.connection.transaction(async (session) => {
    const slot = await Slot.findOne({ _id: input.slotId, status: 'available' }).session(session);
    if (!slot) throw new ConflictError('SLOT_NOT_AVAILABLE', 'Slot is no longer available');
    if (hasSlotStarted(slot)) throw new ConflictError('SLOT_IN_PAST', 'This slot has already started');

    const [venue, pitch] = await Promise.all([
      Venue.findById(slot.venueId).session(session).lean(),
      Pitch.findById(slot.pitchId).session(session).lean(),
    ]);
    if (!venue) throw new NotFoundError('Venue not found');
    if (!pitch) throw new NotFoundError('Pitch not found');
    // Slots outlive a suspension or deactivation, so the slot alone does not prove the venue can take bookings.
    if (venue.status !== 'active' || !venue.isApproved) {
      throw new ConflictError('VENUE_UNAVAILABLE', 'This venue is not accepting bookings right now');
    }
    if (pitch.isActive === false) throw new ConflictError('PITCH_UNAVAILABLE', 'This pitch is not accepting bookings right now');

    const reservedUntil = new Date(Date.now() + expiryMinutes * 60 * 1000);
    slot.status = 'reserved';
    slot.reservedBy = input.playerId;
    slot.reservedUntil = reservedUntil;
    await slot.save({ session });

    let discountAmount = 0;
    let appliedCode: string | undefined;
    let platformFundedCoupon = false;
    if (input.couponCode) {
      const { promotion, discountAmount: amount, fundedBy } = await resolveCoupon({
        code: input.couponCode,
        venue,
        slot: { _id: slot._id as Types.ObjectId, price: slot.price },
        commissionRate,
      });
      platformFundedCoupon = fundedBy === 'platform';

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
    // An owner's coupon comes off the owner's price. A coupon eTurf creates comes off eTurf's commission: the owner is
    // paid as if there were no coupon (D-06).
    const split = splitCommission(platformFundedCoupon ? slot.price : priceAfterDiscount, commissionRate);
    const { ownerPayout } = split;
    const couponSubsidy = platformFundedCoupon ? discountAmount : 0;

    // Points (ET-084): the player pays less, the owner is paid the same, the platform's commission covers the difference.
    let pointsUsed = 0;
    let pointsDiscount = 0;
    if (input.usePoints) {
      if (!redemption.enabled) throw new ConflictError('POINTS_DISABLED', 'Points cannot be used on bookings right now');
      const player = await User.findById(input.playerId).select('totalPoints').session(session).lean();
      const spend = computePointsRedemption({
        priceAfterCoupon: priceAfterDiscount,
        commissionRate,
        availablePoints: player?.totalPoints ?? 0,
        config: redemption,
        commissionAvailable: split.platformFee - couponSubsidy,
      });
      if (spend.pointsUsed > 0) {
        // The balance check and the deduction are one atomic step, so two bookings can never spend the same points.
        const taken = await User.findOneAndUpdate(
          { _id: input.playerId, totalPoints: { $gte: spend.pointsUsed } },
          { $inc: { totalPoints: -spend.pointsUsed } },
          { session }
        );
        if (!taken) throw new ConflictError('INSUFFICIENT_POINTS', 'Not enough points');
        pointsUsed = spend.pointsUsed;
        pointsDiscount = spend.discount;
      }
    }
    const platformFee = split.platformFee - couponSubsidy - pointsDiscount;
    const totalAmount = priceAfterDiscount - pointsDiscount;
    // What is paid online now and what is left for the venue to collect in cash. The online part always covers the commission.
    const plan = computePaymentPlan({ totalAmount, platformFee, policy: venue.paymentPolicy === 'half' ? 'half' : 'full' });

    const [created] = await Booking.create(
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
          totalAmount,
          platformFee,
          ownerPayout,
          couponCode: appliedCode,
          discountAmount,
          pointsUsed,
          pointsDiscount,
          paymentPolicy: venue.paymentPolicy === 'half' ? 'half' : 'full',
          depositAmount: plan.depositAmount,
          balanceDue: plan.balanceDue,
          status: 'pending_payment',
          paymentStatus: 'unpaid',
          paymentMethod: input.paymentMethod,
          paymentExpiry: reservedUntil,
          isManual: false,
        },
      ],
      { session }
    );

    slot.bookingId = created._id as Types.ObjectId;
    await slot.save({ session });

    if (pointsUsed > 0) {
      await PointHistory.create(
        [{ userId: input.playerId, amount: -pointsUsed, type: 'redemption', description: `Spent on booking ${created.bookingRef}`, bookingId: created._id, createdBy: input.playerId }],
        { session }
      );
    }

    return { booking: created, venueId: venue._id.toString(), slotId: slot._id.toString(), slotDate: slot.date };
  });

  emitSlotUpdate(venueId, slotId, 'reserved', slotDate);
  return booking;
}

/**
 * Confirms a booking whose payment is known to be good. Used by tests/fixtures with a player id, and by an admin
 * (see confirmSubmittedPayment) after checking the money arrived. The player-facing API never calls it directly:
 * a player can only SUBMIT a transaction ID, it is never trusted on its own (ET-015 / D-22).
 */
export async function confirmPayment(bookingId: string, playerId: Types.ObjectId, paymentRef?: string) {
  return confirmBooking(bookingId, { playerId, paymentRef });
}

/** An admin has checked that the money for a submitted transaction ID arrived: the booking becomes confirmed. */
export async function confirmSubmittedPayment(bookingId: string) {
  return confirmBooking(bookingId, { fromSubmitted: true });
}

/**
 * The player says they paid and gives the bKash / Nagad transaction ID. Nothing is confirmed yet: the booking waits
 * for an admin to check the ID against the money received. The slot stays held (and the booking is not released by
 * the normal short payment timer) for the admin review window.
 */
export async function submitPayment(bookingId: string, playerId: Types.ObjectId, trxId: string) {
  const config = await PlatformConfig.findOne().select('paymentReviewHours').lean();
  const reviewHours = config?.paymentReviewHours ?? 24;
  try {
    return await mongoose.connection.transaction(async (session) => {
      const found = await Booking.findOne({ _id: bookingId, playerId }).session(session);
      if (!found) throw new NotFoundError('Booking not found');
      if (found.status !== 'pending_payment') throw new ConflictError('INVALID_STATUS', 'Booking is not awaiting payment');
      if (found.paymentStatus === 'submitted') {
        if (found.trxId === trxId) return found; // the same request twice is not an error
        throw new ConflictError('ALREADY_SUBMITTED', 'Your payment is already waiting to be checked');
      }
      if (found.paymentExpiry && found.paymentExpiry < new Date()) {
        throw new ConflictError('PAYMENT_EXPIRED', 'Payment window has expired');
      }

      const until = new Date(Date.now() + reviewHours * 60 * 60 * 1000);
      found.paymentStatus = 'submitted';
      found.trxId = trxId;
      found.paymentRef = trxId;
      found.paymentSubmittedAt = new Date();
      found.paymentExpiry = until;
      found.paymentNote = undefined;
      await found.save({ session });
      await Slot.updateOne({ _id: found.slotId, bookingId: found._id }, { $set: { reservedUntil: until } }, { session });
      return found;
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new ConflictError('TRX_ID_USED', 'This transaction ID has already been used for another booking');
    }
    throw err;
  }
}

/**
 * An admin could not match a submitted transaction ID to money received. The booking goes back to unpaid with the
 * reason, and the player gets a short window to send a correct ID before the slot is released.
 */
export async function rejectSubmittedPayment(bookingId: string, note: string) {
  const config = await PlatformConfig.findOne().select('paymentExpiryMinutes').lean();
  const retryMinutes = config?.paymentExpiryMinutes ?? 15;
  const booking = await mongoose.connection.transaction(async (session) => {
    const found = await Booking.findOne({ _id: bookingId, status: 'pending_payment', paymentStatus: 'submitted' }).session(session);
    if (!found) throw new ConflictError('NOT_SUBMITTED', 'There is no submitted payment to reject on this booking');
    const until = new Date(Date.now() + retryMinutes * 60 * 1000);
    found.paymentStatus = 'unpaid';
    found.trxId = undefined; // frees the ID: the player may have mistyped it
    found.paymentRef = undefined;
    found.paymentNote = note;
    found.paymentExpiry = until;
    await found.save({ session });
    await Slot.updateOne({ _id: found.slotId, bookingId: found._id }, { $set: { reservedUntil: until } }, { session });
    return found;
  });

  sendNotification(
    booking.playerId,
    'payment_expiry',
    'Payment not verified',
    `We could not match your payment for ${booking.venueName} on ${booking.date}: ${note} Send the correct transaction ID soon, or the slot is released.`,
    { refId: booking.bookingRef, refType: 'booking' }
  ).catch(() => {});
  return booking;
}

async function confirmBooking(bookingId: string, opts: { playerId?: Types.ObjectId; paymentRef?: string; fromSubmitted?: boolean }) {
  const { paymentRef } = opts;
  const booking = await mongoose.connection.transaction(async (session) => {
    const found = await Booking.findOne(opts.playerId ? { _id: bookingId, playerId: opts.playerId } : { _id: bookingId }).session(session);
    if (!found) throw new NotFoundError('Booking not found');
    if (found.status !== 'pending_payment') {
      throw new ConflictError('INVALID_STATUS', 'Booking is not awaiting payment');
    }
    if (opts.fromSubmitted) {
      // An admin confirming does not need the short payment timer: the booking is held for the review window instead.
      if (found.paymentStatus !== 'submitted') throw new ConflictError('NOT_SUBMITTED', 'No payment has been submitted for this booking');
    } else if (found.paymentExpiry && found.paymentExpiry < new Date()) {
      throw new ConflictError('PAYMENT_EXPIRED', 'Payment window has expired');
    }

    // The slot must still be the one this booking is holding; never confirm a booking whose slot is not ours.
    const held = await Slot.updateOne(
      { _id: found.slotId, bookingId: found._id },
      { $set: { status: 'booked', reservedUntil: null, reservedBy: null } },
      { session }
    );
    if (held.matchedCount !== 1) throw new ConflictError('SLOT_NOT_HELD', 'The reserved slot is no longer held for this booking');

    found.status = 'confirmed';
    found.paymentStatus = 'paid';
    if (paymentRef) found.paymentRef = paymentRef;
    found.paymentNote = undefined;
    await found.save({ session });

    // Update cached booking count on User (totalBookings is a cached stat only)
    await User.updateOne({ _id: found.playerId }, { $inc: { totalBookings: 1 } }, { session });
    return found;
  });
  const playerId = booking.playerId as Types.ObjectId;

  let receiptEmailSent = false;
  const player = await User.findById(playerId).select('email name').lean().catch((error) => {
    logger.error('booking receipt: could not load player', { playerId: String(playerId), bookingRef: booking.bookingRef, err: error });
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
      amountPaid: booking.depositAmount ?? booking.totalAmount,
      balanceDue: booking.balanceDue ?? 0,
      paymentMethod: booking.paymentMethod,
      paymentRef: booking.paymentRef,
    });
  } else {
    logger.warn('booking receipt not sent: player has no email address', { playerId: String(playerId), bookingRef: booking.bookingRef });
  }

  // Trigger referral reward check (pass bookingId for PointHistory record)
  rewardReferralOnFirstBooking(playerId, booking._id as Types.ObjectId).catch((err) =>
    logger.error('referral reward failed', { playerId: String(playerId), bookingRef: booking.bookingRef, err })
  );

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
  const booking = await mongoose.connection.transaction(async (session) => {
    const found = options.asAdmin
      ? await Booking.findById(bookingId).session(session)
      : await Booking.findOne({ _id: bookingId, playerId: cancelledBy }).session(session);
    if (!found) throw new NotFoundError('Booking not found');
    if (!['pending_payment', 'confirmed'].includes(found.status)) {
      throw new ConflictError('INVALID_STATUS', 'Booking cannot be cancelled');
    }
    // The player may already have sent money: cancelling would drop the booking while an admin is still checking it.
    if (!options.asAdmin && found.paymentStatus === 'submitted') {
      throw new ConflictError('PAYMENT_UNDER_REVIEW', 'Your payment is being checked. Contact support if you need to cancel.');
    }

    found.status = 'cancelled';
    found.cancelledBy = cancelledBy.toString();
    found.cancelReason = reason ?? '';
    found.paymentStatus = found.paymentStatus === 'paid' ? 'refunded' : 'unpaid';
    await found.save({ session });

    // Only free the slot if it is still held by THIS booking, never one that has since been rebooked.
    if (found.slotId) {
      await Slot.updateOne(
        { _id: found.slotId, bookingId: found._id },
        { $set: { status: 'available', bookingId: null, reservedBy: null, reservedUntil: null } },
        { session }
      );
    }
    await releaseCouponUse(found.couponCode, session);
    await releasePointsUse(found, session);
    return found;
  });

  if (booking.slotId) {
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
