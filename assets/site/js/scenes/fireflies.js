// Footer: a park at dusk; grass blades sway and fireflies wander, drifting toward the pointer.
import { rng } from './_rand.js';
export default {
  init({ w, h, dpr, low }) {
    const r = rng(83);
    return {
      grass: Array.from({ length: Math.ceil(w / (7 * dpr)) }, (_, i) => ({ x: i * 7 * dpr + r() * 4 * dpr, hgt: (14 + r() * 26) * dpr, p: r() * 6 })),
      flies: Array.from({ length: low ? 12 : 26 }, () => ({ x: r() * w, y: r() * h, vx: 0, vy: 0, p: r() * 6 }))
    };
  },
  draw(ctx, { w, h, dpr, t, dt, px, py, data }) {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(80,170,90,.35)'; ctx.lineWidth = 2 * dpr; ctx.lineCap = 'round';
    for (const g of data.grass) {
      const sway = Math.sin(t * 1.3 + g.p + g.x * 0.01) * 5 * dpr;
      ctx.beginPath(); ctx.moveTo(g.x, h); ctx.quadraticCurveTo(g.x, h - g.hgt * 0.6, g.x + sway, h - g.hgt); ctx.stroke();
    }
    const tx = px * w, ty = py * h;
    for (const f of data.flies) {
      f.vx += (Math.sin(t + f.p) * 20 + (tx - f.x) * 0.05) * dt * dpr;
      f.vy += (Math.cos(t * 0.8 + f.p) * 20 + (ty - f.y) * 0.05) * dt * dpr;
      f.vx *= 0.96; f.vy *= 0.96; f.x += f.vx * dt * 10; f.y += f.vy * dt * 10;
      if (f.x < 0) f.x = w; if (f.x > w) f.x = 0; if (f.y < 0) f.y = h; if (f.y > h) f.y = 0;
      const a = 0.35 + 0.45 * Math.abs(Math.sin(t * 2 + f.p));
      const gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 9 * dpr);
      gr.addColorStop(0, `rgba(210,255,120,${a})`); gr.addColorStop(1, 'rgba(210,255,120,0)');
      ctx.fillStyle = gr; ctx.fillRect(f.x - 9 * dpr, f.y - 9 * dpr, 18 * dpr, 18 * dpr);
    }
  }
};
