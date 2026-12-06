/* Jadon's City props (2026-12-02).
   - 15 procedural car skins painted on 256x128 canvases (lazy, cached) and
     applySkin(), which gives the car body side-projected UVs (one cached clone
     per body geometry) and a cached per-skin paint material.
   - Van and box-truck variants with the same structure as city-car.js makeCar
     (userData.wheels / body / mats, wheels with userData.spin + front) so
     stepCar and the core's wheel spin/steer code drive them unchanged.
   - buildGasStation(): Zoom Gas forecourt, canopy with lights, 4 pumps, shop,
     price board. Static parts merged per material, materials shared.
   - makePickupModel(kind): small glowing collectibles, cached geometry.
   Nothing here touches document/window until a function is called. */
import * as THREE from 'three';
import { mergeGeometries } from '../utils/BufferGeometryUtils.js';
import { signTexture } from '../city/city-tex.js';
var T = THREE;
var CURB_H = 0.15;

/* ---------- small helpers ---------- */
function cv(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  var c = document.createElement('canvas'); c.width = w; c.height = h;
  var g = c.getContext && c.getContext('2d');
  return g ? { c: c, g: g } : null;
}
function canvasTex(c, repeat) {
  var t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/* merge after normalising every part to non-indexed position/normal/uv */
function merge(list) {
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var g = list[i]; if (!g) continue;
    if (g.index) g = g.toNonIndexed();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    Object.keys(g.attributes).forEach(function (k) { if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); });
    g.morphAttributes = {};
    out.push(g);
  }
  return out.length ? mergeGeometries(out) : null;
}
function box(cx, cy, cz, w, h, d) { var g = new T.BoxGeometry(w, h, d); g.translate(cx, cy, cz); return g; }
function cyl(cx, cy, cz, r0, r1, h, seg) { var g = new T.CylinderGeometry(r0, r1, h, seg || 16); g.translate(cx, cy, cz); return g; }
function sph(cx, cy, cz, r, w, hh) { var g = new T.SphereGeometry(r, w || 12, hh || 8); g.translate(cx, cy, cz); return g; }
function profile(pts) { var s = new T.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); return s; }
function extrudeSide(shape, width, bevel) {
  var g = new T.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6, steps: 1 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}
function std(o) { return new T.MeshStandardMaterial(o); }
function glowMat(color, k) { return std({ color: color, emissive: color, emissiveIntensity: k == null ? 0.8 : k, roughness: 0.35, metalness: 0.05 }); }

/* =====================================================================
   CAR SKINS
   ===================================================================== */
