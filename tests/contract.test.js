// ET-068: the API surface is a contract. contract/routes.json is what the mobile app's tests compare against, and the
// OpenAPI document must not describe routes that do not exist or let new routes go undocumented.
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/unused';
process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('hex');
process.env.TOTP_ENCRYPTION_KEY = require('node:crypto').randomBytes(32).toString('hex');
process.env.CLOUDINARY_CLOUD_NAME ??= 'x';
process.env.CLOUDINARY_API_KEY ??= 'x';
process.env.CLOUDINARY_API_SECRET ??= 'x';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
require('ts-node').register({ transpileOnly: true });

const test = require('node:test');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('../src/app');
const { enumerateRoutes, openApiPathToExpress, routeKey } = require('../src/utils/routeTable');
const { generateOpenApiDocument } = require('../src/docs/openapi');

const live = enumerateRoutes(app);
const liveKeys = new Set(live.map((r) => routeKey(r.method, r.path)));
const documented = new Set();
for (const [p, ops] of Object.entries(generateOpenApiDocument().paths)) {
  for (const m of Object.keys(ops)) {
    if (['get', 'post', 'put', 'patch', 'delete'].includes(m)) documented.add(routeKey(m, openApiPathToExpress(p).replace(/^\/api\/v1/, '')));
  }
}
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../contract', f), 'utf8'));
const fmt = (r) => `${r.method} ${r.path}`;

test('contract/routes.json lists exactly the routes the API serves (run `npm run routes:export` after changing routes)', () => {
  const committed = readJson('routes.json').routes.map(fmt).sort();
  assert.deepEqual(committed, live.map(fmt).sort());
});

test('every route in the OpenAPI document exists', () => {
  const phantom = [...documented].filter((k) => !liveKeys.has(k));
  assert.deepEqual(phantom, [], 'documented but not served');
});

test('every route is documented in OpenAPI (add an entry in src/docs/openapi/ when you add a route)', () => {
  assert.deepEqual([...liveKeys].filter((k) => !documented.has(k)), [], 'routes without an OpenAPI entry');
});

test('openapi.json and docs/API_REFERENCE.md are regenerated (run `npm run docs:api`)', () => {
  execFileSync(process.execPath, [path.join(__dirname, '../scripts/generate-api-docs.js'), '--check'], { stdio: 'pipe' });
});

test('route enumeration is not empty and has no duplicates', () => {
  assert.ok(live.length > 150);
  assert.equal(new Set(live.map(fmt)).size, live.length);
});
