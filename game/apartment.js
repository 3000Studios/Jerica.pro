/* Jerica's Apartment — JC-P3-06 (apartment worker).
   A NEW enterable interior in District 1, built like the Crystal Cafe:
   real walls with a real door gap (no teleport, no fake door), real
   floor/ceiling, detailed procedural furniture, and a decorate mode.
   ES module. Node-safe: every document/window access is guarded and
   init() never throws (fail soft, game stays playable).
   Canvas textures use ONLY fillRect / clearRect / fillText /
   createLinearGradient, matching the harness canvas stub. */
import * as THREE from '/lib/three.module.min.js';

/* ---------------- layout (pure data, Node-testable) ----------------
   Free plot east of the cafe, south of the ARCADE, clear of the
   streets (|x|<6 N-S, |z|<6 E-W), lamps, benches, planters and spawn:
   ARCADE footprint x 30..42, z -6..10 (5 m gap north); cafe ends x 28
   (2 m gap west); HOTEL far north. Door on the WEST face so it reads
   from the plaza / spawn approach. */
export var APARTMENT = {
  minX: 30, maxX: 42, minZ: 15, maxZ: 25,
  doorX: 30, doorZ: 20, doorHalf: 1.0, /* door gap in the west wall */
  wallH: 4.5, roofH: 5.5
};

export function insideApartment(x, z) {
  var a = APARTMENT;
  return x > a.minX + 0.4 && x < a.maxX - 0.4 && z > a.minZ + 0.4 && z < a.maxZ - 0.4;
}

export function getDoor() {
  return { x: APARTMENT.doorX, z: APARTMENT.doorZ, half: APARTMENT.doorHalf, face: 'west' };
}

/* Wall paint palette (interior liner colour) + flooring choices. */
export var WALL_PAINTS = {
  pink: '#ffd9f2', lavender: '#dccdea', mint: '#c8f0d0',
  sky: '#c8e4ff', peach: '#ffe0c8', butter: '#fff3c8'
};
export var FLOORINGS = ['wood', 'tile', 'carpet'];

/* Room themes (JC-BUILD T3): one-tap presets over the existing
   wall-paint + flooring system — a theme is just a named wall/floor
   pair, persisted as save.apartment.theme alongside the pair it
   sets, so nothing about the decorate architecture changes. */
export var ROOM_THEMES = {
  classic: { name: 'Classic Pink', emoji: '🩷', wall: 'pink', floor: 'wood' },
  sunset: { name: 'Sunset Peach', emoji: '🌇', wall: 'peach', floor: 'wood' },
  ocean: { name: 'Ocean Sky', emoji: '🌊', wall: 'sky', floor: 'tile' },
  garden: { name: 'Garden Mint', emoji: '🌿', wall: 'mint', floor: 'carpet' }
};

export function themeById(id) {
  return (typeof id === 'string' && ROOM_THEMES[id]) ? ROOM_THEMES[id] : null;
}

/* Apply a theme to a save's apartment record (sets theme + wall +
   floor together). Pure — unit-tested. Returns false on a bad id. */
export function applyThemeToSave(save, themeId) {
  var theme = themeById(themeId);
  if (!theme || !save || typeof save !== 'object') return false;
  if (!save.apartment || typeof save.apartment !== 'object') save.apartment = {};
  save.apartment.theme = themeId;
  save.apartment.wall = theme.wall;
  save.apartment.floor = theme.floor;
  return true;
}

/* Decorate-mode catalog. solid = gets a collider rect; the rest are
   walk-through decor. Poster snaps to the nearest interior wall. */
export var CATALOG = [
  { type: 'plant', name: 'Plant', emoji: '🌱', solid: false },
  { type: 'lamp', name: 'Floor lamp', emoji: '💡', solid: false },
  { type: 'poster', name: 'Poster', emoji: '🖼️', solid: false },
  { type: 'rug', name: 'Rug', emoji: '🟣', solid: false },
  { type: 'chair', name: 'Chair', emoji: '🪑', solid: true },
  { type: 'bookshelf', name: 'Bookshelf', emoji: '📚', solid: true },
  { type: 'table', name: 'Side table', emoji: '🛋️', solid: true },
  { type: 'cushion', name: 'Cushion', emoji: '🟠', solid: false }
];

var DEFAULT_APARTMENT = {
  wall: 'pink', floor: 'wood',
  items: [
    { id: 'apt-default-plant', type: 'plant', x: 32.5, z: 17.5, ry: 0 },
    { id: 'apt-default-lamp', type: 'lamp', x: 40.6, z: 16.2, ry: 0 },
    { id: 'apt-default-poster', type: 'poster', x: 36, z: 15.55, ry: 0 }
  ]
};

/* Fixed furniture colliders (match the meshes built in buildInterior).
   These never change, so getColliders() can return them pre-init. */
var FIXED_COLLIDERS = (function () {
  var a = APARTMENT, t = 0.4, out = [];
  /* west wall (x = minX) with the door gap around doorZ */
  out.push({ minX: a.minX - t / 2, maxX: a.minX + t / 2, minZ: a.minZ, maxZ: a.doorZ - a.doorHalf });
  out.push({ minX: a.minX - t / 2, maxX: a.minX + t / 2, minZ: a.doorZ + a.doorHalf, maxZ: a.maxZ });
  /* east + north + south walls */
  out.push({ minX: a.maxX - t / 2, maxX: a.maxX + t / 2, minZ: a.minZ, maxZ: a.maxZ });
  out.push({ minX: a.minX, maxX: a.maxX, minZ: a.minZ - t / 2, maxZ: a.minZ + t / 2 });
  out.push({ minX: a.minX, maxX: a.maxX, minZ: a.maxZ - t / 2, maxZ: a.maxZ + t / 2 });
  /* fixed furniture: bed, desk, bookshelf, kitchen counter, TV stand */
  out.push({ minX: 38.2, maxX: 40.4, minZ: 16.4, maxZ: 18.0 }); /* bed */
  out.push({ minX: 38.3, maxX: 40.3, minZ: 22.75, maxZ: 23.65 }); /* desk */
  out.push({ minX: 32.8, maxX: 35.2, minZ: 15.35, maxZ: 15.85 }); /* bookshelf */
  out.push({ minX: 30.7, maxX: 32.5, minZ: 23.8, maxZ: 24.6 }); /* kitchen counter */
  out.push({ minX: 41.1, maxX: 41.7, minZ: 19.0, maxZ: 21.0 }); /* TV stand */
  return out;
})();

/* Footprint (half-extents) of each placeable solid type, for colliders
   and overlap checks. */
var SOLID_SIZE = { chair: [0.35, 0.35], bookshelf: [1.2, 0.3], table: [0.45, 0.45] };

/* Live module state (null until init). */
var S = null;

/* Full collider list: fixed walls/furniture + solid placed decor.
   The coordinator should re-call this after every decorate change
   (place/move/remove) and merge it into G.colliders. */
export function getColliders() {
  var out = FIXED_COLLIDERS.slice();
  if (S) {
    S.decor.forEach(function (d) {
      var sz = SOLID_SIZE[d.type];
      if (!sz) return;
      out.push({
        minX: d.x - sz[0], maxX: d.x + sz[0],
        minZ: d.z - sz[1], maxZ: d.z + sz[1]
      });
    });
  }
  return out;
}

