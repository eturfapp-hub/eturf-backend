import { percentOf, splitCommission } from './money';

/** The admin-set rules for spending points (ET-084). Off until an admin turns it on and sets a value. */
export interface PointsRedemptionConfig {
  enabled: boolean;
  /** Taka one point is worth; a whole number so every discount is whole taka. */
  takaPerPoint: number;
  /** The most of a booking's price points can cover, in percent. */
  maxPercentPerBooking: number;
}

export interface PointsRedemption {
  pointsUsed: number;
  /** Taka taken off what the player pays. */
  discount: number;
}

/**
 * How many points a player can spend on a booking, and what that saves.
 *
 * The discount is paid for by the platform, not the owner: the owner still receives exactly what they would have
 * without points, and the platform gives up part of ITS commission. So the discount can never exceed that
 * commission (the platform never pays out more than it earns on the booking), nor the percent cap. Because only the
 * commission shrinks, `total paid = owner payout + platform fee` still holds.
 */
export function computePointsRedemption(opts: {
  priceAfterCoupon: number;
  commissionRate: number;
  availablePoints: number;
  config: PointsRedemptionConfig;
  /** Commission still available to fund a discount, when a platform-funded coupon has already used some of it. */
  commissionAvailable?: number;
}): PointsRedemption {
  const { priceAfterCoupon, commissionRate, availablePoints, config } = opts;
  const value = Math.floor(config.takaPerPoint);
  if (!config.enabled || value < 1 || availablePoints < 1 || priceAfterCoupon < 1) return { pointsUsed: 0, discount: 0 };

  const commission = Math.max(0, opts.commissionAvailable ?? splitCommission(priceAfterCoupon, commissionRate).platformFee);
  const percentCap = percentOf(priceAfterCoupon, Math.max(0, config.maxPercentPerBooking) / 100);
  const maxDiscount = Math.min(percentCap, commission, priceAfterCoupon);
  const pointsUsed = Math.min(Math.floor(availablePoints), Math.floor(maxDiscount / value));
  if (pointsUsed < 1) return { pointsUsed: 0, discount: 0 };
  return { pointsUsed, discount: pointsUsed * value };
}
