import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../utils/logger';

const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;
const SLOW_MS = 3000;

/**
 * Gives every request an id (returned in the X-Request-Id header and attached to every log line and 5xx error, so a
 * customer report can be traced) and writes one access-log line when the response finishes.
 *
 * Logged: method, route pattern (e.g. /api/v1/owner/slots/:id, never the raw URL), status, duration, user id and role.
 * Never logged: query string, body, headers, tokens or IP addresses.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  const started = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Math.round(Number(process.hrtime.bigint() - started) / 1e6);
    const status = res.statusCode;
    const isHealth = req.originalUrl.startsWith('/health');
    if (isHealth && status < 400) return; // uptime probes would drown everything else
    const route = req.route?.path !== undefined ? `${req.baseUrl}${req.route.path}` : '(unmatched)';
    const ctx = {
      requestId,
      method: req.method,
      route,
      status,
      durationMs,
      ...(req.user ? { userId: String(req.user._id), role: req.user.role } : {}),
    };
    if (status >= 500) logger.error('request failed', ctx);
    else if (durationMs >= SLOW_MS) logger.warn('slow request', ctx);
    else logger.info('request', ctx);
  });
  next();
}
