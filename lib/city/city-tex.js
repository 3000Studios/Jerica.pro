/* City Streets procedural textures (2026-12-02).
   Every surface texture in the city is painted here on a canvas at load time:
   no image downloads, no license questions, and the GPU gets power-of-two
   tiles with mipmaps + anisotropic filtering. Each material gets a color map,
   and the ones that need it get a roughness map (glass smooth, mortar rough)
   and a normal map derived from the painted height (seams, mortar, grain).
   Facade tiles map to real meters: city-world.js sets UVs in world units so a
   window is the same size on every building. */
import * as THREE from 'three';
var T = THREE;

function cv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h || w; return { c: c, g: c.getContext('2d', { willReadFrequently: true }) }; }
function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

var ANISO = 4;
function tex(canvas, srgb, repeat) {
  var t = new T.CanvasTexture(canvas);
  t.wrapS = t.wrapT = repeat === false ? T.ClampToEdgeWrapping : T.RepeatWrapping;
  t.anisotropy = ANISO;
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
/* grain: per-pixel lightness noise on an existing canvas */
function grain(g, w, h, amt, seed) {
  var r = rng(seed), id = g.getImageData(0, 0, w, h), d = id.data;
  for (var i = 0; i < d.length; i += 4) { var n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
}
/* normal map from a grayscale height canvas (sobel) */
function normalFrom(hc, strength) {
  var w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  var o = cv(w, h), id = o.g.createImageData(w, h), d = id.data;
  function H(x, y) { x = (x + w) % w; y = (y + h) % h; return src[(y * w + x) * 4] / 255; }
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    var nx = -dx, ny = dy, nz = 1, l = Math.sqrt(nx * nx + ny * ny + nz * nz), k = (y * w + x) * 4;
    d[k] = (nx / l * 0.5 + 0.5) * 255; d[k + 1] = (ny / l * 0.5 + 0.5) * 255; d[k + 2] = (nz / l * 0.5 + 0.5) * 255; d[k + 3] = 255;
  }
  o.g.putImageData(id, 0, 0);
  return o.c;
}
function blotches(g, w, h, n, seed, col, rmin, rmax) {
  var r = rng(seed);
  for (var i = 0; i < n; i++) {
    var x = r() * w, y = r() * h, rad = rmin + r() * (rmax - rmin);
    var gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

/* ---------- ground ---------- */
function asphalt(S) {
  var a = cv(S), g = a.g, hgt = cv(S), hg = hgt.g, r = rng(11);
  g.fillStyle = '#2b2d31'; g.fillRect(0, 0, S, S);
  blotches(g, S, S, 40, 3, 'rgba(70,72,76,0.18)', 20, 90);
  blotches(g, S, S, 30, 5, 'rgba(8,8,10,0.22)', 15, 60);
  grain(g, S, S, 34, 7);
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S); grain(hg, S, S, 90, 9);
  // cracks + patches
  g.strokeStyle = 'rgba(10,10,12,0.55)'; hg.strokeStyle = '#404040';
  for (var i = 0; i < 9; i++) {
    var x = r() * S, y = r() * S; g.lineWidth = hg.lineWidth = 1 + r() * 1.2;
    g.beginPath(); hg.beginPath(); g.moveTo(x, y); hg.moveTo(x, y);
    for (var k = 0; k < 7; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); hg.lineTo(x, y); }
    g.stroke(); hg.stroke();
  }
  var rough = cv(S); rough.g.fillStyle = '#e0e0e0'; rough.g.fillRect(0, 0, S, S); grain(rough.g, S, S, 40, 13);
  return { map: tex(a.c, true), normalMap: tex(normalFrom(hgt.c, 2.2)), roughnessMap: tex(rough.c) };
}
function concrete(S, slabs, base, seed) {
  var a = cv(S), g = a.g, hgt = cv(S), hg = hgt.g, r = rng(seed || 21);
  g.fillStyle = base || '#a3a29c'; g.fillRect(0, 0, S, S);
  blotches(g, S, S, 30, seed + 1, 'rgba(0,0,0,0.06)', 20, 80);
  blotches(g, S, S, 20, seed + 2, 'rgba(255,255,255,0.05)', 20, 70);
  grain(g, S, S, 22, seed + 3);
  hg.fillStyle = '#909090'; hg.fillRect(0, 0, S, S); grain(hg, S, S, 40, seed + 4);
  var step = S / slabs;
  g.strokeStyle = 'rgba(40,40,40,0.45)'; g.lineWidth = 2; hg.strokeStyle = '#303030'; hg.lineWidth = 3;
  for (var i = 0; i <= slabs; i++) {
    var p = i * step;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
    hg.beginPath(); hg.moveTo(p, 0); hg.lineTo(p, S); hg.moveTo(0, p); hg.lineTo(S, p); hg.stroke();
  }
  for (var j = 0; j < slabs * slabs; j++) { // subtle per-slab tint
    g.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0' : '255,255,255') + ',' + (r() * 0.05) + ')';
    g.fillRect((j % slabs) * step + 1, Math.floor(j / slabs) * step + 1, step - 2, step - 2);
  }
  return { map: tex(a.c, true), normalMap: tex(normalFrom(hgt.c, 3)) };
}
function grass(S) {
  var a = cv(S), g = a.g, r = rng(31);
  g.fillStyle = '#3f5a2a'; g.fillRect(0, 0, S, S);
  blotches(g, S, S, 50, 32, 'rgba(90,120,50,0.25)', 10, 50);
  blotches(g, S, S, 40, 33, 'rgba(20,35,12,0.25)', 10, 40);
  for (var i = 0; i < S * 6; i++) { g.fillStyle = r() < 0.5 ? 'rgba(110,150,60,0.35)' : 'rgba(30,50,20,0.35)'; g.fillRect(r() * S, r() * S, 1, 2 + r() * 3); }
  return { map: tex(a.c, true) };
}
function wood(S) {
  var a = cv(S), g = a.g, r = rng(41), plank = S / 8;
  for (var i = 0; i < 8; i++) {
    var l = 32 + r() * 14; g.fillStyle = 'hsl(28,45%,' + l + '%)'; g.fillRect(0, i * plank, S, plank);
    for (var k = 0; k < 30; k++) { g.strokeStyle = 'rgba(40,20,5,' + (0.08 + r() * 0.12) + ')'; g.lineWidth = 1; var y = i * plank + r() * plank; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 6, S * 0.6, y + (r() - 0.5) * 6, S, y); g.stroke(); }
    g.fillStyle = 'rgba(20,10,0,0.5)'; g.fillRect(0, i * plank, S, 2);
    var off = r() * S; g.fillRect(off, i * plank, 2, plank);
  }
  grain(g, S, S, 10, 43);
  return { map: tex(a.c, true) };
}

