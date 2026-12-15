/**
 * Error-monitoring hook (ET-028). The API reports every unexpected failure through captureException(), which today
 * only logs it. To send errors to a monitoring service, install its SDK and register a reporter once at startup:
 *
 *   import * as Sentry from '@sentry/node';
 *   Sentry.init({ dsn: process.env.SENTRY_DSN });
 *   setErrorReporter((err, ctx) => Sentry.captureException(err, { extra: ctx }));
 *
 * Which service to use is a business decision (cost, data residency) and is not made here. Context passed to a
 * reporter has already been through the logger's redaction rules.
 */
import { logger, sanitize } from './logger';

export type ErrorReporter = (err: unknown, context: Record<string, unknown>) => void;
let reporter: ErrorReporter | null = null;

export function setErrorReporter(next: ErrorReporter | null): void {
  reporter = next;
}

export function captureException(err: unknown, context: Record<string, unknown> = {}): void {
  if (!reporter) return;
  try {
    reporter(err, sanitize(context) as Record<string, unknown>);
  } catch (reporterError) {
    // A failing monitoring service must never take the API down or hide the original error.
    logger.warn('error reporter failed', reporterError instanceof Error ? reporterError : { reporterError: String(reporterError) });
  }
}

let handlersInstalled = false;
/** Logs and reports crashes that would otherwise only reach stderr. Safe to call more than once. */
export function installProcessHandlers(exit: (code: number) => void = (code) => process.exit(code)): void {
  if (handlersInstalled) return;
  handlersInstalled = true;
  process.on('unhandledRejection', (reason) => {
    logger.error('unhandled promise rejection', reason instanceof Error ? reason : { reason: String(reason) });
    captureException(reason, { kind: 'unhandledRejection' });
  });
  process.on('uncaughtException', (err) => {
    logger.error('uncaught exception: shutting down', err);
    captureException(err, { kind: 'uncaughtException' });
    // The process is in an unknown state: let the host restart it.
    exit(1);
  });
}
