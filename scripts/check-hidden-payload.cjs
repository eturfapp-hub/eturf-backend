#!/usr/bin/env node
/**
 * Fails when a tracked file looks like it carries a hidden payload, or when a
 * known launch point for one is present. Reads files as text only and never
 * executes anything. No dependencies.
 *
 * Detects the "payload hidden after hundreds of spaces on one line" technique
 * (postcss.config.mjs, babel.config.js, src/app.ts, ...), plus its launchers:
 *   - npm scripts that run an extensionless file (`node init && ...`)
 *   - VS Code tasks that run on folder open
 *   - Gradle tasks that start a hidden node process
 *   - an extensionless `init` / `service` file at the repo root or android/
 *
 * Usage: node scripts/check-hidden-payload.cjs [--all]   (default: git ls-files)
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const MAX_LINE = 1500;
const SPACE_RUN = /\S[ \t]{60,}\S/;
const TEXT_EXT = /\.(js|mjs|cjs|jsx|ts|tsx|json|gradle|kts|java|kt|py|sh|ps1|bat|cmd|yml|yaml|toml|cfg|conf|env|html|css|scss|md|txt)$/i;
const SKIP = [
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/,
  /\.min\.(js|mjs|css)$/i,
  /(^|\/)node_modules\//,
  /(^|\/)\.idea\/shelf\//,
  /(^|\/)(dist|build|\.next|\.expo|coverage)\//,
  /\.(png|jpe?g|gif|webp|ico|svg|pdf|woff2?|ttf|otf|eot|mp4|mov|zip|gz|jks|keystore)$/i,
];
const ALLOW_FILE = '.payload-guard-allow';

function files() {
  if (process.argv.includes('--all')) {
    const out = [];
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name === '.git' || e.name === 'node_modules') continue;
        const p = path.join(d, e.name);
        e.isDirectory() ? walk(p) : out.push(p.replace(/\\/g, '/'));
      }
    })('.');
    return out.map((p) => p.replace(/^\.\//, ''));
  }
  return execFileSync('git', ['ls-files', '-z'], { maxBuffer: 1 << 28 }).toString().split('\0').filter(Boolean);
}

const allow = fs.existsSync(ALLOW_FILE)
  ? fs.readFileSync(ALLOW_FILE, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  : [];
const problems = [];
const add = (file, why) => problems.push(`${file}: ${why}`);

for (const f of files()) {
  if (allow.includes(f) || SKIP.some((r) => r.test(f))) continue;
  const base = path.posix.basename(f);
  const dir = path.posix.dirname(f);

  if ((dir === '.' || dir === 'android') && /^(init|service)$/.test(base)) {
    add(f, 'extensionless script file at a launch location (payload launcher)');
  }
  if (!fs.existsSync(f)) continue;
  const isText = TEXT_EXT.test(f) || !path.posix.extname(f);
  if (!isText) continue;
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
  if (text.includes('\u0000')) continue;

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.length >= MAX_LINE && SPACE_RUN.test(l)) {
      add(`${f}:${i + 1}`, `very long line (${l.length} chars) hidden behind a run of spaces`);
      break;
    }
  }
  if (base === 'package.json') {
    try {
      const scripts = JSON.parse(text).scripts || {};
      for (const [k, v] of Object.entries(scripts)) {
        if (/\bnode\s+(\.\/)?(init|service)\b(?!\.)/.test(v)) add(f, `npm script "${k}" runs a hidden extensionless file`);
      }
    } catch { /* not valid JSON: other tools will complain */ }
  }
  if (/(^|\/)\.vscode\/tasks\.json$/.test(f) && /runOn["']?\s*:\s*["']folderOpen/.test(text)) {
    add(f, 'VS Code task set to run automatically when the folder is opened');
  }
  if (/\.gradle(\.kts)?$/.test(f) && /(Start-Process|WindowStyle\s+Hidden|startApi)/i.test(text) && /\bnode\b/.test(text)) {
    add(f, 'Gradle build launches a hidden node process');
  }
}

if (problems.length) {
  console.error('payload-guard: suspicious content found:\n  ' + problems.join('\n  '));
  console.error(`\nIf a hit is a false positive, list its path in ${ALLOW_FILE} (one per line) after reviewing it.`);
  process.exit(1);
}
console.log('payload-guard: no hidden payloads or launchers found');
