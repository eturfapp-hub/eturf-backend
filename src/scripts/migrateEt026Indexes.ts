/**
 * ET-026 — data check + index migration.
 *
 *   npm run migrate:et026            -> DRY RUN: reports problems and the indexes that would change
 *   npm run migrate:et026 -- --apply -> applies the safe fixes and (re)builds the indexes
 *
 * Run it against a COPY/staging database first. It never deletes documents. Problems that need a
 * human decision (duplicate referee referrals, two live bookings on one slot) stop the migration
 * in --apply mode: fix the data, then run it again.
 */
import mongoose from 'mongoose';
import { connectDB } from '../config/database';
import { User } from '../models/User.model';
import { Booking } from '../models/Booking.model';
import { Payout } from '../models/Payout.model';
import { Review } from '../models/Review.model';
import { Referral } from '../models/Referral.model';
import { Promotion } from '../models/Promotion.model';

export interface MigrationReport {
  nonSparseReferralIndex: boolean;
  usersWithNullReferralCode: number;
  duplicateReferees: { refereeUid: unknown; count: number }[];
  duplicateLiveSlotBookings: { slotId: unknown; count: number }[];
  promotionCodesToUppercase: number;
  promotionCodeCollisions: string[];
  invalidPromotionDiscounts: { code: string; type: string; discount: number }[];
  applied: boolean;
}

export async function runEt026Migration(apply: boolean): Promise<MigrationReport> {
  const report: MigrationReport = {
    nonSparseReferralIndex: false,
    usersWithNullReferralCode: 0,
    duplicateReferees: [],
    duplicateLiveSlotBookings: [],
    promotionCodesToUppercase: 0,
    promotionCodeCollisions: [],
    invalidPromotionDiscounts: [],
    applied: false,
  };

  const userIdx = await User.collection.indexes().catch(() => []);
  report.nonSparseReferralIndex = userIdx.some((i) => i.name === 'referralCode_1' && !i.sparse);
  report.usersWithNullReferralCode = await User.countDocuments({ referralCode: null, $expr: { $eq: [{ $type: '$referralCode' }, 'null'] } });

  report.duplicateReferees = (
    await Referral.aggregate([
      { $group: { _id: '$refereeUid', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ])
  ).map((g) => ({ refereeUid: g._id, count: g.count }));

  report.duplicateLiveSlotBookings = (
    await Booking.aggregate([
      { $match: { slotId: { $type: 'objectId' }, status: { $in: ['pending_payment', 'confirmed'] } } },
      { $group: { _id: '$slotId', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ])
  ).map((g) => ({ slotId: g._id, count: g.count }));

  const promos = await Promotion.find({}).select('code type discount').lean();
  const upper = new Map<string, number>();
  for (const p of promos) upper.set(p.code.trim().toUpperCase(), (upper.get(p.code.trim().toUpperCase()) ?? 0) + 1);
  report.promotionCodesToUppercase = promos.filter((p) => p.code !== p.code.trim().toUpperCase()).length;
  report.promotionCodeCollisions = [...upper.entries()].filter(([, n]) => n > 1).map(([c]) => c);
  report.invalidPromotionDiscounts = promos
    .filter((p) => !(p.discount > 0) || (p.type === 'percentage' && p.discount > 100))
    .map((p) => ({ code: p.code, type: p.type, discount: p.discount }));

  if (!apply) return report;

  const blockers =
    report.duplicateReferees.length + report.duplicateLiveSlotBookings.length + report.promotionCodeCollisions.length;
  if (blockers > 0) throw new Error('Data problems must be resolved by hand before --apply (see the dry-run report).');

  for (const p of promos) {
    const fixed = p.code.trim().toUpperCase();
    if (fixed !== p.code) await Promotion.collection.updateOne({ _id: p._id }, { $set: { code: fixed } });
  }
  if (report.nonSparseReferralIndex) await User.collection.dropIndex('referralCode_1');
  // createIndexes only adds missing indexes; it never drops indexes you created by hand.
  for (const m of [User, Booking, Payout, Review, Referral, Promotion]) await m.createIndexes();
  report.applied = true;
  return report;
}

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();
  const report = await runEt026Migration(apply);
  console.log(JSON.stringify(report, null, 2));
  if (!apply) console.log('\nDry run only. Re-run with --apply to change data and indexes.');
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error('ET-026 migration failed:', err.message);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
}
