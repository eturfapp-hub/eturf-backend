/**
 * Splits what a player owes into the part paid online now (the deposit) and the part paid in cash at the venue.
 *
 * Rules (decision D-22, "our commission is collected first"):
 *  - 'full' policy: the whole price is paid online, nothing is left for the venue.
 *  - 'half' policy: about half is paid online, the rest in cash at the venue.
 *  - The online part is never less than eTurf's commission, so the commission is always collected by the
 *    payment itself and eTurf never has to chase it. It is never more than the price either.
 *
 * All amounts are whole taka. The venue is later paid (depositAmount - platformFee) through the payout, and
 * collects balanceDue itself, so ownerPayout = (depositAmount - platformFee) + balanceDue always holds.
 */
export type PaymentPolicy = 'full' | 'half';

export interface PaymentPlan {
  depositAmount: number;
  balanceDue: number;
}

export function isPaymentPolicy(value: unknown): value is PaymentPolicy {
  return value === 'full' || value === 'half';
}

export function computePaymentPlan(input: { totalAmount: number; platformFee: number; policy: PaymentPolicy }): PaymentPlan {
  const total = Math.max(0, Math.round(input.totalAmount));
  const fee = Math.max(0, Math.round(input.platformFee));
  if (input.policy !== 'half' || total === 0) return { depositAmount: total, balanceDue: 0 };
  const deposit = Math.min(total, Math.max(Math.ceil(total / 2), fee));
  return { depositAmount: deposit, balanceDue: total - deposit };
}

/** What eTurf owes the venue for a booking after the online payment: the cash the venue collects itself is taken off. */
export function payoutDue(booking: { ownerPayout?: number; balanceDue?: number }): number {
  return Math.max(0, (booking.ownerPayout ?? 0) - (booking.balanceDue ?? 0));
}

/** What eTurf collected online for a booking: the deposit, or the whole price for bookings made before deposits existed. */
export function collectedOnline(booking: { totalAmount?: number; depositAmount?: number }): number {
  return booking.depositAmount ?? booking.totalAmount ?? 0;
}
