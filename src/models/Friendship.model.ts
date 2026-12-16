import { Schema, model, Document, Types } from 'mongoose';

export interface IFriendship extends Document {
  participants: [Types.ObjectId, Types.ObjectId];
  requestedBy: Types.ObjectId;
  status: 'pending' | 'accepted' | 'blocked';
  blockedBy?: Types.ObjectId;
  /** "<smaller id>:<larger id>": one row per pair of people, whoever asked first (see the index below). */
  pairKey?: string;
  createdAt: Date;
}

const friendshipSchema = new Schema<IFriendship>(
  {
    participants: {
      type: [Schema.Types.ObjectId],
      ref: 'User',
      required: true,
      validate: (v: Types.ObjectId[]) => v.length === 2,
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: { type: String, enum: ['pending', 'accepted', 'blocked'], default: 'pending' },
    blockedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    pairKey: { type: String },
  },
  { timestamps: true }
);

export const friendshipPairKey = (a: Types.ObjectId | string, b: Types.ObjectId | string): string =>
  [String(a), String(b)].sort().join(':');

friendshipSchema.pre('validate', function () {
  if (this.participants?.length === 2) this.pairKey = friendshipPairKey(this.participants[0], this.participants[1]);
});

// One friendship row per PAIR. (The old unique index on `participants` was a multikey index, which made every
// person appear in at most one friendship row ever: a second friend request for anyone failed with a duplicate-key
// error.) The partial filter keeps rows that predate pairKey from colliding until migrate:friendships backfills them.
friendshipSchema.index({ pairKey: 1 }, { unique: true, partialFilterExpression: { pairKey: { $type: 'string' } } });
// Named differently from the old unique index (participants_1) so both can exist until the migration drops the old one.
friendshipSchema.index({ participants: 1 }, { name: 'participants_lookup' });

export const Friendship = model<IFriendship>('Friendship', friendshipSchema);
