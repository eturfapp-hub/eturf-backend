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

process.exit(0);
