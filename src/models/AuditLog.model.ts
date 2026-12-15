import { Schema, model, Document, Types } from 'mongoose';

export interface IActorSnapshot {
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: string;
}

export interface IAuditLog extends Document {
  actor: IActorSnapshot;
  action: string;
  targetResource: string;
  ipAddress: string;
  metadata?: Record<string, any>;
  timestamp: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actor: {
      _id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      name: { type: String, required: true },
      email: { type: String, required: true },
      role: { type: String, required: true },
    },
    action: { type: String, required: true, index: true },
    targetResource: { type: String, required: true },
    ipAddress: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

auditLogSchema.index({ 'actor._id': 1, timestamp: -1 });

export const AuditLog = model<IAuditLog>('AuditLog', auditLogSchema);
