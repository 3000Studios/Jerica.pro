// Compliance module: in-browser self-audit used by tests and reviewers (window.__jp.audit()).
export function audit() {
  const out = { h1: document.querySelectorAll('h1').length, issues: [] };
  if (out.h1 !== 1) out.issues.push(`expected 1 h1, found ${out.h1}`);
  if (!document.documentElement.lang) out.issues.push('missing lang');
  if (!document.querySelector('link[rel="canonical"]') && !document.querySelector('meta[name="robots"][content*="noindex"]')) out.issues.push('missing canonical');
  document.querySelectorAll('img:not([alt])').forEach((img) => out.issues.push(`img without alt: ${img.src}`));
  document.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href');
    if (!href || href === '#' || href.startsWith('javascript:')) out.issues.push(`fake link: ${a.outerHTML.slice(0, 80)}`);
  });
  document.querySelectorAll('button:not([aria-label]):not([aria-labelledby])').forEach((b) => {
    if (!b.textContent.trim()) out.issues.push('button without name');
  });
  const current = document.querySelectorAll('[aria-current="page"]').length;
  out.currentNavItems = current;
  out.ok = out.issues.length === 0;
  return out;
}
