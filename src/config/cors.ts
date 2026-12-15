/**
 * CORS / docs policy as pure functions so production behaviour can be unit-tested (ET-031).
 * Native mobile clients send no Origin header and are not affected by CORS; this only governs browsers.
 */
export interface CorsEnv {
  nodeEnv: 'development' | 'production' | 'test';
  frontendUrl?: string; // may be a comma-separated list
  apiBackendUrl?: string;
  corsOrigins?: string; // comma-separated
  port?: string;
}

export const normalizeOrigin = (o: string): string => o.trim().replace(/\/+$/, '').toLowerCase();
const csv = (v?: string): string[] => (v ?? '').split(',').map(normalizeOrigin).filter(Boolean);

const LOCAL_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:4000',
  'http://localhost:5000',
  'http://localhost:8081',
  'http://localhost:19006',
];

/** Production: only what the operator configured. Anything else: also the usual localhost dev origins. */
export function buildAllowedOrigins(e: CorsEnv): Set<string> {
  const set = new Set<string>([...csv(e.frontendUrl), ...csv(e.apiBackendUrl), ...csv(e.corsOrigins)]);
  if (e.nodeEnv !== 'production') {
    for (const o of LOCAL_DEV_ORIGINS) set.add(o);
    if (e.port) set.add(`http://localhost:${e.port}`);
  }
  if (e.nodeEnv === 'production') {
    // A leftover default/localhost origin in production is a misconfiguration, never a feature.
    for (const o of [...set]) if (/^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(o)) set.delete(o);
  }
  set.delete('*');
  return set;
}

/** No Origin (mobile app, curl, server-to-server) is allowed; browsers must be on the allow-list. */
export function isOriginAllowed(origin: string | undefined, allowed: Set<string>): boolean {
  if (!origin) return true;
  return allowed.has(normalizeOrigin(origin));
}

/** Interactive API docs are a development aid: off in production unless explicitly enabled. */
export const shouldServeDocs = (nodeEnv: string, enableApiDocs?: string): boolean =>
  nodeEnv !== 'production' || enableApiDocs === 'true';

export const SCALAR_VERSION = '1.88.0';
export const SCALAR_SRI = 'sha384-EqxZbpc6fWzLoOtNJjm24j61zNQ6Rx5036TDFn84mI+ScgpUOYBghjuYMGddOviy';

/** Strict default for a JSON API: nothing may load or frame our responses. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
/** Only for the (gated) docs page: the pinned Scalar bundle from jsDelivr. Not exercised in a real browser yet. */
export const DOCS_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; font-src 'self' data: https://cdn.jsdelivr.net https://fonts.gstatic.com https://fonts.scalar.com; img-src 'self' data: https:; connect-src 'self' https:; worker-src blob:; frame-ancestors 'none'; base-uri 'none'";
