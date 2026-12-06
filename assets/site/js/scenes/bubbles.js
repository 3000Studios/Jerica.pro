// Privacy: rising glassy bubbles, some carrying a little padlock; bubbles drift away from the pointer.
import { rng } from './_rand.js';
export default {
  init({ w, h, dpr, low }) {
    const r = rng(41);
    return { b: Array.from({ length: low ? 14 : 28 }, (_, i) => ({ x: r() * w, y: r() * h, s: (10 + r() * 30) * dpr, v: (10 + r() * 25) * dpr, p: r() * 6, lock: i % 5 === 0 })) };
  },
  draw(ctx, { w, h, dpr, t, dt, px, py, data }) {
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, '#0a3b45'); g.addColorStop(1, '#0b1033');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const qx = px * w, qy = py * h;
    for (const b of data.b) {
      b.y -= b.v * dt; if (b.y < -b.s) { b.y = h + b.s; }
      const dx = b.x - qx, dy = b.y - qy, d = Math.hypot(dx, dy) || 1;
      if (d < 140 * dpr) b.x += (dx / d) * 40 * dpr * dt;
      const x = b.x + Math.sin(t * 0.8 + b.p) * 12 * dpr;
      ctx.strokeStyle = 'rgba(140,240,255,.45)'; ctx.lineWidth = 2 * dpr;
      ctx.fillStyle = 'rgba(58,215,255,.07)';
      ctx.beginPath(); ctx.arc(x, b.y, b.s, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(x - b.s * 0.35, b.y - b.s * 0.35, b.s * 0.18, 0, 7); ctx.fill();
      if (b.lock) {
        const s = b.s * 0.45;
        ctx.strokeStyle = 'rgba(140,255,90,.7)'; ctx.beginPath(); ctx.arc(x, b.y - s * 0.3, s * 0.5, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = 'rgba(140,255,90,.55)'; ctx.fillRect(x - s * 0.7, b.y - s * 0.3, s * 1.4, s);
      }
    }
  }
};