/* ---------- facades (one tile = bays x floors in meters, see FACADE_M) ---------- */
var FLOOR_M = 3.6;
function lit(r, night) { return r() < (night || 0.32); }
/* glass curtain wall: 4 bays x 4 floors */
function glassFacade(S, seed, tint) {
  var a = cv(S), g = a.g, e = cv(S), eg = e.g, ro = cv(S), rg = ro.g, me = cv(S), mg = me.g, r = rng(seed);
  var bays = 4, fl = 4, bw = S / bays, fh = S / fl;
  eg.fillStyle = '#000'; eg.fillRect(0, 0, S, S);
  rg.fillStyle = '#888'; rg.fillRect(0, 0, S, S); mg.fillStyle = '#999'; mg.fillRect(0, 0, S, S);
  for (var f = 0; f < fl; f++) for (var b = 0; b < bays; b++) {
    var x = b * bw, y = f * fh;
    var gr = g.createLinearGradient(x, y, x + bw, y + fh);
    var v = 0.85 + r() * 0.3;
    gr.addColorStop(0, shade(tint, 1.15 * v)); gr.addColorStop(0.6, shade(tint, 0.8 * v)); gr.addColorStop(1, shade(tint, 0.6 * v));
    g.fillStyle = gr; g.fillRect(x, y, bw, fh);
    // diagonal sky streak so the pane reads as reflective glass, not paint
    g.save(); g.beginPath(); g.rect(x + 4, y + 4, bw - 8, fh * 0.78 - 4); g.clip();
    var sg = g.createLinearGradient(x, y, x + bw * 0.9, y + fh * 0.78);
    sg.addColorStop(0, 'rgba(235,245,255,0.20)'); sg.addColorStop(0.45, 'rgba(235,245,255,0.03)'); sg.addColorStop(0.62, 'rgba(235,245,255,0.13)'); sg.addColorStop(1, 'rgba(235,245,255,0)');
    g.fillStyle = sg; g.fillRect(x, y, bw, fh * 0.78);
    g.fillStyle = 'rgba(20,24,28,0.10)'; g.fillRect(x + 4, y + fh * 0.78 - 9, bw - 8, 5);   // faint grime line at the sill
    g.restore();
    // per-pane polish varies: some panes are mirrors, some are satin
    rg.fillStyle = ['#0a0a0a', '#141414', '#232323'][Math.floor(r() * 3)]; rg.fillRect(x + 4, y + 4, bw - 8, fh * 0.78 - 4);
    mg.fillStyle = '#ffffff'; mg.fillRect(x + 4, y + 4, bw - 8, fh * 0.78 - 4);
    if (lit(r)) { // night: warm office light behind this pane
      var c = r() < 0.7 ? 'rgba(255,214,150,' : 'rgba(190,220,255,';
      eg.fillStyle = c + (0.55 + r() * 0.45) + ')'; eg.fillRect(x + 4, y + 4, bw - 8, fh * 0.78 - 4);
    }
    // spandrel band (opaque) under each floor's glass
    g.fillStyle = shade(tint, 0.35); g.fillRect(x, y + fh * 0.78, bw, fh * 0.22);
  }
  // mullions + transoms
  g.fillStyle = '#9aa3ad';
  for (var i = 0; i <= bays; i++) g.fillRect(i * bw - 3, 0, 6, S);
  for (var j = 0; j <= fl; j++) { g.fillRect(0, j * fh - 3, S, 6); g.fillRect(0, j * fh + fh * 0.78 - 2, S, 4); }
  return { map: tex(a.c, true), emissiveMap: tex(e.c, true), roughnessMap: tex(ro.c), metalnessMap: tex(me.c), tileW: 12, tileH: FLOOR_M * 4 };
}
/* punched windows in a masonry wall: 2 bays x 2 floors, bay 3m */
function punchedFacade(S, seed, kind) {
  var a = cv(S), g = a.g, e = cv(S), eg = e.g, ro = cv(S), rg = ro.g, hgt = cv(S), hg = hgt.g, r = rng(seed);
  var bays = 2, fl = 2, bw = S / bays, fh = S / fl;
  eg.fillStyle = '#000'; eg.fillRect(0, 0, S, S);
  rg.fillStyle = '#ececec'; rg.fillRect(0, 0, S, S);
  hg.fillStyle = '#909090'; hg.fillRect(0, 0, S, S);
  if (kind === 'brick') {
    g.fillStyle = '#6f3a2b'; g.fillRect(0, 0, S, S);
    var bh = S / 48, bwid = S / 12;
    for (var row = 0; row < 48; row++) {
      var off = (row % 2) * bwid / 2;
      for (var col = -1; col < 13; col++) {
        var l = 26 + r() * 12, hue = 10 + r() * 10;
        g.fillStyle = 'hsl(' + hue + ',48%,' + l + '%)';
        g.fillRect(col * bwid + off + 1, row * bh + 1, bwid - 2, bh - 2);
      }
      hg.fillStyle = '#505050'; hg.fillRect(0, row * bh, S, 1.5);
      for (var c2 = -1; c2 < 13; c2++) hg.fillRect(c2 * bwid + off, row * bh, 1.5, bh);
    }
    g.fillStyle = 'rgba(190,180,170,0.35)';
    for (var row2 = 0; row2 < 48; row2++) g.fillRect(0, row2 * bh, S, 1);
  } else {
    var base = kind === 'stone' ? '#b9ab92' : '#9c9a94';
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    blotches(g, S, S, 25, seed + 5, 'rgba(0,0,0,0.07)', 20, 80);
    grain(g, S, S, 16, seed + 6);
    g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 2; hg.strokeStyle = '#555'; hg.lineWidth = 2;
    var pr = kind === 'stone' ? 8 : 4;
    for (var p = 0; p <= pr; p++) { var yy = p * S / pr; g.beginPath(); g.moveTo(0, yy); g.lineTo(S, yy); g.stroke(); hg.beginPath(); hg.moveTo(0, yy); hg.lineTo(S, yy); hg.stroke(); }
  }
  for (var f = 0; f < fl; f++) for (var b = 0; b < bays; b++) {
    var wx = b * bw + bw * 0.22, wy = f * fh + fh * 0.2, ww = bw * 0.56, wh = fh * 0.58;
    g.fillStyle = kind === 'brick' ? '#d9d2c4' : '#d3cfc6'; g.fillRect(wx - 6, wy - 6, ww + 12, wh + 14); // frame/lintel
    var gr = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
    gr.addColorStop(0, '#5a6b7c'); gr.addColorStop(0.5, '#27313c'); gr.addColorStop(1, '#151b22');
    g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
    g.fillStyle = '#d9d2c4'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + wh * 0.45, ww, 4);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(wx - 8, wy + wh + 8, ww + 16, 6); // sill shadow
    rg.fillStyle = '#1a1a1a'; rg.fillRect(wx, wy, ww, wh);
    hg.fillStyle = '#303030'; hg.fillRect(wx, wy, ww, wh); hg.fillStyle = '#c0c0c0'; hg.fillRect(wx - 6, wy + wh + 2, ww + 12, 6);
    if (lit(r, 0.4)) { eg.fillStyle = 'rgba(255,200,130,' + (0.6 + r() * 0.4) + ')'; eg.fillRect(wx, wy, ww, wh); }
  }
  return { map: tex(a.c, true), emissiveMap: tex(e.c, true), roughnessMap: tex(ro.c), normalMap: tex(normalFrom(hgt.c, 2.5)), tileW: 6, tileH: FLOOR_M * 2 };
}
/* ground-floor shopfronts: 2 shops per 12m tile, 4.5m tall */
function storefront(S, seed) {
  var a = cv(S, S / 2), g = a.g, e = cv(S, S / 2), eg = e.g, ro = cv(S, S / 2), rg = ro.g, r = rng(seed);
  var H = S / 2;
  g.fillStyle = '#1d2026'; g.fillRect(0, 0, S, H);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, S, H); rg.fillStyle = '#999'; rg.fillRect(0, 0, S, H);
  var shops = 2, sw = S / shops;
  for (var i = 0; i < shops; i++) {
    var x = i * sw;
    g.fillStyle = '#2b2f36'; g.fillRect(x, 0, sw, H * 0.2);       // sign band
    var hue = Math.floor(r() * 360);
    g.fillStyle = 'hsl(' + hue + ',45%,55%)'; g.fillRect(x + sw * 0.12, H * 0.05, sw * 0.76, H * 0.1);
    eg.fillStyle = 'hsla(' + hue + ',70%,60%,0.9)'; eg.fillRect(x + sw * 0.12, H * 0.05, sw * 0.76, H * 0.1);
    var gr = g.createLinearGradient(x, H * 0.22, x, H);
    gr.addColorStop(0, '#3d4a57'); gr.addColorStop(1, '#151a20');
    g.fillStyle = gr; g.fillRect(x + 8, H * 0.24, sw - 16, H * 0.72);
    // painted sky reflection: bright diagonal sweep + a horizon band, so the
    // shop glass mirrors the street even before the env map catches it
    g.save(); g.beginPath(); g.rect(x + 8, H * 0.24, sw - 16, H * 0.72); g.clip();
    var sg2 = g.createLinearGradient(x, H * 0.24, x + sw * 0.75, H);
    sg2.addColorStop(0, 'rgba(225,240,255,0.28)'); sg2.addColorStop(0.4, 'rgba(225,240,255,0.05)'); sg2.addColorStop(0.58, 'rgba(225,240,255,0.16)'); sg2.addColorStop(1, 'rgba(225,240,255,0)');
    g.fillStyle = sg2; g.fillRect(x, H * 0.24, sw, H * 0.72);
    g.fillStyle = 'rgba(255,214,150,0.10)'; g.fillRect(x + 8, H * 0.52, sw - 16, H * 0.07);
    g.restore();
    rg.fillStyle = '#0c0c0c'; rg.fillRect(x + 8, H * 0.24, sw - 16, H * 0.72);
    eg.fillStyle = 'rgba(255,220,170,' + (0.35 + r() * 0.4) + ')'; eg.fillRect(x + 8, H * 0.24, sw - 16, H * 0.72);
    g.fillStyle = '#0f1114'; g.fillRect(x + sw * 0.42, H * 0.3, sw * 0.16, H * 0.7); // door
    g.fillStyle = '#c9ced6'; g.fillRect(x + 6, H * 0.22, 4, H * 0.78); g.fillRect(x + sw - 10, H * 0.22, 4, H * 0.78);
  }
  return { map: tex(a.c, true), emissiveMap: tex(e.c, true), roughnessMap: tex(ro.c), tileW: 12, tileH: 4.5 };
}
function roof(S) {
  var a = cv(S), g = a.g;
  g.fillStyle = '#5b5c5f'; g.fillRect(0, 0, S, S); grain(g, S, S, 50, 51);
  blotches(g, S, S, 20, 52, 'rgba(0,0,0,0.15)', 10, 40);
  return { map: tex(a.c, true) };
}
function books(S) { // shelf of book spines (bookstore interior)
  var a = cv(S), g = a.g, r = rng(61), rows = 4, rh = S / rows;
  g.fillStyle = '#3a2412'; g.fillRect(0, 0, S, S);
  for (var row = 0; row < rows; row++) {
    var x = 4;
    while (x < S - 4) {
      var w = 6 + r() * 12, h = rh * (0.62 + r() * 0.3);
      g.fillStyle = 'hsl(' + Math.floor(r() * 360) + ',' + (30 + r() * 40) + '%,' + (25 + r() * 35) + '%)';
      g.fillRect(x, row * rh + rh - 8 - h, w, h);
      g.fillStyle = 'rgba(255,235,180,0.5)'; g.fillRect(x + 1, row * rh + rh - 8 - h * 0.7, w - 2, 2);
      x += w + 1;
    }
    g.fillStyle = '#5b3a1c'; g.fillRect(0, row * rh + rh - 8, S, 8);
  }
  return { map: tex(a.c, true) };
}

