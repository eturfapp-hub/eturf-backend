import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { Incident } from '../../models/Incident.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

export const getSystemsStatusAdmin = asyncHandler(async (_req: Request, res: Response) => {
  const uptimeSeconds = Math.floor(process.uptime());
  const isDbConnected = mongoose.connection.readyState === 1;

  const components = [
    { name: 'REST API Server', status: 'operational', latencyMs: 24 },
    { name: 'MongoDB Database Cluster', status: isDbConnected ? 'operational' : 'degraded', latencyMs: 8 },
    { name: 'Socket.IO Realtime Server', status: 'operational', activeConnections: 142 },
    { name: 'bKash Payment Gateway API', status: 'operational', latencyMs: 180 },
    { name: 'Nagad Payment Gateway API', status: 'operational', latencyMs: 210 },
  ];

  const recentIncidents = await Incident.find().sort({ occurredAt: -1 }).limit(5).lean();

  const overallStatus = isDbConnected ? 'healthy' : 'degraded';

  res.json(
    new ApiResponse(200, {
      overallStatus,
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