var W = 256, H = 128;
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function label(g, text, x, y, size, fill, stroke, lw) {
  g.font = '900 ' + size + 'px "Space Grotesk", "Arial Black", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (stroke) { g.lineJoin = 'round'; g.lineWidth = lw || 6; g.strokeStyle = stroke; g.strokeText(text, x, y); }
  g.fillStyle = fill; g.fillText(text, x, y);
}
function gloss(g) { // soft top highlight + bottom shade so flat paint reads as curved
  var gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.0)');
  gr.addColorStop(0.75, 'rgba(0,0,0,0.0)'); gr.addColorStop(1, 'rgba(0,0,0,0.28)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}
function star(g, x, y, r, fill) {
  g.beginPath();
  for (var i = 0; i < 10; i++) { var a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fillStyle = fill; g.fill();
}

var PAINTERS = {
  flames: function (g) {
    g.fillStyle = '#16194a'; g.fillRect(0, 0, W, H);
    var r = rng(5);
    [['#ff2d1a', 1], ['#ff8a1a', 0.78], ['#ffe14a', 0.52]].forEach(function (L) {
      g.fillStyle = L[0];
      for (var k = 0; k < 7; k++) {
        var y = 18 + k * 15 + (r() - 0.5) * 6, len = (110 + r() * 110) * L[1], th = (10 + r() * 7) * (0.6 + L[1] * 0.5);
        g.beginPath(); g.moveTo(-4, y - th);
        g.bezierCurveTo(len * 0.35, y - th * 1.4, len * 0.7, y - th * 0.2, len, y - th * 0.9 - r() * 8);
        g.bezierCurveTo(len * 0.8, y + th * 0.1, len * 0.5, y + th * 0.6, -4, y + th);
        g.closePath(); g.fill();
      }
    });
    gloss(g);
  },
  stripes: function (g) {
    g.fillStyle = '#1e6bff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff'; g.fillRect(0, 50, W, 9); g.fillRect(0, 69, W, 9);
    g.beginPath(); g.arc(W / 2, 64, 26, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
    g.lineWidth = 4; g.strokeStyle = '#0b2a6b'; g.stroke();
    label(g, '07', W / 2, 66, 30, '#0b2a6b');
    gloss(g);
  },
  dots: function (g) {
    g.fillStyle = '#ff5fa2'; g.fillRect(0, 0, W, H);
    for (var y = 0; y < 5; y++) for (var x = 0; x < 11; x++) {
      g.beginPath(); g.arc(x * 25 + (y % 2) * 12.5 + 6, y * 28 + 8, 8.5, 0, Math.PI * 2);
      g.fillStyle = (x + y) % 3 === 0 ? '#ffe45c' : '#ffffff'; g.fill();
    }
    gloss(g);
  },
  checker: function (g) {
    for (var y = 0; y < 8; y++) for (var x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#111216' : '#f4f4f0'; g.fillRect(x * 16, y * 16, 16, 16); }
    gloss(g);
  },
  rainbow: function (g) {
    var c = ['#ff3b3b', '#ff9a2e', '#ffe23d', '#4be36a', '#35b6ff', '#5b5bff', '#b85bff'];
    for (var i = 0; i < c.length; i++) { g.fillStyle = c[i]; g.fillRect(0, i * H / c.length, W, H / c.length + 1); }
    g.globalAlpha = 0.25; for (var k = 0; k < 12; k++) star(g, 10 + k * 22, 64 + Math.sin(k) * 40, 6, '#ffffff'); g.globalAlpha = 1;
    gloss(g);
  },
  camo: function (g) {
    g.fillStyle = '#7fb24a'; g.fillRect(0, 0, W, H);
    var r = rng(9), cols = ['#4e7d2e', '#a67c45', '#d8c690', '#2f4d22'];
    for (var k = 0; k < 34; k++) {
      var x = r() * W, y = r() * H, rr = 10 + r() * 18;
      g.beginPath();
      for (var a = 0; a < 9; a++) { var t = a / 9 * Math.PI * 2, q = rr * (0.7 + r() * 0.5); g.lineTo(x + Math.cos(t) * q * 1.4, y + Math.sin(t) * q); }
      g.closePath(); g.fillStyle = cols[k % 4]; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#1c2a14'; g.stroke();
    }
    gloss(g);
  },
  patrol: function (g) {
    g.fillStyle = '#f5f7fb'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1b2f7a'; g.fillRect(0, 70, W, 58);
    g.fillStyle = '#ffd23d'; g.fillRect(0, 66, W, 6);
    star(g, 40, 38, 20, '#ffd23d'); star(g, 40, 38, 12, '#1b2f7a');
    label(g, 'CITY PATROL', 150, 98, 26, '#ffffff', '#0b1540', 4);
    label(g, 'HELPERS', 150, 40, 18, '#1b2f7a');
    gloss(g);
  },
  taxi: function (g) {
    g.fillStyle = '#ffcc1a'; g.fillRect(0, 0, W, H);
    for (var x = 0; x < 32; x++) for (var y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, 58 + y * 8, 8, 8); }
    label(g, 'TAXI', W / 2, 34, 34, '#111', null);
    label(g, 'BEEP BEEP!', W / 2, 98, 18, '#111', null);
    gloss(g);
  },
  icecream: function (g) {
    g.fillStyle = '#c8f7ea'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ff9cc7';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, 22);
    for (var x = W; x >= 0; x -= 16) g.quadraticCurveTo(x - 8, 22 + ((x / 16) % 3 + 1) * 9, x - 16, 22);
    g.closePath(); g.fill();
    function cone(x, y, col) {
      g.fillStyle = '#e3a75a'; g.beginPath(); g.moveTo(x - 11, y); g.lineTo(x + 11, y); g.lineTo(x, y + 30); g.closePath(); g.fill();
      g.fillStyle = col; g.beginPath(); g.arc(x, y - 4, 13, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff4060'; g.beginPath(); g.arc(x + 2, y - 18, 4, 0, Math.PI * 2); g.fill();
    }
    cone(30, 72, '#ffffff'); cone(W - 30, 72, '#7a4a2a');
    label(g, 'ICE CREAM', W / 2, 62, 28, '#ff4f9a', '#ffffff', 6);
    label(g, 'yum yum yum', W / 2, 96, 16, '#3a8f7a');
    gloss(g);
  },
  pizza: function (g) {
    g.fillStyle = '#d7261e'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff'; g.fillRect(0, 100, W, 6);
    function slice(x, y) {
      g.fillStyle = '#f2b544'; g.beginPath(); g.moveTo(x - 16, y - 14); g.lineTo(x + 16, y - 14); g.lineTo(x, y + 20); g.closePath(); g.fill();
      g.fillStyle = '#b0451a'; g.fillRect(x - 17, y - 18, 34, 6);
      g.fillStyle = '#c4161c'; [[-6, -6], [5, -4], [0, 6]].forEach(function (p) { g.beginPath(); g.arc(x + p[0], y + p[1], 3.4, 0, Math.PI * 2); g.fill(); });
    }
    slice(28, 58); slice(W - 28, 58);
    label(g, 'PIZZA', W / 2, 50, 38, '#ffe24a', '#7a0d0a', 6);
    label(g, 'HOT & FAST', W / 2, 84, 17, '#ffffff');
    gloss(g);
  },
  dino: function (g) {
    g.fillStyle = '#3fae5a'; g.fillRect(0, 0, W, H);
    for (var y = -1; y < 9; y++) for (var x = -1; x < 18; x++) {
      var cx = x * 16 + (y % 2) * 8, cy = y * 14;
      g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI); g.fillStyle = y % 3 === 0 ? '#2e8a45' : '#56c46e'; g.fill();
      g.lineWidth = 1.6; g.strokeStyle = '#1e5e30'; g.stroke();
    }
    g.fillStyle = '#ff9d2e';
    for (var k = 0; k < 14; k++) { g.beginPath(); g.moveTo(k * 19, 12); g.lineTo(k * 19 + 9, 0); g.lineTo(k * 19 + 18, 12); g.closePath(); g.fill(); }
    gloss(g);
  },
  galaxy: function (g) {
    var gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#120a35'); gr.addColorStop(0.5, '#3b1470'); gr.addColorStop(1, '#0a1a4a');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    [['rgba(255,80,200,0.45)', 70, 50, 60], ['rgba(80,180,255,0.4)', 180, 80, 70], ['rgba(140,90,255,0.35)', 230, 30, 50]].forEach(function (n) {
      var rg = g.createRadialGradient(n[1], n[2], 0, n[1], n[2], n[3]); rg.addColorStop(0, n[0]); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    });
    var r = rng(3);
    for (var k = 0; k < 160; k++) { g.fillStyle = 'rgba(255,255,255,' + (0.4 + r() * 0.6) + ')'; var s = r() < 0.08 ? 2.2 : 1; g.fillRect(r() * W, r() * H, s, s); }
    for (var j = 0; j < 6; j++) star(g, r() * W, r() * H, 4 + r() * 3, '#fff6c8');
  },
  tiger: function (g) {
    g.fillStyle = '#ff8a1c'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffd9a0'; g.fillRect(0, 96, W, 32);
    var r = rng(17); g.fillStyle = '#151010';
    for (var k = 0; k < 15; k++) {
      var x = 8 + k * 17 + r() * 6, w = 4 + r() * 5;
      g.beginPath(); g.moveTo(x - w, -2); g.quadraticCurveTo(x + 10, H * 0.3, x - 4, H * (0.55 + r() * 0.25)); g.lineTo(x + w * 0.2, -2); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x + 4, H + 2); g.quadraticCurveTo(x - 6, H * 0.8, x + 2, H * (0.6 + r() * 0.15)); g.lineTo(x + 4 + w, H + 2); g.closePath(); g.fill();
    }
    gloss(g);
  },
  chrome: function (g) {
    var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, '#c9d2dc'); gr.addColorStop(0.5, '#8a96a6'); gr.addColorStop(0.55, '#e9eef4'); gr.addColorStop(1, '#6b7684');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  },
  neon: function (g) {
    g.fillStyle = '#07070f'; g.fillRect(0, 0, W, H);
    g.lineWidth = 3;
    g.strokeStyle = '#19f0ff'; g.beginPath(); g.moveTo(0, 60); g.lineTo(70, 60); g.lineTo(90, 40); g.lineTo(W, 40); g.stroke();
    g.strokeStyle = '#ff2fd0'; g.beginPath(); g.moveTo(0, 80); g.lineTo(120, 80); g.lineTo(140, 100); g.lineTo(W, 100); g.stroke();
    g.strokeStyle = '#b6ff3d'; g.beginPath(); g.moveTo(0, 20); g.lineTo(W, 20); g.stroke();
    label(g, 'ZAP', 190, 70, 30, '#ff2fd0');
  },
  lava: function (g) {
    g.fillStyle = '#2a0f0a'; g.fillRect(0, 0, W, H);
    var r = rng(21);
    for (var k = 0; k < 22; k++) {
      var x = r() * W, y = r() * H, rr = 8 + r() * 20, rg = g.createRadialGradient(x, y, 0, x, y, rr);
      rg.addColorStop(0, '#ffe36a'); rg.addColorStop(0.4, '#ff6a1a'); rg.addColorStop(1, 'rgba(120,20,0,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    }
    gloss(g);
  }
};

/* name, base colour (also the fallback when canvases are unavailable), painter,
   uv mode: 'read' keeps text readable on both sides, 'geo' keeps front-to-back
   direction (flames lick backwards on both sides). */
var SKIN_DEFS = [
  { name: 'Hot Flames', base: '#16194a', p: 'flames', uv: 'geo', turbo: true },
  { name: 'Racing Stripes', base: '#1e6bff', p: 'stripes' },
  { name: 'League Stripes', base: '#101418', p: 'stripes', turbo: true },   /* DADSUMMON PIECE: Jadon Street League Pro-division reward */
  { name: 'Polka Dots', base: '#ff5fa2', p: 'dots' },
  { name: 'Checkers', base: '#f4f4f0', p: 'checker' },
  { name: 'Rainbow', base: '#ffe23d', p: 'rainbow' },
  { name: 'Cartoon Camo', base: '#7fb24a', p: 'camo' },
  { name: 'City Patrol', base: '#f5f7fb', p: 'patrol' },
  { name: 'Taxi', base: '#ffcc1a', p: 'taxi' },
  { name: 'Ice Cream', base: '#c8f7ea', p: 'icecream' },
  { name: 'Pizza Delivery', base: '#d7261e', p: 'pizza' },
  { name: 'Dino Scales', base: '#3fae5a', p: 'dino' },
  { name: 'Galaxy', base: '#3b1470', p: 'galaxy', roughness: 0.2, metalness: 0.5 },
  { name: 'Tiger Stripes', base: '#ff8a1c', p: 'tiger', uv: 'geo' },
  { name: 'Chrome', base: '#c9d2dc', p: 'chrome', metalness: 1, roughness: 0.1 },
  { name: 'Neon Zap', base: '#07070f', p: 'neon', emissive: 1.1, roughness: 0.3, turbo: true },
  { name: 'Lava', base: '#2a0f0a', p: 'lava', emissive: 0.7, uv: 'geo', turbo: true }
];
var SKINS = null;
export function carSkins() {
  if (SKINS) return SKINS;
  SKINS = SKIN_DEFS.map(function (d) {
    var a = cv(W, H), tex = null;
    if (a) { PAINTERS[d.p](a.g); tex = canvasTex(a.c, false); }
    return { name: d.name, id: d.p, base: d.base, tex: tex, uv: d.uv || 'read', metalness: d.metalness, roughness: d.roughness, emissive: d.emissive || 0, turbo: !!d.turbo };
  });
  return SKINS;
}
export function skinByName(name) {
  var list = carSkins();
  for (var i = 0; i < list.length; i++) if (list[i].name === name || list[i].id === name) return list[i];
  return null;
}

/* side-projected UVs from the geometry's bounding box. Sides (|nx| big): u
   along the car length, v up the height. Tops: u along length, v across the
   width (mid band of the texture). Ends: edge column. */
var UVCACHE = new Map();   // source geometry -> { read, geo }
function projectedUV(src, mode) {
  var e = UVCACHE.get(src);
  if (!e) { e = {}; UVCACHE.set(src, e); }
  if (e[mode]) return e[mode];
  var g = src.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  g.computeBoundingBox();
  var bb = g.boundingBox, p = g.getAttribute('position'), n = g.getAttribute('normal');
  var zl = bb.min.z, zL = Math.max(1e-4, bb.max.z - bb.min.z), yl = bb.min.y, yL = Math.max(1e-4, bb.max.y - bb.min.y), xL = Math.max(1e-4, bb.max.x - bb.min.x), xc = (bb.max.x + bb.min.x) / 2;
  var uv = new Float32Array(p.count * 2);
  for (var i = 0; i < p.count; i++) {
    var x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i);
    var front = (bb.max.z - z) / zL;            // 0 at the nose
    var u, v;
    if (ny > 0.72) { u = front; v = 0.5 + (x - xc) / xL * 0.5; }
    else if (ny < -0.72) { u = front; v = 0.02; }
    else {
      v = (y - yl) / yL;
      u = (mode === 'geo' || nx >= 0) ? front : 1 - front;
    }
    uv[i * 2] = Math.min(0.998, Math.max(0.002, u)); uv[i * 2 + 1] = Math.min(0.998, Math.max(0.002, v));
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  e[mode] = g;
  return g;
}
var SKINMATS = new Map();  // baseMat.uuid + skin.name -> material
function skinMaterial(baseMat, skin) {
  var key = baseMat.uuid + '|' + skin.name;
  var m = SKINMATS.get(key);
  if (m) return m;
  m = baseMat.clone();
  if (skin.tex) { m.map = skin.tex; m.color.set(0xffffff); } else m.color.set(skin.base);
  if (skin.metalness != null) m.metalness = skin.metalness;
  if (skin.roughness != null) m.roughness = skin.roughness;
  if (skin.emissive) {
    if (skin.tex) { m.emissiveMap = skin.tex; m.emissive.set(0xffffff); } else m.emissive.set(skin.base);
    m.emissiveIntensity = skin.emissive;
  }
  m.needsUpdate = true;
  SKINMATS.set(key, m);
  return m;
}
function paintMeshes(carGroup) {
  var ud = carGroup.userData || {}, body = ud.body || carGroup, paint = ud.mats && ud.mats.paint, out = [];
  body.traverse(function (o) {
    if (!o.isMesh) return;
    var orig = o.userData._skinOrig;
    var mat = orig ? orig.mat : o.material;
    if (o.userData.paintable || (paint && mat === paint)) out.push(o);
  });
  return out;
}
/* skin: an entry of carSkins(), a skin name, or null to restore factory paint */
export function applySkin(carGroup, skin) {
  if (!carGroup) return;
  if (typeof skin === 'string') skin = skinByName(skin);
  paintMeshes(carGroup).forEach(function (m) {
    var o = m.userData._skinOrig || (m.userData._skinOrig = { geo: m.geometry, mat: m.material });
    if (!skin) { m.geometry = o.geo; m.material = o.mat; return; }
    m.geometry = skin.tex ? projectedUV(o.geo, skin.uv || 'read') : o.geo;
    m.material = skinMaterial(o.mat, skin);
  });
  carGroup.userData.skin = skin || null;
}

/* =====================================================================
   VANS + TRUCKS (same structure as city-car.js makeCar)
   ===================================================================== */
var WHEEL_GEO = {};
function wheelGeo(r) {
  var k = r.toFixed(3);
  if (WHEEL_GEO[k]) return WHEEL_GEO[k];
  var tire = new T.CylinderGeometry(r, r, 0.28, 22); tire.rotateZ(Math.PI / 2);
  var rim = new T.CylinderGeometry(r * 0.67, r * 0.67, 0.05, 14); rim.rotateZ(Math.PI / 2);
  var spoke = new T.BoxGeometry(0.06, r * 1.14, 0.07);
  return (WHEEL_GEO[k] = { tire: tire, rim: rim, spoke: spoke });
}
function addWheels(g, mats, list, r) {
  var wg = wheelGeo(r), wheels = [];
  list.forEach(function (p) {
    var w = new T.Group(); w.position.set(p[0], r, p[1]);
    var spin = new T.Group(); w.add(spin);
    var tire = new T.Mesh(wg.tire, mats.tire); tire.castShadow = true; spin.add(tire);
    var s = Math.sign(p[0]);
    var rim = new T.Mesh(wg.rim, mats.rim); rim.position.x = s * 0.13; spin.add(rim);
    var sp = new T.Mesh(wg.spoke, mats.rim); sp.position.x = s * 0.145; spin.add(sp);
    var sp2 = new T.Mesh(wg.spoke, mats.rim); sp2.position.x = s * 0.145; sp2.rotation.x = Math.PI / 2; spin.add(sp2);
    w.userData = { front: !!p[2], spin: spin };
    g.add(w); wheels.push(w);
  });
  return wheels;
}
function lightsGeo(frontZ, rearZ, y, xs, rearY) {
  var h = [], t = [];
  xs.forEach(function (x) { h.push(box(x, y, frontZ, 0.4, 0.14, 0.1)); t.push(box(x, rearY == null ? y : rearY, rearZ, 0.22, 0.42, 0.08)); });
  return { heads: merge(h), tails: merge(t) };
}

var VAN_GEO = null;
/* ~5.1 m cartoon delivery van, forward +z, wheels on y=0 */
export function vanGeometries() {
  if (VAN_GEO) return VAN_GEO;
  var body = extrudeSide(profile([
    [-2.45, 0.34], [-2.5, 0.55], [-2.5, 1.98], [-2.38, 2.1], [1.15, 2.1], [1.5, 1.98], [2.22, 1.22],
    [2.42, 1.02], [2.5, 0.66], [2.44, 0.38], [2.26, 0.3], [-2.26, 0.3]
  ]), 1.96, 0.1);
  // windscreen + cab side windows (one extrusion slightly wider than the body)
  var wind = extrudeSide(profile([[1.18, 1.28], [1.18, 1.9], [1.62, 1.9], [2.22, 1.28]]), 2.0, 0.1);
  var side = extrudeSide(profile([[-2.1, 1.42], [0.95, 1.42], [0.95, 1.88], [-2.1, 1.88]]), 2.0, 0.03);
  var rear = box(0, 1.6, -2.6, 1.5, 0.55, 0.04);
  var L = lightsGeo(2.58, -2.6, 0.82, [0.7, -0.7], 1.0);
  var under = box(0, 0.32, 0, 1.78, 0.18, 4.6);
  var bumper = merge([box(0, 0.42, 2.52, 2.0, 0.22, 0.16), box(0, 0.42, -2.55, 2.0, 0.22, 0.16)]);
  VAN_GEO = { body: body, cabin: merge([wind, side, rear]), heads: L.heads, tails: L.tails, under: under, bumper: bumper, wheels: [[0.92, 1.6, 1], [-0.92, 1.6, 1], [0.92, -1.55, 0], [-0.92, -1.55, 0]], r: 0.37, roofY: 2.2 };
  return VAN_GEO;
}
var TRUCK_GEO = null;
/* ~6.4 m box truck: rounded cab + tall cargo box (the box takes the skin too) */
export function truckGeometries() {
  if (TRUCK_GEO) return TRUCK_GEO;
  var cab = extrudeSide(profile([
    [1.0, 0.34], [1.0, 2.25], [1.12, 2.36], [1.95, 2.36], [2.6, 1.45], [3.1, 1.15], [3.2, 0.7], [3.12, 0.38], [2.9, 0.3], [1.1, 0.3]
  ]), 2.1, 0.1);
  var cargo = extrudeSide(profile([[-3.15, 0.62], [-3.15, 3.05], [0.85, 3.05], [0.85, 0.62]]), 2.36, 0.08);
  var wind = extrudeSide(profile([[1.85, 1.5], [1.85, 2.24], [1.98, 2.24], [2.58, 1.5]]), 2.14, 0.1);
  var sideWin = extrudeSide(profile([[1.25, 1.5], [1.72, 1.5], [1.72, 2.16], [1.25, 2.16]]), 2.14, 0.03);
  var chassis = merge([box(0, 0.48, -0.9, 1.7, 0.26, 4.6), box(0, 0.42, 3.15, 2.1, 0.22, 0.16), box(0, 0.5, -3.22, 2.2, 0.16, 0.14)]);
  var L = lightsGeo(3.27, -3.27, 0.78, [0.72, -0.72], 0.9);
  TRUCK_GEO = { body: merge([cab, cargo]), cabin: merge([wind, sideWin]), heads: L.heads, tails: L.tails, under: chassis, bumper: null, wheels: [[0.92, 2.15, 1], [-0.92, 2.15, 1], [0.92, -1.75, 0], [-0.92, -1.75, 0]], r: 0.42, roofY: 3.1 };
  return TRUCK_GEO;
}

/* toppers: 'icecream' giant cone, 'pizza' slice sign, 'patrol' cartoon light bar */
var TOPPER = {};
function topperParts(kind) {
  if (TOPPER[kind]) return TOPPER[kind];
  var parts = [];
  if (kind === 'icecream') {
    var cone = new T.ConeGeometry(0.42, 1.1, 18); cone.rotateX(Math.PI); cone.translate(0, 0.55, 0);
    parts.push({ g: cone, m: std({ color: 0xe3a75a, roughness: 0.8 }) });
    parts.push({ g: merge([sph(0, 1.2, 0, 0.5, 18, 12), sph(0.05, 1.68, 0, 0.4, 18, 12)]), m: std({ color: 0xffc1dc, roughness: 0.6 }) });
    parts.push({ g: sph(0.06, 2.12, 0.04, 0.12, 12, 8), m: glowMat(0xff2a4a, 0.4) });
  } else if (kind === 'pizza') {
    var s = new T.Shape(); s.moveTo(-0.9, 0.9); s.lineTo(0.9, 0.9); s.lineTo(0, -0.7); s.closePath();
    var slice = new T.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }); slice.translate(0, 0.9, -0.06);
    parts.push({ g: slice, m: std({ color: 0xf2b544, roughness: 0.7 }) });
    parts.push({ g: box(0, 1.84, 0, 1.95, 0.2, 0.2), m: std({ color: 0xb0451a, roughness: 0.8 }) });
    var pep = []; [[-0.35, 1.35], [0.3, 1.45], [0, 0.95], [0.1, 1.6]].forEach(function (p) { var c = new T.CylinderGeometry(0.13, 0.13, 0.04, 14); c.rotateX(Math.PI / 2); c.translate(p[0], p[1], 0.1); pep.push(c); var c2 = c.clone(); c2.translate(0, 0, -0.2); pep.push(c2); });
    parts.push({ g: merge(pep), m: std({ color: 0xc4161c, roughness: 0.6 }) });
    parts.push({ g: box(0, 0.2, 0, 0.12, 0.4, 0.12), m: std({ color: 0x333333, roughness: 0.5 }) });
  } else if (kind === 'patrol') {
    parts.push({ g: box(0, 0.08, 0, 1.3, 0.12, 0.34), m: std({ color: 0x1b1d22, roughness: 0.5 }) });
    parts.push({ g: box(-0.36, 0.24, 0, 0.54, 0.2, 0.28), m: glowMat(0x2f6bff, 1.4), flash: 'blue' });
    parts.push({ g: box(0.36, 0.24, 0, 0.54, 0.2, 0.28), m: glowMat(0xff2f4f, 1.4), flash: 'red' });
  }
  return (TOPPER[kind] = parts);
}

