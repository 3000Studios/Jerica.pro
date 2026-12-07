/* Module-resolution hooks for the boot smoke (tools/boot-smoke.mjs).
 *
 * The served game page has NO import map (the site CSP in _headers is
 * script-src 'self', which blocks inline import maps — see game/index.html).
 * The game therefore imports three and its sibling modules by ABSOLUTE
 * site paths ('/lib/three.module.min.js', '/game/audio.js?v=1', ...).
 * Node cannot resolve those, so this hook maps every absolute site path
 * onto the repo tree on disk, preserving the ?v= cache-bust query so the
 * module instance the page controller loads is the same instance the
 * smoke inspects afterwards. */
import { pathToFileURL } from 'node:url';
import path from 'node:path';

var ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

export async function resolve(specifier, context, nextResolve) {
  if (specifier.charAt(0) === '/') {
    var q = specifier.indexOf('?');
    var p = q >= 0 ? specifier.slice(0, q) : specifier;
    var query = q >= 0 ? specifier.slice(q) : '';
    return { url: pathToFileURL(path.join(ROOT, p)).href + query, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
