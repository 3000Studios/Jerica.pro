// Drawer: deep starfield with parallax depth and a passing comet; stars shift with the pointer.
import { rng } from './_rand.js';
export default {
  init({ w, h, dpr }) {
    const r = rng(97);
    return { s: Array.from({ length: 90 }, () => ({ x: r() * w, y: r() * h, z: 0.3 + r() * 0.7, p: r() * 6 })), comet: { x: -50, y: h * 0.2, v: 0 } };
  },
  draw(ctx, { w, h, dpr, t, dt, px, py, data }) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1b1360'); g.addColorStop(1, '#0b1033');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (const s of data.s) {
      const x = s.x + (px - 0.5) * 30 * dpr * s.z, y = s.y + (py - 0.5) * 30 * dpr * s.z;
      ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.6 * s.z * Math.abs(Math.sin(t * 1.5 + s.p))})`;
      ctx.fillRect(x, y, 2 * dpr * s.z, 2 * dpr * s.z);
    }
    const c = data.comet;
    if (c.v === 0 && Math.sin(t * 0.37) > 0.995) { c.x = -40; c.y = h * (0.1 + Math.abs(Math.sin(t)) * 0.4); c.v = 260 * dpr; }
    if (c.v) {
      c.x += c.v * dt; c.y += c.v * 0.3 * dt;
      const gr = ctx.createLinearGradient(c.x - 80 * dpr, c.y - 24 * dpr, c.x, c.y);
      gr.addColorStop(0, 'rgba(255,210,63,0)'); gr.addColorStop(1, 'rgba(255,240,180,.9)');
      ctx.strokeStyle = gr; ctx.lineWidth = 3 * dpr; ctx.beginPath(); ctx.moveTo(c.x - 80 * dpr, c.y - 24 * dpr); ctx.lineTo(c.x, c.y); ctx.stroke();
      if (c.x > w + 100) c.v = 0;
    }
  }
};
