// Home: layered cartoon city skyline, flickering windows, cars on the boulevard; parallax follows pointer/touch.
import { rng } from './_rand.js';
export default {
  init({ w, h, dpr }) {
    const r = rng(7);
    const layers = [0.35, 0.6, 1].map((depth, li) => {
      const b = []; let x = -80 * dpr;
      while (x < w + 80 * dpr) {
        const bw = (40 + r() * 70) * dpr * (0.7 + depth * 0.5);
        const bh = h * (0.18 + r() * 0.3) * (0.6 + depth * 0.5);
        b.push({ x, bw, bh, seed: r() * 1000, roof: r() < 0.3 });
        x += bw + (4 + r() * 10) * dpr;
      }
      return { depth, b, color: ['#241a63', '#2f1f7a', '#3a2392'][li] };
    });
    const cars = Array.from({ length: 6 }, () => ({ x: r() * w, v: (40 + r() * 80) * dpr * (r() < 0.5 ? 1 : -1), c: r() < 0.5 ? '#ffd23f' : '#ff4fa3' }));
    return { layers, cars };
  },
  draw(ctx, { w, h, dpr, t, dt, px, py, data }) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b1033'); g.addColorStop(0.7, '#3b1f78'); g.addColorStop(1, '#ff4fa3');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const mx = w * (0.25 + px * 0.5), my = h * (0.12 + py * 0.15);
    const moon = ctx.createRadialGradient(mx, my, 0, mx, my, 140 * dpr);
    moon.addColorStop(0, 'rgba(255,230,150,.9)'); moon.addColorStop(0.15, 'rgba(255,210,63,.5)'); moon.addColorStop(1, 'rgba(255,210,63,0)');
    ctx.fillStyle = moon; ctx.fillRect(0, 0, w, h);
    const ground = h * 0.9;
    for (const L of data.layers) {
      const off = (px - 0.5) * 40 * dpr * L.depth;
      ctx.fillStyle = L.color;
      for (const b of L.b) {
        const x = b.x + off, y = ground - b.bh;
        ctx.fillRect(x, y, b.bw, b.bh);
        if (b.roof) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + b.bw / 2, y - b.bw * 0.4); ctx.lineTo(x + b.bw, y); ctx.fill(); }
        if (L.depth < 0.5) continue;
        const s = 10 * dpr * L.depth;
        for (let wy = y + s; wy < ground - s; wy += s * 1.6) for (let wx = x + s * 0.6; wx < x + b.bw - s; wx += s * 1.4) {
          const k = Math.sin(b.seed + wx * 0.13 + wy * 0.07 + Math.floor(t * 0.5 + (wx + wy) % 7));
          if (k > 0.2) { ctx.fillStyle = k > 0.8 ? '#ffd23f' : 'rgba(58,215,255,.55)'; ctx.fillRect(wx, wy, s * 0.7, s * 0.8); }
        }
        ctx.fillStyle = L.color;
      }
    }
    ctx.fillStyle = '#120c3a'; ctx.fillRect(0, ground, w, h - ground);
    for (const c of data.cars) {
      c.x += c.v * dt; if (c.x > w + 40) c.x = -40; if (c.x < -40) c.x = w + 40;
      const y = ground + (c.v > 0 ? 0.25 : 0.6) * (h - ground);
      ctx.fillStyle = c.c; ctx.fillRect(c.x, y, 22 * dpr, 6 * dpr);
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(c.x + (c.v > 0 ? 22 * dpr : -30 * dpr), y + dpr, 30 * dpr, 4 * dpr);
    }
  }
};
