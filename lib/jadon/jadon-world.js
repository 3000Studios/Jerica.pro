/* Jadon's City world builder (2026-12-02).
   Same street engine as City Streets (asphalt, painted markings, curbs,
   procedural buildings, lamps, trees, working traffic signals, parked cars),
   with kid landmarks: Jadon's Tower (roof elevator + helipad), Toy Box,
   Mega Arcade, Pizza Palace, Ice Cream Igloo and Puppy Park (trampolines).
   Every solid it returns carries its roof height (h) so the player can land
   on rooftops from the flying dog. Draw calls: static geometry merged per
   material per chunk, repeated props instanced. */
import * as THREE from 'three';
import { mergeGeometries } from '../utils/BufferGeometryUtils.js';
import { signTexture, FLOOR_M, rng } from '../city/city-tex.js';
import { carGeometries } from '../city/city-car.js';
import { buildGasStation } from './jadon-props.js';
import { roundedPrismGeo } from './jadon-graphics.js';
var T = THREE;
var BSEG = 3;   // bevel curve segments per corner, set per tier in buildWorld

var L;            // CityLayout
var Q;            // quality
var mats = {};
var chunks = {};  // key -> { matName: [geoms] }
var root;
var SOL = [];     // {x,z,hw,hd,h,id} collision boxes with roof height

function chunkKey(x, z) { return Math.floor((x + L.HALF) / (L.PITCH * 2)) + ':' + Math.floor((z + L.HALF) / (L.PITCH * 2)); }
function push(x, z, mat, geo) { var k = chunkKey(x, z); var c = chunks[k] || (chunks[k] = {}); (c[mat] || (c[mat] = [])).push(geo); }

/* ---------- geometry helpers (all indexed, position/normal/uv) ---------- */
function quad(p0, p1, p2, p3, n, uv) {
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([].concat(p0, p1, p2, p3), 3));
  g.setAttribute('normal', new T.Float32BufferAttribute([].concat(n, n, n, n), 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
/* 4 walls of an axis-aligned box from y0 to y1, UV in meters / tile size,
   u running around the building so bays meet at corners. */
function walls(cx, cz, hw, hd, y0, y1, tw, th, vOff) {
  var x0 = cx - hw, x1 = cx + hw, z0 = cz - hd, z1 = cz + hd, v0 = (vOff || 0) / th, v1 = v0 + (y1 - y0) / th;
  var W = 2 * hw / tw, D = 2 * hd / tw, out = [];
  out.push(quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [0, v0, W, v0, W, v1, 0, v1]));   // south
  out.push(quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [0, v0, W, v0, W, v1, 0, v1])); // north
  out.push(quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [0, v0, D, v0, D, v1, 0, v1]));   // east
  out.push(quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [0, v0, D, v0, D, v1, 0, v1])); // west
  return out;
}
function top(cx, cz, hw, hd, y, tile) {
  var x0 = cx - hw, x1 = cx + hw, z0 = cz - hd, z1 = cz + hd, t = tile || 4;
  return quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [x0 / t, -z1 / t, x1 / t, -z1 / t, x1 / t, -z0 / t, x0 / t, -z0 / t]);
}
function box(cx, cy, cz, w, h, d) { var g = new T.BoxGeometry(w, h, d); g.translate(cx, cy, cz); return g; }
/* beveled box: rounded-prism geometry with its base at yBase (see jadon-graphics.js) */
function rbox(cx, yBase, cz, w, h, d, r, seg) { var g = roundedPrismGeo(w, d, h, r, seg || BSEG); g.translate(cx, yBase, cz); return g; }
/* rounded corner pilasters up one building mass: glass towers get dark
   metal corners (curtain-wall mullions), masonry gets pale quoins */
function corners(cx, cz, hw, hd, y0, y1, mat) {
  if (y1 - y0 < 1.4) return;
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (q) {
    push(cx, cz, mat, rbox(cx + q[0] * hw, y0, cz + q[1] * hd, 0.85, y1 - y0, 0.85, 0.3));
  });
}
function cornerMat(style, opt) {
  if (style.indexOf('glass') === 0) return 'dark';
  if (style === 'concrete') return 'trim';
  return opt.lightTrim || style === 'stone' || style === 'brick' ? 'trimLight' : 'trim';
}
function cyl(cx, cy, cz, r, h, seg) { var g = new T.CylinderGeometry(r, r, h, seg || 12); g.translate(cx, cy, cz); return g; }
function flatGround(x0, z0, x1, z1, y, tile) {
  return quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [x0 / tile, -z1 / tile, x1 / tile, -z1 / tile, x1 / tile, -z0 / tile, x0 / tile, -z0 / tile]);
}

