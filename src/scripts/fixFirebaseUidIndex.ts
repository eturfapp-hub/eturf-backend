import mongoose from 'mongoose';
import { connectDB } from '../config/database';
import { User } from '../models/User.model';

async function fixIndex() {
  await connectDB();

  const collection = User.collection;
  const indexes = await collection.indexes();
  const staleIndex = indexes.find((idx) => idx.name === 'firebaseUid_1' && !idx.sparse);

  if (staleIndex) {
    console.log('🔧 Dropping stale non-sparse firebaseUid_1 index...');
    await collection.dropIndex('firebaseUid_1');
  } else {
    console.log('ℹ️  No stale firebaseUid_1 index found.');
  }

  console.log('🔧 Syncing indexes from schema (recreates as sparse+unique)...');
  await User.syncIndexes();

  console.log('✅ Done. Current indexes:');
  console.log(await collection.indexes());

  await mongoose.disconnect();
}

fixIndex().catch((err) => {
  console.error('❌ Failed to fix index:', err);
  process.exit(1);
});
