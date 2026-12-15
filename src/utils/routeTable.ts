import type { Express } from 'express';

export interface RouteEntry {
  method: string;
  /** Path under /api/v1, with Express-style `:param` segments, e.g. `/owner/slots/:id`. */
  path: string;
}

const API_PREFIX = '/api/v1';

function mountPath(layer: any): string {
  if (layer.regexp?.fast_slash) return '';
  return String(layer.regexp.source)
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(/\\\//g, '/');
}

/** Every route registered under /api/v1, found by introspecting Express, so new routes appear automatically. */
export function enumerateRoutes(app: Express): RouteEntry[] {
  const out: RouteEntry[] = [];
  const walk = (stack: any[], prefix: string) => {
    for (const l of stack) {
      if (l.route) {
        for (const m of Object.keys(l.route.methods)) out.push({ method: m.toUpperCase(), path: prefix + l.route.path });
      } else if (l.name === 'router' && l.handle?.stack) {
        walk(l.handle.stack, prefix + mountPath(l));
      }
    }
  };
  walk((app as any)._router.stack, '');
  const seen = new Set<string>();
  return out
    .filter((r) => r.path.startsWith(API_PREFIX + '/'))
    .map((r) => ({ method: r.method, path: r.path.slice(API_PREFIX.length).replace(/\/+$/, '') || '/' }))
    .filter((r) => (seen.has(r.method + ' ' + r.path) ? false : (seen.add(r.method + ' ' + r.path), true)))
    .sort((a, b) => (a.path === b.path ? a.method.localeCompare(b.method) : a.path.localeCompare(b.path)));
}

/** `/owner/slots/{id}` (OpenAPI) -> `/owner/slots/:id` (Express). */
export function openApiPathToExpress(p: string): string {
  return p.replace(/\{([^}]+)\}/g, ':$1');
}

/** Replace every `:name` with `:p` so differently-named params compare equal. */
export function normalizeParams(p: string): string {
  return p.replace(/:[A-Za-z0-9_]+/g, ':p');
}

export function routeKey(method: string, p: string): string {
  return `${method.toUpperCase()} ${normalizeParams(p)}`;
}