/* ---------- baked AO textures (contact shadow + ground-floor gradient) ---------- */
var aoTexCache = null;
function aoTextures() {
  if (aoTexCache) return aoTexCache;
  var c1 = document.createElement('canvas'); c1.width = 4; c1.height = 128;
  var g1 = c1.getContext('2d'), lg = g1.createLinearGradient(0, 128, 0, 0);
  lg.addColorStop(0, 'rgba(0,0,0,0.40)'); lg.addColorStop(0.55, 'rgba(0,0,0,0.15)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
  g1.fillStyle = lg; g1.fillRect(0, 0, 4, 128);
  var c2 = document.createElement('canvas'); c2.width = c2.height = 256;
  var g2 = c2.getContext('2d'), rg = g2.createRadialGradient(128, 128, 30, 128, 128, 128);
  rg.addColorStop(0, 'rgba(0,0,0,0.34)'); rg.addColorStop(0.62, 'rgba(0,0,0,0.28)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  g2.fillStyle = rg; g2.fillRect(0, 0, 256, 256);
  aoTexCache = { side: new T.CanvasTexture(c1), ground: new T.CanvasTexture(c2) };
  return aoTexCache;
}

/* ---------- materials ---------- */
function makeMats(tex) {
  function std(o) { return new T.MeshStandardMaterial(o); }
  /* Physical materials (clearcoat) carry the realistic finishes on high +
     medium; low tier falls back to Standard so weak GPUs skip the extra
     shader cost. Clearcoat props must never reach a Standard constructor. */
  function phys(o, cc, ccr, env) {
    if (Q === 'low') { o.envMapIntensity = Math.min(env, 1.05); return std(o); }
    o.clearcoat = cc; o.clearcoatRoughness = ccr; o.envMapIntensity = env;
    return new T.MeshPhysicalMaterial(o);
  }
  mats.asphalt = std({ map: tex.asphalt.map, normalMap: tex.asphalt.normalMap, roughnessMap: tex.asphalt.roughnessMap, roughness: 1, normalScale: new T.Vector2(0.6, 0.6), envMapIntensity: 0.55 });
  mats.asphalt.userData.e0 = 0.55;
  mats.walk = std({ map: tex.sidewalk.map, normalMap: tex.sidewalk.normalMap, roughness: 0.92, normalScale: new T.Vector2(0.7, 0.7), envMapIntensity: 0.4 });
  mats.walk.userData.e0 = 0.4;
  mats.plaza = std({ map: tex.plaza.map, normalMap: tex.plaza.normalMap, roughness: 0.75, envMapIntensity: 0.45 });
  mats.grass = std({ map: tex.grass.map, roughness: 1 });
  mats.roof = std({ map: tex.roof.map, roughness: 0.95 });
  mats.trim = std({ color: 0x3b3f45, roughness: 0.55, metalness: 0.35 });
  mats.trimLight = std({ color: 0xcfc8ba, roughness: 0.7 });
  mats.metal = std({ color: 0x8a9099, roughness: 0.4, metalness: 0.8 });
  mats.dark = std({ color: 0x1b1d21, roughness: 0.6, metalness: 0.4 });
  mats.paintW = std({ color: 0xe9e9e4, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mats.paintY = std({ color: 0xe0b12e, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mats.glass = tex.glass.map(function (g) {
    /* curtain glass: clearcoat over a metalness/roughness-mapped pane grid,
       so the HDR sky reflects in smooth streaks (high: full clearcoat,
       medium: lighter coat, low: plain standard at capped intensity) */
    return phys({ map: g.map, roughnessMap: g.roughnessMap, metalnessMap: g.metalnessMap, emissiveMap: g.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, metalness: 0.92 },
      Q === 'high' ? 0.55 : 0.3, Q === 'high' ? 0.14 : 0.22, Q === 'high' ? 1.3 : 1.15);
  });
  ['brick', 'concrete', 'stone'].forEach(function (k) {
    var t = tex[k];
    mats[k] = std({ map: t.map, roughnessMap: t.roughnessMap, normalMap: t.normalMap, emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, envMapIntensity: 0.35 });
  });
  /* storefront band: the most reflective surface on the street (polished
     shop glass). storeGlass is the matching plain reflective pane material,
     exported for the melee window-throw feature's breakable windows. */
  mats.store = phys({ map: tex.storefront.map, roughnessMap: tex.storefront.roughnessMap, emissiveMap: tex.storefront.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, metalness: 0.25 },
    Q === 'high' ? 1 : 0.5, 0.08, Q === 'high' ? 1.5 : 1.25);
  mats.storeGlass = phys({ color: 0xa8c4d4, metalness: 0.9, roughness: 0.06 }, 1, 0.05, Q === 'high' ? 1.7 : 1.35);
  mats.storeGlass.userData.storefrontGlass = true;
  var ao = aoTextures();
  mats.aoSide = new T.MeshBasicMaterial({ map: ao.side, transparent: true, depthWrite: false, side: T.DoubleSide });
  mats.aoGround = new T.MeshBasicMaterial({ map: ao.ground, transparent: true, depthWrite: false });
  mats.dirt = std({ color: 0x8a6a44, roughness: 1 });
  mats.water = std({ color: 0x24465a, roughness: 0.05, metalness: 0.6 });
  mats.lampHead = new T.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffe2b0, emissiveIntensity: 0.2 });
  mats.bark = std({ color: 0x4a3626, roughness: 1 });
  mats.leaf = std({ color: 0x47662f, roughness: 0.9, flatShading: false });
  mats.leaf2 = std({ color: 0x5b7236, roughness: 0.9 });
  mats.tlBody = std({ color: 0x24262a, roughness: 0.6, metalness: 0.5 });
  mats.tlLamp = new T.MeshBasicMaterial({ color: 0xffffff });
  mats.pool = new T.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending });
}
var FACADE_TILE = { brick: [6, FLOOR_M * 2], concrete: [6, FLOOR_M * 2], stone: [6, FLOOR_M * 2], glass0: [12, FLOOR_M * 4], glass1: [12, FLOOR_M * 4], glass2: [12, FLOOR_M * 4] };

/* ---------- one building ---------- */
function addBuilding(cx, cz, hw, hd, floors, style, opt) {
  opt = opt || {};
  var tile = FACADE_TILE[style], pod = opt.noPodium ? 0 : 4.5;
  var h = pod + floors * FLOOR_M;
  // baked AO at every tier: a soft contact shadow on the ground and a
  // gradient skirt up the ground floor, so the mass sits IN the street
  var aoY = L.CURB_H + 0.035;
  push(cx, cz, 'aoGround', quad([cx - hw - 1.7, aoY, cz + hd + 1.7], [cx + hw + 1.7, aoY, cz + hd + 1.7], [cx + hw + 1.7, aoY, cz - hd - 1.7], [cx - hw - 1.7, aoY, cz - hd - 1.7], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1]));
  var sy0 = 0.15, sy1 = 1.25, sx0 = cx - hw - 0.04, sx1 = cx + hw + 0.04, sz0 = cz - hd - 0.04, sz1 = cz + hd + 0.04, auv = [0, 0, 1, 0, 1, 1, 0, 1];
  push(cx, cz, 'aoSide', quad([sx0, sy0, sz1], [sx1, sy0, sz1], [sx1, sy1, sz1], [sx0, sy1, sz1], [0, 0, 1], auv));
  push(cx, cz, 'aoSide', quad([sx1, sy0, sz0], [sx0, sy0, sz0], [sx0, sy1, sz0], [sx1, sy1, sz0], [0, 0, -1], auv));
  push(cx, cz, 'aoSide', quad([sx1, sy0, sz1], [sx1, sy0, sz0], [sx1, sy1, sz0], [sx1, sy1, sz1], [1, 0, 0], auv));
  push(cx, cz, 'aoSide', quad([sx0, sy0, sz0], [sx0, sy0, sz1], [sx0, sy1, sz1], [sx0, sy1, sz0], [-1, 0, 0], auv));
  if (pod) {
    walls(cx, cz, hw, hd, 0.15, pod, 12, 4.5).forEach(function (g) { push(cx, cz, 'store', g); });
    push(cx, cz, opt.lightTrim ? 'trimLight' : 'trim', rbox(cx, pod - 0.05, cz, (hw + 0.28) * 2, 0.55, (hd + 0.28) * 2, 0.16));
  }
  var split = opt.setback ? pod + Math.round(floors * 0.62) * FLOOR_M : h;
  walls(cx, cz, hw, hd, pod || 0.15, split, tile[0], tile[1]).forEach(function (g) { push(cx, cz, style, g); });
  corners(cx, cz, hw, hd, pod || 0.15, split, cornerMat(style, opt));
  var tw = hw, td = hd;
  if (opt.setback && split < h) {
    tw = hw - 3.2; td = hd - 3.2;
    push(cx, cz, 'roof', top(cx, cz, hw, hd, split, 6));
    push(cx, cz, 'trim', rbox(cx, split - 0.1, cz, (hw + 0.22) * 2, 1.05, (hd + 0.22) * 2, 0.18));
    walls(cx, cz, tw, td, split, h, tile[0], tile[1], split - pod).forEach(function (g) { push(cx, cz, style, g); });
    corners(cx, cz, tw, td, split, h, cornerMat(style, opt));
  }
  if (opt.setback && split < h) SOL.push({ x: cx, z: cz, hw: hw + 0.25, hd: hd + 0.25, h: split + 0.05, id: opt.id || 'b' });
  SOL.push({ x: cx, z: cz, hw: tw + 0.3, hd: td + 0.3, h: h + 0.6, id: opt.id || 'b', roof: true });
  // cornice / parapet + roof (beveled ledge, not a hard box rim)
  push(cx, cz, opt.lightTrim ? 'trimLight' : 'trim', rbox(cx, h - 0.2, cz, (tw + 0.32) * 2, 1.1, (td + 0.32) * 2, 0.22));
  push(cx, cz, 'roof', top(cx, cz, tw, td, h + 0.6, 6));
  // rooftop kit
  var r = rng(L.hashStr('roof:' + cx + ',' + cz));
  var n = 1 + Math.floor(r() * 3);
  for (var i = 0; i < n; i++) {
    var bw = 1.5 + r() * 3, bd = 1.5 + r() * 3, bx = cx + (r() - 0.5) * (tw - bw) * 1.4, bz = cz + (r() - 0.5) * (td - bd) * 1.4;
    if (Q === 'low') push(cx, cz, 'metal', box(bx, h + 0.6 + 0.7, bz, bw, 1.4, bd));
    else push(cx, cz, 'metal', rbox(bx, h + 0.6, bz, bw, 1.4, bd, 0.12, 2));
  }
  if ((style === 'brick' || style === 'stone') && r() < 0.45) { // water tower
    var wx = cx + (r() - 0.5) * tw, wz = cz + (r() - 0.5) * td;
    push(cx, cz, 'bark', cyl(wx, h + 4.2, wz, 1.7, 3.6, 16));
    push(cx, cz, 'dark', cyl(wx, h + 6.4, wz, 1.9, 0.6, 16));
    [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(function (q) { push(cx, cz, 'dark', box(wx + q[0], h + 1.8, wz + q[1], 0.15, 2.6, 0.15)); });
  }
  if (floors > 22 && r() < 0.6) push(cx, cz, 'metal', cyl(cx, h + 8, cz, 0.18, 14, 6));
  return h;
}

function glassStyle(seed) { return 'glass' + (seed % 3); }
/* ---------- ground: asphalt, sidewalks, markings ---------- */
function buildGround() {
  var S = L.HALF + 70;
  var asphalt = new T.Mesh(flatGround(-S, -S, S, S, 0, 7), mats.asphalt);
  asphalt.receiveShadow = true; root.add(asphalt);
  // land beyond the city edge
  var far = new T.Mesh(new T.RingGeometry(S * 1.0, 1400, 4, 1, Math.PI / 4), new T.MeshStandardMaterial({ color: 0x3a3d36, roughness: 1 }));
  far.rotation.x = -Math.PI / 2; far.position.y = -0.02; root.add(far);
  L.buildBlocks().forEach(function (b) {
    var hb = L.BLOCK_HALF, park = b.special && b.special.kind === 'park';
    push(b.x, b.z, 'walk', top(b.x, b.z, hb, hb, L.CURB_H, 3));
    walls(b.x, b.z, hb, hb, 0, L.CURB_H, 3, 3).forEach(function (g) { push(b.x, b.z, 'walk', g); });
    if (park) {
      push(b.x, b.z, 'grass', top(b.x, b.z, L.LOT_HALF, L.LOT_HALF, L.CURB_H + 0.02, 6));
      push(b.x, b.z, 'plaza', top(b.x, b.z, 2.2, L.LOT_HALF, L.CURB_H + 0.04, 3));
      push(b.x, b.z, 'plaza', top(b.x, b.z, L.LOT_HALF, 2.2, L.CURB_H + 0.04, 3));
      push(b.x, b.z, 'plaza', cyl(b.x, L.CURB_H + 0.05, b.z, 9, 0.02, 40));
    }
  });
  // markings
  var white = [], yellow = [], N = L.N, y = 0.012, R = L.ROAD_W / 2;
  function strip(x0, z0, x1, z1, w, list) { // centerline strip from (x0,z0) to (x1,z1)
    var dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), nx = dz / l * w / 2, nz = -dx / l * w / 2;
    list.push(quad([x0 - nx, y, z0 - nz], [x1 - nx, y, z1 - nz], [x1 + nx, y, z1 + nz], [x0 + nx, y, z0 + nz], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1]));
  }
  for (var a = 0; a <= N; a++) for (var b2 = 0; b2 < N; b2++) {
    var rx = L.roadCoord(a), z0 = L.roadCoord(b2) + R + 3.2, z1 = L.roadCoord(b2 + 1) - R - 3.2;   // avenue segment
    strip(rx - 0.16, z0, rx - 0.16, z1, 0.12, yellow); strip(rx + 0.16, z0, rx + 0.16, z1, 0.12, yellow);
    strip(rx - 5.0, z0, rx - 5.0, z1, 0.12, white); strip(rx + 5.0, z0, rx + 5.0, z1, 0.12, white);
    var rz = L.roadCoord(a), x0 = L.roadCoord(b2) + R + 3.2, x1 = L.roadCoord(b2 + 1) - R - 3.2;    // street segment
    strip(x0, rz - 0.16, x1, rz - 0.16, 0.12, yellow); strip(x0, rz + 0.16, x1, rz + 0.16, 0.12, yellow);
    strip(x0, rz - 5.0, x1, rz - 5.0, 0.12, white); strip(x0, rz + 5.0, x1, rz + 5.0, 0.12, white);
  }
  for (var i = 0; i <= N; i++) for (var j = 0; j <= N; j++) {
    var cx = L.roadCoord(i), cz = L.roadCoord(j);
    // zebra crosswalks on each side that has a road, + stop bars
    [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (d) {
      var ni = i + d[0], nj = j + d[1];
      if (ni < 0 || ni > N || nj < 0 || nj > N) return;
      var off = R + 1.6; // crosswalk center distance from node
      for (var s = -R + 0.8; s <= R - 0.6; s += 1.3) {
        if (d[0] === 0) strip(cx + s, cz + d[1] * (off - 1.4), cx + s, cz + d[1] * (off + 1.4), 0.6, white);
        else strip(cx + d[0] * (off - 1.4), cz + s, cx + d[0] * (off + 1.4), cz + s, 0.6, white);
      }
      // stop bar across the incoming (right-hand) lane: traffic arriving from that side drives toward the node
      var sb = off + 2.0;
      if (d[0] === 0) strip(cx + (d[1] < 0 ? -0.3 : 0.3), cz + d[1] * sb, cx + (d[1] < 0 ? -4.8 : 4.8), cz + d[1] * sb, 0.5, white);
      else strip(cx + d[0] * sb, cz + (d[0] > 0 ? -0.3 : 0.3), cx + d[0] * sb, cz + (d[0] > 0 ? -4.8 : 4.8), 0.5, white);
    });
  }
  var wm = new T.Mesh(mergeGeometries(white), mats.paintW); wm.receiveShadow = true; root.add(wm);
  var ym = new T.Mesh(mergeGeometries(yellow), mats.paintY); ym.receiveShadow = true; root.add(ym);
}

