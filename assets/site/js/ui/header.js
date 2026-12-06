// Header UI: logo boing + branded WebAudio sound (opt-in, jp.sound), sound/motion toggles, hamburger drawer.
import { motion } from '../engine/motion.js';

const SOUND_KEY = 'jp.sound';
let soundOn = false;
let audio = null;
try { soundOn = localStorage.getItem(SOUND_KEY) === 'on'; } catch { /* storage blocked */ }

function chime(kind = 'logo') {
  if (!soundOn) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audio = audio || new AC();
  if (audio.state === 'suspended') audio.resume();
  const t = audio.currentTime;
  const notes = kind === 'logo' ? [[330, 880, 0, 0.26, 'triangle'], [1320, 1320, 0.11, 0.18, 'sine']] : [[660, 990, 0, 0.12, 'sine']];
  for (const [f0, f1, at, len, type] of notes) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t + at);
    o.frequency.exponentialRampToValueAtTime(f1, t + at + len * 0.5);
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(0.2, t + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
    o.connect(g).connect(audio.destination);
    o.start(t + at);
    o.stop(t + at + len + 0.02);
  }
}

function syncToggles() {
  // Names stay constant ("Sound effects", "Animations"); state is carried by aria-pressed.
  document.querySelectorAll('[data-toggle="sound"]').forEach((b) => b.setAttribute('aria-pressed', String(soundOn)));
  document.querySelectorAll('[data-toggle="motion"]').forEach((b) => b.setAttribute('aria-pressed', String(!motion.reduced)));
}

function initToggles() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-toggle]');
    if (!b) return;
    if (b.dataset.toggle === 'sound') {
      soundOn = !soundOn;
      try { localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off'); } catch { /* storage blocked */ }
      chime('tick');
    } else if (b.dataset.toggle === 'motion') {
      motion.set(motion.reduced ? 'full' : 'reduced');
    }
    syncToggles();
  });
  motion.subscribe(syncToggles);
  syncToggles();
}

function initLogo() {
  const logo = document.querySelector('.site-header .logo');
  if (!logo) return;
  const badge = logo.querySelector('.logo__badge');
  let hue = 330;
  logo.addEventListener('click', (e) => {
    hue = (hue + 67) % 360;
    if (badge) badge.style.setProperty('--logo-hue', String(hue));
    chime('logo');
    if (!motion.reduced) {
      logo.classList.remove('is-boing');
      void logo.offsetWidth;
      logo.classList.add('is-boing');
    }
    // Already home and a plain click: stay put (no reload), just scroll to top. Modified clicks keep native behavior.
    const plain = e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    if (plain && location.pathname === '/') { e.preventDefault(); scrollTo({ top: 0, behavior: motion.reduced ? 'auto' : 'smooth' }); }
  });
  logo.addEventListener('animationend', () => logo.classList.remove('is-boing'));
}

function initDrawer() {
  const burger = document.querySelector('.burger');
  const root = document.querySelector('.drawer');
  const panel = root && root.querySelector('.drawer__panel');
  if (!burger || !root || !panel) return;
  const outside = () => [document.querySelector('.site-header'), document.querySelector('main'), document.querySelector('.site-footer'), document.querySelector('.skip-link')].filter(Boolean);
  let closeTimer = 0;
  const focusables = () => [...panel.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null || el === document.activeElement);

  function open() {
    clearTimeout(closeTimer);
    root.hidden = false;
    outside().forEach((el) => { el.inert = true; });
    document.documentElement.classList.add('drawer-open');
    burger.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      root.classList.add('is-open');
      const first = panel.querySelector('.nav-link[aria-current="page"]') || focusables()[0];
      if (first) first.focus();
    });
  }
  function close({ restore = true } = {}) {
    if (root.hidden) return;
    root.classList.remove('is-open');
    outside().forEach((el) => { el.inert = false; });
    document.documentElement.classList.remove('drawer-open');
    burger.setAttribute('aria-expanded', 'false');
    if (restore) burger.focus();
    closeTimer = setTimeout(() => { root.hidden = true; }, motion.reduced ? 0 : 340);
  }
  burger.addEventListener('click', () => (root.hidden || !root.classList.contains('is-open') ? open() : close()));
  root.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables();
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  matchMedia('(min-width: 901px)').addEventListener('change', (m) => { if (m.matches) close({ restore: false }); });
  addEventListener('pageshow', () => close({ restore: false }));
}

export function initHeader() {
  initToggles();
  initLogo();
  initDrawer();
}
