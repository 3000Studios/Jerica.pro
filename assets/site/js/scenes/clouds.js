// For Grown-ups: calm daytime sky, puffy clouds drifting in parallax, a sun that leans toward the pointer, a few birds.
import { rng } from './_rand.js';
export default {
  init({ w, h, dpr }) {
    const r = rng(31);
    return { clouds: Array.from({ length: 9 }, (_, i) => ({ x: r() * w, y: h * (0.1 + r() * 0.7), s: (40 + r() * 70) * dpr, d: 0.3 + (i % 3) * 0.35 })),
      birds: Array.from({ length: 5 }, () => ({ x: r() * w, y: h * (0.15 + r() * 0.3), p: r() * 6 })) };
  },
  draw(ctx, { w, h, dpr, t, dt, px, py, data }) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#13306e'); g.addColorStop(1, '#0b1033');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const sx = w * (0.7 + (px - 0.5) * 0.15), sy = h * (0.18 + (py - 0.5) * 0.08);
    const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, 160 * dpr);
    sun.addColorStop(0, 'rgba(255,220,120,.7)'); sun.addColorStop(0.25, 'rgba(255,210,63,.25)'); sun.addColorStop(1, 'rgba(255,210,63,0)');
    ctx.fillStyle = sun; ctx.fillRect(0, 0, w, h);
    for (const c of data.clouds) {
      c.x += 8 * dpr * c.d * dt; if (c.x - c.s * 2 > w) c.x = -c.s * 2;
      const x = c.x + (px - 0.5) * 30 * dpr * c.d, y = c.y;
      ctx.fillStyle = `rgba(200,220,255,${0.08 + c.d * 0.1})`;
      ctx.beginPath();
      ctx.arc(x, y, c.s * 0.6, 0, 7); ctx.arc(x + c.s * 0.6, y - c.s * 0.25, c.s * 0.7, 0, 7);
      ctx.arc(x + c.s * 1.3, y, c.s * 0.55, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 2 * dpr; ctx.lineCap = 'round';
    for (const b of data.birds) {
      b.x += 20 * dpr * dt; if (b.x > w + 20) b.x = -20;
      const f = Math.sin(t * 6 + b.p) * 5 * dpr;
      ctx.beginPath(); ctx.moveTo(b.x - 8 * dpr, b.y - f); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x + 8 * dpr, b.y - f); ctx.stroke();
    }
  }
};
