// ET-031: production CORS / docs policy (pure functions, no server needed).
require('ts-node').register({ transpileOnly: true });
const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../src/config/cors');

const prod = (extra = {}) => c.buildAllowedOrigins({ nodeEnv: 'production', frontendUrl: 'https://owner.eturf.example', apiBackendUrl: 'https://api.eturf.example', port: '4000', ...extra });

test('production: only configured origins, never localhost or a wildcard', () => {
  const set = prod({ corsOrigins: 'https://admin.eturf.example/, http://localhost:3000, *' });
  assert.deepEqual([...set].sort(), ['https://admin.eturf.example', 'https://api.eturf.example', 'https://owner.eturf.example']);
  assert.equal(set.has('*'), false);
  // the schema default for FRONTEND_URL is localhost: a forgotten setting must not open localhost in production
  const forgotten = c.buildAllowedOrigins({ nodeEnv: 'production', frontendUrl: 'http://localhost:3000', apiBackendUrl: 'http://localhost:4000', port: '4000' });
  assert.equal(forgotten.size, 0);
});

test('FRONTEND_URL accepts a comma-separated list; trailing slashes and case are normalised', () => {
  const set = prod({ frontendUrl: 'https://a.example/, HTTPS://B.example' });
  assert.ok(c.isOriginAllowed('https://a.example', set));
  assert.ok(c.isOriginAllowed('https://b.example/', set));
});

test('browser origins must be on the list; requests without an Origin (mobile app, curl) pass', () => {
  const set = prod();
  assert.equal(c.isOriginAllowed('https://evil.example', set), false);
  assert.equal(c.isOriginAllowed('https://owner.eturf.example.evil.example', set), false);
  assert.equal(c.isOriginAllowed('null', set), false);
  assert.equal(c.isOriginAllowed('http://localhost:3000', set), false);
  assert.equal(c.isOriginAllowed('https://owner.eturf.example', set), true);
  assert.equal(c.isOriginAllowed(undefined, set), true);
});

test('development/test still allow the usual localhost origins', () => {
  const set = c.buildAllowedOrigins({ nodeEnv: 'development', frontendUrl: 'http://localhost:3000', port: '4000' });
  assert.ok(set.has('http://localhost:8081') && set.has('http://localhost:4000'));
});

test('interactive docs are off in production unless explicitly enabled', () => {
  assert.equal(c.shouldServeDocs('production'), false);
  assert.equal(c.shouldServeDocs('production', 'false'), false);
  assert.equal(c.shouldServeDocs('production', 'true'), true);
  assert.equal(c.shouldServeDocs('development'), true);
  assert.equal(c.shouldServeDocs('test'), true);
});

test('API CSP forbids loading and framing anything; the docs CSP is the only one that allows the pinned CDN', () => {
  assert.match(c.API_CSP, /default-src 'none'/);
  assert.match(c.API_CSP, /frame-ancestors 'none'/);
  assert.doesNotMatch(c.API_CSP, /cdn\.jsdelivr\.net/);
  assert.match(c.DOCS_CSP, /cdn\.jsdelivr\.net/);
  assert.match(c.SCALAR_SRI, /^sha384-[A-Za-z0-9+/]{64}$/);
  assert.match(c.SCALAR_VERSION, /^\d+\.\d+\.\d+$/);
});
