#!/usr/bin/env node
// Tiny static server for local dev/tests (Node 22, no dependencies). Serves the repo root, applies the
// Cloudflare Pages-style _headers rules, mimics Pages' directory and .html redirects, and serves 404.html for misses.
// Usage: node tools/serve.mjs [port]   (default 8080, binds 127.0.0.1)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.hdr': 'image/vnd.radiance', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm', '.map': 'application/json; charset=utf-8'
};

// Parse _headers: unindented line = URL pattern, indented "Name: value" lines = headers for it.
export function parseHeaders(text) {
  const rules = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (!/^\s/.test(raw)) { cur = { pattern: raw.trim(), re: toRegex(raw.trim()), headers: [] }; rules.push(cur); continue; }
    const i = raw.indexOf(':');
    if (cur && i > 0) cur.headers.push([raw.slice(0, i).trim(), raw.slice(i + 1).trim()]);
  }
  return rules;
}
function toRegex(pattern) {
  const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:[A-Za-z]\w*/g, '[^/]+');
  return new RegExp(`^${esc}$`);
}
export function headersFor(rules, path) {
  const out = new Map();
  for (const r of rules) {
    if (!r.re.test(path)) continue;
    for (const [k, v] of r.headers) {
      const key = k.toLowerCase();
      // Cloudflare Pages joins repeated headers with a comma.
      if (out.has(key)) out.get(key)[1] += `, ${v}`; else out.set(key, [k, v]);
    }
  }
  return [...out.values()];
}

async function fileAt(p) { try { const s = await stat(p); return s.isFile() ? s : null; } catch { return null; } }
async function dirAt(p) { try { return (await stat(p)).isDirectory(); } catch { return false; } }

async function resolve(urlPath) {
  const rel = normalize(urlPath).replace(/^([/\\])+/, '');
  const abs = join(ROOT, rel);
  if (abs !== ROOT && !abs.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return { status: 400 };
  if (/(^|[/\\])\.(git|wrangler)([/\\]|$)/.test(rel) || /^node_modules([/\\]|$)/.test(rel)) return { status: 404 };
  if (urlPath.endsWith('/index.html')) return { redirect: urlPath.slice(0, -'index.html'.length) };
  if (urlPath.endsWith('.html') && await fileAt(abs)) return { redirect: urlPath.slice(0, -5) };
  if (urlPath.endsWith('/')) { const f = join(abs, 'index.html'); const s = await fileAt(f); return s ? { file: f, s } : { status: 404 }; }
  const s = await fileAt(abs);
  if (s) return { file: abs, s };
  if (await dirAt(abs) && await fileAt(join(abs, 'index.html'))) return { redirect: urlPath + '/' };
  const html = await fileAt(abs + '.html');
  if (html) return { file: abs + '.html', s: html };
  return { status: 404 };
}

const rules = parseHeaders(await readFile(join(ROOT, '_headers'), 'utf8').catch(() => ''));

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end('Bad request'); return; }
    if (path.includes('\0')) { res.writeHead(400).end('Bad request'); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
    for (const [k, v] of headersFor(rules, url.pathname)) res.setHeader(k, v);
    const r = await resolve(path);
    if (r.redirect) { res.writeHead(308, { Location: r.redirect + url.search }).end(); return; }
    let status = 200, file = r.file, s = r.s;
    if (!file) {
      status = r.status || 404;
      file = join(ROOT, '404.html');
      s = await fileAt(file);
      if (!s) { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found'); return; }
    }
    const etag = `W/"${s.size.toString(16)}-${Math.floor(s.mtimeMs).toString(16)}"`;
    res.setHeader('Content-Type', MIME[extname(file).toLowerCase()] || 'application/octet-stream');
    if (status === 200) {
      res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) { res.writeHead(304).end(); return; }
    }
    const body = await readFile(file);
    res.setHeader('Content-Length', body.length);
    res.writeHead(status);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Server error');
    console.error(err);
  }
});
server.listen(PORT, '127.0.0.1', () => console.log(`jerica.pro dev server: http://127.0.0.1:${PORT}/`));
