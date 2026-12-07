#!/usr/bin/env node
// Jerica's City (JC-BUILD T1, ported from Jadon's City): scans every *.html (excluding lib/, assets/, node_modules/) for inline <script> blocks (no src attribute),
// computes sha256 hashes and regenerates the Content-Security-Policy line in _headers.
// Usage: node tools/csp.mjs [--check]   (Node 22, no dependencies)
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['lib', 'assets', 'node_modules', '.git', 'tests', 'tools', 'docs', '.wrangler', 'scratch']);
const check = process.argv.includes('--check');

export const BASE = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'", 'data:'],
  'media-src': ["'self'"],
  'connect-src': ["'self'"],
  'font-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'none'"],
  'frame-ancestors': ["'self'"]
};

async function* htmlFiles(dir) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) { if (!SKIP.has(ent.name) && !ent.name.startsWith('.')) yield* htmlFiles(join(dir, ent.name)); }
    else if (ent.name.endsWith('.html')) yield join(dir, ent.name);
  }
}

export async function collectHashes() {
  const hashes = new Map();
  for await (const file of htmlFiles(ROOT)) {
    const html = await readFile(file, 'utf8');
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\bsrc\s*=/.test(m[1])) continue;
      const h = `'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`;
      if (!hashes.has(h)) hashes.set(h, []);
      hashes.get(h).push(relative(ROOT, file));
    }
  }
  return hashes;
}

const hashes = await collectHashes();
const dirs = structuredClone(BASE);
dirs['script-src'].push(...[...hashes.keys()].sort());
const policy = Object.entries(dirs).map(([k, v]) => (v.length ? `${k} ${v.join(' ')}` : k)).join('; ');
const headersPath = join(ROOT, '_headers');
const src = await readFile(headersPath, 'utf8');
const re = /^(\s+Content-Security-Policy:).*$/m;
if (!re.test(src)) { console.error('No Content-Security-Policy line found in _headers'); process.exit(1); }
const out = src.replace(re, `$1 ${policy}`);
for (const [h, files] of hashes) console.log(`${h}  <- ${files.join(', ')}`);
if (policy.length > 2000) console.warn(`warning: CSP is ${policy.length} chars; Cloudflare Pages limits header values to 2000.`);
if (check) {
  if (out !== src) { console.error('_headers CSP is stale; run node tools/csp.mjs'); process.exit(1); }
  console.log('csp: up to date');
} else {
  if (out !== src) await writeFile(headersPath, out, 'utf8');
  console.log(`csp: ${hashes.size} inline script hash(es), ${policy.length} chars${out !== src ? ' (updated _headers)' : ' (no change)'}`);
}
