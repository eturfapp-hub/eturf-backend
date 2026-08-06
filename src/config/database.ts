import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env';

async function connectWithDnsFallback(): Promise<void> {
  try {
    await mongoose.connect(env.MONGODB_URI, {
      // Replica set is required for multi-document transactions.
      // MongoDB Atlas M10+ provides this by default.
    });
    return;
  } catch (err) {
    const isSrvLookupError =
      err instanceof Error &&
      'code' in err &&
      'syscall' in err &&
      (err as NodeJS.ErrnoException).code === 'ECONNREFUSED' &&
      (err as NodeJS.ErrnoException).syscall === 'querySrv';

    if (!isSrvLookupError) {
      throw err;
    }

    dns.setServers(['8.8.8.8', '1.1.1.1']);
    await mongoose.connect(env.MONGODB_URI, {
      // Retry after switching to resolvers that can answer Atlas SRV lookups.
    });
  }
}

export async function connectDB(): Promise<void> {
  if (mongoose.connection.readyState >= 1) {
    return;
  }
  try {
    await connectWithDnsFallback();
    console.log('✅ MongoDB connected');
  } catch (err) {
    console.error('❌ MongoDB connection failed:', err);
    if (process.env.VERCEL === '1') {
      throw err;
    } else {
      process.exit(1);
    }
  }

  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️  MongoDB disconnected — retrying...');
  });
}