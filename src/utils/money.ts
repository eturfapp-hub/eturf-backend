import { z } from 'zod';

/**
 * Money in eTurf is a whole number of taka (BDT). There is no paisa. Every amount that is stored,
 * summed or paid out is an integer, so totals can never drift by fractions of a taka (ET-027).
 *
 * The only place a fraction can appear is when a PERCENTAGE is applied (platform commission, a
 * percentage coupon). It is rounded once, half-up, at that moment, and the remainder is derived by
 * subtraction, so the parts always add up to the whole.
 */

/** Sanity ceiling for a single amount: 10 million taka. Rejects typos and overflow abuse. */
export const MAX_TAKA = 10_000_000;

export const isTaka = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= MAX_TAKA;

/** Rounds a computed amount to whole taka, half-up (Math.round: 0.5 -> 1, 2.5 -> 3). */
export const roundTaka = (n: number): number => Math.round(n);

/** `rate` of `amount`, rounded to whole taka. rate is a fraction: 0.15 = 15%. */
export const percentOf = (amount: number, rate: number): number => roundTaka(amount * rate);

/**
 * Splits a booking total between the platform and the owner. The fee is rounded once and the owner's
 * share is the remainder, so platformFee + ownerPayout === total always holds.
 */
export function splitCommission(total: number, rate: number): { platformFee: number; ownerPayout: number } {
  const platformFee = Math.min(Math.max(percentOf(total, rate), 0), total);
  return { platformFee, ownerPayout: total - platformFee };
}

/** Request-body validators. */
export const takaSchema = z.number().int().min(0).max(MAX_TAKA);
export const positiveTakaSchema = z.number().int().positive().max(MAX_TAKA);

/** Mongoose field definition for a stored amount: spread it and add `required` / `default` as needed. */
export const MONEY_FIELD = {
  type: Number,
  min: [0, 'amount cannot be negative'],
  max: [MAX_TAKA * 1000, 'amount is out of range'], // aggregates (venue totals, payouts) are larger than one booking
  validate: {
    validator: (v: unknown) => v === undefined || v === null || Number.isInteger(v),
    message: 'amount must be a whole number of taka',
  },
} as const;
