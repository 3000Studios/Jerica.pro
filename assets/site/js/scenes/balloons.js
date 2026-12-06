// 404: balloons drifting up and away (lost, like the page); the pointer nudges them.
import { rng } from './_rand.js';
const C = ['#ff4fa3', '#ffd23f', '#3ad7ff', '#8cff5a', '#b48cff'];
export default {
  init({ w, h, dpr }) {
    const r = rng(61);
    return { b: Array.from({ length: 12 }, () => ({ x: r() * w, y: r() * h, s: (18 + r() * 20) * dpr, v: (14 + r() * 20) * dpr, p: r() * 6, c: C[(r() * 5) | 0] })) };
  },
  draw(ctx, { w, h, dpr, t, dt, px, py, data }) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b1033'); g.addColorStop(1, '#3a1550');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const qx = px * w, qy = py * h;
    for (const b of data.b) {
      b.y -= b.v * dt; if (b.y < -b.s * 4) b.y = h + b.s * 2;
      const dx = b.x - qx, dy = b.y - qy, d = Math.hypot(dx, dy) || 1;
      if (d < 150 * dpr) b.x += (dx / d) * 50 * dpr * dt;
      const x = b.x + Math.sin(t * 0.7 + b.p) * 14 * dpr, y = b.y;
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath(); ctx.moveTo(x, y + b.s * 1.2);
      ctx.quadraticCurveTo(x + Math.sin(t + b.p) * 10 * dpr, y + b.s * 2, x, y + b.s * 3); ctx.stroke();
      ctx.globalAlpha = 0.6; ctx.fillStyle = b.c;
      ctx.beginPath(); ctx.ellipse(x, y, b.s * 0.85, b.s * 1.1, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(x - b.s * 0.3, y - b.s * 0.4, b.s * 0.15, b.s * 0.28, -0.4, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
};
