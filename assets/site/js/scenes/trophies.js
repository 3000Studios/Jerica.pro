// Gamer Board: spotlight rays turning behind a stage, confetti falling and stars twinkling; rays aim at the pointer.
import { rng } from './_rand.js';
const COLORS = ['#ffd23f', '#ff4fa3', '#3ad7ff', '#8cff5a', '#ffffff'];
export default {
  init({ w, h, dpr, low }) {
    const r = rng(23);
    return {
      bits: Array.from({ length: low ? 30 : 70 }, () => ({ x: r() * w, y: r() * h, v: (25 + r() * 50) * dpr, a: r() * 6, s: (4 + r() * 6) * dpr, c: COLORS[(r() * 5) | 0] })),
      stars: Array.from({ length: 40 }, () => ({ x: r() * w, y: r() * h * 0.6, p: r() * 6 }))
    };
  },
  draw(ctx, { w, h, dpr, t, dt, px, data }) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1b0b44'); g.addColorStop(1, '#0b1033');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const cx = w * (0.3 + px * 0.4), cy = h * 1.05;
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI / 2 + Math.sin(t * 0.25) * 0.4 + (i - 7) * 0.16;
      ctx.fillStyle = i % 2 ? 'rgba(255,210,63,.07)' : 'rgba(255,79,163,.06)';
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a - 0.05) * h * 1.6, cy + Math.sin(a - 0.05) * h * 1.6);
      ctx.lineTo(cx + Math.cos(a + 0.05) * h * 1.6, cy + Math.sin(a + 0.05) * h * 1.6); ctx.fill();
    }
    for (const s of data.stars) { ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * Math.abs(Math.sin(t + s.p))})`; ctx.fillRect(s.x, s.y, 2 * dpr, 2 * dpr); }
    for (const b of data.bits) {
      b.y += b.v * dt; b.a += dt * 3; if (b.y > h + 10) { b.y = -10; }
      ctx.save(); ctx.translate(b.x + Math.sin(t + b.a) * 8 * dpr, b.y); ctx.rotate(b.a);
      ctx.fillStyle = b.c; ctx.globalAlpha = 0.7; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
};
