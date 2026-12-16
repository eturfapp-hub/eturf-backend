/**
 * Friendships: one row per PAIR of people.
 *
 *   npm run migrate:friendships             -> DRY RUN: reports what would change
 *   npm run migrate:friendships -- --apply  -> backfills pairKey, drops the old unique index on `participants`
 *                                              and builds the per-pair unique index
 *
 * Why: the old unique index on `participants` was a multikey index, so each person could appear in only one
 * friendship row, ever. Run it against a COPY of the database first. Rows that would collide on the new key (the same
 * two people stored twice) are listed and block --apply: someone has to choose which one to keep.
 */
import mongoose from 'mongoose';
import { connectDB } from '../config/database';
import { friendshipPairKey } from '../models/Friendship.model';

export interface FriendshipReport {
  rows: number;
  needBackfill: number;
  malformed: number;
  duplicatePairs: { pairKey: string; ids: string[] }[];
  oldUniqueIndexPresent: boolean;
  applied: boolean;
}

export async function migrateFriendships(apply: boolean): Promise<FriendshipReport> {
  const col = mongoose.connection.collection('friendships');
  const report: FriendshipReport = { rows: 0, needBackfill: 0, malformed: 0, duplicatePairs: [], oldUniqueIndexPresent: false, applied: false };
  const keys = new Map<string, string[]>();
  const toSet: { _id: unknown; pairKey: string }[] = [];

  for await (const doc of col.find({})) {
    report.rows += 1;
    const p = doc.participants as unknown[] | undefined;
    if (!Array.isArray(p) || p.length !== 2) { report.malformed += 1; continue; }
    const key = friendshipPairKey(String(p[0]), String(p[1]));
    keys.set(key, [...(keys.get(key) ?? []), String(doc._id)]);
    if (doc.pairKey !== key) { report.needBackfill += 1; toSet.push({ _id: doc._id, pairKey: key }); }
  }
  for (const [pairKey, ids] of keys) if (ids.length > 1) report.duplicatePairs.push({ pairKey, ids });

  const indexes = await col.indexes().catch(() => []);
  report.oldUniqueIndexPresent = indexes.some((i) => i.name === 'participants_1' && i.unique);

  if (apply) {
    if (report.duplicatePairs.length || report.malformed) {
      throw new Error('Refusing to apply: duplicate or malformed friendship rows need a human decision first (see the report).');
    }
    for (const u of toSet) await col.updateOne({ _id: u._id as never }, { $set: { pairKey: u.pairKey } });
    if (report.oldUniqueIndexPresent) await col.dropIndex('participants_1');
    await col.createIndex({ pairKey: 1 }, { unique: true, partialFilterExpression: { pairKey: { $type: 'string' } }, name: 'pairKey_1' });
    report.applied = true;
  }
  return report;
}

if (require.main === module) {
  (async () => {
    await connectDB();
    const apply = process.argv.includes('--apply');
    const report = await migrateFriendships(apply);
    console.log(JSON.stringify(report, null, 2));
    if (!apply) console.log('\nDry run only. Re-run with -- --apply (on a copy of the database first) to change anything.');
    await mongoose.disconnect();
  })().catch(async (err) => {
    console.error(err instanceof Error ? err.message : err);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
}
