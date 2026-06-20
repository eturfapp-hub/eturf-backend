import { Schema, model, Document, Types } from 'mongoose';

export interface IFriendship extends Document {
  participants: [Types.ObjectId, Types.ObjectId];
  requestedBy: Types.ObjectId;
  status: 'pending' | 'accepted' | 'blocked';
  blockedBy?: Types.ObjectId;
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
  },
  { timestamps: true }
);

friendshipSchema.index({ participants: 1 }, { unique: true });

export const Friendship = model<IFriendship>('Friendship', friendshipSchema);
