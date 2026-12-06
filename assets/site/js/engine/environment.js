// Environment module: live wallpaper runner. Each canvas[data-scene] loads its own scene from /assets/site/js/scenes/.
// Pauses offscreen (IntersectionObserver) and on hidden tabs; draws one static frame under reduced motion; rAF-throttled to 30fps.
import { motion } from './motion.js';
import { perf } from './performance.js';

const items = [];
const pointer = { x: -1, y: -1 };
const FRAME_MS = 1000 / 30;
let raf = 0, lastTick = 0;

export function initEnvironment() {
  const canvases = document.querySelectorAll('canvas.wallpaper[data-scene]');
  if (!canvases.length) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) { const it = items.find((i) => i.canvas === e.target); if (it) it.visible = e.isIntersecting; }
    kick();
  });
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) { const it = items.find((i) => i.canvas === e.target); if (it) size(it); }
    kick();
  });
  canvases.forEach(async (canvas) => {
    const name = canvas.dataset.scene;
    if (!/^[a-z-]+$/.test(name)) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    const it = { canvas, ctx, name, scene: null, visible: false, w: 0, h: 0, dpr: 1, t: 0, frames: 0, state: 'loading', staticDrawn: false, data: null };
    items.push(it);
    try { it.scene = (await import(`../scenes/${name}.js`)).default; } catch { it.state = 'fallback'; return; }
    size(it);
    io.observe(canvas);
    ro.observe(canvas);
    kick();
  });
  const onPointer = (e) => { pointer.x = e.clientX; pointer.y = e.clientY; };
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('pointerdown', onPointer, { passive: true });
  document.addEventListener('visibilitychange', kick);
  motion.subscribe(() => { items.forEach((i) => { i.staticDrawn = false; }); kick(); });
}

function size(it) {
  const r = it.canvas.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, perf.maxDpr);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (w === it.canvas.width && h === it.canvas.height && it.data) return;
  it.canvas.width = w; it.canvas.height = h; it.w = w; it.h = h; it.dpr = dpr;
  it.data = it.scene.init ? it.scene.init({ w, h, dpr, low: perf.tier === 'low' }) : {};
  it.staticDrawn = false;
}

function draw(it, dt) {
  const r = it.canvas.getBoundingClientRect();
  const has = pointer.x >= 0;
  const px = has ? Math.min(1, Math.max(0, (pointer.x - r.left) / (r.width || 1))) : 0.5;
  const py = has ? Math.min(1, Math.max(0, (pointer.y - r.top) / (r.height || 1))) : 0.5;
  it.t += dt;
  it.ctx.setTransform(1, 0, 0, 1, 0, 0);
  it.scene.draw(it.ctx, { w: it.w, h: it.h, dpr: it.dpr, t: it.t / 1000, dt: dt / 1000, px, py, data: it.data, low: perf.tier === 'low' });
  it.frames++;
}

function kick() { if (!raf) raf = requestAnimationFrame(tick); }

function tick(now) {
  raf = 0;
  const hidden = document.hidden;
  const reduced = motion.reduced;
  let anyRunning = false;
  const dt = lastTick ? Math.min(100, now - lastTick) : FRAME_MS;
  const due = now - lastTick >= FRAME_MS - 2;
  for (const it of items) {
    if (!it.scene) continue;
    if (reduced) {
      if (!it.staticDrawn && it.visible) { it.t = 4000; draw(it, 0); it.staticDrawn = true; }
      it.state = 'static';
      continue;
    }
    if (hidden || !it.visible) { it.state = 'paused'; continue; }
    it.state = 'running';
    anyRunning = true;
    if (due) draw(it, dt);
  }
  if (due) lastTick = now;
  if (anyRunning) raf = requestAnimationFrame(tick); else lastTick = 0;
}

export function sceneStatus() {
  return items.map((i) => ({ name: i.name, state: i.state, frames: i.frames, visible: i.visible }));
}