/* ---------------- small helpers ---------------- */
function shadeHex(hex, k) {
  var n = parseInt(hex.slice(1), 16);
  var r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * k)));
  var g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * k)));
  var b = Math.min(255, Math.max(0, Math.round((n & 255) * k)));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/* Canvas texture or null when there is no document (Node harness). */
function canvasTex(w, h, draw, rx, ry) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  try {
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (rx) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(rx, ry); }
    return tex;
  } catch (e) { return null; }
}
function mat(color, rough) {
  return new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.9 : rough, metalness: 0.05 });
}
function std(color, rough, extra) {
  var m = new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.85 : rough, metalness: 0.05 });
  if (extra) for (var k in extra) m[k] = extra[k];
  return m;
}

/* ---------------- procedural textures ---------------- */
function plasterTex(base) {
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(53);
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    var i;
    for (i = 0; i < 900; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
      g.fillRect(rng() * 256, rng() * 256, 2, 2);
    }
    g.fillStyle = shadeHex(base, 0.75);
    g.fillRect(0, 0, 256, 6); g.fillRect(0, 250, 256, 6);
  });
}
function woodFloorTex() {
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(131);
    var tones = ['#b07a45', '#c08a52', '#a06a38', '#bb8a58'];
    var i, r;
    for (r = 0; r < 8; r++) {
      g.fillStyle = tones[r % tones.length];
      g.fillRect(0, r * 32, 256, 32);
      g.fillStyle = 'rgba(60,30,15,0.6)';
      g.fillRect(0, r * 32, 256, 2);
      var off = (r % 2) ? 128 : 0;
      g.fillRect(off, r * 32, 2, 32);
      for (i = 0; i < 6; i++) {
        g.fillStyle = 'rgba(90,45,25,0.30)';
        g.fillRect(rng() * 256, r * 32 + 4 + rng() * 22, 14 + rng() * 22, 2);
      }
    }
  }, 4, 3);
}
function tileFloorTex() {
  return canvasTex(256, 256, function (g) {
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? '#c8b8e8' : '#f0e8ff';
        g.fillRect(j * 64, i * 64, 64, 64);
        g.fillStyle = (i + j) % 2 ? '#ff9ecf' : '#b78cff';
        g.fillRect(j * 64 + 28, i * 64 + 28, 8, 8);
      }
    }
    g.fillStyle = '#7b2fbe';
    for (i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, 256); g.fillRect(0, i * 64 - 1, 256, 2); }
  }, 4, 3);
}
function carpetTex() {
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(137);
    g.fillStyle = '#ff8fd0'; g.fillRect(0, 0, 256, 256);
    var i;
    for (i = 0; i < 2400; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(123,47,190,0.12)';
      g.fillRect(rng() * 256, rng() * 256, 3, 3);
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (i = 0; i < 4; i++) { g.fillRect(0, i * 64 + 30, 256, 2); g.fillRect(i * 64 + 30, 0, 2, 256); }
  }, 4, 3);
}
function signTex(line1, line2, color) {
  return canvasTex(512, 128, function (g) {
    g.clearRect(0, 0, 512, 128);
    g.font = '900 52px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = color; g.shadowBlur = 20;
    g.fillStyle = color;
    g.fillText(line1, 256, 34);
    g.fillText(line2, 256, 92);
    g.shadowBlur = 0; g.fillStyle = '#ffffff';
    g.fillText(line1, 256, 34);
    g.fillText(line2, 256, 92);
  });
}
function posterTex(title, bg, fg) {
  return canvasTex(256, 320, function (g) {
    g.fillStyle = bg; g.fillRect(0, 0, 256, 320);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(0, 0, 256, 14); g.fillRect(0, 306, 256, 14);
    g.fillStyle = fg; g.font = '900 44px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(title, 128, 90);
    g.font = '700 24px system-ui, sans-serif';
    g.fillText('★ JERICA ★', 128, 140);
    var cols = ['#ff5da2', '#ffd21f', '#7fd4ff', '#5da85f', '#ffffff'];
    var i;
    for (i = 0; i < 5; i++) { g.fillStyle = cols[i]; g.fillRect(28 + i * 42, 200, 34, 60); }
    g.fillStyle = fg; g.font = '700 22px system-ui, sans-serif';
    g.fillText('DIAMOND DOWNTOWN', 128, 290);
  });
}
function tvScreenTex() {
  return canvasTex(256, 144, function (g) {
    g.fillStyle = '#1a1030'; g.fillRect(0, 0, 256, 144);
    g.fillStyle = '#ff5da2'; g.fillRect(0, 0, 256, 10);
    g.fillStyle = '#ffffff'; g.font = '900 32px system-ui, sans-serif';
    g.textAlign = 'center'; g.fillText('JERICA TV', 128, 56);
    g.font = '700 18px system-ui, sans-serif'; g.fillStyle = '#ffd9a0';
    g.fillText('CARTOONS · MUSIC · GAMES', 128, 88);
    var cols = ['#ff5da2', '#7b2fbe', '#ffd21f', '#7fd4ff', '#5da85f'];
    var i;
    for (i = 0; i < 5; i++) { g.fillStyle = cols[i]; g.fillRect(28 + i * 42, 108, 34, 18); }
  });
}

/* ---------------- furniture builders ----------------
   All geometry is shared/reused where possible (one BoxGeometry per
   size class would be ideal; here each piece is a handful of boxes —
   the whole apartment is ~120 meshes, same order as the cafe). */
function box(w, h, d, material, x, y, z, parent, shadow) {
  var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  if (shadow !== false) { m.castShadow = true; m.receiveShadow = true; }
  parent.add(m);
  return m;
}

function buildPlant(x, z, parent, scale) {
  var s = scale || 1;
  var g = new THREE.Group(); g.position.set(x, 0, z);
  var pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.16 * s, 0.3 * s, 10), std('#ff5da2', 0.7));
  pot.position.y = 0.15 * s; pot.castShadow = true; g.add(pot);
  var shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34 * s, 1), std('#3f8f4f', 1));
  shrub.position.y = 0.55 * s; shrub.castShadow = true; g.add(shrub);
  var shrub2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 * s, 1), std('#5da85f', 1));
  shrub2.position.set(0.2 * s, 0.45 * s, 0.1 * s); g.add(shrub2);
  var bloom = new THREE.Mesh(new THREE.SphereGeometry(0.08 * s, 8, 6),
    std('#ff5da2', 0.4, { emissive: '#ff5da2', emissiveIntensity: 0.5 }));
  bloom.position.set(-0.12 * s, 0.82 * s, 0.12 * s); g.add(bloom);
  parent.add(g);
  return g;
}

function buildLamp(x, z, parent) {
  var g = new THREE.Group(); g.position.set(x, 0, z);
  var metal = std('#2a2438', 0.45, { metalness: 0.6 });
  var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.6, 8), metal);
  pole.position.y = 0.8; pole.castShadow = true; g.add(pole);
  var base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.06, 10), metal);
  base.position.y = 0.03; g.add(base);
  var shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.3, 10, 1, true),
    std('#ffb3d9', 0.6, { side: THREE.DoubleSide }));
  shade.position.y = 1.7; g.add(shade);
  var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8),
    std('#ffd9f2', 0.3, { emissive: '#ffd9a0', emissiveIntensity: 1.6 }));
  bulb.position.y = 1.62; g.add(bulb);
  parent.add(g);
  return g;
}

