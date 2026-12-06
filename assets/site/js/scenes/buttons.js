// How to Play: floating controller face buttons and keycaps drifting upward; pointer gently pushes them away.
import { rng } from './_rand.js';
const KINDS = [['A', '#5ee27a'], ['B', '#ff5c6c'], ['X', '#4fa8ff'], ['Y', '#ffd23f'], ['W', '#ffffff'], ['A', '#ffffff'], ['S', '#ffffff'], ['D', '#ffffff']];
export default {
  init({ w, h, dpr, low }) {
    const r = rng(11);
    return { items: Array.from({ length: low ? 12 : 22 }, (_, i) => ({ x: r() * w, y: r() * h, s: (18 + r() * 26) * dpr, v: (8 + r() * 18) * dpr, k: KINDS[i % KINDS.length], key: i % KINDS.length > 3, ph: r() * 6 })) };
  },
  draw(ctx, { w, h, dpr, t, dt, px, py, data }) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#08243f'); g.addColorStop(1, '#0b1033');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const qx = px * w, qy = py * h;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const it of data.items) {
      it.y -= it.v * dt; if (it.y < -it.s * 2) { it.y = h + it.s * 2; }
      const dx = it.x - qx, dy = it.y - qy, d = Math.hypot(dx, dy) || 1;
      if (d < 160 * dpr) { it.x += (dx / d) * 30 * dt * dpr; }
      const x = it.x + Math.sin(t + it.ph) * 10 * dpr, y = it.y, s = it.s;
      ctx.globalAlpha = 0.32;
      if (it.key) {
        ctx.fillStyle = '#8a93d6'; roundRect(ctx, x - s, y - s + 4 * dpr, s * 2, s * 2, 8 * dpr);
        ctx.fillStyle = '#e8ecff'; roundRect(ctx, x - s, y - s, s * 2, s * 2, 8 * dpr);
        ctx.fillStyle = '#0b1033';
      } else {
        ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.arc(x, y + 4 * dpr, s, 0, 7); ctx.fill();
        ctx.fillStyle = it.k[1]; ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill();
        ctx.fillStyle = '#0b1033';
      }
      ctx.font = `800 ${s}px system-ui, sans-serif`;
      ctx.fillText(it.k[0], x, y + s * 0.05);
    }
    ctx.globalAlpha = 1;
  }
};
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }
