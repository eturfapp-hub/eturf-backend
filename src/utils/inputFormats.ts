/**
 * Format rules for identity and payout fields, shared by every controller that accepts them.
 *
 * The mobile app checks the same shapes before sending (eturf-app/src/utils/inputValidation.ts),
 * but a client check is only a courtesy: these schemas are what actually stops malformed values
 * reaching the database or a payout. Values are validated as sent, never silently "fixed": the
 * app already strips spaces and dashes, so a request that still contains them is not from the app.
 */
import { z } from 'zod';

/** Letters of any script, spaces and . ' - ; 2 to 80 characters. Rejects digits, markup and control characters. */
export const personNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[\p{L}][\p{L}\p{M} .'-]*$/u, 'Name can only contain letters, spaces and . \' -');

/** Bank account number: digits only, 6 to 20 long. */
export const bankAccountNumberSchema = z.string().regex(/^\d{6,20}$/, 'Account number must be 6 to 20 digits');

/** Bangladesh Bank routing number: exactly 9 digits. */
export const routingNumberSchema = z.string().regex(/^\d{9}$/, 'Routing number must be exactly 9 digits');

/** Mobile wallet number (bKash, Nagad, Upay) in the local form stored with the account: 01XXXXXXXXX. */
export const mfsPhoneSchema = z.string().regex(/^01[3-9]\d{8}$/, 'Wallet number must be a Bangladeshi mobile number like 017XXXXXXXX');

/** National ID: 10 digits (smart card), 13 (legacy) or 17 (legacy with birth year). */
export const nidNumberSchema = z.string().regex(/^(\d{10}|\d{13}|\d{17})$/, 'NID number must have 10, 13 or 17 digits');

/** Optional contact phone: local 01XXXXXXXXX or international +8801XXXXXXXXX. */
export const contactPhoneSchema = z.string().regex(/^(\+?880|0)1[3-9]\d{8}$/, 'Enter a valid Bangladeshi mobile number');