function buildPosterMesh(title, bg, fg) {
  var g = new THREE.Group();
  box(1.1, 1.4, 0.06, std('#3a2a4a', 0.8), 0, 0, 0, g, false);
  var tex = posterTex(title, bg, fg);
  var m = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.25),
    tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })
        : std(bg, 0.85));
  m.position.z = 0.04; g.add(m);
  return g;
}

function buildBookshelfMesh() {
  var g = new THREE.Group();
  var wood = std('#8a5a3a', 0.8);
  box(2.4, 1.9, 0.5, wood, 0, 0.95, 0, g);
  var shelfCols = ['#ff5da2', '#ffd21f', '#7fd4ff', '#5da85f', '#b78cff', '#ff8fb0'];
  var row, i;
  for (row = 0; row < 3; row++) {
    box(2.2, 0.05, 0.42, std('#6e4527', 0.8), 0, 0.55 + row * 0.55, 0.02, g, false);
    for (i = 0; i < 7; i++) {
      box(0.16, 0.34 + ((i * 7 + row * 3) % 3) * 0.06, 0.3,
        std(shelfCols[(i + row * 2) % shelfCols.length], 0.8),
        -0.95 + i * 0.3, 0.78 + row * 0.55, 0.02, g, false);
    }
  }
  return g;
}

/* One placeable decor item. Returns { group, hit } where hit is an
   invisible-but-raycastable box used for tap-to-select (big target). */
function makeDecorItem(type) {
  var g = new THREE.Group();
  var hit = null;
  function hitBox(w, h, d, y) {
    var hb = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hb.position.y = y == null ? h / 2 : y;
    hb.name = 'apt-hit';
    g.add(hb);
    return hb;
  }
  if (type === 'plant') { buildPlant(0, 0, g, 1.15); hit = hitBox(0.9, 1.1, 0.9); }
  else if (type === 'lamp') { buildLamp(0, 0, g); hit = hitBox(0.8, 1.9, 0.8); }
  else if (type === 'poster') {
    var p = buildPosterMesh('JERICA', '#7b2fbe', '#ffd9f2');
    p.position.y = 1.9; g.add(p); hit = hitBox(1.4, 1.8, 0.4, 1.9);
  }
  else if (type === 'rug') {
    var rug = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24),
      std('#b78cff', 1));
    rug.rotation.x = -Math.PI / 2; rug.position.y = 0.045; rug.receiveShadow = true; g.add(rug);
    var inner = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), std('#ffd9f2', 1));
    inner.rotation.x = -Math.PI / 2; inner.position.y = 0.05; inner.receiveShadow = true; g.add(inner);
    hit = hitBox(2.2, 0.3, 2.2, 0.1);
  }
  else if (type === 'chair') {
    box(0.55, 0.08, 0.55, std('#ff5da2', 0.8), 0, 0.45, 0, g);
    box(0.55, 0.6, 0.08, std('#ff5da2', 0.8), 0, 0.78, -0.26, g);
    [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].forEach(function (o) {
      box(0.06, 0.45, 0.06, std('#3a2a4a', 0.6), o[0], 0.22, o[1], g, false);
    });
    hit = hitBox(0.9, 1.2, 0.9);
  }
  else if (type === 'bookshelf') { var bs = buildBookshelfMesh(); g.add(bs); hit = hitBox(2.7, 2.1, 0.9); }
  else if (type === 'table') {
    var top = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 14), std('#ffffff', 0.5));
    top.position.y = 0.6; top.castShadow = true; g.add(top);
    var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.6, 8), std('#3a2a4a', 0.6));
    leg.position.y = 0.3; g.add(leg);
    var cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.12, 8), std('#ff5da2', 0.6));
    cup.position.set(0.15, 0.69, 0.1); g.add(cup);
    hit = hitBox(1.1, 0.9, 1.1);
  }
  else if (type === 'cushion') {
    var c = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.55), std('#ffd21f', 0.95));
    c.position.y = 0.09; c.castShadow = true; c.rotation.y = 0.4; g.add(c);
    var c2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.4), std('#7fd4ff', 0.95));
    c2.position.set(0.1, 0.24, -0.05); c2.rotation.y = -0.3; g.add(c2);
    hit = hitBox(0.9, 0.5, 0.9);
  }
  else { buildPlant(0, 0, g, 1); hit = hitBox(0.9, 1.1, 0.9); }
  return { group: g, hit: hit };
}

/* ---------------- shell + interior ---------------- */
function buildShell(group, THREE) {
  var a = APARTMENT, t = 0.4, h = a.wallH;
  var cx = (a.minX + a.maxX) / 2, cz = (a.minZ + a.maxZ) / 2;
  var extTex = plasterTex('#c9a0ff');
  var wallMat = extTex
    ? new THREE.MeshStandardMaterial({ map: extTex, roughness: 0.85, metalness: 0.05 })
    : mat('#c9a0ff', 0.85);
  var trimMat = mat('#7b2fbe', 0.8);
  function wall(w, d, x, z) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, h / 2, z);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  }
  /* west wall, two segments leaving the door gap (z 19..21) */
  wall(t, a.doorZ - a.doorHalf - a.minZ, a.minX, (a.minZ + a.doorZ - a.doorHalf) / 2);
  wall(t, a.maxZ - (a.doorZ + a.doorHalf), a.minX, (a.doorZ + a.doorHalf + a.maxZ) / 2);
  /* door lintel over the gap */
  var lintel = new THREE.Mesh(new THREE.BoxGeometry(t, h - 2.6, a.doorHalf * 2), wallMat);
  lintel.position.set(a.minX, 2.6 + (h - 2.6) / 2, a.doorZ);
  group.add(lintel);
  /* east + north + south walls */
  wall(t, a.maxZ - a.minZ, a.maxX, cz);
  wall(a.maxX - a.minX, t, cx, a.minZ);
  wall(a.maxX - a.minX, t, cx, a.maxZ);
  /* roof slab + parapet + setback (visual, inside the footprint) */
  var roof = new THREE.Mesh(new THREE.BoxGeometry(a.maxX - a.minX + 0.8, 0.5, a.maxZ - a.minZ + 0.8), trimMat);
  roof.position.set(cx, a.roofH + 0.25, cz); roof.castShadow = true; group.add(roof);
  var filler = new THREE.Mesh(new THREE.BoxGeometry(a.maxX - a.minX + 0.8, a.roofH - h, a.maxZ - a.minZ + 0.8), wallMat);
  filler.position.set(cx, h + (a.roofH - h) / 2, cz); group.add(filler);
  var set = new THREE.Mesh(new THREE.BoxGeometry((a.maxX - a.minX) * 0.6, 1.6, (a.maxZ - a.minZ) * 0.6), wallMat);
  set.position.set(cx, a.roofH + 0.5 + 0.8, cz); set.castShadow = true; group.add(set);
  [[0, -5.1, 12.4, 0.25], [0, 5.1, 12.4, 0.25], [-6.1, 0, 0.25, 10.4], [6.1, 0, 0.25, 10.4]].forEach(function (s) {
    var par = new THREE.Mesh(new THREE.BoxGeometry(s[2], 0.6, s[3]), trimMat);
    par.position.set(cx + s[0], a.roofH + 0.5 + 0.3, cz + s[1]); group.add(par);
  });
  /* striped awning over the door (west face) */
  var awnTex = canvasTex(128, 64, function (g) {
    var i;
    for (i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#b78cff' : '#ffffff'; g.fillRect(i * 16, 0, 16, 64); }
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 56, 128, 8);
  });
  var awnMat = awnTex ? new THREE.MeshStandardMaterial({ map: awnTex, roughness: 0.85 })
                      : std('#b78cff', 0.85);
  var awn = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 3.4), awnMat);
  awn.position.set(a.minX - 0.65, 3.3, a.doorZ); awn.rotation.z = 0.45; awn.castShadow = true; group.add(awn);
  /* signs: west face (plaza approach) + north face (street approach).
     0.55 proud of the wall so they sit clear of the filler slab. */
  var st = signTex("JERICA'S", 'APARTMENT', '#b78cff');
  var signMat = st ? new THREE.MeshBasicMaterial({ map: st, transparent: true, fog: false })
                   : new THREE.MeshBasicMaterial({ color: '#b78cff' });
  var signW = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), signMat);
  signW.position.set(a.minX - 0.55, 6.0, a.doorZ); signW.rotation.y = -Math.PI / 2;
  signW.name = 'apt-sign-west'; group.add(signW);
  var signN = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), signMat);
  signN.position.set(cx, 6.0, a.minZ - 0.55); signN.rotation.y = Math.PI;
  signN.name = 'apt-sign-north'; group.add(signN);
  /* glowing door frame so the doorway reads at street level */
  var glowMat = std('#b78cff', 0.4, { emissive: '#b78cff', emissiveIntensity: 1.4 });
  [-1, 1].forEach(function (s) {
    box(0.18, 2.6, 0.18, glowMat, a.minX - 0.25, 1.3, a.doorZ + s * (a.doorHalf + 0.15), group, false);
  });
  /* porch light + doormat */
  var porch = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8),
    std('#ffd9a0', 0.3, { emissive: '#ffd9a0', emissiveIntensity: 2 }));
  porch.position.set(a.minX - 0.3, 2.9, a.doorZ + 1.6); group.add(porch);
  var doorMat = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.9), std('#7b2fbe', 1));
  doorMat.rotation.x = -Math.PI / 2; doorMat.position.set(a.minX - 0.9, 0.03, a.doorZ);
  doorMat.receiveShadow = true; group.add(doorMat);
  return { wallMat: wallMat, trimMat: trimMat };
}

