import { Schema, model, Document } from 'mongoose';

export type IncidentStatus = 'investigating' | 'identified' | 'monitoring' | 'resolved';

export interface IIncident extends Document {
  incidentId: string;
  component: string;
  title: string;
  status: IncidentStatus;
  occurredAt: Date;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const incidentSchema = new Schema<IIncident>(
  {
    incidentId: { type: String, required: true, unique: true, index: true },
    component: { type: String, required: true },
    title: { type: String, required: true },
    status: {
      type: String,
      enum: ['investigating', 'identified', 'monitoring', 'resolved'],
      default: 'investigating',
    },
    occurredAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

export const Incident = model<IIncident>('Incident', incidentSchema);