/* ---------- props: lamps, trees, signals, parked cars ---------- */
var lampData = [], treeData = [], signals = null, sigPhase = -1;
function sidewalkSlots() {
  // points along each block's curb, 1.2 m in from the curb, with outward normal
  var out = [];
  L.buildBlocks().forEach(function (b) {
    var hb = L.BLOCK_HALF - 1.0;
    [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (n) {
      for (var t = -hb + 8; t <= hb - 8; t += 7.5) {
        var x = b.x + (n[0] ? n[0] * hb : t), z = b.z + (n[1] ? n[1] * hb : t);
        out.push({ x: x, z: z, nx: n[0], nz: n[1], b: b, t: t });
      }
    });
  });
  return out;
}
function buildProps(scene, nearOnly) {
  var slots = sidewalkSlots(), r = rng(77), low = Q === 'low';
  slots.forEach(function (s, idx) {
    var k = Math.round((s.t + 100) / 7.5);
    if (k % 4 === 0) lampData.push(s);
    else if (k % 2 === 1 && !(low && k % 4 === 3) && !(s.b.special && s.b.special.kind === 'hq' && Math.abs(s.t) < 12)) treeData.push(s);
  });
  // park trees
  var park = L.buildBlocks().filter(function (b) { return b.special && b.special.kind === 'park'; })[0];
  if (park) for (var i = 0; i < (Q === 'low' ? 26 : Q === 'medium' ? 36 : 48); i++) {
    var px = park.x + (r() - 0.5) * 62, pz = park.z + (r() - 0.5) * 62;
    if (Math.abs(px - park.x) < 5 || Math.abs(pz - park.z) < 5 || Math.hypot(px - park.x, pz - park.z) < 12) continue;
    treeData.push({ x: px, z: pz, nx: 0, nz: 0, park: true });
  }
  // lamps
  var pole = mergeGeometries([cyl(0, 3.6, 0, 0.09, 7.2, 8), box(0, 7.1, 0.85, 0.08, 0.08, 1.7)]);
  var head = box(0, 7.0, 1.65, 0.55, 0.14, 0.32);
  var poles = new T.InstancedMesh(pole, mats.dark, lampData.length), heads = new T.InstancedMesh(head, mats.lampHead, lampData.length);
  var pools = new T.InstancedMesh(new T.CircleGeometry(5.5, 20).rotateX(-Math.PI / 2), mats.pool, lampData.length);
  var m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), p = new T.Vector3();
  lampData.forEach(function (s, i) {
    e.set(0, Math.atan2(s.nx, s.nz), 0); q.setFromEuler(e); p.set(s.x, L.CURB_H, s.z);
    m.compose(p, q, one); poles.setMatrixAt(i, m); heads.setMatrixAt(i, m);
    p.set(s.x + s.nx * 1.6, L.CURB_H + 0.02, s.z + s.nz * 1.6); m.compose(p, q, one); pools.setMatrixAt(i, m);
  });
  poles.castShadow = true; scene.add(poles); scene.add(heads); pools.renderOrder = 2; scene.add(pools);
  // trees: trunk + 2 canopy variants
  var trunkG = cyl(0, 1.6, 0, 0.16, 3.2, 7);
  function canopy(seed) {
    var g = mergeVertices(new T.IcosahedronGeometry(2.4, 2)), pos = g.attributes.position, rr = rng(seed), v = new T.Vector3();
    for (var k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k); var s2 = 0.82 + rr() * 0.32; v.multiplyScalar(s2); v.y *= 0.85; pos.setXYZ(k, v.x, v.y, v.z); }
    g.computeVertexNormals(); g.translate(0, 4.6, 0); return g;
  }
  var trunks = new T.InstancedMesh(trunkG, mats.bark, treeData.length);
  var c1 = new T.InstancedMesh(canopy(5), mats.leaf, treeData.length), c2 = new T.InstancedMesh(canopy(9), mats.leaf2, treeData.length);
  var n1 = 0, n2 = 0, sc = new T.Vector3();
  treeData.forEach(function (s, i) {
    var k = 0.8 + r() * 0.45; sc.set(k, k * (0.9 + r() * 0.25), k);
    e.set(0, r() * 6.28, 0); q.setFromEuler(e); p.set(s.x, L.CURB_H, s.z);
    m.compose(p, q, sc); trunks.setMatrixAt(i, m);
    if (r() < 0.5) c1.setMatrixAt(n1++, m); else c2.setMatrixAt(n2++, m);
  });
  c1.count = n1; c2.count = n2;
  [trunks, c1, c2].forEach(function (t) { t.castShadow = true; t.receiveShadow = true; scene.add(t); });
  buildSignals(scene);
  buildParked(scene);
  return { pools: pools, heads: heads };
}
function mergeVertices(g) { // light weld so displaced icosahedron stays closed
  var pos = g.attributes.position, map = {}, idx = [], verts = [];
  for (var i = 0; i < pos.count; i++) {
    var k = Math.round(pos.getX(i) * 1e3) + ',' + Math.round(pos.getY(i) * 1e3) + ',' + Math.round(pos.getZ(i) * 1e3);
    if (map[k] == null) { map[k] = verts.length / 3; verts.push(pos.getX(i), pos.getY(i), pos.getZ(i)); }
    idx.push(map[k]);
  }
  var o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(verts, 3)); o.setIndex(idx); return o;
}

/* Signals: at each intersection, one mast per approach. Phase A = north-south
   green, phase B = east-west green, with yellow between. Traffic obeys them. */