function buildInterior(group, THREE, ctx) {
  var a = APARTMENT, h = a.wallH;
  var cx = (a.minX + a.maxX) / 2, cz = (a.minZ + a.maxZ) / 2;
  var iw = a.maxX - a.minX - 0.4, id = a.maxZ - a.minZ - 0.4;

  /* interior wall liners (paintable) + ceiling */
  var paintMat = std(WALL_PAINTS[ctx.save.apartment.wall] || WALL_PAINTS.pink, 0.95);
  function liner(w, x, z, ry) {
    var p = new THREE.Mesh(new THREE.PlaneGeometry(w, h - 0.05), paintMat);
    p.position.set(x, (h - 0.05) / 2 + 0.02, z); p.rotation.y = ry; group.add(p);
  }
  liner(iw, cx, a.minZ + 0.22, 0);
  liner(iw, cx, a.maxZ - 0.22, Math.PI);
  liner(id, a.minX + 0.22, cz, Math.PI / 2);
  liner(id, a.maxX - 0.22, cz, -Math.PI / 2);
  var ceil = new THREE.Mesh(new THREE.PlaneGeometry(iw, id), std('#fff8f0', 1));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, h - 0.05, cz); group.add(ceil);

  /* floor (swappable flooring) */
  var floorMats = {};
  var wt = woodFloorTex(), tt = tileFloorTex(), ct = carpetTex();
  floorMats.wood = wt ? new THREE.MeshStandardMaterial({ map: wt, roughness: 0.7 })
                      : std('#b07a45', 0.7);
  floorMats.tile = tt ? new THREE.MeshStandardMaterial({ map: tt, roughness: 0.6 })
                      : std('#c8b8e8', 0.6);
  floorMats.carpet = ct ? new THREE.MeshStandardMaterial({ map: ct, roughness: 1 })
                        : std('#ff8fd0', 1);
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(iw, id),
    floorMats[ctx.save.apartment.floor] || floorMats.wood);
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0.02, cz);
  floor.receiveShadow = true; floor.name = 'apt-floor'; group.add(floor);

  /* ---- windows with curtains (west z 23, east z 18, north x 38) ---- */
  var glassMat = std('#aee2ff', 0.12, { metalness: 0.55 });
  var frameMat = std('#7b2fbe', 0.8);
  var curtainMat = std('#ff5da2', 0.95);
  function aptWindow(x, z, face) {
    var ew = face === 'W' || face === 'E';
    var frame = new THREE.Mesh(new THREE.BoxGeometry(ew ? 0.12 : 2.0, 1.8, ew ? 2.0 : 0.12), frameMat);
    frame.position.set(x, 1.9, z); group.add(frame);
    var ry = face === 'N' ? Math.PI : face === 'W' ? -Math.PI / 2 : face === 'E' ? Math.PI / 2 : 0;
    var ox = face === 'E' ? -0.07 : face === 'W' ? 0.07 : 0;
    var oz = face === 'S' ? -0.07 : face === 'N' ? 0.07 : 0;
    var glass = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.5), glassMat);
    glass.position.set(x + ox, 1.9, z + oz); glass.rotation.y = ry; group.add(glass);
    /* curtains: two gathered panels either side, inside the room */
    var cxo = ew ? (face === 'W' ? 0.18 : -0.18) : 0;
    var czo = ew ? 0 : (face === 'N' ? 0.18 : -0.18);
    [-1, 1].forEach(function (s) {
      var cur = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 2.1), curtainMat);
      var px = x + cxo + (ew ? 0 : s * 1.15);
      var pz = z + czo + (ew ? s * 1.15 : 0);
      cur.position.set(px, 1.95, pz); cur.rotation.y = ry;
      group.add(cur);
    });
    var rod = new THREE.Mesh(new THREE.BoxGeometry(ew ? 0.06 : 2.6, 0.06, ew ? 2.6 : 0.06), std('#3a2a4a', 0.6));
    rod.position.set(x + cxo, 3.05, z + czo); group.add(rod);
  }
  aptWindow(a.minX + 0.2, 23, 'W');
  aptWindow(a.maxX - 0.2, 18, 'E');
  aptWindow(38, a.minZ + 0.2, 'N');

  /* ---- bed (NE corner) ---- */
  var bedG = new THREE.Group(); bedG.position.set(39.3, 0, 17.2); group.add(bedG);
  box(2.2, 0.35, 1.6, std('#7b2fbe', 0.8), 0, 0.18, 0, bedG);
  box(2.0, 0.25, 1.45, std('#ffffff', 0.95), 0, 0.48, 0, bedG);
  box(2.0, 0.12, 0.95, std('#ff5da2', 0.95), 0, 0.62, 0.25, bedG, false);
  box(0.55, 0.14, 0.4, std('#ffffff', 0.95), -0.6, 0.66, -0.5, bedG, false);
  box(0.55, 0.14, 0.4, std('#ffd21f', 0.95), 0.6, 0.66, -0.5, bedG, false);
  box(2.2, 0.9, 0.1, std('#7b2fbe', 0.8), 0, 0.6, -0.82, bedG);

  /* ---- desk + chair (SE corner) ---- */
  var deskG = new THREE.Group(); deskG.position.set(39.3, 0, 23.2); group.add(deskG);
  box(2.0, 0.08, 0.9, std('#8a5a3a', 0.7), 0, 0.75, 0, deskG);
  box(0.08, 0.75, 0.8, std('#6e4527', 0.8), -0.95, 0.37, 0, deskG, false);
  box(0.08, 0.75, 0.8, std('#6e4527', 0.8), 0.95, 0.37, 0, deskG, false);
  box(0.5, 0.35, 0.08, std('#2a2438', 0.4), -0.4, 0.97, -0.2, deskG, false); /* little monitor */
  box(0.3, 0.2, 0.22, std('#ff5da2', 0.7), 0.45, 0.89, 0.1, deskG, false); /* pencil box */
  box(0.55, 0.08, 0.55, std('#7fd4ff', 0.8), -0.7, 0.45, 1.3, deskG); /* desk chair seat */
  box(0.55, 0.6, 0.08, std('#7fd4ff', 0.8), -0.7, 0.78, 1.55, deskG);

  /* ---- bookshelf (north wall) ---- */
  var bs = buildBookshelfMesh(); bs.position.set(34, 0, 15.6); group.add(bs);

  /* ---- kitchen counter (south wall, west end) ---- */
  var kitG = new THREE.Group(); kitG.position.set(31.6, 0, 24.2); group.add(kitG);
  box(1.8, 0.9, 0.8, std('#7b2fbe', 0.7), 0, 0.45, 0, kitG);
  box(1.9, 0.06, 0.9, std('#f4f0fa', 0.35), 0, 0.93, 0, kitG, false);
  var kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.22, 10), std('#2a2438', 0.4, { metalness: 0.6 }));
  kettle.position.set(-0.5, 1.07, 0); kitG.add(kettle);
  box(0.3, 0.16, 0.2, std('#ffd21f', 0.6), 0.35, 1.04, 0.05, kitG, false); /* toaster */
  box(0.25, 0.3, 0.25, std('#5da85f', 0.7), 0.7, 1.11, -0.1, kitG, false); /* juice box */

  /* ---- TV + stand (east wall) ---- */
  var tvG = new THREE.Group(); tvG.position.set(41.4, 0, 20); group.add(tvG);
  box(0.6, 0.5, 2.0, std('#3a2a4a', 0.8), 0, 0.25, 0, tvG);
  var tvTex = tvScreenTex();
  var tvMat = tvTex ? new THREE.MeshBasicMaterial({ map: tvTex, fog: false })
                    : new THREE.MeshBasicMaterial({ color: '#1a1030' });
  var tv = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.1), tvMat);
  tv.position.set(-0.32, 1.5, 0); tv.rotation.y = -Math.PI / 2; tvG.add(tv);
  box(0.08, 1.3, 2.1, std('#2a2438', 0.6), -0.28, 1.5, 0, tvG, false);

  /* ---- center rug ---- */
  var rug = new THREE.Mesh(new THREE.CircleGeometry(1.7, 28), std('#ff5da2', 1));
  rug.rotation.x = -Math.PI / 2; rug.position.set(36, 0.035, 20.5); rug.receiveShadow = true; group.add(rug);
  var rugIn = new THREE.Mesh(new THREE.CircleGeometry(1.15, 28), std('#ffd9f2', 1));
  rugIn.rotation.x = -Math.PI / 2; rugIn.position.set(36, 0.04, 20.5); rugIn.receiveShadow = true; group.add(rugIn);

  /* ---- wall art (fixed posters) ---- */
  var art1 = buildPosterMesh('DANCE', '#ff5da2', '#ffffff');
  art1.position.set(36, 2.2, a.maxZ - 0.28); art1.rotation.y = Math.PI; group.add(art1);
  var art2 = buildPosterMesh('SING', '#7fd4ff', '#1a1030');
  art2.position.set(a.maxX - 0.28, 2.2, 22.8); art2.rotation.y = -Math.PI / 2; group.add(art2);

  /* ---- fixed plants + bedside lamp ---- */
  buildPlant(31.2, 16.2, group, 1.2);
  buildPlant(41.2, 24.0, group, 1.0);
  buildLamp(40.6, 16.2, group);

  /* ---- lighting: warm lamp light + cool window light ---- */
  var lampLight = new THREE.PointLight('#ffd9a0', 22, 13, 1.6);
  lampLight.position.set(40.6, 1.9, 16.2); group.add(lampLight);
  var windowLight = new THREE.PointLight('#bfe0ff', 12, 11, 1.6);
  windowLight.position.set(31.2, 2.2, 23); group.add(windowLight);
  var ceilLight = new THREE.PointLight('#fff0d8', 16, 14, 1.6);
  ceilLight.position.set(cx, 3.9, cz); group.add(ceilLight);

  return {
    paintMat: paintMat, floor: floor, floorMats: floorMats,
    lampLight: lampLight, windowLight: windowLight, ceilLight: ceilLight
  };
}

