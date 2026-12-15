import { Request, Response } from 'express';
import { AuditLog } from '../../models/AuditLog.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { searchRegex } from '../../utils/queryParams';

export const listAuditLogsAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { action, actorId, dateFrom, dateTo, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (action) filter.action = searchRegex(action);
  if (actorId) filter['actor._id'] = actorId;

  if (dateFrom || dateTo) {
    filter.timestamp = {};
    if (dateFrom) filter.timestamp.$gte = new Date(dateFrom);
    if (dateTo) filter.timestamp.$lte = new Date(dateTo);
  }

  const pageNum = parseInt(page, 10) || 1;
  const limitNum = parseInt(limit, 10) || 20;
  const skip = (pageNum - 1) * limitNum;

  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort({ timestamp: -1 }).skip(skip).limit(limitNum).lean(),
    AuditLog.countDocuments(filter),
  ]);

  res.json(
    new ApiResponse(200, {
      logs,
      total,
      page: pageNum,
      limit: limitNum,
    })
  );
});
