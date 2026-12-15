// Writes contract/routes.json: every route the API really serves (found by introspecting Express).
// The mobile app keeps a copy of this file and its tests fail when the app calls something that is not in it.
// Run `npm run routes:export` after adding, removing or renaming a route, then commit the result.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
Object.assign(process.env, {
  VERCEL: '1', NODE_ENV: 'test', MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
  JWT_SECRET: crypto.randomBytes(48).toString('hex'), TOTP_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
  CLOUDINARY_CLOUD_NAME: 'x', CLOUDINARY_API_KEY: 'x', CLOUDINARY_API_SECRET: 'x', SMTP_USER: '', SMTP_PASS: '',
});
require('ts-node').register({ transpileOnly: true });
const { app } = require('../src/app');
const { enumerateRoutes } = require('../src/utils/routeTable');
const routes = enumerateRoutes(app);
const out = path.join(__dirname, '../contract/routes.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ basePath: '/api/v1', routes }, null, 2) + '\n', 'utf-8');
console.log(`Wrote ${routes.length} routes to ${out}`);

// Routes that exist but have no OpenAPI entry yet. The contract test lets this list only shrink: a new route
// must be documented, and a route that gets documented must be removed from the list (pass --keep-undocumented
// to leave the list alone).
if (!process.argv.includes('--keep-undocumented')) {
  const { generateOpenApiDocument } = require('../src/docs/openapi');
  const { openApiPathToExpress, routeKey } = require('../src/utils/routeTable');
  const documented = new Set();
  for (const [p, ops] of Object.entries(generateOpenApiDocument().paths)) {
    for (const m of Object.keys(ops)) if (['get', 'post', 'put', 'patch', 'delete'].includes(m)) documented.add(routeKey(m, openApiPathToExpress(p).replace(/^\/api\/v1/, '')));
  }
  const undocumented = routes.filter((r) => !documented.has(routeKey(r.method, r.path))).map((r) => r.method + ' ' + r.path);
  const file = path.join(__dirname, '../contract/undocumented-routes.json');
  const known = fs.existsSync(file) ? new Set(JSON.parse(fs.readFileSync(file, 'utf8')).undocumented) : null;
  const added = known ? undocumented.filter((r) => !known.has(r)) : [];
  if (added.length) {
    console.error('These new routes have no OpenAPI entry. Document them in src/docs/openapi/ instead of adding them here:\n  ' + added.join('\n  '));
    process.exit(1);
  }
  fs.writeFileSync(file, JSON.stringify({ undocumented }, null, 2) + '\n', 'utf-8');
  console.log(`${undocumented.length} routes still have no OpenAPI entry`);
}
process.exit(0);