export var SIGNAL_CYCLE = 26;
export function signalState(t, axis) { // axis 'ns' (moving along z) | 'ew'
  var c = ((t % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  var ns = c < 10 ? 'g' : c < 13 ? 'y' : 'r';
  var ew = c < 13 ? 'r' : c < 23 ? 'g' : c < 26 ? 'y' : 'r';
  return axis === 'ns' ? ns : ew;
}
function buildSignals(scene) {
  var N = L.N, R = L.ROAD_W / 2, list = [];
  for (var i = 0; i <= N; i++) for (var j = 0; j <= N; j++) {
    var cx = L.roadCoord(i), cz = L.roadCoord(j);
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(function (d) { // d = travel direction of approaching traffic
      var fi = i - d[0], fj = j - d[1];           // they come from this neighbor
      if (fi < 0 || fi > N || fj < 0 || fj > N) return;
      var rx = -d[1], rz = d[0];                  // right-hand side of travel
      list.push({ x: cx - d[0] * (R + 1.2) + rx * (R + 1.2), z: cz - d[1] * (R + 1.2) + rz * (R + 1.2), dx: d[0], dz: d[1], rx: rx, rz: rz, axis: d[0] === 0 ? 'ns' : 'ew' });
    });
  }
  var pole = mergeGeometries([cyl(0, 2.9, 0, 0.11, 5.8, 8)]), arm = box(0, 5.6, 0, 0.12, 0.12, 1); // arm scaled per instance
  var headG = box(0, 0, 0, 0.42, 1.15, 0.32);
  var poles = new T.InstancedMesh(pole, mats.tlBody, list.length), arms = new T.InstancedMesh(arm, mats.tlBody, list.length), heads = new T.InstancedMesh(headG, mats.tlBody, list.length);
  var lamps = new T.InstancedMesh(new T.SphereGeometry(0.12, 7, 5), mats.tlLamp, list.length * 3);
  var m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), p = new T.Vector3(), s = new T.Vector3();
  list.forEach(function (L2, k) {
    var face = Math.atan2(-L2.dx, -L2.dz); // head faces oncoming traffic
    e.set(0, face, 0); q.setFromEuler(e);
    p.set(L2.x, L.CURB_H, L2.z); m.compose(p, q, one); poles.setMatrixAt(k, m);
    var armLen = 4.0, ax = L2.x - L2.rx * armLen / 2, az = L2.z - L2.rz * armLen / 2;
    e.set(0, Math.atan2(L2.rx, L2.rz), 0); q.setFromEuler(e); s.set(1, 1, armLen); p.set(ax, L.CURB_H, az); m.compose(p, q, s); arms.setMatrixAt(k, m);
    var hx = L2.x - L2.rx * (armLen - 0.4), hz = L2.z - L2.rz * (armLen - 0.4);
    e.set(0, face, 0); q.setFromEuler(e); p.set(hx, L.CURB_H + 5.0, hz); m.compose(p, q, one); heads.setMatrixAt(k, m);
    for (var n = 0; n < 3; n++) {
      p.set(hx - L2.dx * 0.17, L.CURB_H + 5.38 - n * 0.37, hz - L2.dz * 0.17); m.compose(p, q, one); lamps.setMatrixAt(k * 3 + n, m);
    }
  });
  [poles, arms, heads].forEach(function (o) { o.castShadow = true; scene.add(o); });
  lamps.instanceColor = new T.InstancedBufferAttribute(new Float32Array(list.length * 9), 3);
  scene.add(lamps);
  signals = { list: list, lamps: lamps };
}
var C_OFF = new T.Color(0x1a1a1a), C_R = new T.Color(0xff2a1a), C_Y = new T.Color(0xffb21a), C_G = new T.Color(0x1aff7a);
function updateSignals(t) {
  if (!signals) return;
  var key = signalState(t, 'ns') + signalState(t, 'ew');
  if (key === sigPhase) return;
  sigPhase = key;
  signals.list.forEach(function (s, k) {
    var st = signalState(t, s.axis);
    signals.lamps.setColorAt(k * 3, st === 'r' ? C_R : C_OFF);
    signals.lamps.setColorAt(k * 3 + 1, st === 'y' ? C_Y : C_OFF);
    signals.lamps.setColorAt(k * 3 + 2, st === 'g' ? C_G : C_OFF);
  });
  signals.lamps.instanceColor.needsUpdate = true;
}

var PARK_COLORS = [0xe8e8e8, 0xb9bec4, 0x202226, 0x7a1d1d, 0x1e3a66, 0x4b5056, 0xd9d2c0, 0x2d4a33, 0x8c8f93, 0x101112];
function buildParked(scene) {
  var geo = carGeometries(), spots = [], r = rng(99), N = L.N, low = Q === 'low';
  for (var a = 0; a <= N; a++) for (var b = 0; b < N; b++) {
    [1, -1].forEach(function (side) {
      for (var k = 0; k < 3; k++) {
        if (r() < (low ? 0.75 : 0.55)) continue;
        var along = L.roadCoord(b) + 16 + k * 22 + r() * 6;
        if (along > L.roadCoord(b + 1) - 14) continue;
        // avenue (x const): parked at x = road +/- 5.9 heading along z (right side of travel)
        spots.push({ x: L.roadCoord(a) + side * 5.9, z: along, h: side > 0 ? Math.PI : 0 });
        if (r() < 0.5) spots.push({ x: along, z: L.roadCoord(a) + side * 5.9, h: side > 0 ? Math.PI / 2 : -Math.PI / 2 });
      }
    });
  }
  // keep the player's car spot clear (east of HQ door on 5th St, north curb)
  spots = spots.filter(function (s) { return !(Math.abs(s.z - (L.roadCoord(4) - 5.9)) < 3 && s.x > -14 && s.x < 22); });
  var n = spots.length;
  function inst(g, mat) { var im = new T.InstancedMesh(g, mat, n); im.castShadow = true; scene.add(im); return im; }
  var paint = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.45, roughness: 0.35 });
  var body = inst(geo.body, paint), cab = inst(geo.cabin, new T.MeshStandardMaterial({ color: 0x0b1016, metalness: 0.9, roughness: 0.08 }));
  var tires = inst(geo.tires, new T.MeshStandardMaterial({ color: 0x111214, roughness: 0.95 })), rims = inst(geo.rims, mats.metal);
  var m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), p = new T.Vector3(), c = new T.Color();
  spots.forEach(function (s, i) {
    e.set(0, s.h, 0); q.setFromEuler(e); p.set(s.x, 0, s.z); m.compose(p, q, one);
    [body, cab, tires, rims].forEach(function (im) { im.setMatrixAt(i, m); });
    s.color = PARK_COLORS[Math.floor(r() * PARK_COLORS.length)];
    body.setColorAt(i, c.setHex(s.color));
  });
  parkedSolids = spots.map(function (s) { var along = Math.abs(Math.sin(s.h)) > 0.5; return { x: s.x, z: s.z, hw: along ? 2.3 : 0.95, hd: along ? 0.95 : 2.3, h: 1.42, id: 'car' }; });
  /* world2: every decorative parked car is a real, takeable car. The core
     reads the spots (x/z/h/color) and hides an instance when its car is
     taken (a real drivable group replaces it); show() restores it. */
  var ims = [body, cab, tires, rims];
  function setInst(i, gone) {
    var s = spots[i]; if (!s) return;
    e.set(0, s.h, 0); q.setFromEuler(e); p.set(s.x, 0, s.z);
    m.compose(p, q, gone ? new T.Vector3(0, 0, 0) : one);
    ims.forEach(function (im) { im.setMatrixAt(i, m); im.instanceMatrix.needsUpdate = true; });
  }
  parkedCarsAPI = { spots: spots, hide: function (i) { setInst(i, true); }, show: function (i) { setInst(i, false); } };
}
var parkedSolids = [];
var parkedCarsAPI = null;

/* ---------- outskirts: terrain, ring road, roundabout, skate park ----------
   The rides expansion beyond the street grid. All heights come from
   JadonLayout.terrainHeight (0 inside the city), so the flat town is
   untouched. Static geometry rides the same chunk merge as the city. */
