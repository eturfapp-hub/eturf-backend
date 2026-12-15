import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env';
import { logger } from '../utils/logger';

/** What the server answered to `hello`: the fields that tell a replica set / sharded cluster from a standalone. */
export interface HelloReply { setName?: string; msg?: string; }

export const REPLICA_SET_REQUIRED_MESSAGE =
  'MongoDB must run as a replica set (MongoDB Atlas does by default). Bookings, payments, cancellations and payouts use multi-document ' +
  'transactions, which a standalone server rejects. Use an Atlas cluster, or start a local server with --replSet and run rs.initiate().';

/** True when the server supports multi-document transactions (replica set member or sharded cluster router). */
export function supportsTransactions(hello: HelloReply): boolean {
  return Boolean(hello.setName) || hello.msg === 'isdbgrid';
}

/**
 * Fails fast when the database cannot run transactions. In production this is fatal (a half-working booking system is
 * worse than a server that refuses to start); elsewhere it is a loud warning so other work is still possible.
 */
export async function assertTransactionsSupported(
  hello: () => Promise<HelloReply>,
  nodeEnv: string = env.NODE_ENV,
): Promise<void> {
  const reply = await hello();
  if (supportsTransactions(reply)) return;
  if (nodeEnv === 'production') throw new Error(REPLICA_SET_REQUIRED_MESSAGE);
  logger.warn(`${REPLICA_SET_REQUIRED_MESSAGE} Booking, payment and cancellation will fail on this database.`);
}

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
    await assertTransactionsSupported(async () => (await mongoose.connection.db!.admin().command({ hello: 1 })) as HelloReply);
    logger.info('MongoDB connected');
  } catch (err) {
    logger.error('MongoDB connection failed', err instanceof Error ? err : { err: String(err) });
    if (process.env.VERCEL === '1') {
      throw err;
    } else {
      process.exit(1);
    }
  }

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected; the driver will retry');
  });
}