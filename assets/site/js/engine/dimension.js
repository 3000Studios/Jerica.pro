// Dimension module: card 3D tilt + specular follow (fine pointers), tactile press, cursor follower dot.
import { motion } from './motion.js';

const fine = matchMedia('(pointer: fine)');

export function initDimension() {
  initPress();
  initTilt();
  initCursor();
}

function initPress() {
  const sel = '.card, .btn, .nav-link, .icon-btn, .pill-btn';
  document.addEventListener('pointerdown', (e) => { const el = e.target.closest(sel); if (el) el.classList.add('is-pressed'); }, { passive: true });
  const clear = () => document.querySelectorAll('.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
  document.addEventListener('pointerup', clear, { passive: true });
  document.addEventListener('pointercancel', clear, { passive: true });
}

function initTilt() {
  let active = null, px = 0, py = 0, queued = false;
  const write = () => {
    queued = false;
    if (!active) return;
    const r = active.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (px - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (py - r.top) / r.height));
    const s = active.style;
    s.setProperty('--ry', `${((x - 0.5) * 12).toFixed(2)}deg`);
    s.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`);
    s.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    s.setProperty('--my', `${(y * 100).toFixed(1)}%`);
  };
  const reset = (el) => { ['--rx', '--ry', '--mx', '--my'].forEach((p) => el.style.removeProperty(p)); el.classList.remove('is-tilting'); };
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    if (!fine.matches || motion.reduced) return;
    const card = e.target.closest('.card');
    if (card !== active) { if (active) reset(active); active = card; if (card) card.classList.add('is-tilting'); }
    if (!card) return;
    px = e.clientX; py = e.clientY;
    if (!queued) { queued = true; requestAnimationFrame(write); }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { if (active) { reset(active); active = null; } });
  motion.subscribe((reduced) => { if (reduced && active) { reset(active); active = null; } });
}

function initCursor() {
  const root = document.documentElement;
  const dot = document.createElement('div');
  dot.className = 'cursor-dot';
  dot.setAttribute('aria-hidden', 'true');
  document.body.append(dot);
  let x = 0, y = 0, queued = false;
  const enabled = () => fine.matches && !motion.reduced && !matchMedia('(forced-colors: active)').matches;
  const sync = () => root.classList.toggle('has-cursor', enabled());
  sync();
  fine.addEventListener('change', sync);
  motion.subscribe(sync);
  const paint = () => { queued = false; dot.style.transform = `translate3d(${x}px, ${y}px, 0)`; };
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !root.classList.contains('has-cursor')) return;
    x = e.clientX; y = e.clientY;
    dot.classList.add('is-visible');
    dot.classList.toggle('is-hot', !!e.target.closest('a, button, select, input, label'));
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  }, { passive: true });
  document.addEventListener('pointerleave', () => dot.classList.remove('is-visible'));
}