function ribbon(pts, w, mat, tile) {
  // triangle-strip of quads along a centreline [{x, y, z}], merged into `mat`
  for (var i = 0; i + 1 < pts.length; i++) {
    var a = pts[i], b = pts[i + 1];
    var dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, hw = w / 2;
    var nx = -dz / l * hw, nz = dx / l * hw;
    push(a.x, a.z, mat, quad(
      [a.x + nx, a.y, a.z + nz], [b.x + nx, b.y, b.z + nz], [b.x - nx, b.y, b.z - nz], [a.x - nx, a.y, a.z - nz],
      [0, 1, 0], [0, 0, l / tile, 0, l / tile, w / tile, 0, w / tile]));
  }
}
function circlePts(r, stepDeg, yOff) {
  var pts = [];
  for (var a = 0; a <= 360.001; a += stepDeg) {
    var t = a * Math.PI / 180, x = Math.sin(t) * r, z = Math.cos(t) * r;
    pts.push({ x: x, y: L.terrainHeight(x, z) + yOff, z: z });
  }
  return pts;
}
function localToWorld(rp, lx, lz) {
  var c = Math.cos(rp.rot), s = Math.sin(rp.rot);
  return { x: rp.x + lx * c + lz * s, z: rp.z - lx * s + lz * c };
}
function buildOutskirts(scene) {
  var F = L.skateParkFeatures(), padH = F.padH;
  /* rolling-hill terrain: one displaced plane. Inside the city square it
     sits just under the asphalt; outside it IS the ground. */
  var tg = new T.PlaneGeometry(980, 980, 122, 122); tg.rotateX(-Math.PI / 2);
  var tp = tg.attributes.position, tuv = tg.attributes.uv;
  for (var vi = 0; vi < tp.count; vi++) {
    var vx = tp.getX(vi), vz = tp.getZ(vi);
    var inside = Math.max(Math.abs(vx), Math.abs(vz)) <= 324;
    tp.setY(vi, inside ? -0.06 : L.terrainHeight(vx, vz) + 0.04);
    tuv.setXY(vi, tuv.getX(vi) * (980 / 6), tuv.getY(vi) * (980 / 6));
  }
  tg.computeVertexNormals();
  var terrain = new T.Mesh(tg, mats.grass); terrain.receiveShadow = true; root.add(terrain);
  /* ring road: smooth circular asphalt ribbon + edge lines + dashes */
  ribbon(circlePts(L.RING_R, 1.25, 0.05), L.RING_W, 'asphalt', 7);
  ribbon(circlePts(L.RING_R - 5.3, 2.5, 0.062), 0.25, 'paintW', 7);
  ribbon(circlePts(L.RING_R + 5.3, 2.5, 0.062), 0.25, 'paintW', 7);
  for (var da = 0; da < 360; da += 7.5) {
    var a0 = da * Math.PI / 180, a1 = (da + 2.2 / L.RING_R * 180 / Math.PI) * Math.PI / 180;
    ribbon([
      { x: Math.sin(a0) * L.RING_R, y: 0.066, z: Math.cos(a0) * L.RING_R },
      { x: Math.sin(a1) * L.RING_R, y: 0.066, z: Math.cos(a1) * L.RING_R }
    ], 0.28, 'paintW', 7);
  }
  /* dirt: the big ring trail + the three spur trails */
  ribbon(circlePts(386, 2, 0.05), 3.6, 'dirt', 4);
  L.TRAILS.forEach(function (tr) {
    var pts = [], len = Math.hypot(tr.x1 - tr.x0, tr.z1 - tr.z0), n = Math.max(2, Math.round(len / 3));
    for (var i = 0; i <= n; i++) {
      var x = tr.x0 + (tr.x1 - tr.x0) * i / n, z = tr.z0 + (tr.z1 - tr.z0) * i / n;
      pts.push({ x: x, y: L.terrainHeight(x, z) + 0.05, z: z });
    }
    ribbon(pts, tr.w + 1.2, 'dirt', 4);
  });
  /* roundabout where the ring road meets the skate park (south) */
  var rb = { x: 0, z: L.RING_R };
  for (var wI = 0; wI < 40; wI++) {
    var w0 = wI / 40 * Math.PI * 2, w1 = (wI + 1) / 40 * Math.PI * 2;
    push(rb.x, rb.z, 'asphalt', quad(
      [rb.x, 0.09, rb.z], [rb.x + Math.sin(w0) * 17.5, 0.09, rb.z + Math.cos(w0) * 17.5],
      [rb.x + Math.sin(w1) * 17.5, 0.09, rb.z + Math.cos(w1) * 17.5], [rb.x, 0.09, rb.z],
      [0, 1, 0], [rb.x / 7, -rb.z / 7, (rb.x + Math.sin(w0) * 17.5) / 7, -(rb.z + Math.cos(w0) * 17.5) / 7, (rb.x + Math.sin(w1) * 17.5) / 7, -(rb.z + Math.cos(w1) * 17.5) / 7, rb.x / 7, -rb.z / 7]));
  }
  push(rb.x, rb.z, 'walk', cyl(rb.x, 0.3, rb.z, 6.5, 0.6, 24));
  var islandTop = new T.Mesh(new T.CircleGeometry(6.5, 24).rotateX(-Math.PI / 2), mats.grass);
  islandTop.position.set(rb.x, 0.62, rb.z); islandTop.receiveShadow = true; scene.add(islandTop);
  SOL.push({ x: rb.x, z: rb.z, hw: 6.5, hd: 6.5, h: 0.62, id: 'island' });
  var pole = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 3.4, 8), mats.dark); pole.position.set(rb.x, 0.62 + 1.7, rb.z); pole.castShadow = true; scene.add(pole);
  var goSign = signMesh('GO!', 1.1, { color: '#FFFFFF', glow: '#3DFF9E', h: 96 }); goSign.position.set(rb.x, 0.62 + 3.2, rb.z); scene.add(goSign);
  SPIN.push({ o: goSign, spin: 0.8 });
  /* hill dressing: rocks + trees where the ground is hilly (deterministic) */
  var hr = rng(31);
  for (var ri = 0; ri < 30; ri++) {
    var rx = (hr() - 0.5) * 920, rz = (hr() - 0.5) * 920, rh = L.terrainHeight(rx, rz);
    if (rh < 1.2 || rh > 11 || Math.abs(Math.hypot(rx, rz) - L.RING_R) < 16 || L.rectDist(rx, rz, L.PARK) < 9) continue;
    var rock = new T.IcosahedronGeometry(0.6 + hr() * 1.4, 0); rock.scale(1, 0.7, 1); rock.rotateY(hr() * 3); rock.translate(rx, rh + 0.05, rz);
    push(rx, rz, 'stone', rock);
  }
  for (var ti = 0; ti < 40; ti++) {
    var tx = (hr() - 0.5) * 920, tz = (hr() - 0.5) * 920, th = L.terrainHeight(tx, tz);
    if (th < 0.8 || th > 10.5 || Math.abs(Math.hypot(tx, tz) - L.RING_R) < 15 || L.rectDist(tx, tz, L.PARK) < 9) continue;
    push(tx, tz, 'bark', cyl(tx, th + 1.4, tz, 0.16, 2.8, 7));
    var can = new T.SphereGeometry(2 + hr() * 1.1, 10, 8); can.translate(tx, th + 3.8, tz);
    push(tx, tz, ti % 2 ? 'leaf' : 'leaf2', can);
  }
  buildSkatePark(scene, F);
  /* ride rack stands: on the pad at the skate park, on the sidewalk in town,
     at the curb in front of the Toy Box */
  L.rideRacks().forEach(function (rk) {
    var bi = L.blockAt(rk.x, rk.z);
    var onBlock = Math.abs(rk.x - L.blockCenter(bi.i)) <= L.BLOCK_HALF && Math.abs(rk.z - L.blockCenter(bi.j)) <= L.BLOCK_HALF;
    var base = L.rectDist(rk.x, rk.z, L.PARK) <= 0 ? padH : onBlock ? L.CURB_H : L.terrainHeight(rk.x, rk.z);
    push(rk.x, rk.z, 'trim', box(rk.x, base + 0.28, rk.z, 1.1, 0.56, 0.45));
    var rs = signMesh('RIDE RACK', 0.62, { color: '#FFF3D6', glow: '#FF6B6B', h: 64 });
    rs.position.set(rk.x, base + 1.05, rk.z); scene.add(rs);
    SOL.push({ x: rk.x, z: rk.z, hw: 0.55, hd: 0.3, h: base + 0.56, id: 'rack' });
  });
}
/* one ramp: riding surface + side skirts + back wall, from the layout def */
function rampGeo(rp, padH) {
  var pos = [], idx = [], uvs = [], seg = rp.kind === 'quarter' ? 16 : 4;
  function prof(u) { // height at distance u from the entry lip
    if (rp.kind === 'bank') return rp.h * (u / rp.len);
    return u >= rp.r ? rp.h : rp.r - Math.sqrt(Math.max(0, rp.r * rp.r - u * u));
  }
  function vert(lx, y, lz, u, v) { var wpt = localToWorld(rp, lx, lz); pos.push(wpt.x, y, wpt.z); uvs.push(u, v); return pos.length / 3 - 1; }
  var rows = [];
  for (var i = 0; i <= seg; i++) {
    var u = rp.len * i / seg, lz = -rp.len / 2 + u, h = padH + prof(u);
    rows.push([vert(-rp.w / 2, h, lz, 0, u / 3), vert(rp.w / 2, h, lz, rp.w / 3, u / 3)]);
  }
  for (var j = 0; j < seg; j++) { var a = rows[j], b = rows[j + 1]; idx.push(a[0], b[0], b[1], a[0], b[1], a[1]); }
  // skirts: profile edge down to the pad, both sides + the back wall
  [-rp.w / 2, rp.w / 2].forEach(function (lx) {
    var top = [], bot = [];
    for (var i = 0; i <= seg; i++) {
      var u = rp.len * i / seg, lz = -rp.len / 2 + u;
      top.push(vert(lx, padH + prof(u), lz, u / 3, 1)); bot.push(vert(lx, padH - 0.05, lz, u / 3, 0));
    }
    for (var j = 0; j < seg; j++) { if (lx < 0) idx.push(top[j], bot[j], bot[j + 1], top[j], bot[j + 1], top[j + 1]); else idx.push(top[j], bot[j + 1], bot[j], top[j], top[j + 1], bot[j + 1]); }
  });
  var bk = [vert(-rp.w / 2, padH + rp.h, rp.len / 2, 0, 1), vert(rp.w / 2, padH + rp.h, rp.len / 2, rp.w / 3, 1), vert(rp.w / 2, padH - 0.05, rp.len / 2, rp.w / 3, 0), vert(-rp.w / 2, padH - 0.05, rp.len / 2, 0, 0)];
  idx.push(bk[0], bk[2], bk[1], bk[0], bk[3], bk[2]);
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function buildSkatePark(scene, F) {
  var P0 = F.park, padH = F.padH;
  push(P0.x, P0.z, 'plaza', top(P0.x, P0.z, P0.hw, P0.hd, padH, 3));
  walls(P0.x, P0.z, P0.hw, P0.hd, 0, padH, 3, 3).forEach(function (g) { push(P0.x, P0.z, 'walk', g); });
  SOL.push({ x: P0.x, z: P0.z, hw: P0.hw, hd: P0.hd, h: padH, id: 'skatepad' });
  F.ramps.forEach(function (rp) {
    push(rp.x, rp.z, 'plaza', rampGeo(rp, padH));
    if (rp.kind === 'quarter') {
      // coping bar on the lip + a standable deck solid behind it
      var lipU = rp.r, lipLz = -rp.len / 2 + lipU;
      var lip = localToWorld(rp, 0, lipLz);
      var cg = new T.CylinderGeometry(0.06, 0.06, rp.w, 10); cg.rotateZ(Math.PI / 2); cg.rotateY(rp.rot);
      cg.translate(lip.x, padH + rp.h + 0.03, lip.z);
      push(rp.x, rp.z, 'metal', cg);
      // deck occupies local z in [r - len/2, len/2]: centre lz = r/2, length len - r
      var dcen = localToWorld(rp, 0, rp.r / 2);
      var cR = Math.abs(Math.cos(rp.rot)), sR = Math.abs(Math.sin(rp.rot)), dLen = rp.len - rp.r;
      SOL.push({ x: dcen.x, z: dcen.z, hw: (cR * rp.w + sR * dLen) / 2 + 0.1, hd: (sR * rp.w + cR * dLen) / 2 + 0.1, h: padH + rp.h, id: 'deck' });
    }
  });
  // funbox + a low ledge block (both landable solids)
  push(F.funbox.x, F.funbox.z, 'plaza', box(F.funbox.x, padH + F.funbox.h / 2, F.funbox.z, F.funbox.hw * 2, F.funbox.h, F.funbox.hd * 2));
  SOL.push({ x: F.funbox.x, z: F.funbox.z, hw: F.funbox.hw, hd: F.funbox.hd, h: padH + F.funbox.h, id: 'funbox' });
  push(P0.x - 14, P0.z + 6, 'walk', box(P0.x - 14, padH + 0.25, P0.z + 6, 0.7, 0.5, 7));
  SOL.push({ x: P0.x - 14, z: P0.z + 6, hw: 0.35, hd: 3.5, h: padH + 0.5, id: 'ledge' });
  // grind rails (the funbox ledge grind is the box edge itself: no bar)
  F.grinds.forEach(function (gr) {
    if (/ledge/i.test(gr.name)) return;
    var dx = gr.x1 - gr.x0, dz = gr.z1 - gr.z0, len = Math.hypot(dx, dz);
    var bar = new T.CylinderGeometry(0.05, 0.05, len, 10);
    bar.rotateZ(Math.PI / 2); bar.rotateY(Math.atan2(-dz, dx));
    bar.translate((gr.x0 + gr.x1) / 2, padH + gr.dy, (gr.z0 + gr.z1) / 2);
    push(gr.x0, gr.z0, 'metal', bar);
    [0.22, 0.78].forEach(function (t) {
      push(gr.x0, gr.z0, 'metal', cyl(gr.x0 + dx * t, (padH + gr.dy) / 2, gr.z0 + dz * t, 0.04, padH + gr.dy, 6));
    });
  });
  // gate sign + cones
  var gs = signMesh('TURBO SKATE PARK', 1.5, { color: '#FFF3D6', glow: '#3DD7FF', h: 128 });
  gs.position.set(P0.x, padH + 3.1, P0.z - P0.hd - 0.4); gs.rotation.y = Math.PI; scene.add(gs);
  [-2.6, 2.6].forEach(function (ox) { var p = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 3.1, 8), mats.dark); p.position.set(P0.x + ox, padH + 1.55, P0.z - P0.hd - 0.4); p.castShadow = true; scene.add(p); });
  [[-29, 358], [29, 358], [-29, 390], [29, 390], [10, 390]].forEach(function (cp) {
    var cone = new T.Mesh(new T.ConeGeometry(0.32, 0.8, 12), toon(0xFF7A1A, 0.6));
    cone.position.set(cp[0], padH + 0.4, cp[1]); cone.castShadow = true; scene.add(cone);
  });
}

