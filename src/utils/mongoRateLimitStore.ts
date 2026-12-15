import mongoose from 'mongoose';
import type { Store, Options, IncrementResponse } from 'express-rate-limit';
import { logger } from './logger';

/**
 * Rate-limit counters shared by every API instance (ET-030). The default in-memory store is per
 * process, so on several instances / serverless invocations a client gets N times the limit.
 *
 * One document per (limiter, key): { _id: "<limiter>:<key>", count, resetAt }. The increment is a
 * single atomic upsert that also starts a fresh window once `resetAt` has passed, and a TTL index
 * removes stale documents.
 *
 * Fails OPEN: if MongoDB is unreachable the request is allowed (and the error logged) rather than
 * locking every user out of login. The brute-force defences that matter most (OTP attempt caps,
 * admin lock-out) live in the database records themselves, not in this limiter.
 */
export class MongoRateLimitStore implements Store {
  localKeys = false;
  private windowMs = 60_000;
  private lastErrorLog = 0;
  private indexReady?: Promise<unknown>;

  constructor(readonly prefix: string, private readonly collectionName = 'ratelimits') {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private coll() {
    return mongoose.connection.collection(this.collectionName);
  }

  private ensureIndex(): Promise<unknown> {
    // TTL: documents disappear a minute after their window ended; correctness never depends on it.
    this.indexReady ??= this.coll()
      .createIndex({ resetAt: 1 }, { expireAfterSeconds: 60, name: 'resetAt_ttl' })
      .catch(() => undefined);
    return this.indexReady;
  }

  private id(key: string): string {
    return `${this.prefix}:${key}`;
  }

  private failOpen(err: unknown): IncrementResponse {
    const now = Date.now();
    if (now - this.lastErrorLog > 60_000) {
      this.lastErrorLog = now;
      logger.error('rate-limit store unavailable, allowing request', { store: this.prefix, err });
    }
    return { totalHits: 1, resetTime: new Date(now + this.windowMs) };
  }

  async increment(key: string): Promise<IncrementResponse> {
    try {
      void this.ensureIndex();
      const now = new Date();
      const nextReset = new Date(now.getTime() + this.windowMs);
      const windowOpen = { $and: [{ $ne: [{ $ifNull: ['$resetAt', null] }, null] }, { $gt: ['$resetAt', now] }] };
      const res: any = await this.coll().findOneAndUpdate(
        { _id: this.id(key) as any },
        [
          {
            $set: {
              count: { $cond: [windowOpen, { $add: [{ $ifNull: ['$count', 0] }, 1] }, 1] },
              resetAt: { $cond: [windowOpen, '$resetAt', nextReset] },
            },
          },
        ],
        { upsert: true, returnDocument: 'after' }
      );
      const doc = res && typeof res === 'object' && 'value' in res ? res.value : res;
      if (!doc) return this.failOpen(new Error('no document returned'));
      return { totalHits: doc.count as number, resetTime: doc.resetAt as Date };
    } catch (err) {
      return this.failOpen(err);
    }
  }

  async decrement(key: string): Promise<void> {
    try {
      await this.coll().updateOne({ _id: this.id(key) as any, count: { $gt: 0 } }, { $inc: { count: -1 } });
    } catch {
      /* best effort */
    }
  }

  async resetKey(key: string): Promise<void> {
    try {
      await this.coll().deleteOne({ _id: this.id(key) as any });
    } catch {
      /* best effort */
    }
  }
}
