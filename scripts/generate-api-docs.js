// Regenerates openapi.json, public/openapi.json and docs/API_REFERENCE.md from the OpenAPI registry, which is
// checked against the real routes by tests/contract.test.js. Run `npm run docs:api` after changing routes or schemas;
// `npm run docs:api -- --check` writes nothing and exits 1 when the committed files are stale (used by the test suite).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
Object.assign(process.env, {
  VERCEL: '1', NODE_ENV: 'test', MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
  JWT_SECRET: crypto.randomBytes(48).toString('hex'), TOTP_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
  CLOUDINARY_CLOUD_NAME: 'x', CLOUDINARY_API_KEY: 'x', CLOUDINARY_API_SECRET: 'x', SMTP_USER: '', SMTP_PASS: '',
  // Pinned so the generated files are the same on every machine and in CI (the server list in the document comes from these).
  API_BACKEND_URL: '', PORT: '4000',
});
require('ts-node').register({ transpileOnly: true });
const { generateOpenApiDocument } = require('../src/docs/openapi');

const doc = generateOpenApiDocument();
const json = JSON.stringify(doc, null, 2);
const root = path.join(__dirname, '..');
const CHECK = process.argv.includes('--check');
const stale = [];
const norm = (s) => s.replace(/\r\n/g, '\n');
function write(rel, content) {
  const file = path.join(root, rel);
  if (CHECK) {
    if (!fs.existsSync(file) || norm(fs.readFileSync(file, 'utf8')) !== norm(content)) stale.push(rel);
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf-8');
}
write('openapi.json', json);
write('public/openapi.json', json);

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const resolve = (s) => (s && s.$ref ? ((doc.components?.schemas ?? {})[s.$ref.split('/').pop()] ?? {}) : s);
function fields(schema, depth = 0) {
  const s = resolve(schema);
  if (!s || !s.properties) return [];
  const req = new Set(s.required ?? []);
  return Object.entries(s.properties).map(([name, p]) => {
    const r = resolve(p) ?? {};
    let type = r.type ?? (r.enum ? 'enum' : 'object');
    if (Array.isArray(type)) type = type.join('|');
    if (r.enum) type = r.enum.map((v) => JSON.stringify(v)).join(' | ');
    if (r.type === 'array') type = `${resolve(r.items)?.type ?? 'object'}[]`;
    return `${name}${req.has(name) ? '' : '?'}: ${type}`;
  });
}

const byTag = new Map();
for (const [p, ops] of Object.entries(doc.paths)) {
  for (const m of METHODS) {
    const op = ops[m];
    if (!op) continue;
    const tag = (op.tags && op.tags[0]) || 'Other';
    if (!byTag.has(tag)) byTag.set(tag, []);
    byTag.get(tag).push({ method: m.toUpperCase(), path: p, op });
  }
}

const out = [];
out.push('# eTurf API reference', '',
  '> Generated from the OpenAPI document by `npm run docs:api`. Do not edit by hand: change `src/docs/openapi/` and regenerate.',
  '> `tests/contract.test.js` fails when this document describes a route the API does not serve, or when a route is missing from it.',
  '> Interactive version: `/docs` (Swagger UI) and `openapi.json`. Hand-written background (envelope, errors, realtime events, jobs) is in `API_DOCUMENTATION.md`.', '',
  `Base path: \`/api/v1\` · ${[...byTag.values()].reduce((n, a) => n + a.length, 0)} operations`, '');
out.push('## Contents', '', ...[...byTag.keys()].sort().map((t) => `- [${t}](#${t.toLowerCase().replace(/[^a-z0-9 -]/g, '').trim().replace(/ /g, '-')}) (${byTag.get(t).length})`), '');
for (const tag of [...byTag.keys()].sort()) {
  out.push(`## ${tag}`, '');
  for (const { method, path: p, op } of byTag.get(tag).sort((a, b) => (a.path === b.path ? a.method.localeCompare(b.method) : a.path.localeCompare(b.path)))) {
    out.push(`### \`${method} ${p.replace('/api/v1', '')}\``, '', `**${op.summary ?? ''}**`, '');
    if (op.description) out.push(op.description, '');
    out.push(`Auth: ${op.security && op.security.length ? 'Bearer token required' : 'none'}`, '');
    const params = (op.parameters ?? []).map((q) => `\`${q.name}\` (${q.in}${q.required ? ', required' : ''})`);
    if (params.length) out.push(`Parameters: ${params.join(', ')}`, '');
    const body = op.requestBody?.content?.['application/json']?.schema;
    const bf = fields(body);
    if (bf.length) out.push('Body:', '', '```', ...bf, '```', '');
    out.push(`Responses: ${Object.keys(op.responses ?? {}).join(', ')}`, '');
  }
}
write('docs/API_REFERENCE.md', out.join('\n') + '\n');
if (CHECK) {
  if (stale.length) { console.error(`Stale generated docs: ${stale.join(', ')}. Run \`npm run docs:api\` and commit.`); process.exit(1); }
  console.log('Generated API docs are up to date');
} else {
  console.log(`Wrote openapi.json, public/openapi.json and docs/API_REFERENCE.md (${out.length} lines)`);
}
process.exit(0);