function makeBoxCar(geo, mats, opts) {
  opts = opts || {};
  var g = new T.Group();
  var body = new T.Group(); g.add(body);
  function add(geom, mat, shadow) { if (!geom) return null; var m = new T.Mesh(geom, mat); m.castShadow = !!shadow; m.receiveShadow = false; body.add(m); return m; }
  var paintMesh = add(geo.body, mats.paint, true); paintMesh.userData.paintable = true;
  add(geo.cabin, mats.glass, false); add(geo.under, mats.under, false);
  add(geo.bumper, mats.rim, false);
  add(geo.heads, mats.head, false); add(geo.tails, mats.tail, false);
  var flashers = [];
  if (opts.topper) {
    var top = new T.Group(); top.position.set(0, geo.roofY, opts.topperZ || 0);
    topperParts(opts.topper).forEach(function (p) { var m = new T.Mesh(p.g, p.m); m.castShadow = true; top.add(m); if (p.flash) flashers.push(m); });
    body.add(top);
  }
  var wheels = addWheels(g, mats, geo.wheels, geo.r);
  g.userData = { wheels: wheels, body: body, mats: mats, kind: opts.kind || 'van', flashers: flashers, wheelR: geo.r, length: geo === TRUCK_GEO ? 6.45 : 5.1, roofY: geo.roofY };
  return g;
}
/* opts: { topper: 'icecream'|'pizza'|'patrol' } */
export function makeVan(geo, mats, opts) {
  opts = opts || {}; opts.kind = opts.kind || 'van';
  if (opts.topper && opts.topperZ == null) opts.topperZ = -0.6;
  return makeBoxCar(geo || vanGeometries(), mats, opts);
}
export function makeTruck(geo, mats, opts) {
  opts = opts || {}; opts.kind = opts.kind || 'truck';
  if (opts.topper && opts.topperZ == null) opts.topperZ = -1.2;
  return makeBoxCar(geo || truckGeometries(), mats, opts);
}
/* ready-made themed variants; mats from city-car.js carMaterials() */
export function makeIceCreamTruck(mats) { var v = makeVan(vanGeometries(), mats, { kind: 'icecream', topper: 'icecream' }); applySkin(v, skinByName('icecream')); return v; }
export function makePizzaVan(mats) { var v = makeVan(vanGeometries(), mats, { kind: 'pizza', topper: 'pizza' }); applySkin(v, skinByName('pizza')); return v; }
export function makePatrolCar(makeCarFn, carGeo, mats) {
  var c = makeCarFn(carGeo, mats);
  var top = new T.Group(); top.position.set(0, 1.4, -0.25);
  var fl = [];
  topperParts('patrol').forEach(function (p) { var m = new T.Mesh(p.g, p.m); top.add(m); if (p.flash) fl.push(m); });
  c.userData.body.add(top); c.userData.flashers = fl; c.userData.kind = 'patrol';
  applySkin(c, skinByName('patrol'));
  return c;
}
/* blink cartoon light bars (call from the core's update with time) */
export function animateFlashers(carGroup, t) {
  var f = carGroup && carGroup.userData && carGroup.userData.flashers; if (!f || !f.length) return;
  var on = Math.floor(t * 4) % 2;
  for (var i = 0; i < f.length; i++) f[i].visible = (i % 2) === on;
}