/* ---------- landmarks ---------- */
function signMesh(text, h, opt) {
  var s = signTexture(text, opt || {});
  var mat = new T.MeshBasicMaterial({ map: s.tex, transparent: !(opt && opt.bg), toneMapped: false, side: T.DoubleSide });
  var m = new T.Mesh(new T.PlaneGeometry(h * s.aspect, h), mat);
  return m;
}
function faceRot(face) { return face === 'N' ? Math.PI : face === 'E' ? Math.PI / 2 : face === 'W' ? -Math.PI / 2 : 0; }
function faceVec(face) { return face === 'N' ? [0, -1] : face === 'S' ? [0, 1] : face === 'E' ? [1, 0] : [-1, 0]; }

/* entrance canopy + doors + sign on a landmark face; sets lm.entrance */
function entrance(lm, half, label, color, scene, wide) {
  var f = faceVec(lm.door.face), ex = lm.x + f[0] * (half + 0.05), ez = lm.z + f[1] * (half + 0.05);
  var w = wide || 6;
  var doors = new T.Mesh(new T.PlaneGeometry(w, 3.2), new T.MeshStandardMaterial({ color: 0x0c1218, metalness: 0.9, roughness: 0.05, emissive: 0xffd9a0, emissiveIntensity: 0.35 }));
  doors.position.set(ex + f[0] * 0.03, L.CURB_H + 1.6, ez + f[1] * 0.03); doors.rotation.y = faceRot(lm.door.face); scene.add(doors);
  push(lm.x, lm.z, 'trim', box(ex + f[0] * 1.6, L.CURB_H + 3.6, ez + f[1] * 1.6, f[0] ? 3.2 : w + 2, 0.35, f[1] ? 3.2 : w + 2));
  var s = signMesh(label, 1.0, { color: color, glow: color, h: 96 });
  s.position.set(ex + f[0] * 3.25, L.CURB_H + 4.25, ez + f[1] * 3.25); s.rotation.y = faceRot(lm.door.face); scene.add(s);
  lm.entrance = { x: lm.x + f[0] * (half + 1.6), z: lm.z + f[1] * (half + 1.6), face: lm.door.face };
}
function frontSign(lm, text, size, y, opt, scene) {
  var f = faceVec(lm.door.face), s = signMesh(text, size, opt);
  s.position.set(lm.x, y, lm.z + f[1] * 22.4); s.rotation.y = faceRot(lm.door.face); scene.add(s); return s;
}
function plazaUnder(lm) { push(lm.x, lm.z, 'plaza', top(lm.x, lm.z, L.LOT_HALF, L.LOT_HALF, L.CURB_H + 0.02, 3)); }
function glow(color, k) { return new T.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: k == null ? 0.6 : k, roughness: 0.35, metalness: 0.1 }); }
function toon(color, rough) { return new T.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.45 : rough, metalness: 0.05 }); }
var SPIN = [];   // things that turn or bob in update()

