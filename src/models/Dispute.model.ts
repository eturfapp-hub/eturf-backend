import { Schema, model, Document, Types } from 'mongoose';

export type DisputeStatus = 'open' | 'in_review' | 'resolved';
export type DisputeResolutionAction = 'refund_player' | 'release_payout_to_owner' | 'split_settlement';

export interface IDisputeMessage {
  messageId: string;
  senderId: Types.ObjectId;
  senderName: string;
  senderRole: string;
  message: string;
  sentAt: Date;
}

export interface IDispute extends Document {
  ticketRef: string;
  bookingId?: Types.ObjectId;
  bookingRef?: string;
  complainantRole: 'player' | 'owner';
  playerId?: Types.ObjectId;
  playerName?: string;
  ownerId?: Types.ObjectId;
  ownerName?: string;
  venueName?: string;
  issueCategory: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  subject: string;
  status: DisputeStatus;
  resolutionAction?: DisputeResolutionAction;
  resolutionNote?: string;
  resolvedAt?: Date;
  resolvedBy?: Types.ObjectId;
  messages: IDisputeMessage[];
  createdAt: Date;
  updatedAt: Date;
}

const disputeMessageSchema = new Schema<IDisputeMessage>(
  {
    messageId: { type: String, required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true },
    senderRole: { type: String, required: true },
    message: { type: String, required: true },
    sentAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const disputeSchema = new Schema<IDispute>(
  {
    ticketRef: { type: String, required: true, unique: true, index: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', index: true },
    bookingRef: { type: String },
    complainantRole: { type: String, enum: ['player', 'owner'], default: 'player' },
    playerId: { type: Schema.Types.ObjectId, ref: 'User' },
    playerName: { type: String },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User' },
    ownerName: { type: String },
    venueName: { type: String },
    issueCategory: { type: String, required: true },
    severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
    subject: { type: String, required: true },
    status: {
      type: String,
      enum: ['open', 'in_review', 'resolved'],
      default: 'open',
      index: true,
    },
    resolutionAction: {
      type: String,
      enum: ['refund_player', 'release_payout_to_owner', 'split_settlement'],
    },
    resolutionNote: { type: String },
    resolvedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    messages: [disputeMessageSchema],
  },
  { timestamps: true }
);

export const Dispute = model<IDispute>('Dispute', disputeSchema);
