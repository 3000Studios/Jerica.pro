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

/* R2 media origin (JC-P4-04): all 19 MEDIA_SLOTS photos/videos live on
   this bucket. It MUST stay in img-src + media-src: JC-P4-01 added it to
   _headers by hand, the JC-OVERHAUL re-integration (09e59fc2) regenerated
   the CSP from this BASE (which lacked it) and silently re-blocked every
   R2 photo/video in the browser - play-test #8 FAIL 5. Do not remove. */
const R2_MEDIA = 'https://pub-a386373fe53b4932b1913f8c5425cabc.r2.dev';
/* Radio + multiplayer origins (JC-P4-04): JC-P4-01/P4-02 added these to
   _headers by hand (jadon.pro radio, PeerJS signalling) and the
   JC-OVERHAUL re-integration (09e59fc2) regenerated the CSP from this
   BASE (which lacked them) and silently re-blocked both in the browser
   - play-test #8 FAIL 4 (multiplayer join) + FAIL 5 (plaza video
   radio). Do not remove. */
export const BASE = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'", 'data:', R2_MEDIA],
  'media-src': ["'self'", R2_MEDIA, 'https://jadon.pro'],
  'connect-src': ["'self'", R2_MEDIA, 'https://jadon.pro', 'https://0.peerjs.com', 'wss://0.peerjs.com'],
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
