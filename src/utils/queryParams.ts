/**
 * Request-input hardening shared by every controller (ET-038).
 *
 * - escapeRegex / searchRegex: user text must never become a regular expression (ReDoS, regex injection).
 * - sanitizeInput middleware: rejects Mongo operator injection (`?status[$ne]=x`, `{"$gt": ""}`),
 *   turns repeated query params into one value, caps value length, and clamps `page` / `limit`.
 */
import { Request, Response, NextFunction } from 'express';
import { ApiError } from './ApiError';

export const MAX_PAGE_LIMIT = 100;
const MAX_QUERY_VALUE_LENGTH = 200;
const MAX_PAGE = 100000;

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-insensitive "contains" matcher for user-typed search text. */
export function searchRegex(text: unknown): RegExp {
  // A NUL byte makes MongoDB refuse the regular expression (it would surface as a 500), so it is dropped here too.
  return new RegExp(escapeRegex(String(text ?? '').replace(/\0/g, '').slice(0, MAX_QUERY_VALUE_LENGTH)), 'i');
}

/** True if any string at any depth contains a NUL byte: never valid in any field, and MongoDB errors on it. */
export function hasNulByte(value: unknown, depth = 0): boolean {
  if (typeof value === 'string') return value.includes('\0');
  if (value === null || typeof value !== 'object' || depth > 10) return false;
  return Object.entries(value as Record<string, unknown>).some(([k, v]) => k.includes('\0') || hasNulByte(v, depth + 1));
}

/** True if any key at any depth starts with `$` (a Mongo operator) . */
export function hasOperatorKey(value: unknown, depth = 0): boolean {
  if (value === null || typeof value !== 'object' || depth > 10) return false;
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    if (key.startsWith('$')) return true;
    if (hasOperatorKey(inner, depth + 1)) return true;
  }
  return false;
}

function clampInt(raw: unknown, min: number, max: number): string | undefined {
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(n)) return undefined; // controller falls back to its default
  return String(Math.min(Math.max(n, min), max));
}

export function sanitizeInput(req: Request, _res: Response, next: NextFunction): void {
  if (hasNulByte(req.query) || hasNulByte(req.body) || hasNulByte(req.params)) {
    next(new ApiError(400, 'Invalid input', [], 'INVALID_INPUT'));
    return;
  }
  if (hasOperatorKey(req.query) || hasOperatorKey(req.body) || hasOperatorKey(req.params)) {
    next(new ApiError(400, 'Invalid input', [], 'INVALID_INPUT'));
    return;
  }

  const clean: Record<string, string> = {};
  for (const [key, raw] of Object.entries(req.query)) {
    // Repeated params (?a=1&a=2) arrive as arrays: use the last value. Nested objects (?a[b]=1) are never valid here.
    const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;
    if (value !== undefined && typeof value !== 'string') {
      next(new ApiError(400, `Invalid query parameter "${key}"`, [], 'INVALID_INPUT'));
      return;
    }
    if (typeof value === 'string') clean[key] = value.slice(0, MAX_QUERY_VALUE_LENGTH);
  }

  if ('limit' in clean) {
    const v = clampInt(clean.limit, 1, MAX_PAGE_LIMIT);
    if (v === undefined) delete clean.limit; else clean.limit = v;
  }
  if ('page' in clean) {
    const v = clampInt(clean.page, 1, MAX_PAGE);
    if (v === undefined) delete clean.page; else clean.page = v;
  }
  req.query = clean;
  next();
}