/* Jadon's Tower: glass tower with a rainbow JADON crown, helipad roof */
function buildTower(lm, scene) {
  var cx = lm.x, cz = lm.z; plazaUnder(lm);
  addBuilding(cx, cz, 22, 22, 6, 'glass1', { id: 'tower' });
  var y = 4.5 + 6 * FLOOR_M, tiers = [[17, 14], [13, 10], [9.5, 6]];
  tiers.forEach(function (t) {
    var y1 = y + t[1] * FLOOR_M;
    walls(cx, cz, t[0], t[0], y, y1, 12, FLOOR_M * 4, y).forEach(function (g) { push(cx, cz, 'glass1', g); });
    walls(cx, cz, t[0] + 0.25, t[0] + 0.25, y1 - 0.2, y1 + 0.8, 4, 4).forEach(function (g) { push(cx, cz, 'trimLight', g); });
    push(cx, cz, 'roof', top(cx, cz, t[0], t[0], y1 + 0.5, 6));
    SOL.push({ x: cx, z: cz, hw: t[0] + 0.3, hd: t[0] + 0.3, h: y1 + 0.5, id: 'tower', roof: true });
    y = y1 + 0.6;
  });
  // helipad on the top roof
  var pad = new T.Mesh(new T.CircleGeometry(7, 40).rotateX(-Math.PI / 2), glow(0x1d2433, 0.05)); pad.position.set(cx, y - 0.04, cz); scene.add(pad);
  var ring = new T.Mesh(new T.RingGeometry(6.2, 6.8, 48).rotateX(-Math.PI / 2), glow(0xFFD75E, 0.9)); ring.position.set(cx, y - 0.02, cz); scene.add(ring);
  var jay = signMesh('J', 9, { color: '#FFD75E', glow: '#FFB02E', h: 160 }); jay.rotation.x = -Math.PI / 2; jay.position.set(cx, y, cz); scene.add(jay);
  lm.roof = { x: cx + 4, z: cz + 4, y: y - 0.05 };
  // crown: JADON on all four sides, colors cycle
  var crown = new T.Group(); crown.position.set(cx, y - 3.2, cz);
  var cols = ['#FFD75E', '#3DD7FF', '#FF6B9E', '#7CFF8A'];
  [0, 1, 2, 3].forEach(function (k) {
    var s = signMesh("JADON'S TOWER", 1.9, { color: cols[k], glow: cols[k], h: 128 });
    var a = k * Math.PI / 2; s.position.set(Math.sin(a) * 9.85, 0, Math.cos(a) * 9.85); s.rotation.y = a; crown.add(s);
  });
  scene.add(crown);
  // spinning star on a mast
  push(cx, cz, 'metal', cyl(cx + 6, y + 6, cz - 6, 0.25, 12, 8));
  var star = new T.Mesh(starGeo(2.2, 0.6), glow(0xFFD75E, 1.4)); star.position.set(cx + 6, y + 13.5, cz - 6); scene.add(star);
  SPIN.push({ o: star, spin: 1.4 });
  entrance(lm, 22, 'ELEVATOR TO THE ROOF', '#FFD75E', scene, 6);
}
function starGeo(r, depth) {
  var s = new T.Shape();
  for (var i = 0; i < 10; i++) { var a = i / 10 * Math.PI * 2, rr = i % 2 ? r * 0.45 : r; var x = Math.sin(a) * rr, y = Math.cos(a) * rr; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
  var g = new T.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 }); g.center(); return g;
}
/* Toy Box: brick shop, striped awning, a big toy rocket on the roof */
function buildToys(lm, scene) {
  var cx = lm.x, cz = lm.z; plazaUnder(lm);
  var h = addBuilding(cx, cz, 22, 22, 3, 'brick', { lightTrim: true, id: 'toys' }) + 0.6;
  frontSign(lm, 'TOY BOX', 3.0, 6.4, { color: '#FFF3D6', glow: '#FF6B6B', h: 128 }, scene);
  var f = faceVec(lm.door.face);
  var stripes = new T.Group();
  for (var k = 0; k < 10; k++) {
    var aw = new T.Mesh(new T.BoxGeometry(3, 0.22, 2.8), toon(k % 2 ? 0xffffff : 0xE8343E, 0.7));
    aw.position.set(cx - 13.5 + k * 3, 4.0, cz + f[1] * 23.4); aw.rotation.x = f[1] * 0.2; aw.castShadow = true; stripes.add(aw);
  }
  scene.add(stripes);
  var rocket = new T.Group(); rocket.position.set(cx, h, cz);
  var body = new T.Mesh(new T.CylinderGeometry(2.2, 2.2, 10, 28), toon(0xf4f4f4, 0.3)); body.position.y = 7; rocket.add(body);
  var nose = new T.Mesh(new T.ConeGeometry(2.2, 4.4, 28), toon(0xE8343E, 0.35)); nose.position.y = 14.2; rocket.add(nose);
  var win = new T.Mesh(new T.CircleGeometry(0.9, 24), glow(0x3DD7FF, 0.8)); win.position.set(0, 9, 2.21); rocket.add(win);
  for (var q = 0; q < 4; q++) {
    var fin = new T.Mesh(new T.BoxGeometry(0.3, 4, 3), toon(0xE8343E, 0.35)); var a = q * Math.PI / 2;
    fin.position.set(Math.sin(a) * 2.6, 3.4, Math.cos(a) * 2.6); fin.rotation.y = a; rocket.add(fin);
  }
  var flame = new T.Mesh(new T.ConeGeometry(1.4, 3.2, 20), new T.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.85, toneMapped: false }));
  flame.rotation.x = Math.PI; flame.position.y = 0.6; rocket.add(flame);
  rocket.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
  scene.add(rocket); SPIN.push({ o: rocket, spin: 0.25 }); SPIN.push({ o: flame, flicker: true });
  entrance(lm, 22, 'OPEN', '#7CFFB2', scene, 4);
}
/* Mega Arcade: neon glass tower with a giant game controller sign */
function buildArcade(lm, scene) {
  var cx = lm.x, cz = lm.z; plazaUnder(lm);
  addBuilding(cx, cz, 22, 22, 9, 'glass2', { setback: true, id: 'arcade' });
  frontSign(lm, 'MEGA ARCADE', 2.6, 6.6, { color: '#F3D1FF', glow: '#B455FF', h: 128 }, scene);
  var f = faceVec(lm.door.face);
  // neon bands up the corners
  var neonA = glow(0xB455FF, 1.6), neonB = glow(0x3DD7FF, 1.6);
  [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(function (q, k) {
    var bar = new T.Mesh(new T.BoxGeometry(0.4, 22, 0.4), k % 2 ? neonA : neonB); bar.position.set(cx + q[0] * 22.3, 4.5 + 11, cz + q[1] * 22.3); scene.add(bar);
  });
  // controller over the door
  var pad = new T.Group(); pad.position.set(cx, 11.5, cz + f[1] * 23.6); pad.rotation.y = faceRot(lm.door.face);
  var base = new T.Mesh(new T.CapsuleGeometry(1.8, 5, 6, 16), toon(0x2a2f3a, 0.4)); base.rotation.z = Math.PI / 2; pad.add(base);
  var dpad = new T.Mesh(new T.BoxGeometry(1.6, 0.5, 0.4), glow(0xffffff, 0.4)); dpad.position.set(-2.4, 0, 1.6); pad.add(dpad);
  var dpad2 = dpad.clone(); dpad2.rotation.z = Math.PI / 2; pad.add(dpad2);
  [[2, 0.5, 0xFF5470], [2.9, -0.2, 0x3DFF9E], [2, -0.9, 0x3DD7FF], [1.1, -0.2, 0xFFD75E]].forEach(function (b) {
    var bt = new T.Mesh(new T.SphereGeometry(0.38, 16, 10), glow(b[2], 1.2)); bt.position.set(b[0], b[1], 1.6); pad.add(bt);
  });
  scene.add(pad);
  entrance(lm, 22, 'PLAY', '#E7B6FF', scene);
}
/* Pizza Palace: stone hall with columns and a giant spinning pizza */
function buildPizza(lm, scene) {
  var cx = lm.x, cz = lm.z; plazaUnder(lm);
  var h = addBuilding(cx, cz, 22, 22, 4, 'stone', { lightTrim: true, noPodium: true, id: 'pizza' }) + 0.6;
  var f = faceVec(lm.door.face), px = cx, pz = cz + f[1] * 25;
  push(cx, cz, 'trimLight', box(px, L.CURB_H + 0.35, pz, 18, 0.7, 6));
  for (var k = 0; k < 6; k++) push(cx, cz, 'trimLight', cyl(px - 7.5 + k * 3, L.CURB_H + 5.2, pz + f[1] * 1.6, 0.55, 9.6, 16));
  push(cx, cz, 'trimLight', box(px, L.CURB_H + 10.4, pz + f[1] * 0.6, 19, 1.2, 7.4));
  var s = signMesh('PIZZA PALACE', 1.05, { color: '#B3261E', h: 96 });
  s.position.set(px, L.CURB_H + 10.4, pz + f[1] * 4.32); s.rotation.y = faceRot(lm.door.face); scene.add(s);
  var pie = new T.Mesh(new T.CylinderGeometry(9, 9, 0.9, 48), [new T.MeshStandardMaterial({ color: 0xC98A3E, roughness: 0.8 }), new T.MeshStandardMaterial({ map: pizzaTex(), roughness: 0.7 }), new T.MeshStandardMaterial({ color: 0xC98A3E, roughness: 0.8 })]);
  pie.position.set(cx, h + 6, cz); pie.rotation.x = 0.35; pie.castShadow = true; scene.add(pie);
  push(cx, cz, 'metal', cyl(cx, h + 3, cz, 0.35, 6, 8));
  SPIN.push({ o: pie, spinY: 0.6 });
  entrance(lm, 22, 'HOT PIZZA', '#FFA24A', scene);
  lm.entrance = { x: px, z: pz + f[1] * 4.5, face: lm.door.face };
}
function pizzaTex() {
  var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
  g.fillStyle = '#C98A3E'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#E8B23A'; g.beginPath(); g.arc(128, 128, 112, 0, 6.3); g.fill();
  g.fillStyle = '#F6D46A'; for (var i = 0; i < 40; i++) { g.globalAlpha = 0.5; g.beginPath(); g.arc(128 + Math.sin(i * 7.1) * 90, 128 + Math.cos(i * 5.3) * 90, 10, 0, 6.3); g.fill(); }
  g.globalAlpha = 1; g.fillStyle = '#B3261E';
  var r = rng(77); for (var k = 0; k < 14; k++) { var a = r() * 6.3, d = 18 + r() * 78; g.beginPath(); g.arc(128 + Math.sin(a) * d, 128 + Math.cos(a) * d, 12, 0, 6.3); g.fill(); }
  g.strokeStyle = 'rgba(120,70,20,0.6)'; g.lineWidth = 3; for (var s = 0; s < 8; s++) { g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.sin(s * Math.PI / 4) * 112, 128 + Math.cos(s * Math.PI / 4) * 112); g.stroke(); }
  var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
/* Ice Cream Igloo: pastel shop with a giant three-scoop cone */
function buildIceCream(lm, scene) {
  var cx = lm.x, cz = lm.z; plazaUnder(lm);
  var h = addBuilding(cx, cz, 22, 22, 2, 'concrete', { lightTrim: true, id: 'icecream' }) + 0.6;
  frontSign(lm, 'ICE CREAM IGLOO', 2.2, 6.2, { color: '#E9FBFF', glow: '#7FE3FF', h: 128 }, scene);
  var cone = new T.Group(); cone.position.set(cx, h, cz);
  var c1 = new T.Mesh(new T.ConeGeometry(3.4, 10, 28), toon(0xD9A35A, 0.8)); c1.rotation.x = Math.PI; c1.position.y = 5; cone.add(c1);
  [[0xFFB6D5, 11], [0x9CF5C9, 14.4], [0xFFF3D6, 17.6]].forEach(function (s) {
    var b = new T.Mesh(new T.SphereGeometry(3.7, 28, 18), toon(s[0], 0.55)); b.position.y = s[1]; b.scale.y = 0.85; cone.add(b);
  });
  var cherry = new T.Mesh(new T.SphereGeometry(0.9, 18, 12), glow(0xE8343E, 0.3)); cherry.position.y = 21; cone.add(cherry);
  cone.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
  scene.add(cone); SPIN.push({ o: cone, bob: 0.6 });
  entrance(lm, 22, 'SCOOPS', '#7FE3FF', scene);
}
/* Puppy Park: fountain, benches, bone statue, four trampolines */
function buildPark(lm, scene, tramps) {
  var basin = new T.Mesh(new T.CylinderGeometry(6, 6.3, 0.8, 40, 1, true), mats.trimLight); basin.position.set(lm.x, L.CURB_H + 0.4, lm.z); scene.add(basin);
  var water = new T.Mesh(new T.CircleGeometry(5.9, 40).rotateX(-Math.PI / 2), mats.water); water.position.set(lm.x, L.CURB_H + 0.6, lm.z); scene.add(water);
  var col = new T.Mesh(new T.CylinderGeometry(0.5, 0.9, 2.6, 16), mats.trimLight); col.position.set(lm.x, L.CURB_H + 1.4, lm.z); col.castShadow = true; scene.add(col);
  // giant bone on top of the fountain
  var bone = new T.Group(); bone.position.set(lm.x, L.CURB_H + 4.2, lm.z);
  var bm = toon(0xFFF6E6, 0.5), sh = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 4, 16), bm); sh.rotation.z = Math.PI / 2; bone.add(sh);
  [[-2, 0.55], [-2, -0.55], [2, 0.55], [2, -0.55]].forEach(function (p) { var k = new T.Mesh(new T.SphereGeometry(0.8, 16, 12), bm); k.position.set(p[0], p[1], 0); bone.add(k); });
  bone.traverse(function (o) { if (o.isMesh) o.castShadow = true; }); scene.add(bone); SPIN.push({ o: bone, spinY: 0.5 });
  for (var k = 0; k < 8; k++) {
    var a = k * Math.PI / 4 + Math.PI / 8, bx = lm.x + Math.sin(a) * 11, bz = lm.z + Math.cos(a) * 11;
    var b = new T.Mesh(new T.BoxGeometry(2.2, 0.12, 0.6), mats.bark); b.position.set(bx, L.CURB_H + 0.5, bz); b.rotation.y = a; b.castShadow = true; scene.add(b);
  }
  var cols = [0xFF5470, 0x3DD7FF, 0xFFD75E, 0x7CFF8A];
  (tramps || []).forEach(function (t, i) {
    var g = new T.Group(); g.position.set(t.x, L.CURB_H, t.z);
    var frame = new T.Mesh(new T.TorusGeometry(t.r, 0.22, 10, 40), toon(cols[i % 4], 0.4)); frame.rotation.x = Math.PI / 2; frame.position.y = 0.75; g.add(frame);
    var mat = new T.Mesh(new T.CircleGeometry(t.r - 0.1, 36).rotateX(-Math.PI / 2), toon(0x15181f, 0.9)); mat.position.y = 0.72; g.add(mat);
    for (var q = 0; q < 6; q++) { var lg = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 0.75, 6), mats.metal); var aa = q / 6 * Math.PI * 2; lg.position.set(Math.sin(aa) * t.r, 0.37, Math.cos(aa) * t.r); g.add(lg); }
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; }); scene.add(g); t.mesh = mat;
  });
  var s = signMesh('PUPPY PARK', 1.0, { color: '#e9f2da', glow: '#7CFF8A', h: 96 });
  s.position.set(lm.x, L.CURB_H + 1.4, lm.z + L.LOT_HALF + 0.6); scene.add(s);
  lm.entrance = { x: lm.x, z: lm.z + 8, face: 'S' };
}

/* puffy clouds up where the dog flies */
function buildClouds(scene) {
  var r = rng(4242), geos = [];
  for (var i = 0; i < (Q === 'low' ? 14 : Q === 'medium' ? 20 : 26); i++) {
    var cx = (r() - 0.5) * 760, cz = (r() - 0.5) * 760, cy = 120 + r() * 90;
    for (var k = 0; k < 6; k++) { var s = new T.SphereGeometry(7 + r() * 9, 12, 8); s.translate(cx + (r() - 0.5) * 26, cy + (r() - 0.5) * 6, cz + (r() - 0.5) * 16); geos.push(s); }
  }
  var m = new T.Mesh(mergeGeometries(geos), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.12, transparent: true, opacity: 0.92, fog: false }));
  scene.add(m); return m;
}

/* distant skyline ring (no shadows, fogged) so the edge reads as more city */
function buildSkyline(scene) {
  var r = rng(123), geos = [[], [], []];
  for (var i = 0; i < (Q === 'low' ? 70 : Q === 'medium' ? 110 : 140); i++) {
    var a = r() * Math.PI * 2, d = 430 + r() * 260, w = 14 + r() * 26, h = 20 + r() * r() * 160;
    geos[i % 3].push.apply(geos[i % 3], walls(Math.sin(a) * d, Math.cos(a) * d, w / 2, w / 2, 0, h, 12, FLOOR_M * 4));
  }
  geos.forEach(function (g, k) { if (g.length) scene.add(new T.Mesh(mergeGeometries(g), mats['glass' + k])); });
}

/* ---------- rooftop billboards: funny signs over the taller filler blocks ---------- */
var BILLBOARDS = [
  { t: 'BURGER BARN', c: '#FFD75E' },
  { t: "WORLD'S OKAYEST PIZZA", c: '#FF9E5E' },
  { t: 'PET ROCKS 4 SALE', c: '#7CFF8A' },
  { t: 'GYM - STRONG SINCE JANUARY', c: '#3DD7FF' },
  { t: 'CAR WASH - NOW WITH SOAP!', c: '#7FE3FF' },
  { t: 'DENTIST - TEETH & HAIRCUTS', c: '#F3D1FF' },
  { t: 'HOT DOGS - SUSPICIOUSLY LONG', c: '#FF6B9E' },
  { t: 'BANK OF JADON - COUNTS TO 100', c: '#FFE9A8' },
  { t: 'MUSEUM OF OLD SOCKS', c: '#C9B8FF' },
  { t: 'NOODLE HOUSE - EXTRA WIGGLY', c: '#FFB02E' }
];
function buildBillboard(b, idx, scene) {
  var def = BILLBOARDS[idx % BILLBOARDS.length];
  var st = signTexture(def.t, { h: 128, color: def.c, glow: def.c, bg: '#14161c', border: def.c });
  var maxW = Math.min(b.hw * 1.7, 15), ph = Math.min(3.4, maxW / st.aspect), pw = ph * st.aspect;
  var grp = new T.Group(); grp.position.set(b.x, b.h + 0.6, b.z);
  grp.rotation.y = [0, Math.PI / 2, Math.PI, -Math.PI / 2][idx % 4];
  [-pw * 0.32, pw * 0.32].forEach(function (off) {
    var p2 = new T.Mesh(new T.BoxGeometry(0.22, 3.4, 0.22), mats.metal); p2.position.set(off, 1.7, 0); grp.add(p2);
  });
  var panel = new T.Mesh(new T.BoxGeometry(pw + 0.5, ph + 0.5, 0.3), mats.dark); panel.position.y = 3.4 + ph / 2; grp.add(panel);
  var mat = new T.MeshBasicMaterial({ map: st.tex, toneMapped: false });
  [0.17, -0.17].forEach(function (zo, k) {
    var pl = new T.Mesh(new T.PlaneGeometry(pw, ph), mat);
    pl.position.set(0, 3.4 + ph / 2, zo); if (k) pl.rotation.y = Math.PI;
    grp.add(pl);
  });
  grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
  scene.add(grp);
}

/* ---------- public ---------- */
export function buildWorld(scene, layout, JL, tex, quality) {
  L = JL; Q = quality; BSEG = quality === 'high' ? 5 : quality === 'medium' ? 4 : 3;
  chunks = {}; lampData = []; treeData = []; signals = null; sigPhase = -1; SOL = []; SPIN = [];
  makeMats(tex);
  mats.glass0 = mats.glass[0]; mats.glass1 = mats.glass[1]; mats.glass2 = mats.glass[2];
  root = new T.Group(); scene.add(root);
  buildGround();
  buildOutskirts(scene);
  var tramps = JL.trampolines(), places = [];
  layout.landmarks.forEach(function (lm) {
    if (lm.kind === 'tower') buildTower(lm, scene);
    else if (lm.kind === 'toys') buildToys(lm, scene);
    else if (lm.kind === 'arcade') buildArcade(lm, scene);
    else if (lm.kind === 'pizza') buildPizza(lm, scene);
    else if (lm.kind === 'icecream') buildIceCream(lm, scene);
    else if (lm.kind === 'gas') { var gs = buildGasStation(lm, scene, tex, quality); (gs && gs.solids || []).forEach(function (o) { SOL.push(o); }); }
    else if (lm.kind === 'park') { buildPark(lm, scene, tramps); SOL.push({ x: lm.x, z: lm.z, hw: 3.2, hd: 3.2, h: L.CURB_H + 3, id: 'fountain' }); }
    if (lm.entrance) places.push({ id: lm.id, kind: lm.kind, name: lm.name, color: lm.color, fun: lm.fun, x: lm.x, z: lm.z, entrance: lm.entrance, route: lm.door || lm.entrance, roof: lm.roof || null });
  });
  var bbCandidates = [];
  layout.fillers.forEach(function (p) {
    var s = L.fillerSpec(p);
    var style = s.style === 'glass' ? glassStyle(Math.floor(s.hue * 30)) : s.style;
    var bh = addBuilding(p.x, p.z, s.w, s.d, s.floors, style, { setback: s.setback, lightTrim: style === 'stone', id: 'f' });
    if (s.floors >= 7) bbCandidates.push({ x: p.x, z: p.z, hw: s.w, h: bh });
  });
  var bbCount = 0;
  bbCandidates.forEach(function (b) {
    if (bbCount >= 10) return;
    if (rng(L.hashStr('bb:' + b.x + ',' + b.z))() < 0.45) return;
    buildBillboard(b, bbCount++, scene);
  });
  var meshCount = 0;
  Object.keys(chunks).forEach(function (k) {
    var c = chunks[k];
    Object.keys(c).forEach(function (mn) {
      var mat = mats[mn]; if (!mat) return;
      var g = mergeGeometries(c[mn]);
      if (!g) return;
      var mesh = new T.Mesh(g, mat);
      mesh.castShadow = mn !== 'walk' && mn !== 'plaza' && mn !== 'grass' && mn !== 'aoSide' && mn !== 'aoGround';
      mesh.receiveShadow = true;
      if (mn === 'aoSide' || mn === 'aoGround') mesh.renderOrder = 1;
      root.add(mesh); meshCount++;
    });
  });
  buildProps(scene);
  buildSkyline(scene);
  var clouds = buildClouds(scene);
  var emissive = [mats.glass0, mats.glass1, mats.glass2, mats.brick, mats.concrete, mats.stone, mats.store];
  return {
    places: places,
    mats: mats,
    storeGlassMat: mats.storeGlass,
    solids: SOL.concat(parkedSolids),
    parkedCars: parkedCarsAPI,   // world2: takeable street-parked cars (spots + hide/show)
    tramps: tramps,
    skate: JL.skateParkFeatures(),
    clouds: clouds,
    meshCount: meshCount,
    roadMats: [mats.asphalt, mats.walk],
    setNight: function (k) {
      emissive.forEach(function (m) { m.emissiveIntensity = k * 1.15; });
      mats.lampHead.emissiveIntensity = 0.2 + k * 3.2;
      mats.pool.opacity = k * 0.22;
      /* the core's frame loop owns road envMapIntensity (wetness x night);
         here we only record the night factor for it */
      [mats.asphalt, mats.walk].forEach(function (m) { m.userData.nightK = k; });
      clouds.material.color.setHex(k > 0.8 ? 0x5a6688 : k > 0.3 ? 0xffc8b0 : 0xffffff);
      clouds.material.emissiveIntensity = k > 0.8 ? 0.02 : 0.12;
    },
    update: function (t, dt) {
      updateSignals(t);
      SPIN.forEach(function (s) {
        if (s.spin) s.o.rotation.y += s.spin * dt;
        if (s.spinY) s.o.rotation.y += s.spinY * dt;
        if (s.bob) { s.o.rotation.y += 0.3 * dt; s.o.position.y += Math.sin(t * 1.6) * s.bob * dt; }
        if (s.flicker) s.o.scale.set(1, 0.85 + Math.random() * 0.35, 1);
      });
    }
  };
}