function shade(hex, k) {
  var c = new T.Color(hex); c.multiplyScalar(k);
  return '#' + c.getHexString();
}

/* Text sign (emissive panel). Returns texture + aspect. */
function signTexture(text, opt) {
  opt = opt || {};
  var h = opt.h || 128, font = opt.font || '700 ' + Math.round(h * 0.62) + 'px "Space Grotesk", "Segoe UI", Arial, sans-serif';
  var m = cv(8).g; m.font = font;
  var tw = Math.ceil(m.measureText(text).width) + h * 0.7;
  var w = 1; while (w < tw) w *= 2;
  var a = cv(w, h), g = a.g;
  if (opt.bg) { g.fillStyle = opt.bg; g.fillRect(0, 0, w, h); }
  if (opt.border) { g.strokeStyle = opt.border; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); }
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (opt.glow) { g.shadowColor = opt.glow; g.shadowBlur = h * 0.18; }
  g.fillStyle = opt.color || '#ffffff';
  g.fillText(text, w / 2, h * 0.54);
  var t = tex(a.c, true, false);
  return { tex: t, aspect: w / h, w: w, h: h };
}
/* Multi-line board (interior status wall). lines: [{text, color, size}] */
function boardTexture(lines, W, H) {
  var a = cv(W, H), g = a.g;
  g.fillStyle = '#070b12'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#2b3a52'; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8);
  var y = 40;
  lines.forEach(function (ln) {
    var size = ln.size || 34;
    g.font = (ln.bold ? '700 ' : '500 ') + size + 'px "Space Grotesk", "Segoe UI", Arial, sans-serif';
    g.fillStyle = ln.color || '#e8eef8'; g.textBaseline = 'top';
    wrap(g, String(ln.text || ''), 36, W - 72, size * 1.22).forEach(function (row) { if (y < H - size) { g.fillText(row, 36, y); } y += size * 1.22; });
    y += ln.gap || 10;
  });
  return tex(a.c, true, false);
}
function wrap(g, text, x, maxW, lh) {
  var words = text.split(/\s+/), rows = [], cur = '';
  words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { rows.push(cur); cur = w; } else cur = t; });
  if (cur) rows.push(cur);
  return rows.slice(0, 6);
}

export function makeTextures(quality) {
  var hi = quality === 'high', med = quality === 'medium', S = quality === 'low' ? 256 : 512;
  ANISO = hi ? 8 : med ? 4 : 2;
  return {
    S: S,
    asphalt: asphalt(S),
    sidewalk: concrete(S, 2, '#a7a59f', 21),
    plaza: concrete(S, 4, '#b8b3a8', 25),
    grass: grass(S),
    wood: wood(S),
    roof: roof(quality === 'low' ? 128 : 256),
    books: books(S),
    glass: [glassFacade(S, 101, '#4d6e8f'), glassFacade(S, 102, '#3d5a5e'), glassFacade(S, 103, '#6a7b8c')],
    brick: punchedFacade(S, 201, 'brick'),
    concrete: punchedFacade(S, 301, 'concrete'),
    stone: punchedFacade(S, 401, 'stone'),
    storefront: storefront(S, 501)
  };
}
export { signTexture, boardTexture, FLOOR_M, rng };
