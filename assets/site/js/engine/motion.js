// Motion module: motion preference (jp.motion), scroll-aware header, reveals, view transitions.
const KEY = 'jp.motion';
const mq = matchMedia('(prefers-reduced-motion: reduce)');
const subs = new Set();

function readPref() {
  try { const v = localStorage.getItem(KEY); return v === 'full' || v === 'reduced' ? v : null; } catch { return null; }
}
let pref = readPref();

export const motion = {
  get reduced() { return pref ? pref === 'reduced' : mq.matches; },
  get choice() { return pref; },
  set(value) {
    pref = value === 'full' || value === 'reduced' ? value : null;
    try { pref ? localStorage.setItem(KEY, pref) : localStorage.removeItem(KEY); } catch { /* storage blocked */ }
    apply();
  },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
};

function apply() {
  document.documentElement.dataset.motion = motion.reduced ? 'reduced' : 'full';
  subs.forEach((fn) => fn(motion.reduced));
}

export function initMotion() {
  apply();
  mq.addEventListener('change', () => { if (!pref) apply(); });
  initHeaderScroll();
  initReveals();
  initViewTransitions();
}

function initHeaderScroll() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  let lastY = scrollY;
  let queued = false;
  const update = () => {
    queued = false;
    const y = Math.max(0, scrollY);
    header.classList.toggle('is-compact', y > 24);
    const holdOpen = header.contains(document.activeElement) || document.documentElement.classList.contains('drawer-open');
    if (y > lastY + 4 && y > 160 && !holdOpen) header.classList.add('is-hidden');
    else if (y < lastY - 4 || y <= 160 || holdOpen) header.classList.remove('is-hidden');
    lastY = y;
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  header.addEventListener('focusin', () => header.classList.remove('is-hidden'));
  update();
}

function initReveals() {
  const els = document.querySelectorAll('main h2, .reveal');
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el) => {
    el.classList.add('reveal');
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight) el.classList.add('is-in'); else io.observe(el);
  });
  const footer = document.querySelector('.site-footer');
  if (footer) {
    footer.classList.add('is-armed');
    const fio = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { footer.classList.add('is-in'); fio.disconnect(); }
    }, { threshold: 0.05 });
    fio.observe(footer);
  }
}

function initViewTransitions() {
  // Skip cross-document transitions when motion is reduced; no fake delays.
  addEventListener('pagereveal', (e) => { if (e.viewTransition && motion.reduced) e.viewTransition.skipTransition(); });
  addEventListener('pageswap', (e) => { if (e.viewTransition && motion.reduced) e.viewTransition.skipTransition(); });
}
