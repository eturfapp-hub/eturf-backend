import { Request, Response, NextFunction, RequestHandler } from 'express';
import { AuditLog } from '../models/AuditLog.model';
import { User } from '../models/User.model';
import { logger } from '../utils/logger';

/**
 * Accountability trail (ET-046). Mount it in front of a group of routes and every state-changing request
 * (POST/PUT/PATCH/DELETE) by a signed-in user is written to the AuditLog: who (a snapshot of the actor), what
 * (method + path with ids normalised), on which record, from which IP, and how it ended.
 *
 * - The entry is written BEFORE the response is sent (res.end is deferred until it is stored), so it cannot be
 *   lost when a serverless instance freezes right after responding.
 * - It fails open: if the audit write itself fails, the error is logged and the request still completes.
 * - Reads (GET) are not logged. Unauthenticated requests are not attributable and are skipped.
 * - Secrets are redacted, account numbers masked, long values truncated.
 */
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const OBJECT_ID = /[a-f0-9]{24}/gi;
const SECRET_KEY = /pass(word)?|secret|token|otp|pin|cvv|cvc|card|authorization|signature/i;
const ACCOUNT_KEY = /account(number)?|iban|mfsphone|phone|routing/i;

export function redactForAudit(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  if (typeof value !== 'object') return value;
  if (depth >= 4) return '[nested]';
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redactForAudit(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
    if (SECRET_KEY.test(k)) out[k] = '[redacted]';
    else if (ACCOUNT_KEY.test(k) && typeof v === 'string') out[k] = v.length > 4 ? `****${v.slice(-4)}` : '****';
    else out[k] = redactForAudit(v, depth + 1);
  }
  return out;
}

async function writeEntry(req: Request, res: Response, onlyRoles?: string[]): Promise<void> {
  if (!req.user) return;
  if (onlyRoles && !onlyRoles.includes(req.user.role)) return; // e.g. players poking admin routes must not be able to flood the log
  const actor = await User.findById(req.user._id).select('name email role').lean();
  if (!actor) return;

  const path = req.originalUrl.split('?')[0].replace(/\/+$/, '');
  const segments = path.split('/');
  const idIndex = segments.findIndex((s) => /^[a-f0-9]{24}$/i.test(s));
  const status = res.statusCode;

  await AuditLog.create({
    actor: { _id: actor._id, name: actor.name || '(no name)', email: actor.email || '(no email)', role: actor.role },
    action: `${req.method} ${path.replace(OBJECT_ID, ':id')}`,
    targetResource: idIndex > 0 ? `${segments[idIndex - 1]}:${segments[idIndex]}` : path,
    ipAddress: req.ip || 'unknown',
    metadata: {
      statusCode: status,
      outcome: status < 400 ? 'success' : status < 500 ? 'rejected' : 'error',
      ids: path.match(OBJECT_ID) ?? [],
      sessionId: req.user.sessionId,
      body: redactForAudit(req.body),
    },
  });
}

export function auditMutations(opts: { onlyRoles?: string[] } = {}): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!MUTATING.has(req.method)) { next(); return; }

    const originalEnd = res.end;
    let done = false;
    res.end = function patchedEnd(this: Response, ...args: unknown[]) {
      if (done) return (originalEnd as any).apply(this, args);
      done = true;
      writeEntry(req, this, opts.onlyRoles)
        .catch((err) => logger.error('audit log entry could not be written', { err }))
        .finally(() => (originalEnd as any).apply(this, args));
      return this;
    } as typeof res.end;
    next();
  };
}

/**
 * Writes one explicit audit entry for an action the route-level middleware cannot describe well (for example
 * "owner changed a price, from X to Y"). Fails open like the middleware: a failed write is logged, never thrown.
 */
export async function recordAuditEvent(
  req: Request,
  action: string,
  targetResource: string,
  metadata: Record<string, unknown>
): Promise<void> {
  try {
    if (!req.user) return;
    const actor = await User.findById(req.user._id).select('name email role').lean();
    if (!actor) return;
    await AuditLog.create({
      actor: { _id: actor._id, name: actor.name || '(no name)', email: actor.email || '(no email)', role: actor.role },
      action,
      targetResource,
      ipAddress: req.ip || 'unknown',
      metadata: { sessionId: req.user.sessionId, ...(redactForAudit(metadata) as Record<string, unknown>) },
    });
  } catch (err) {
    logger.error('audit log entry could not be written', { err });
  }
}