/* ---------------- the door ---------------- */
function buildDoor(group, THREE) {
  var a = APARTMENT;
  var pivot = new THREE.Group();
  pivot.position.set(a.minX, 0, a.doorZ - a.doorHalf);
  var panel = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.4, a.doorHalf * 2),
    std('#7b2fbe', 0.6));
  panel.position.set(0, 1.2, a.doorHalf); panel.castShadow = true;
  pivot.add(panel);
  var knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6),
    std('#ffd21f', 0.3, { metalness: 0.8 }));
  knob.position.set(-0.08, 1.15, a.doorHalf * 2 - 0.25); pivot.add(knob);
  /* round window in the door */
  var win = new THREE.Mesh(new THREE.CircleGeometry(0.28, 16),
    std('#aee2ff', 0.12, { metalness: 0.55 }));
  win.position.set(-0.06, 1.75, a.doorHalf); win.rotation.y = -Math.PI / 2;
  pivot.add(win);
  group.add(pivot);
  return pivot;
}

/* ---------------- decorate mode ---------------- */
function toast(ctx, msg) {
  try { if (ctx && typeof ctx.toast === 'function') ctx.toast(msg, 3500); } catch (e) { /* no toast */ }
}
function persist(ctx) {
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* no persist */ }
  /* JC-P3-06 integration: placing/moving/removing decor moves solid
     items, so the game collider set must be rebuilt right away via the
     hook's ctx.refreshColliders() (a no-op when the hook is absent). */
  try { if (ctx && typeof ctx.refreshColliders === 'function') ctx.refreshColliders(); } catch (e) { /* colliders stay */ }
}

function ensureSave(ctx) {
  if (!ctx.save) ctx.save = {};
  if (!ctx.save.apartment || typeof ctx.save.apartment !== 'object') {
    ctx.save.apartment = JSON.parse(JSON.stringify(DEFAULT_APARTMENT));
  }
  var ap = ctx.save.apartment;
  if (!WALL_PAINTS[ap.wall]) ap.wall = 'pink';
  if (FLOORINGS.indexOf(ap.floor) < 0) ap.floor = 'wood';
  if (!themeById(ap.theme)) ap.theme = 'classic';
  if (!Array.isArray(ap.items)) ap.items = [];
  return ap;
}

function applyWallPaint() {
  if (!S) return;
  var ap = S.ctx.save.apartment;
  S.interior.paintMat.color.set(WALL_PAINTS[ap.wall] || WALL_PAINTS.pink);
}
function applyFlooring() {
  if (!S) return;
  var ap = S.ctx.save.apartment;
  S.interior.floor.material = S.interior.floorMats[ap.floor] || S.interior.floorMats.wood;
}

/* Door clear zone: never place decor in the swing / walk-through lane. */
function inDoorLane(x, z) {
  return x < 33 && z > 18.4 && z < 21.6;
}
function spotFree(x, z, type, ignoreId) {
  var a = APARTMENT;
  if (x < a.minX + 0.9 || x > a.maxX - 0.9 || z < a.minZ + 0.9 || z > a.maxZ - 0.9) return false;
  if (inDoorLane(x, z)) return false;
  var sz = SOLID_SIZE[type] || [0.4, 0.4];
  var i, c;
  for (i = 0; i < FIXED_COLLIDERS.length; i++) {
    c = FIXED_COLLIDERS[i];
    /* skip the four wall segments (they sit on the boundary, outside
       the placement clamp); furniture colliders must block placement */
    var isWall = (c.maxX <= a.minX + 0.6) || (c.minX >= a.maxX - 0.6) ||
      (c.maxZ <= a.minZ + 0.6) || (c.minZ >= a.maxZ - 0.6);
    if (isWall) continue;
    if (x + sz[0] > c.minX - 0.1 && x - sz[0] < c.maxX + 0.1 &&
        z + sz[1] > c.minZ - 0.1 && z - sz[1] < c.maxZ + 0.1) return false;
  }
  if (S) {
    for (i = 0; i < S.decor.length; i++) {
      var d = S.decor[i];
      if (d.id === ignoreId) continue;
      var ds = SOLID_SIZE[d.type] || [0.4, 0.4];
      if (Math.abs(d.x - x) < sz[0] + ds[0] + 0.1 && Math.abs(d.z - z) < sz[1] + ds[1] + 0.1) return false;
    }
  }
  return true;
}

function placeItem(type, x, z, ry) {
  var ap = S.ctx.save.apartment;
  var made = makeDecorItem(type);
  var id = 'apt-' + type + '-' + Date.now().toString(36) + '-' + (S.idSeq++);
  var rec = { id: id, type: type, x: x, z: z, ry: ry || 0 };
  if (type === 'poster') {
    /* snap to the nearest interior wall, facing into the room */
    var a = APARTMENT;
    var dN = z - (a.minZ + 0.55), dS = (a.maxZ - 0.55) - z;
    var dW = x - (a.minX + 0.55), dE = (a.maxX - 0.55) - x;
    var m = Math.min(dN, dS, dW, dE);
    if (m === dN) { rec.z = a.minZ + 0.55; rec.ry = 0; }
    else if (m === dS) { rec.z = a.maxZ - 0.55; rec.ry = Math.PI; }
    else if (m === dW) { rec.x = a.minX + 0.55; rec.ry = Math.PI / 2; }
    else { rec.x = a.maxX - 0.55; rec.ry = -Math.PI / 2; }
    made.group.position.set(rec.x, 0, rec.z);
    made.group.rotation.y = rec.ry;
  } else {
    made.group.position.set(x, 0, z);
    made.group.rotation.y = rec.ry;
  }
  made.hit.userData.aptId = id;
  made.group.userData.aptId = id;
  S.group.add(made.group);
  S.decor.push({ id: id, type: type, x: rec.x, z: rec.z, ry: rec.ry, group: made.group, hit: made.hit });
  ap.items.push(rec);
  persist(S.ctx);
  return id;
}

function removeItem(id) {
  var ap = S.ctx.save.apartment;
  var i;
  for (i = 0; i < S.decor.length; i++) {
    if (S.decor[i].id === id) {
      S.group.remove(S.decor[i].group);
      S.decor.splice(i, 1);
      break;
    }
  }
  for (i = 0; i < ap.items.length; i++) {
    if (ap.items[i].id === id) { ap.items.splice(i, 1); break; }
  }
  if (S.selectedId === id) { S.selectedId = null; hideRing(); }
  persist(S.ctx);
}

function moveItem(id, x, z) {
  var ap = S.ctx.save.apartment;
  var i, d = null;
  for (i = 0; i < S.decor.length; i++) if (S.decor[i].id === id) d = S.decor[i];
  if (!d) return false;
  d.x = x; d.z = z;
  if (d.type === 'poster') {
    var a = APARTMENT;
    var dN = z - (a.minZ + 0.55), dS = (a.maxZ - 0.55) - z;
    var dW = x - (a.minX + 0.55), dE = (a.maxX - 0.55) - x;
    var m = Math.min(dN, dS, dW, dE);
    if (m === dN) { d.z = a.minZ + 0.55; d.ry = 0; }
    else if (m === dS) { d.z = a.maxZ - 0.55; d.ry = Math.PI; }
    else if (m === dW) { d.x = a.minX + 0.55; d.ry = Math.PI / 2; }
    else { d.x = a.maxX - 0.55; d.ry = -Math.PI / 2; }
    d.group.rotation.y = d.ry;
  }
  d.group.position.set(d.x, 0, d.z);
  for (i = 0; i < ap.items.length; i++) {
    if (ap.items[i].id === id) { ap.items[i].x = d.x; ap.items[i].z = d.z; ap.items[i].ry = d.ry; break; }
  }
  persist(S.ctx);
  return true;
}

function showRing(x, z) {
  if (!S.ring) return;
  S.ring.position.set(x, 0.06, z);
  S.ring.visible = true;
}
function hideRing() { if (S.ring) S.ring.visible = false; }

function selectItem(id) {
  S.selectedId = id;
  var d = null, i;
  for (i = 0; i < S.decor.length; i++) if (S.decor[i].id === id) d = S.decor[i];
  if (d) {
    showRing(d.x, d.z);
    var cat = null;
    CATALOG.forEach(function (c) { if (c.type === d.type) cat = c; });
    toast(S.ctx, (cat ? cat.emoji + ' ' + cat.name : 'Item') + ' selected — tap the floor to move it, or Remove to take it away.');
    refreshPanel();
  }
}

/* ---- tap handling: short tap (not a camera drag) while decorating ---- */
function handleTap(clientX, clientY) {
  if (!S || !S.decorating) return;
  var G = S.ctx.G;
  var canvas = G && G.renderer ? G.renderer.domElement : null;
  var camera = G ? G.camera : null;
  if (!canvas || !camera || typeof canvas.getBoundingClientRect !== 'function') return;
  var rect = canvas.getBoundingClientRect();
  var nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  var ny = -((clientY - rect.top) / rect.height) * 2 + 1;
  S.raycaster.setFromCamera({ x: nx, y: ny }, camera);
  var targets = S.decor.map(function (d) { return d.hit; });
  targets.push(S.interior.floor);
  var hits = S.raycaster.intersectObjects(targets, false);
  if (!hits.length) { S.selectedId = null; hideRing(); refreshPanel(); return; }
  var hit = hits[0];
  if (hit.object && hit.object.userData && hit.object.userData.aptId) {
    S.armedType = null;
    selectItem(hit.object.userData.aptId);
    return;
  }
  /* floor tap */
  var p = hit.point;
  if (S.armedType) {
    var type = S.armedType;
    if (type === 'poster' || spotFree(p.x, p.z, type, null)) {
      placeItem(type, p.x, p.z, 0);
      toast(S.ctx, 'Placed! Tap it to move it, or pick another item.');
      S.armedType = null;
      refreshPanel();
    } else {
      toast(S.ctx, 'No room there — try a clear spot away from the door and furniture.');
    }
    return;
  }
  if (S.selectedId) {
    var d = null, i;
    for (i = 0; i < S.decor.length; i++) if (S.decor[i].id === S.selectedId) d = S.decor[i];
    if (d) {
      if (d.type === 'poster' || spotFree(p.x, p.z, d.type, d.id)) {
        moveItem(d.id, p.x, p.z);
        showRing(d.x, d.z);
        toast(S.ctx, 'Moved!');
      } else {
        toast(S.ctx, 'No room there — try a clear spot.');
      }
    }
  }
}

/* ---------------- decorate toolbar (DOM, guarded) ---------------- */
function buildToolbar() {
  if (typeof document === 'undefined' || !document.createElement || !document.body) return null;
  try {
    var wrap = document.createElement('div');
    wrap.id = 'apt-decorate';
    wrap.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:12px;z-index:60;' +
      'display:none;flex-direction:column;gap:8px;align-items:center;' +
      'background:rgba(20,10,35,0.88);border:2px solid #b78cff;border-radius:16px;' +
      'padding:10px 12px;max-width:96vw;font-family:system-ui,sans-serif;color:#fff;';
    var title = document.createElement('div');
    title.textContent = '🏠 Decorate your apartment';
    title.style.cssText = 'font-weight:800;font-size:15px;';
    wrap.appendChild(title);

    var row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;justify-content:center;';
    CATALOG.forEach(function (c) {
      var b = document.createElement('button');
      b.textContent = c.emoji + ' ' + c.name;
      b.dataset.aptType = c.type;
      b.style.cssText = 'min-height:48px;min-width:56px;padding:8px 10px;border-radius:12px;' +
        'border:2px solid #b78cff;background:#2a1a4a;color:#fff;font-size:14px;font-weight:700;cursor:pointer;';
      b.addEventListener('click', function () {
        S.armedType = c.type;
        S.selectedId = null; hideRing();
        toast(S.ctx, c.emoji + ' ' + c.name + ' — tap the floor inside your apartment to place it.');
        refreshPanel();
      });
      row.appendChild(b);
    });
    wrap.appendChild(row);

    var paintRow = document.createElement('div');
    paintRow.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center;';
    var pl = document.createElement('span');
    pl.textContent = '🎨 Walls:'; pl.style.cssText = 'font-size:14px;font-weight:700;';
    paintRow.appendChild(pl);
    Object.keys(WALL_PAINTS).forEach(function (key) {
      var sw = document.createElement('button');
      sw.textContent = '●';
      sw.title = key;
      sw.dataset.aptPaint = key;
      sw.style.cssText = 'width:48px;height:48px;border-radius:50%;border:3px solid #fff;' +
        'background:' + WALL_PAINTS[key] + ';color:' + WALL_PAINTS[key] + ';font-size:10px;cursor:pointer;';
      sw.addEventListener('click', function () {
        S.ctx.save.apartment.wall = key;
        applyWallPaint();
        persist(S.ctx);
        toast(S.ctx, 'Walls painted ' + key + '!');
        refreshPanel();
      });
      paintRow.appendChild(sw);
    });
    wrap.appendChild(paintRow);

    /* JC-BUILD T3: room theme presets (wall + floor in one tap) */
    var themeRow = document.createElement('div');
    themeRow.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center;';
    var tl = document.createElement('span');
    tl.textContent = '🏠 Theme:'; tl.style.cssText = 'font-size:14px;font-weight:700;';
    themeRow.appendChild(tl);
    Object.keys(ROOM_THEMES).forEach(function (key) {
      var tb = document.createElement('button');
      tb.textContent = ROOM_THEMES[key].emoji + ' ' + ROOM_THEMES[key].name;
      tb.dataset.aptTheme = key;
      tb.style.cssText = 'min-height:48px;padding:8px 12px;border-radius:12px;' +
        'border:2px solid #b78cff;background:#2a1a4a;color:#fff;font-size:14px;font-weight:700;cursor:pointer;';
      tb.addEventListener('click', function () {
        if (!applyThemeToSave(S.ctx.save, key)) return;
        applyWallPaint();
        applyFlooring();
        persist(S.ctx);
        toast(S.ctx, ROOM_THEMES[key].emoji + ' Theme: ' + ROOM_THEMES[key].name + '!');
        refreshPanel();
      });
      themeRow.appendChild(tb);
    });
    wrap.appendChild(themeRow);

    var floorRow = document.createElement('div');
    floorRow.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center;';
    var fl = document.createElement('span');
    fl.textContent = '🪵 Floor:'; fl.style.cssText = 'font-size:14px;font-weight:700;';
    floorRow.appendChild(fl);
    [['wood', '🪵 Wood'], ['tile', '🔲 Tile'], ['carpet', '🧶 Carpet']].forEach(function (f) {
      var fb = document.createElement('button');
      fb.textContent = f[1];
      fb.dataset.aptFloor = f[0];
      fb.style.cssText = 'min-height:48px;padding:8px 12px;border-radius:12px;' +
        'border:2px solid #b78cff;background:#2a1a4a;color:#fff;font-size:14px;font-weight:700;cursor:pointer;';
      fb.addEventListener('click', function () {
        S.ctx.save.apartment.floor = f[0];
        applyFlooring();
        persist(S.ctx);
        toast(S.ctx, 'Floor changed to ' + f[0] + '!');
        refreshPanel();
      });
      floorRow.appendChild(fb);
    });
    wrap.appendChild(floorRow);

    var actRow = document.createElement('div');
    actRow.id = 'apt-actions';
    actRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;justify-content:center;';
    var rm = document.createElement('button');
    rm.textContent = '🗑️ Remove selected';
    rm.style.cssText = 'min-height:48px;padding:8px 14px;border-radius:12px;border:2px solid #ff5da2;' +
      'background:#4a1030;color:#fff;font-size:14px;font-weight:700;cursor:pointer;';
    rm.addEventListener('click', function () {
      if (!S.selectedId) { toast(S.ctx, 'Tap one of your items first, then Remove.'); return; }
      removeItem(S.selectedId);
      toast(S.ctx, 'Removed!');
      refreshPanel();
    });
    actRow.appendChild(rm);
    var done = document.createElement('button');
    done.textContent = '✅ Done';
    done.style.cssText = 'min-height:48px;padding:8px 14px;border-radius:12px;border:2px solid #5da85f;' +
      'background:#103a1a;color:#fff;font-size:14px;font-weight:700;cursor:pointer;';
    done.addEventListener('click', function () { setDecorating(false); });
    actRow.appendChild(done);
    wrap.appendChild(actRow);

    var hint = document.createElement('div');
    hint.textContent = 'Tap an item to pick it up · tap the floor to move it · posters snap to the nearest wall';
    hint.style.cssText = 'font-size:12px;opacity:0.85;text-align:center;';
    wrap.appendChild(hint);
    document.body.appendChild(wrap);

    /* always-visible toggle button */
    var toggle = document.createElement('button');
    toggle.id = 'apt-decorate-toggle';
    toggle.textContent = '🏠 Decorate';
    toggle.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:60;min-height:52px;' +
      'padding:10px 16px;border-radius:16px;border:2px solid #b78cff;background:rgba(20,10,35,0.9);' +
      'color:#fff;font-size:15px;font-weight:800;cursor:pointer;font-family:system-ui,sans-serif;';
    toggle.addEventListener('click', function () { setDecorating(!S.decorating); });
    document.body.appendChild(toggle);
    return { wrap: wrap, toggle: toggle };
  } catch (e) { return null; }
}

