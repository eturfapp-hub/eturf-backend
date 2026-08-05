/**
 * Migration Script: User Architecture Refactor
 *
 * Run once against production / staging database.
 *
 * Steps:
 *   1. isBlocked → status
 *   2. employerId + permissions → StaffAssignment
 *   3. fcmToken → Device.pushToken
 *   4. profilePhoto → avatar: { publicId, url }
 *   5. Remove stale fields from User documents
 *
 * Usage:
 *   ts-node src/scripts/migrate-user-refactor.ts
 *   (or compile and run with node dist/scripts/migrate-user-refactor.js)
 *
 * IMPORTANT: Back up your database before running this script.
 */

import mongoose from 'mongoose';
import { config } from 'dotenv';
import { resolve } from 'path';
import { connectDB } from '../config/database';

config({ path: resolve(__dirname, '../../.env') });

const MONGO_URI = process.env.MONGODB_URI!;
if (!MONGO_URI) {
  console.error('❌  MONGODB_URI not set in environment');
  process.exit(1);
}

// ─── Inline schema references to avoid import cycles during migration ─────────

async function runMigration() {
  await connectDB();
  console.log('✅  Connected to MongoDB');

  const db = mongoose.connection.db!;

  // ── Step 1: isBlocked → status ──────────────────────────────────────────────
  console.log('\n[Step 1] Migrating isBlocked → status...');

  const blockedResult = await db.collection('users').updateMany(
    { isBlocked: true },
    { $set: { status: 'blocked' }, $unset: { isBlocked: '' } }
  );
  console.log(`  • ${blockedResult.modifiedCount} users set to status: 'blocked'`);

  const activeResult = await db.collection('users').updateMany(
    { isBlocked: false, status: { $exists: false } },
    { $set: { status: 'active' }, $unset: { isBlocked: '' } }
  );
  console.log(`  • ${activeResult.modifiedCount} users set to status: 'active'`);

  // Remove isBlocked from any remaining documents that somehow still have it
  await db.collection('users').updateMany(
    { isBlocked: { $exists: true } },
    { $unset: { isBlocked: '' } }
  );

  // ── Step 2: employerId + permissions → StaffAssignment ──────────────────────
  console.log('\n[Step 2] Migrating staff users: employerId + permissions → StaffAssignment...');

  const staffUsers = await db
    .collection('users')
    .find({ role: 'staff', employerId: { $exists: true, $ne: null } })
    .toArray();

  console.log(`  • Found ${staffUsers.length} staff users with employerId`);

  let assignmentsCreated = 0;
  let assignmentsSkipped = 0;

  for (const staffUser of staffUsers) {
    // Find venues owned by this staff user's employer
    const venues = await db
      .collection('venues')
      .find({ ownerId: staffUser.employerId })
      .toArray();

    if (venues.length === 0) {
      console.warn(`  ⚠️  Staff user ${staffUser._id} has employerId ${staffUser.employerId} but no venues found. Skipping.`);
      assignmentsSkipped++;
      continue;
    }

    // Create a StaffAssignment for each venue owned by this employer
    // (In the old architecture, staff worked across all venues of an owner)
    for (const venue of venues) {
      const existing = await db.collection('staffassignments').findOne({
        staffId: staffUser._id,
        venueId: venue._id,
      });

      if (existing) {
        assignmentsSkipped++;
        continue;
      }

      await db.collection('staffassignments').insertOne({
        staffId: staffUser._id,
        venueId: venue._id,
        invitedBy: staffUser.employerId,
        permissions: staffUser.permissions ?? [],
        status: 'active',
        joinedAt: staffUser.createdAt ?? new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      assignmentsCreated++;
    }
  }

  console.log(`  • ${assignmentsCreated} StaffAssignment records created`);
  console.log(`  • ${assignmentsSkipped} skipped (already exist or no venues)`);

  // ── Step 3: fcmToken → Device.pushToken ─────────────────────────────────────
  console.log('\n[Step 3] Migrating fcmToken → Device.pushToken...');

  const usersWithFcm = await db
    .collection('users')
    .find({ fcmToken: { $exists: true, $nin: [null, ''] } })
    .toArray();

  console.log(`  • Found ${usersWithFcm.length} users with fcmToken`);

  let devicesCreated = 0;
  let devicesSkipped = 0;

  for (const user of usersWithFcm) {
    const existing = await db.collection('devices').findOne({ pushToken: user.fcmToken });
    if (existing) {
      devicesSkipped++;
      continue;
    }

    await db.collection('devices').updateOne(
      { userId: user._id, deviceId: `migrated_${user._id.toString()}` },
      {
        $set: {
          userId: user._id,
          deviceId: `migrated_${user._id.toString()}`,
          platform: 'android', // Default assumption for existing tokens
          pushToken: user.fcmToken,
          lastSeen: user.lastSeen ?? new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );
    devicesCreated++;
  }

  console.log(`  • ${devicesCreated} Device records created from fcmTokens`);
  console.log(`  • ${devicesSkipped} skipped (pushToken already in Device)`);

  // ── Step 4: profilePhoto → avatar ───────────────────────────────────────────
  console.log('\n[Step 4] Migrating profilePhoto → avatar: { publicId, url }...');

  const usersWithPhoto = await db
    .collection('users')
    .find({ profilePhoto: { $exists: true, $nin: [null, ''] } })
    .toArray();

  console.log(`  • Found ${usersWithPhoto.length} users with profilePhoto`);

  for (const user of usersWithPhoto) {
    await db.collection('users').updateOne(
      { _id: user._id },
      {
        $set: {
          avatar: { publicId: '', url: user.profilePhoto },
        },
        $unset: { profilePhoto: '' },
      }
    );
  }

  console.log(`  • ${usersWithPhoto.length} profilePhoto fields migrated to avatar`);

  // ── Step 5: Remove stale fields from User documents ──────────────────────────
  console.log('\n[Step 5] Removing stale fields from User documents...');

  const cleanupResult = await db.collection('users').updateMany(
    {},
    {
      $unset: {
        employerId: '',
        permissions: '',
        fcmToken: '',
        hasOwnerAccount: '',
        currentMatchId: '',
        profilePhoto: '', // In case step 4 missed any
      },
    }
  );

  console.log(`  • Stale fields removed from ${cleanupResult.modifiedCount} user documents`);

  // ── Done ─────────────────────────────────────────────────────────────────────
  console.log('\n✅  Migration completed successfully!\n');
  console.log('Next steps:');
  console.log('  1. Verify StaffAssignment collection has correct records');
  console.log('  2. Verify Device collection has migrated push tokens');
  console.log('  3. Deploy updated application code');
  console.log('  4. Monitor for any auth issues\n');

  await mongoose.disconnect();
  process.exit(0);
}

runMigration().catch((err) => {
  console.error('❌  Migration failed:', err);
  process.exit(1);
});