/* =====================================================================
   GAS STATION
   ===================================================================== */
var GM = null;   // shared gas station materials
function gasMats(tex) {
  if (GM) return GM;
  GM = {
    slab: std({ color: 0xf4f5f2, roughness: 0.55 }),
    under: std({ color: 0xffffff, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.05 }),
    band: glowMat(0x3dff9e, 0.55),
    bandB: glowMat(0x1d6bff, 0.4),
    panel: std({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 1.6, roughness: 0.3 }),
    column: std({ color: 0xdfe5ea, roughness: 0.3, metalness: 0.6 }),
    island: std({ color: 0xffd23d, roughness: 0.6 }),
    pumpBody: std({ color: 0xff4f6a, roughness: 0.4, metalness: 0.1 }),
    pumpTrim: std({ color: 0xf6f7fb, roughness: 0.35 }),
    screen: std({ color: 0x0d2a1f, emissive: 0x3dff9e, emissiveIntensity: 0.9, roughness: 0.2 }),
    hose: std({ color: 0x15161a, roughness: 0.7 }),
    nozzle: std({ color: 0x2f6bff, roughness: 0.35, metalness: 0.3 }),
    wall: std({ color: 0xfff1d8, roughness: 0.85 }),
    wallStripe: std({ color: 0x1d6bff, roughness: 0.5 }),
    roof: std({ color: 0x3a3f46, roughness: 0.9 }),
    trim: std({ color: 0x2b2f35, roughness: 0.5, metalness: 0.4 }),
    glass: std({ color: 0x0c1218, metalness: 0.9, roughness: 0.06, emissive: 0xffd9a0, emissiveIntensity: 0.45 }),
    post: std({ color: 0x5a6270, roughness: 0.4, metalness: 0.7 }),
    hedge: std({ color: 0x4f7a32, roughness: 0.95 }),
    planter: std({ color: 0xb9b2a4, roughness: 0.9 }),
    bollard: std({ color: 0xffd23d, roughness: 0.5 }),
    ice: std({ color: 0x9fdcff, roughness: 0.4, emissive: 0x2a7aa8, emissiveIntensity: 0.25 }),
    paintW: std({ color: 0xf2f2ea, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lot: tex && tex.asphalt && tex.asphalt.map
      ? std({ map: tex.asphalt.map, normalMap: tex.asphalt.normalMap || null, roughnessMap: tex.asphalt.roughnessMap || null, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
      : std({ color: 0x3b3d42, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    store: tex && tex.storefront && tex.storefront.map
      ? std({ map: tex.storefront.map, roughnessMap: tex.storefront.roughnessMap || null, emissiveMap: tex.storefront.emissiveMap || null, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 1, metalness: 0.3 })
      : std({ color: 0x6a8aa8, roughness: 0.3, metalness: 0.5, emissive: 0xffd9a0, emissiveIntensity: 0.25 })
  };
  return GM;
}
function flatQuad(x0, z0, x1, z1, y, tile) {
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new T.Float32BufferAttribute([x0 / tile, -z1 / tile, x1 / tile, -z1 / tile, x1 / tile, -z0 / tile, x0 / tile, -z0 / tile], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
/* front wall quad in local +z facing, UVs in metres for the storefront tile (12 x 4.5) */
function facadeQuad(x0, x1, y0, y1, z) {
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute('normal', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  var w = (x1 - x0) / 12, v1 = (y1 - y0) / 4.5;
  g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, w, 0, w, v1, 0, v1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
var SIGNS = {};
function signPlane(text, h, opt) {
  var key = text + '|' + JSON.stringify(opt || {});
  var s = SIGNS[key] || (SIGNS[key] = signTexture(text, opt || {}));
  var mat = new T.MeshBasicMaterial({ map: s.tex, transparent: !(opt && opt.bg), toneMapped: false, side: T.DoubleSide });
  return new T.Mesh(new T.PlaneGeometry(h * s.aspect, h), mat);
}
var PRICE_TEX = null;
function priceBoardTex() {
  if (PRICE_TEX) return PRICE_TEX;
  var a = cv(256, 512); if (!a) return null;
  var g = a.g;
  var gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#0f1f3a'); gr.addColorStop(1, '#081022');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#3dff9e'; g.fillRect(0, 0, 256, 96);
  label(g, 'ZOOM', 128, 36, 44, '#08321d'); label(g, 'GAS', 128, 74, 30, '#08321d');
  var rows = [['NUGGETS', '2', '#ffd23d'], ['FRUIT PUNCH', '1', '#ff4f6a'], ['DOG TREATS', '1', '#ffb36b'], ['PAINT BALLS', '3', '#7fe3ff'], ['ZOOM FUEL', 'FREE', '#b6ff3d']];
  rows.forEach(function (r, i) {
    var y = 132 + i * 74;
    g.fillStyle = 'rgba(255,255,255,0.06)'; roundRect(g, 12, y - 30, 232, 62, 10); g.fill();
    g.font = '800 24px "Space Grotesk", Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#ffffff'; g.fillText(r[0], 24, y - 10);
    g.font = '900 30px "Courier New", monospace'; g.textAlign = 'right'; g.fillStyle = r[2];
    g.shadowColor = r[2]; g.shadowBlur = 10; g.fillText(r[1] === 'FREE' ? 'FREE!' : r[1] + ' COINS', 236, y + 14); g.shadowBlur = 0;
  });
  PRICE_TEX = canvasTex(a.c, false);
  return PRICE_TEX;
}
function faceRot(face) { return face === 'N' ? Math.PI : face === 'E' ? Math.PI / 2 : face === 'W' ? -Math.PI / 2 : 0; }

/* lm = { x, z, door:{face}, color, name }. Local frame: +z points at the
   street the door faces; the lot spans local -34..34. */
export function buildGasStation(lm, scene, tex, quality) {
  var low = quality === 'low';
  var M = gasMats(tex);
  var face = (lm.door && lm.door.face) || 'S';
  var rot = faceRot(face), cs = Math.cos(rot), sn = Math.sin(rot);
  function wx(x, z) { return lm.x + x * cs + z * sn; }
  function wz(x, z) { return lm.z - x * sn + z * cs; }
  var root = new T.Group(); root.position.set(lm.x, 0, lm.z); root.rotation.y = rot;
  root.name = 'gas:' + (lm.name || 'Zoom Gas');
  var parts = {};
  // look-alike materials share one draw call
  var ALIAS = { bollard: 'island', nozzle: 'bandB', hose: 'trim', pumpTrim: 'slab', planter: 'slab', under: 'slab' };
  function P(mat, g) { mat = ALIAS[mat] || mat; (parts[mat] || (parts[mat] = [])).push(g); }
  var solids = [];
  function solid(x, z, hw, hd, h, roof) {
    var swap = face === 'E' || face === 'W';
    solids.push({ x: wx(x, z), z: wz(x, z), hw: swap ? hd : hw, hd: swap ? hw : hd, h: h, id: 'gas', roof: !!roof });
  }
  var Y = CURB_H;

  // ---- forecourt (asphalt + painted bays) ----
  P('lot', flatQuad(-32, -4, 32, 33.6, Y + 0.02, 8));
  for (var b = 0; b < 5; b++) P('paintW', box(-30 + b * 3.2, Y + 0.035, -1.2, 0.12, 0.01, 5));       // parking bays by the shop
  for (var b2 = 0; b2 < 5; b2++) P('paintW', box(17 + b2 * 3.2, Y + 0.035, -1.2, 0.12, 0.01, 5));
  P('paintW', box(0, Y + 0.035, 21.5, 30, 0.01, 0.16));                                                  // stop line in front of the canopy

  // ---- canopy ----
  var CY = 5.4, CX = 13, CZ0 = 6, CZ1 = 19, cz = (CZ0 + CZ1) / 2;
  P('slab', box(0, CY + 0.45, cz, CX * 2, 0.9, CZ1 - CZ0));
  P('band', box(0, CY + 0.42, cz, CX * 2 + 0.3, 0.5, CZ1 - CZ0 + 0.3));
  P('bandB', box(0, CY - 0.02, cz, CX * 2 + 0.34, 0.1, CZ1 - CZ0 + 0.34));
  P('under', box(0, CY - 0.03, cz, CX * 2 - 0.2, 0.04, CZ1 - CZ0 - 0.2));
  for (var px = -10; px <= 10; px += 4) for (var pz = CZ0 + 1.8; pz < CZ1 - 1; pz += 3.2) P('panel', box(px, CY - 0.07, pz, 1.4, 0.05, 1.4));

  // ---- pump islands (2) with 2 pumps each, columns on the islands ----
  [-6, 6].forEach(function (ix) {
    P('island', box(ix, Y + 0.12, cz, 1.8, 0.24, CZ1 - CZ0 - 3));
    P('paintW', box(ix, Y + 0.245, cz, 1.9, 0.02, 0.2));
    [CZ0 + 1.2, CZ1 - 1.2].forEach(function (z) {
      P('column', cyl(ix, Y + CY / 2, z, 0.28, 0.32, CY, 14));
      P('band', cyl(ix, Y + 1.0, z, 0.34, 0.34, 0.25, 14));
    });
    [cz - 1.7, cz + 1.7].forEach(function (z) {
      var y0 = Y + 0.24;
      P('pumpBody', box(ix, y0 + 0.9, z, 0.95, 1.8, 0.62));
      P('pumpTrim', box(ix, y0 + 1.86, z, 1.05, 0.14, 0.7));
      P('pumpTrim', box(ix, y0 + 0.08, z, 1.05, 0.16, 0.7));
      P('screen', box(ix + 0.48, y0 + 1.35, z, 0.02, 0.36, 0.46));
      P('screen', box(ix - 0.48, y0 + 1.35, z, 0.02, 0.36, 0.46));
      [1, -1].forEach(function (s) {
        var hose = new T.TorusGeometry(0.42, 0.035, 6, 14, Math.PI * 1.1); hose.rotateY(Math.PI / 2); hose.translate(ix + s * 0.5, y0 + 1.0, z);
        P('hose', hose);
        P('nozzle', box(ix + s * 0.56, y0 + 0.62, z + 0.32, 0.1, 0.24, 0.12));
      });
      P('band', box(ix, y0 + 0.55, z, 0.97, 0.12, 0.64));
    });
    solid(ix, cz, 1.0, (CZ1 - CZ0 - 3) / 2, Y + 2.3, false);
  });
  // canopy columns as thin solids so the player does not walk through them
  [-6, 6].forEach(function (ix) { [CZ0 + 1.2, CZ1 - 1.2].forEach(function (z) { solid(ix, z, 0.35, 0.35, Y + CY, false); }); });
  // the canopy is NOT a solid (cars drive under it); it is exposed as lm.canopy with its underside y0
  var swapC = face === 'E' || face === 'W';
  var canopySolid = { x: wx(0, cz), z: wz(0, cz), hw: swapC ? (CZ1 - CZ0) / 2 + 0.2 : CX + 0.2, hd: swapC ? CX + 0.2 : (CZ1 - CZ0) / 2 + 0.2 };

  // ---- shop ----
  var SX = 10, SZ0 = -24, SZ1 = -8, SH = 4.8, sz = (SZ0 + SZ1) / 2;
  P('store', facadeQuad(-SX, SX, Y, Y + SH - 0.6, SZ1 + 0.01));
  // side + back walls (box without the front face is fine: front quad sits just outside)
  P('wall', box(0, Y + SH / 2, sz, SX * 2, SH, SZ1 - SZ0));
  P('wallStripe', box(0, Y + 0.45, sz, SX * 2 + 0.06, 0.5, SZ1 - SZ0 + 0.06));
  P('trim', box(0, Y + SH - 0.1, sz, SX * 2 + 0.5, 0.5, SZ1 - SZ0 + 0.5));            // parapet
  P('roof', box(0, Y + SH + 0.16, sz, SX * 2, 0.04, SZ1 - SZ0));
  P('band', box(0, Y + SH - 0.42, SZ1 + 0.28, SX * 2 + 0.5, 0.16, 0.06));               // glow strip under the parapet
  // little entrance awning + door
  P('slab', box(0, Y + 3.25, SZ1 + 1.1, 5, 0.22, 2.2));
  P('band', box(0, Y + 3.13, SZ1 + 2.2, 5.04, 0.1, 0.06));
  P('glass', box(0, Y + 1.4, SZ1 + 0.04, 2.6, 2.8, 0.06));
  P('trim', box(0, Y + 2.86, SZ1 + 0.06, 2.9, 0.12, 0.1));
  // roof units
  P('post', box(-5, Y + SH + 0.7, sz - 2, 2.4, 1.1, 1.8));
  P('post', box(4, Y + SH + 0.55, sz + 1, 1.6, 0.8, 1.6));
  solid(0, sz, SX + 0.3, (SZ1 - SZ0) / 2 + 0.3, Y + SH + 0.2, true);
  // bollards + ice chest + planters
  [-2.2, 2.2].forEach(function (x) { P('bollard', cyl(x, Y + 0.5, SZ1 + 2.6, 0.16, 0.16, 1.0, 10)); P('trim', cyl(x, Y + 1.02, SZ1 + 2.6, 0.17, 0.17, 0.06, 10)); });
  P('ice', box(6.5, Y + 0.65, SZ1 + 0.7, 2.2, 1.3, 1.0));
  P('trim', box(6.5, Y + 1.33, SZ1 + 0.7, 2.3, 0.08, 1.1));
  solid(6.5, SZ1 + 0.7, 1.15, 0.55, Y + 1.35, true);
  [[-31, 0], [31, 0]].forEach(function (p) {
    P('planter', box(p[0], Y + 0.3, 16, 1.6, 0.6, 30));
    P('hedge', box(p[0], Y + 0.85, 16, 1.3, 0.7, 29.4));
    solid(p[0], 16, 0.8, 15, Y + 1.2, true);
  });
  // air pump
  P('pumpBody', box(-12, Y + 0.6, -2.5, 0.6, 1.2, 0.5));
  P('hose', cyl(-12, Y + 1.25, -2.5, 0.05, 0.05, 0.1, 6));

  // ---- price pylon at the street corner ----
  var PX = -24, PZ = 28;
  P('post', box(PX - 1.05, Y + 3.2, PZ, 0.28, 6.4, 0.28));
  P('post', box(PX + 1.05, Y + 3.2, PZ, 0.28, 6.4, 0.28));
  P('band', box(PX, Y + 6.55, PZ, 2.6, 0.3, 0.5));
  P('trim', box(PX, Y + 4.25, PZ, 2.4, 4.3, 0.3));
  solid(PX, PZ, 1.3, 0.3, Y + 6.7, false);

  // posts that hold the rooftop ZOOM GAS letters
  [-3.2, 3.2].forEach(function (x) { P('post', box(x, Y + SH + 0.45, SZ1 + 0.2, 0.14, 0.7, 0.14)); });

  // ---- merge static parts per material ----
  var meshes = [];
  Object.keys(parts).forEach(function (k) {
    var g = merge(parts[k]); if (!g) return;
    var m = new T.Mesh(g, M[k]);
    m.castShadow = !low && k !== 'lot' && k !== 'paintW' && k !== 'panel' && k !== 'under';
    m.receiveShadow = !low && (k === 'lot' || k === 'slab' || k === 'island' || k === 'wall' || k === 'roof');
    root.add(m); meshes.push(m);
  });

  // ---- signs (textured planes) ----
  function addPlane(m, x, y, z, ry) { m.position.set(x, y, z); m.rotation.y = ry || 0; root.add(m); meshes.push(m); return m; }
  var pt = priceBoardTex();
  if (pt) {
    var boardMat = new T.MeshBasicMaterial({ map: pt, toneMapped: false });
    var bg = new T.PlaneGeometry(2.2, 4.1);
    addPlane(new T.Mesh(bg, boardMat), PX, Y + 4.25, PZ + 0.16, 0);
    addPlane(new T.Mesh(bg, boardMat), PX, Y + 4.25, PZ - 0.16, Math.PI);
  }
  try {
    var big = signPlane('ZOOM GAS', 1.3, { color: '#ffffff', glow: '#3DFF9E', h: 128 });
    addPlane(big, 0, Y + CY + 0.44, CZ1 + 0.2, 0);
    var big2 = signPlane('ZOOM GAS', 1.3, { color: '#ffffff', glow: '#3DFF9E', h: 128 });
    addPlane(big2, 0, Y + CY + 0.44, CZ0 - 0.2, Math.PI);
    var shopSign = signPlane('ZOOM GAS', 1.5, { color: '#3DFF9E', glow: '#3DFF9E', h: 128 });
    addPlane(shopSign, 0, Y + SH + 1.1, SZ1 + 0.3, 0);
    var snack = signPlane('SNACKS + PUNCH', 0.55, { color: '#ffd23d', glow: '#ff8a1c', h: 96 });
    addPlane(snack, 0, Y + 3.55, SZ1 + 2.24, 0);
    var name = lm.name && lm.name !== 'Zoom Gas' ? signPlane(String(lm.name).toUpperCase(), 0.5, { color: '#ffffff', h: 96 }) : null;
    if (name) addPlane(name, PX, Y + 7.1, PZ, 0);
  } catch (e) { /* signs need a canvas; geometry still stands */ }

  // ---- lights ----
  var light = null;
  if (!low) {
    light = new T.PointLight(0xfff4e0, 18, 26, 2);
    light.position.set(0, Y + CY - 0.6, cz); root.add(light);
  }
  scene.add(root);

  // ---- entrance / counter (world) ----
  lm.entrance = { x: wx(0, SZ1 + 2.6), z: wz(0, SZ1 + 2.6), face: face };
  lm.counter = { x: wx(0, sz - 3), z: wz(0, sz - 3) };
  lm.pumps = [];
  [-6, 6].forEach(function (ix) { [cz - 1.7, cz + 1.7].forEach(function (z) { lm.pumps.push({ x: wx(ix + (ix < 0 ? -1.6 : 1.6), z), z: wz(ix + (ix < 0 ? -1.6 : 1.6), z) }); }); });
  lm.canopy = { x: canopySolid.x, z: canopySolid.z, hw: canopySolid.hw, hd: canopySolid.hd, y0: Y + CY - 0.1, y1: Y + CY + 0.9 };

  var night = 0;
  return {
    group: root,
    solids: solids,
    meshes: meshes,
    canopy: lm.canopy,
    setNight: function (k) {
      night = k;
      M.panel.emissiveIntensity = 0.6 + k * 2.2;
      M.band.emissiveIntensity = 0.35 + k * 1.1;
      M.bandB.emissiveIntensity = 0.25 + k * 0.9;
      M.screen.emissiveIntensity = 0.6 + k * 0.8;
      M.store.emissiveIntensity = 0.2 + k * 1.0;
      M.glass.emissiveIntensity = 0.35 + k * 0.6;
      if (light) light.intensity = 6 + k * 30;
    },
    update: function (t) {
      // gentle "breathing" glow on the canopy band
      M.band.emissiveIntensity = (0.35 + night * 1.1) * (0.85 + 0.15 * Math.sin(t * 2.2));
    },
    dispose: function () { if (root.parent) root.parent.remove(root); }
  };
}

/* =====================================================================
   PICKUPS
   ===================================================================== */
export var PICKUP_KINDS = ['nuggets', 'punch', 'blaster', 'paint', 'coin', 'gem', 'treat'];
var PK = {};       // kind -> [{g, m}]
var PMAT = null;
function pmats() {
  if (PMAT) return PMAT;
  PMAT = {
    red: std({ color: 0xe5262e, roughness: 0.45 }),
    yellow: std({ color: 0xffd23d, roughness: 0.45 }),
    nugget: std({ color: 0xe0a046, roughness: 0.75 }),
    white: std({ color: 0xf8f8f4, roughness: 0.4 }),
    punch: std({ color: 0xff3b5c, roughness: 0.25, emissive: 0x7a0a1a, emissiveIntensity: 0.2 }),
    orange: std({ color: 0xff7a1a, roughness: 0.35 }),
    lime: std({ color: 0x7dff3a, roughness: 0.35 }),
    purple: std({ color: 0x8a4dff, roughness: 0.35 }),
    hopper: new T.MeshPhysicalMaterial({ color: 0x7fe3ff, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.55, clearcoat: 1 }),
    dark: std({ color: 0x24262c, roughness: 0.5 }),
    jar: new T.MeshPhysicalMaterial({ color: 0xdff6ff, roughness: 0.05, transparent: true, opacity: 0.4, clearcoat: 1, depthWrite: false }),
    pink: std({ color: 0xff4fb0, roughness: 0.3, emissive: 0xff4fb0, emissiveIntensity: 0.25 }),
    cyan: std({ color: 0x35d6ff, roughness: 0.3, emissive: 0x35d6ff, emissiveIntensity: 0.25 }),
    gold: std({ color: 0xffc83a, metalness: 1, roughness: 0.22, emissive: 0x6a4a00, emissiveIntensity: 0.35 }),
    gem: std({ color: 0x3ff2ff, metalness: 0.2, roughness: 0.05, emissive: 0x0a8aa8, emissiveIntensity: 0.6, flatShading: true }),
    bone: std({ color: 0xf3e3c2, roughness: 0.7 })
  };
  return PMAT;
}
var RING_COL = { nuggets: 0xffc83a, punch: 0xff3b5c, blaster: 0x7dff3a, paint: 0xff4fb0, coin: 0xffd84a, gem: 0x3ff2ff, treat: 0xffb36b };
var RING_GEO = null, RING_GEO2 = null, RINGMAT = {};
function pickupParts(kind) {
  if (PK[kind]) return PK[kind];
  var m = pmats(), out = [];
  function add(mat, list) { var g = merge(list); if (g) out.push({ g: g, m: m[mat] }); }
  if (kind === 'nuggets') {
    var carton = new T.CylinderGeometry(0.2, 0.15, 0.3, 4, 1, false); carton.rotateY(Math.PI / 4); carton.scale(1, 1, 0.65);
    add('red', [carton]);
    add('yellow', [box(0, 0.02, 0.1, 0.22, 0.08, 0.02), box(0, 0.02, -0.1, 0.22, 0.08, 0.02)]);
    var nugs = [], r = rng(4);
    for (var i = 0; i < 6; i++) { var n = new T.IcosahedronGeometry(0.075, 1); n.scale(1.25, 0.8, 1); n.rotateY(r() * 3); n.translate((r() - 0.5) * 0.2, 0.16 + r() * 0.08, (r() - 0.5) * 0.1); nugs.push(n); }
    add('nugget', nugs);
  } else if (kind === 'punch') {
    add('punch', [cyl(0, 0, 0, 0.13, 0.095, 0.34, 20)]);
    add('white', [cyl(0, 0.18, 0, 0.14, 0.14, 0.03, 20), cyl(0, -0.05, 0, 0.122, 0.11, 0.06, 20)]);
    var straw = cyl(0.04, 0.32, 0, 0.018, 0.018, 0.3, 8);
    var bend = cyl(0, 0, 0, 0.018, 0.018, 0.1, 8); bend.rotateZ(-0.9); bend.translate(0.08, 0.49, 0);
    add('lime', [straw, bend]);
  } else if (kind === 'blaster') {
    // chunky toy: round orange body, lime barrel, clear hopper of balls, orange safety tip
    var bodyG = new T.CapsuleGeometry(0.1, 0.26, 4, 12); bodyG.rotateX(Math.PI / 2);
    add('purple', [bodyG, box(0, -0.13, -0.08, 0.08, 0.2, 0.1)]);
    var barrel = cyl(0, 0, 0, 0.05, 0.05, 0.26, 14); barrel.rotateX(Math.PI / 2); barrel.translate(0, 0.02, 0.26);
    add('lime', [barrel, box(0, -0.06, 0.02, 0.05, 0.06, 0.12)]);
    var tip = cyl(0, 0, 0, 0.065, 0.065, 0.06, 14); tip.rotateX(Math.PI / 2); tip.translate(0, 0.02, 0.4);
    add('orange', [tip, cyl(0, 0.12, -0.02, 0.03, 0.03, 0.06, 8)]);
    add('hopper', [sph(0, 0.2, -0.02, 0.09, 14, 10)]);
    add('pink', [sph(0.03, 0.18, 0, 0.03), sph(-0.03, 0.2, -0.04, 0.03)]);
    add('cyan', [sph(0, 0.23, 0.01, 0.03), sph(-0.02, 0.16, 0.02, 0.03)]);
    var guard = new T.TorusGeometry(0.05, 0.012, 6, 12, Math.PI); guard.rotateZ(Math.PI); guard.rotateY(Math.PI / 2); guard.translate(0, -0.1, 0.04);
    add('dark', [guard]);
  } else if (kind === 'paint') {
    add('jar', [cyl(0, 0, 0, 0.13, 0.13, 0.3, 20)]);
    add('purple', [cyl(0, 0.17, 0, 0.14, 0.14, 0.06, 20)]);
    add('pink', [sph(-0.05, -0.08, 0.03, 0.05), sph(0.04, 0.02, -0.04, 0.05)]);
    add('cyan', [sph(0.05, -0.08, 0.02, 0.05), sph(-0.03, 0.05, 0.03, 0.05)]);
    add('yellow', [sph(0, -0.06, -0.06, 0.05), sph(0.02, 0.09, 0.04, 0.05)]);
  } else if (kind === 'coin') {
    var c = cyl(0, 0, 0, 0.2, 0.2, 0.05, 28); c.rotateX(Math.PI / 2);
    var rim = new T.TorusGeometry(0.2, 0.025, 8, 28);
    var s = new T.Shape();
    for (var k = 0; k < 10; k++) { var a = k / 10 * Math.PI * 2, rr = k % 2 ? 0.045 : 0.1; var x = Math.sin(a) * rr, y = Math.cos(a) * rr; if (k) s.lineTo(x, y); else s.moveTo(x, y); }
    var st = new T.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }); st.translate(0, 0, -0.035);
    add('gold', [c, rim, st]);
  } else if (kind === 'gem') {
    var gm = new T.OctahedronGeometry(0.17, 0); gm.scale(1, 1.45, 1);
    add('gem', [gm]);
  } else if (kind === 'treat') {
    var shaft = cyl(0, 0, 0, 0.05, 0.05, 0.34, 12); shaft.rotateZ(Math.PI / 2);
    add('bone', [shaft, sph(0.18, 0.045, 0, 0.07), sph(0.18, -0.045, 0, 0.07), sph(-0.18, 0.045, 0, 0.07), sph(-0.18, -0.045, 0, 0.07)]);
  }
  return (PK[kind] = out);
}
export function makePickupModel(kind) {
  if (!RING_COL[kind]) kind = 'coin';
  var grp = new T.Group(); grp.name = 'pickup:' + kind;
  var spin = new T.Group(); spin.position.y = 0.42; grp.add(spin);
  pickupParts(kind).forEach(function (p) { var m = new T.Mesh(p.g, p.m); m.castShadow = true; spin.add(m); });
  if (!RING_GEO) {
    RING_GEO = new T.RingGeometry(0.26, 0.34, 40); RING_GEO.rotateX(-Math.PI / 2);
    RING_GEO2 = new T.CircleGeometry(0.34, 32); RING_GEO2.rotateX(-Math.PI / 2);
  }
  var rm = RINGMAT[kind] || (RINGMAT[kind] = {
    ring: new T.MeshBasicMaterial({ color: RING_COL[kind], transparent: true, opacity: 0.9, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }),
    disc: new T.MeshBasicMaterial({ color: RING_COL[kind], transparent: true, opacity: 0.22, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })
  });
  var ring = new T.Mesh(RING_GEO, rm.ring); ring.position.y = 0.03; ring.renderOrder = 2; grp.add(ring);
  var disc = new T.Mesh(RING_GEO2, rm.disc); disc.position.y = 0.025; disc.renderOrder = 2; grp.add(disc);
  grp.userData = { kind: kind, spin: spin, ring: ring, baseY: 0.42 };
  return grp;
}
/* optional idle animation: spin + bob + ring pulse */
export function animatePickup(model, t) {
  var u = model && model.userData; if (!u || !u.spin) return;
  u.spin.rotation.y = t * 2.2;
  u.spin.position.y = u.baseY + Math.sin(t * 2.6 + model.id) * 0.06;
  var s = 1 + Math.sin(t * 4 + model.id) * 0.08; u.ring.scale.set(s, 1, s);
}
