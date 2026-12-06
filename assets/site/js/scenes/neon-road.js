// Header: neon speed streaks racing across like city traffic at night; a headlight glow follows the pointer.
import { rng } from './_rand.js';
export default {
  init({ w, h, dpr }) {
    const r = rng(71);
    return { s: Array.from({ length: 18 }, () => ({ x: r() * w, y: r() * h, l: (30 + r() * 90) * dpr, v: (80 + r() * 200) * dpr, c: r() < 0.5 ? '255,210,63' : r() < 0.5 ? '255,79,163' : '58,215,255' })) };
  },
  draw(ctx, { w, h, dpr, dt, px, data }) {
    ctx.clearRect(0, 0, w, h);
    const gx = px * w;
    const glow = ctx.createRadialGradient(gx, h / 2, 0, gx, h / 2, 140 * dpr);
    glow.addColorStop(0, 'rgba(58,215,255,.28)'); glow.addColorStop(1, 'rgba(58,215,255,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (const s of data.s) {
      s.x -= s.v * dt; if (s.x + s.l < 0) s.x = w + s.l;
      const gr = ctx.createLinearGradient(s.x, 0, s.x + s.l, 0);
      gr.addColorStop(0, `rgba(${s.c},.55)`); gr.addColorStop(1, `rgba(${s.c},0)`);
      ctx.strokeStyle = gr; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + s.l, s.y); ctx.stroke();
    }
  }
};
