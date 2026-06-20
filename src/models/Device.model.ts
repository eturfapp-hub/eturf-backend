import { Schema, model, Document, Types } from 'mongoose';

export interface IDevice extends Document {
  userId: Types.ObjectId;
  deviceName: string;
  deviceType: 'ios' | 'android' | 'web';
  location?: string;
  fcmToken: string;
  isCurrent: boolean;
  lastSeen: Date;
}

const deviceSchema = new Schema<IDevice>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceName: { type: String, required: true },
    deviceType: { type: String, enum: ['ios', 'android', 'web'], required: true },
    location: String,
    fcmToken: { type: String, required: true, unique: true },
    isCurrent: { type: Boolean, default: false },
    lastSeen: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const Device = model<IDevice>('Device', deviceSchema);
