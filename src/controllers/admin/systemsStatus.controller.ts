import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { Incident } from '../../models/Incident.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { getIO } from '../../socket/slot.socket';

type ComponentStatus = 'operational' | 'degraded' | 'not_configured' | 'unknown';

/**
 * Reports only what this process can actually measure. Payment gateways are reported as
 * `not_configured` because no gateway integration exists yet (ET-015); nothing here is
 * fabricated.
 */
export const getSystemsStatusAdmin = asyncHandler(async (_req: Request, res: Response) => {
  const uptimeSeconds = Math.floor(process.uptime());

  let dbStatus: ComponentStatus = 'degraded';
  let dbLatencyMs: number | undefined;
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    const t0 = Date.now();
    try {
      await mongoose.connection.db.admin().ping();
      dbLatencyMs = Date.now() - t0;
      dbStatus = 'operational';
    } catch {
      dbStatus = 'degraded';
    }
  }

  // Socket.IO does not run on serverless hosting, so its state may legitimately be unknown.
  const io = getIO();
  const realtime: { name: string; status: ComponentStatus; activeConnections?: number } = io
    ? { name: 'Socket.IO Realtime Server', status: 'operational', activeConnections: io.engine?.clientsCount ?? 0 }
    : { name: 'Socket.IO Realtime Server', status: 'unknown' };

  const components = [
    { name: 'REST API Server', status: 'operational' as ComponentStatus },
    { name: 'MongoDB Database Cluster', status: dbStatus, latencyMs: dbLatencyMs },
    realtime,
    { name: 'bKash Payment Gateway API', status: 'not_configured' as ComponentStatus },
    { name: 'Nagad Payment Gateway API', status: 'not_configured' as ComponentStatus },
  ];

  const recentIncidents = await Incident.find().sort({ occurredAt: -1 }).limit(5).lean();

  res.json(
    new ApiResponse(200, {
      overallStatus: dbStatus === 'operational' ? 'healthy' : 'degraded',
      uptimeSeconds,
      components,
      recentIncidents: recentIncidents.map((inc) => ({
        id: inc.incidentId,
        component: inc.component,
        title: inc.title,
        status: inc.status,
        occurredAt: inc.occurredAt,
      })),
    })
  );
});
