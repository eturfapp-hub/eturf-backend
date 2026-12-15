/**
 * ET-027 — money is a whole number of taka.
 *
 *   npm run migrate:et027             -> DRY RUN: reports every amount that is fractional, negative or absurdly large
 *   npm run migrate:et027 -- --apply  -> rounds fractional amounts to whole taka (half-up). Documents are never removed.
 *
 * Run it against a COPY/staging database first. Negative or out-of-range amounts are NEVER changed: they
 * need a human decision, and --apply refuses to run while any exist. After rounding, bookings whose
 * platformFee + ownerPayout no longer equals totalAmount are counted for review (this is old drift that
 * rounding made visible, not something the script invents).
 */
import mongoose from 'mongoose';
import { connectDB } from '../config/database';
import { MAX_TAKA } from '../utils/money';

/** collection name -> money fields */
export const MONEY_FIELDS: Record<string, string[]> = {
  bookings: ['totalAmount', 'platformFee', 'taxesFees', 'ownerPayout', 'discountAmount'],
  disbursements: ['totalDisbursedAmount'],
  payouts: ['grossBookingValue', 'platformCommission', 'netPayoutAmount'],
  pitches: ['defaultDayRate', 'defaultNightRate'],
  pricingchangerequests: ['currentDayRate', 'currentNightRate', 'requestedDayRate', 'requestedNightRate'],
  refunds: ['amount'],
  slots: ['price'],
  venues: ['dayRate', 'nightRate', 'totalRevenue'],
};

export interface Et027Report {
  fractional: { collection: string; field: string; count: number }[];
  negativeOrHuge: { collection: string; field: string; count: number }[];
  bookingsWhosePartsDoNotAddUp: number;
  fixed: number;
  applied: boolean;
}

const isNum = (f: string) => ({ $isNumber: `$${f}` });
const fractional = (f: string) => ({ $expr: { $and: [isNum(f), { $ne: [{ $trunc: [`$${f}`, 0] }, `$${f}`] }] } });
const outOfRange = (f: string) => ({
  $expr: { $and: [isNum(f), { $or: [{ $lt: [`$${f}`, 0] }, { $gt: [`$${f}`, MAX_TAKA * 1000] }] }] },
});

export async function runEt027Migration(apply: boolean): Promise<Et027Report> {
  const db = mongoose.connection.db!;
  const report: Et027Report = { fractional: [], negativeOrHuge: [], bookingsWhosePartsDoNotAddUp: 0, fixed: 0, applied: false };

  for (const [name, fields] of Object.entries(MONEY_FIELDS)) {
    const col = db.collection(name);
    for (const f of fields) {
      const frac = await col.countDocuments(fractional(f));
      if (frac) report.fractional.push({ collection: name, field: f, count: frac });
      const bad = await col.countDocuments(outOfRange(f));
      if (bad) report.negativeOrHuge.push({ collection: name, field: f, count: bad });
    }
  }

  if (apply) {
    if (report.negativeOrHuge.length > 0) {
      throw new Error('Negative or out-of-range amounts must be resolved by hand before --apply (see the dry-run report).');
    }
    for (const [name, fields] of Object.entries(MONEY_FIELDS)) {
      const col = db.collection(name);
      for (const f of fields) {
        // Half-up: floor(x + 0.5). (Mongo's $round is banker's rounding and would disagree with Math.round.)
        const res = await col.updateMany(fractional(f), [{ $set: { [f]: { $floor: { $add: [`$${f}`, 0.5] } } } }]);
        report.fixed += res.modifiedCount;
      }
    }
    report.applied = true;
  }

  report.bookingsWhosePartsDoNotAddUp = await db.collection('bookings').countDocuments({
    $expr: { $ne: [{ $add: [{ $ifNull: ['$platformFee', 0] }, { $ifNull: ['$ownerPayout', 0] }] }, { $ifNull: ['$totalAmount', 0] }] },
    category: { $ne: 'maintenance' },
  });
  return report;
}

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();
  const report = await runEt027Migration(apply);
  console.log(JSON.stringify(report, null, 2));
  if (!apply) console.log('\nDry run only. Re-run with --apply to round fractional amounts.');
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error('ET-027 migration failed:', err.message);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
}
