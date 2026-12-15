import { Types } from 'mongoose';
import { Promotion, IPromotion } from '../models/Promotion.model';
import { IVenue } from '../models/Venue.model';
import { ISlot } from '../models/Slot.model';
import { ApiError } from '../utils/ApiError';
import { roundTaka } from '../utils/money';

interface ResolveCouponInput {
  code: string;
  venue: Pick<IVenue, '_id' | 'ownerId'>;
  slot: Pick<ISlot, '_id'> & { price: number };
}

/**
 * Looks up a coupon code and checks it's usable against the given venue/slot.
 * Scope rules: 'global' always matches; 'owner' must match the venue's owner;
 * 'venue'/'slot' must match the exact venue/slot being booked.
 * Throws ApiError(400) on any invalid/expired/exhausted/out-of-scope code.
 */
export async function resolveCoupon(input: ResolveCouponInput): Promise<{ promotion: IPromotion; discountAmount: number }> {
  const promotion = await Promotion.findOne({ code: input.code.trim().toUpperCase(), isActive: true });
  if (!promotion) throw new ApiError(400, 'Invalid or inactive coupon code', [], 'COUPON_INVALID');

  if (promotion.expiresAt && promotion.expiresAt < new Date()) {
    throw new ApiError(400, 'Coupon has expired', [], 'COUPON_EXPIRED');
  }
  if (promotion.maxUses > 0 && promotion.usedCount >= promotion.maxUses) {
    throw new ApiError(400, 'Coupon usage limit reached', [], 'COUPON_EXHAUSTED');
  }

  const ownerId = input.venue.ownerId as Types.ObjectId;
  const inScope =
    promotion.scope === 'global' ||
    (promotion.scope === 'owner' && promotion.ownerId?.equals(ownerId)) ||
    (promotion.scope === 'venue' && promotion.venueId?.equals(input.venue._id as Types.ObjectId)) ||
    (promotion.scope === 'slot' && promotion.slotId?.equals(input.slot._id as Types.ObjectId));

  if (!inScope) {
    throw new ApiError(400, 'Coupon is not valid for this booking', [], 'COUPON_OUT_OF_SCOPE');
  }

  const rawDiscount =
    promotion.type === 'percentage' ? (input.slot.price * promotion.discount) / 100 : promotion.discount;
  const discountAmount = Math.min(roundTaka(rawDiscount), input.slot.price);

  return { promotion, discountAmount };
}
