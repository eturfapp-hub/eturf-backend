/**
 * Structured logger (ET-028). One JSON object per line in production so a log platform can index it; a readable line
 * in development. Dependency-free on purpose.
 *
 * Privacy rules enforced here, not left to every call site:
 *  - values under sensitive keys (codes, tokens, passwords, secrets, account numbers...) are replaced by "[redacted]";
 *  - emails and phone numbers are masked ("a***@example.com", "+88017*****89");
 *  - Error objects are reduced to name, message, code and stack (never the request, headers or document they came from).
 * Free-text messages must not contain personal data: put identifiers in the context object instead.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SENSITIVE_KEY = /^(otp|code|token|accesstoken|refreshtoken|challengetoken|idtoken|password|pass|passwd|secret|authorization|cookie|set-cookie|pushtoken|fcmtoken|apikey|api_key|totp|totpsecret|accountnumber|routingnumber|mfsphone|nid|nidnumber|cardnumber|cvv)$/i;
const EMAIL_KEY = /^(email|useremail|playeremail|owneremail)$/i;
const PHONE_KEY = /^(phone|phonenumber|mobile|contactphone)$/i;
const MAX_DEPTH = 5;
const MAX_STRING = 2000;

export function maskEmail(value: string): string {
  const at = value.indexOf('@');
  if (at < 1) return '[masked]';
  return `${value[0]}***${value.slice(at)}`;
}

export function maskPhone(value: string): string {
  const digits = value.replace(/\s+/g, '');
  if (digits.length < 7) return '[masked]';
  return `${digits.slice(0, 5)}${'*'.repeat(Math.max(1, digits.length - 7))}${digits.slice(-2)}`;
}

function serializeError(err: Error & { code?: unknown }): Record<string, unknown> {
  return {
    name: err.name,
    message: truncate(String(err.message)),
    ...(err.code !== undefined ? { code: typeof err.code === 'string' || typeof err.code === 'number' ? err.code : String(err.code) } : {}),
    ...(err.stack ? { stack: truncate(err.stack) } : {}),
  };
}

function truncate(s: string): string {
  return s.length > MAX_STRING ? s.slice(0, MAX_STRING) + '…[truncated]' : s;
}

/** Returns a copy that is safe to print. Exported for tests. */
export function sanitize(value: unknown, key = '', depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (SENSITIVE_KEY.test(key)) return '[redacted]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (EMAIL_KEY.test(key)) return maskEmail(value);
    if (PHONE_KEY.test(key)) return maskPhone(value);
    return truncate(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return serializeError(value);
  if (depth >= MAX_DEPTH) return '[max depth]';
  if (typeof value === 'object') {
    if (seen.has(value as object)) return '[circular]';
    seen.add(value as object);
    if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitize(v, key, depth + 1, seen));
    const anyVal = value as { toHexString?: () => string; _bsontype?: string };
    if (typeof anyVal.toHexString === 'function') return anyVal.toHexString(); // ObjectId
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = sanitize(v, k, depth + 1, seen);
    }
    return out;
  }
  return String(value);
}

function threshold(): number {
  const wanted = (process.env.LOG_LEVEL ?? '').toLowerCase() as LogLevel;
  if (wanted in ORDER) return ORDER[wanted];
  if (process.env.NODE_ENV === 'test') return ORDER.error + 1; // silent unless a test opts in with LOG_LEVEL
  return process.env.NODE_ENV === 'development' ? ORDER.debug : ORDER.info;
}

type Sink = (line: string, level: LogLevel) => void;
let sink: Sink = (line, level) => {
  (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(line + '\n');
};
/** Test hook: capture log lines instead of printing them. Returns a function that restores the default. */
export function setLogSink(next: Sink): () => void {
  const previous = sink;
  sink = next;
  return () => { sink = previous; };
}

function emit(level: LogLevel, message: string, context?: Record<string, unknown> | Error): void {
  if (ORDER[level] < threshold()) return;
  const ctx = context instanceof Error ? { err: context } : context;
  const safe = (ctx ? sanitize(ctx) : {}) as Record<string, unknown>;
  const base = { time: new Date().toISOString(), level, msg: truncate(message) };
  if (process.env.NODE_ENV === 'production' || process.env.LOG_FORMAT === 'json') {
    sink(JSON.stringify({ ...base, ...safe }), level);
    return;
  }
  const rest = Object.keys(safe).length ? ' ' + JSON.stringify(safe) : '';
  sink(`${base.time} ${level.toUpperCase().padEnd(5)} ${base.msg}${rest}`, level);
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown> | Error) => emit('debug', message, context),
  info: (message: string, context?: Record<string, unknown> | Error) => emit('info', message, context),
  warn: (message: string, context?: Record<string, unknown> | Error) => emit('warn', message, context),
  error: (message: string, context?: Record<string, unknown> | Error) => emit('error', message, context),
};
