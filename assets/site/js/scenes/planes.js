// Terms: paper airplanes gliding on gentle sine paths with dotted trails; the pointer tilts their flight line.
import { rng } from './_rand.js';
export default {
  init({ w, h, dpr }) {
    const r = rng(53);
    return { p: Array.from({ length: 7 }, () => ({ x: r() * w, y: h * (0.1 + r() * 0.8), v: (30 + r() * 40) * dpr, a: r() * 6, s: (14 + r() * 12) * dpr })) };
  },
  draw(ctx, { w, h, dpr, t, dt, py, data }) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#0b1033'); g.addColorStop(1, '#251a5e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.lineWidth = dpr;
    for (let y = 28 * dpr; y < h; y += 28 * dpr) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    const tilt = (py - 0.5) * 0.5;
    for (const p of data.p) {
      p.x += p.v * dt; if (p.x > w + 40) { p.x = -40; }
      const y = p.y + Math.sin(t + p.a) * 20 * dpr + (p.x / w - 0.5) * tilt * 80 * dpr;
      const ang = Math.cos(t + p.a) * 0.25 + tilt * 0.3;
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      for (let i = 1; i < 8; i++) ctx.fillRect(p.x - i * 14 * dpr, y + Math.sin(t + p.a - i * 0.2) * 6 * dpr, 3 * dpr, 3 * dpr);
      ctx.save(); ctx.translate(p.x, y); ctx.rotate(ang);
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath(); ctx.moveTo(p.s, 0); ctx.lineTo(-p.s, -p.s * 0.6); ctx.lineTo(-p.s * 0.5, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(200,210,255,.6)';
      ctx.beginPath(); ctx.moveTo(p.s, 0); ctx.lineTo(-p.s, p.s * 0.5); ctx.lineTo(-p.s * 0.5, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
};