function refreshPanel() {
  if (!S || !S.toolbar) return;
  try {
    var ap = S.ctx.save.apartment;
    var armed = S.armedType;
    var btns = S.toolbar.wrap.querySelectorAll('[data-apt-type]');
    for (var i = 0; i < btns.length; i++) {
      var on = armed && btns[i].dataset.aptType === armed;
      btns[i].style.outline = on ? '3px solid #ffd21f' : 'none';
    }
    var paints = S.toolbar.wrap.querySelectorAll('[data-apt-paint]');
    for (var j = 0; j < paints.length; j++) {
      paints[j].style.boxShadow = paints[j].dataset.aptPaint === ap.wall
        ? '0 0 0 3px #ffd21f' : 'none';
    }
    var floors = S.toolbar.wrap.querySelectorAll('[data-apt-floor]');
    for (var k = 0; k < floors.length; k++) {
      floors[k].style.outline = floors[k].dataset.aptFloor === ap.floor
        ? '3px solid #ffd21f' : 'none';
    }
    var themes = S.toolbar.wrap.querySelectorAll('[data-apt-theme]');
    for (var m = 0; m < themes.length; m++) {
      themes[m].style.outline = themes[m].dataset.aptTheme === ap.theme
        ? '3px solid #ffd21f' : 'none';
    }
  } catch (e) { /* panel is best-effort */ }
}

export function setDecorating(on) {
  if (!S) return;
  S.decorating = !!on;
  if (!on) { S.armedType = null; S.selectedId = null; hideRing(); }
  if (S.toolbar) {
    S.toolbar.wrap.style.display = S.decorating ? 'flex' : 'none';
    S.toolbar.toggle.textContent = S.decorating ? '🏠 Decorating…' : '🏠 Decorate';
  }
  if (S.decorating) {
    toast(S.ctx, 'Decorate mode! Pick an item, then tap the floor to place it. Tap your stuff to move it.');
    refreshPanel();
  }
}
export function isDecorating() { return !!(S && S.decorating); }
export function toggleDecorate() { if (S) setDecorating(!S.decorating); }

/* ---------------- init / update ---------------- */
export function init(ctx) {
  try {
    var T = (ctx && ctx.THREE) || THREE;
    if (!T) {
      /* Static import above normally supplies this; this branch only
         covers exotic loaders. Without three there is nothing to build. */
      console.warn('[apartment] no THREE available, skipping');
      return false;
    }
    if (!ctx || !ctx.G || !ctx.G.scene) {
      console.warn('[apartment] no ctx.G.scene, skipping');
      return false;
    }
    var ap = ensureSave(ctx);
    var group = new T.Group();
    group.name = 'jerica-apartment';
    buildShell(group, T);
    var interior = buildInterior(group, T, ctx);
    var doorPivot = buildDoor(group, T);

    /* selection ring (flat, under the selected item) */
    var ring = new T.Mesh(new T.RingGeometry(0.55, 0.75, 24),
      new T.MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.9, side: T.DoubleSide, fog: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    ring.name = 'apt-select-ring';
    group.add(ring);

    ctx.G.scene.add(group);

    S = {
      ctx: ctx, THREE: T, group: group, interior: interior,
      doorPivot: doorPivot, doorAngle: 0, doorOpen: false,
      decor: [], selectedId: null, armedType: null, decorating: false,
      ring: ring, raycaster: new T.Raycaster(), idSeq: 1,
      toolbar: null, downAt: null
    };

    /* restore saved decor */
    ap.items.slice().forEach(function (rec) {
      try {
        var made = makeDecorItem(rec.type);
        if (rec.type === 'poster') {
          made.group.position.set(rec.x, 0, rec.z);
          made.group.rotation.y = rec.ry || 0;
        } else {
          made.group.position.set(rec.x, 0, rec.z);
          made.group.rotation.y = rec.ry || 0;
        }
        made.hit.userData.aptId = rec.id;
        made.group.userData.aptId = rec.id;
        group.add(made.group);
        S.decor.push({ id: rec.id, type: rec.type, x: rec.x, z: rec.z, ry: rec.ry || 0, group: made.group, hit: made.hit });
      } catch (e) { /* one bad saved item must not kill the room */ }
    });

    applyWallPaint();
    applyFlooring();

    /* tap-to-place / tap-to-select (short taps only — drags still orbit) */
    try {
      var canvas = ctx.G.renderer && ctx.G.renderer.domElement;
      if (canvas && typeof canvas.addEventListener === 'function') {
        canvas.addEventListener('pointerdown', function (ev) {
          S.downAt = { x: ev.clientX, y: ev.clientY, t: Date.now() };
        });
        canvas.addEventListener('pointerup', function (ev) {
          if (!S.downAt) return;
          var dx = ev.clientX - S.downAt.x, dy = ev.clientY - S.downAt.y;
          var dt = Date.now() - S.downAt.t;
          S.downAt = null;
          if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 500) handleTap(ev.clientX, ev.clientY);
        });
      }
    } catch (e) { /* pointer input is best-effort */ }

    S.toolbar = buildToolbar();
    if (ctx && typeof ctx.registerUpdate === 'function') {
      try { ctx.registerUpdate(update); } catch (e) { /* hook may not exist yet */ }
    }
    return true;
  } catch (e) {
    console.warn('[apartment] init failed soft:', e && e.message ? e.message : e);
    return false;
  }
}

export function update(dt, t) {
  if (!S || !S.ctx || !S.ctx.G || !S.ctx.G.player) return;
  try {
    /* door: opens when Jerica is near it (either side), closes when far */
    var p = S.ctx.G.player;
    var dx = p.x - APARTMENT.doorX, dz = p.z - APARTMENT.doorZ;
    var near = (dx * dx + dz * dz) < 2.6 * 2.6;
    if (near !== S.doorOpen) {
      S.doorOpen = near;
      var audio = S.ctx.audio;
      if (audio && typeof audio.play === 'function') {
        try { audio.play('door'); } catch (e) { /* audio is best-effort */ }
      }
    }
    var target = S.doorOpen ? 1.85 : 0;
    var k = Math.min(1, dt * 6);
    S.doorAngle += (target - S.doorAngle) * k;
    if (Math.abs(S.doorAngle - target) < 0.001) S.doorAngle = target;
    S.doorPivot.rotation.y = S.doorAngle;
    /* gentle warm lamp flicker (subtle, no strobe) */
    var tt = (typeof t === 'number') ? t : 0;
    S.interior.lampLight.intensity = 22 + Math.sin(tt * 7) * 0.5 + Math.sin(tt * 13.7) * 0.3;
  } catch (e) { /* per-frame work must never throw */ }
}
