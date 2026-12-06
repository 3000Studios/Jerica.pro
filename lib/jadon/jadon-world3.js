/* Jadon's City — WORLD EXPANSION builder (world3 piece, 2026-12-05).
   Everything the expansion adds, built on top of the shipped world:

     ANNEX     17 new buildings on pads along the Northgate arc (radius
               370, between the ring road and the dirt ring), the airport
               road pair, and two forest cabins — denser city, more
               rooftop kit and billboards. The middle arc building is the
               Jadon Cinema.
     AIRPORT   Jadon INTERNATIONAL Airport at the east edge of the map:
               280 m runway, terminal with an INTERNATIONAL sign, control
               tower, hangar, a parked cartoon plane, five country flags,
               windsock, taxiway to the ring road, plane-spotters' bench.
     FOREST    The Whispering Woods at the west edge: hundreds of
               instanced trees (solids for cars, Jadon slips between
               them), a winding dirt trail, clearings, a campsite with a
               tent and a fire pit, birdsong ambience hooks.
     TRACK     The Jadon GP race circuit at the north edge — banked
               ribbon, start gantry + lights, grandstand, pit lane, tire
               stacks. The league consumes L3.raceTrack() (jadon-layout3).
     RINK      An open-air roller rink by the skate park: oval pad on
               'park' surface (the blade bonus), rails, disco lights at
               night, a boombox, and a near-rink hook for the radio.
     INTERIORS Walk-in rooms for the Cinema, Mega Arcade, Pizza Palace,
               Toy Box and Ice Cream Igloo. Rooms live in a lot under the
               city at L3.INTERIOR_Y; only the room you are in is visible
               (and its video screen only plays then). Door prompt ->
               teleport in, no loading screen. SOLO ONLY: entering is
               refused while a friend session is live (multiplayer stays
               outside-only), and the core's net layer never sees the lot.

   createWorld3(ctx, hooks): ctx is the shared game CTX (THREE, scene,
   layout, quality, solids, groundY, audio, player, hud, time). hooks:
     mats()        -> the world builder's material table (unified look);
                      a flat-color fallback is built when absent
     places()      -> the core PLACES array (landmark entrances)
     teleport(x, y, z)  move the player (core also refreshes near-solids
                      and resets the camera)
     soloOnly()    -> true when no friend session is live
     isNight()     -> true at night (disco/beacon/flag dressing)
     screenClips() -> the billboards module's clip names (theater screen)
     screenBase()  -> URL prefix for assets/city/screens/
     nearRink(on)  -> player entered/left the rink area (radio hook)
     ambience(kind)-> soft world sounds ('forest' birdsong)
   Returns { update, nearPrompt, interact, inside, groundOverride,
             track, forest, airport, rink, annexCount, treeCount }.

   Performance: static geometry merges into per-material chunks exactly
   like jadon-world.js; trees/props are instanced; update() allocates
   nothing (all refs and temps are built once here). */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from '../utils/BufferGeometryUtils.js';
import { signTexture, boardTexture, FLOOR_M } from '../city/city-tex.js';
import { roundedPrismGeo } from './jadon-graphics.js';

var T = THREE;
var L3 = (typeof window !== 'undefined' && window.JadonLayout3) || null;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function createWorld3(ctx, hooks) {
  hooks = hooks || {};
  if (!L3) throw new Error('jadon-world3: JadonLayout3 missing (load jadon-layout3.js first)');
  var scene = ctx.scene, JL = ctx.layout, Q = ctx.quality || 'high';
  var player = ctx.player, audio = ctx.audio || null, hud = ctx.hud || {};
  var low = Q === 'low';

  /* ---------- materials: the world's table when offered, else flat ---------- */
  function std(o) { return new T.MeshStandardMaterial(o); }
  var mats;
  if (hooks.mats && hooks.mats() && hooks.mats().asphalt) {
    mats = hooks.mats();
  } else {
    mats = {
      asphalt: std({ color: 0x3c4046, roughness: 1 }), walk: std({ color: 0x9aa0a4, roughness: 0.95 }),
      plaza: std({ color: 0xb8b0a0, roughness: 0.8 }), grass: std({ color: 0x59883c, roughness: 1 }),
      dirt: std({ color: 0x8a6a44, roughness: 1 }), roof: std({ color: 0x555a60, roughness: 0.95 }),
      trim: std({ color: 0x3b3f45, roughness: 0.55, metalness: 0.35 }), trimLight: std({ color: 0xcfc8ba, roughness: 0.7 }),
      metal: std({ color: 0x8a9099, roughness: 0.4, metalness: 0.8 }), dark: std({ color: 0x1b1d21, roughness: 0.6, metalness: 0.4 }),
      paintW: std({ color: 0xe9e9e4, roughness: 0.7 }), paintY: std({ color: 0xe0b12e, roughness: 0.7 }),
      brick: std({ color: 0x9a5a48, roughness: 0.9 }), concrete: std({ color: 0xa8a49a, roughness: 0.9 }),
      stone: std({ color: 0x8d8d94, roughness: 0.9 }), store: std({ color: 0x6a86a0, roughness: 0.3, metalness: 0.4 }),
      bark: std({ color: 0x4a3626, roughness: 1 }), leaf: std({ color: 0x47662f, roughness: 0.9 }),
      leaf2: std({ color: 0x5b7236, roughness: 0.9 }), water: std({ color: 0x24465a, roughness: 0.2 })
    };
    mats.glass0 = mats.glass1 = mats.glass2 = std({ color: 0x7fa8c8, roughness: 0.15, metalness: 0.6 });
  }
  var own = {
    ice: std({ color: 0xcfe8f5, roughness: 0.16, metalness: 0.05, envMapIntensity: 1.2 }),
    curbR: std({ color: 0xd23b2e, roughness: 0.7 }), // registered into mats below so chunks can use it
    toonW: std({ color: 0xf4f4f4, roughness: 0.35 }),
    toonR: std({ color: 0xe8343e, roughness: 0.4 }),
    tent: std({ color: 0xff7a1a, roughness: 0.7 }),
    flame: new T.MeshBasicMaterial({ color: 0xffb02e, toneMapped: false }),
    beacon: new T.MeshBasicMaterial({ color: 0xff4040, toneMapped: false }),
    rwyLight: new T.MeshBasicMaterial({ color: 0xbfe3ff, toneMapped: false }),
    screenOff: std({ color: 0x0a0d12, roughness: 0.4 })
  };

  /* ---------- chunk merging (same pattern as jadon-world.js) ---------- */
  var root = new T.Group(); root.name = 'world3'; scene.add(root);
  var chunks = {};
  function chunkKey(x, z) { return Math.floor((x + JL.HALF) / (JL.PITCH * 2)) + ':' + Math.floor((z + JL.HALF) / (JL.PITCH * 2)); }
  function push(x, z, mat, geo) { var k = chunkKey(x, z); var c = chunks[k] || (chunks[k] = {}); (c[mat] || (c[mat] = [])).push(geo); }
  function quad(p0, p1, p2, p3, n, uv) {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([].concat(p0, p1, p2, p3), 3));
    g.setAttribute('normal', new T.Float32BufferAttribute([].concat(n, n, n, n), 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  }
  function walls(cx, cz, hw, hd, y0, y1, tw, th, vOff) {
    var x0 = cx - hw, x1 = cx + hw, z0 = cz - hd, z1 = cz + hd, v0 = (vOff || 0) / th, v1 = v0 + (y1 - y0) / th;
    var W = 2 * hw / tw, D = 2 * hd / tw, out = [];
    out.push(quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [0, v0, W, v0, W, v1, 0, v1]));
    out.push(quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [0, v0, W, v0, W, v1, 0, v1]));
    out.push(quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [0, v0, D, v0, D, v1, 0, v1]));
    out.push(quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [0, v0, D, v0, D, v1, 0, v1]));
    return out;
  }
  function top(cx, cz, hw, hd, y, tile) {
    var x0 = cx - hw, x1 = cx + hw, z0 = cz - hd, z1 = cz + hd, t = tile || 4;
    return quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [x0 / t, -z1 / t, x1 / t, -z1 / t, x1 / t, -z0 / t, x0 / t, -z0 / t]);
  }
  function box(cx, cy, cz, w, h, d) { var g = new T.BoxGeometry(w, h, d); g.translate(cx, cy, cz); return g; }
  function rbox(cx, yBase, cz, w, h, d, r) { var g = roundedPrismGeo(w, d, h, r, 3); g.translate(cx, yBase, cz); return g; }
  function cyl(cx, cy, cz, r, h, seg) { var g = new T.CylinderGeometry(r, r, h, seg || 12); g.translate(cx, cy, cz); return g; }
  function ribbon(pts, w, mat, tile, yOff) {
    for (var i = 0; i + 1 < pts.length; i++) {
      var a = pts[i], b = pts[i + 1];
      var dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, hw = w / 2;
      var nx = -dz / l * hw, nz = dx / l * hw;
      push(a.x, a.z, mat, quad(
        [a.x + nx, a.y + (yOff || 0), a.z + nz], [b.x + nx, b.y + (yOff || 0), b.z + nz], [b.x - nx, b.y + (yOff || 0), b.z - nz], [a.x - nx, a.y + (yOff || 0), a.z - nz],
        [0, 1, 0], [0, 0, l / tile, 0, l / tile, w / tile, 0, w / tile]));
    }
  }
  function signMesh(text, h, opt) {
    var s = signTexture(text, opt || {});
    var m = new T.Mesh(new T.PlaneGeometry(h * s.aspect, h), new T.MeshBasicMaterial({ map: s.tex, transparent: !(opt && opt.bg), toneMapped: false, side: T.DoubleSide }));
    return m;
  }
  function ground(x, z) { return JL.terrainHeight(x, z); }
  function addSolid(x, z, hw, hd, h, id, roof) {
    var s = { x: x, z: z, hw: hw, hd: hd, h: h, id: id };
    if (roof) s.roof = true;
    ctx.solids.push(s);
    return s;
  }
  function rotHW(w, d, rot) {
    var c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    return { hw: (w * c + d * s) / 2, hd: (w * s + d * c) / 2 };
  }

  /* animation refs (built once; update allocates nothing) */
  if (!mats.curbR) mats.curbR = own.curbR;
  var anim = { flags: [], beacons: [], flames: [], sock: null, disco: [], fireGlow: null };
  var BSEG = Q === 'high' ? 5 : Q === 'medium' ? 4 : 3;

  /* ================= ANNEX buildings ================= */
  var annexCount = 0;
  var _rm = new T.Matrix4(), _rm2 = new T.Matrix4();
  function rotGeo(g, b) { // rotate a world-space geometry about the building centre
    if (!b.rot) return g;
    _rm.makeTranslation(b.x, 0, b.z);
    _rm2.makeRotationY(b.rot);
    _rm.multiply(_rm2);
    _rm2.makeTranslation(-b.x, 0, -b.z);
    _rm.multiply(_rm2);
    g.applyMatrix4(_rm);
    return g;
  }
  function annexBuilding(b) {
    var gy = ground(b.x, b.z), padH = gy + 0.12;
    // pad (the skate-park pattern: plaza top + walk skirt)
    push(b.x, b.z, 'plaza', top(b.x, b.z, b.w / 2 + 3.4, b.d / 2 + 3.4, padH, 3));
    walls(b.x, b.z, b.w / 2 + 3.4, b.d / 2 + 3.4, gy - 0.4, padH, 3, 3).forEach(function (g) { push(b.x, b.z, 'walk', g); });
    addSolid(b.x, b.z, b.w / 2 + 3.4, b.d / 2 + 3.4, padH, 'annexpad');
    var hw = b.w / 2, hd = b.d / 2, floors = b.floors;
    var style = b.style === 'glass' ? 'glass' + (Math.floor(JL.hashStr('annex:' + b.x) % 3)) : b.style;
    var tile = style.indexOf('glass') === 0 ? [12, FLOOR_M * 4] : [6, FLOOR_M * 2];
    var pod = b.theater || floors <= 1 ? 0 : 4.5;
    var h = pod + floors * FLOOR_M;
    if (pod) {
      walls(b.x, b.z, hw, hd, padH, padH + pod, 12, 4.5).forEach(function (g) { push(b.x, b.z, 'store', rotGeo(g, b)); });
      push(b.x, b.z, 'trim', rotGeo(rbox(b.x, padH + pod - 0.05, b.z, (hw + 0.28) * 2, 0.55, (hd + 0.28) * 2, 0.16), b));
    }
    walls(b.x, b.z, hw, hd, padH + (pod || 0), padH + h, tile[0], tile[1], pod).forEach(function (g) { push(b.x, b.z, style, rotGeo(g, b)); });
    push(b.x, b.z, 'trim', rotGeo(rbox(b.x, padH + h - 0.2, b.z, (hw + 0.32) * 2, 1.1, (hd + 0.32) * 2, 0.22), b));
    push(b.x, b.z, 'roof', rotGeo(top(b.x, b.z, hw, hd, padH + h + 0.6, 6), b));
    // rooftop kit: AC boxes + the odd water tower, deterministic per building
    var r = JL.rng(JL.hashStr('annexroof:' + b.x + ',' + b.z));
    var n = 1 + Math.floor(r() * 3);
    for (var i = 0; i < n; i++) {
      var bw = 1.5 + r() * 3, bd = 1.5 + r() * 3;
      push(b.x, b.z, 'metal', rotGeo(rbox(b.x + (r() - 0.5) * (hw - bw) * 1.3, padH + h + 0.6, b.z + (r() - 0.5) * (hd - bd) * 1.3, bw, 1.4, bd, 0.12), b));
    }
    if (b.style === 'brick' && r() < 0.5) {
      var wx = b.x + (r() - 0.5) * hw, wz = b.z + (r() - 0.5) * hd;
      push(b.x, b.z, 'bark', rotGeo(cyl(wx, padH + h + 4.4, wz, 1.7, 3.6, 12), b));
      push(b.x, b.z, 'dark', rotGeo(cyl(wx, padH + h + 6.6, wz, 1.9, 0.6, 12), b));
    }
    var sw = rotHW(b.w, b.d, b.rot || 0);
    addSolid(b.x, b.z, sw.hw + 0.3, sw.hd + 0.3, padH + h + 0.6, 'annex', true);
    annexCount++;
    if (b.billboard) {
      var grp = new T.Group(); grp.position.set(b.x, padH + h + 0.6, b.z); grp.rotation.y = (b.rot || 0) + Math.PI;
      var panel = new T.Mesh(new T.BoxGeometry(9.5, 2.9, 0.3), mats.dark); panel.position.y = 3.4; grp.add(panel);
      [-3, 3].forEach(function (off) { var p = new T.Mesh(new T.BoxGeometry(0.22, 3.4, 0.22), mats.metal); p.position.set(off, 1.7, 0); grp.add(p); });
      var sm = signMesh(b.billboard, 2.2, { color: '#FFD75E', glow: '#FFB02E', h: 96 });
      sm.position.set(0, 3.4, 0.18); grp.add(sm);
      var sm2 = sm.clone(); sm2.rotation.y = Math.PI; sm2.position.z = -0.18; grp.add(sm2);
      grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      root.add(grp);
    }
    return { padH: padH, h: h };
  }
  var theaterBuilt = null;
  L3.annexList(JL).forEach(function (b) {
    var built = annexBuilding(b);
    if (b.theater) {
      theaterBuilt = { b: b, padH: built.padH, h: built.h };
      // marquee on the south face (toward the ring road + city)
      var mz = b.z + b.d / 2;
      var mq = new T.Mesh(new T.BoxGeometry(16, 1.1, 3.4), mats.trim); mq.position.set(b.x, built.padH + 4.4, mz + 1.4); root.add(mq);
      var sign = signMesh('JADON CINEMA', 2.6, { color: '#FFF3D6', glow: '#FF5470', h: 128 });
      sign.position.set(b.x, built.padH + 6.6, mz + 0.25); root.add(sign);
      var door = new T.Mesh(new T.PlaneGeometry(5, 3.4), std({ color: 0x0c1218, metalness: 0.8, roughness: 0.2, emissive: 0xffd9a0, emissiveIntensity: 0.3 }));
      door.position.set(b.x, built.padH + 1.7, mz + 0.06); root.add(door);
    }
  });

  /* ================= AIRPORT ================= */
  var AP = L3.AIRPORT;
  (function buildAirport() {
    var gy = ground(AP.cx, AP.cz);
    // runway slab + markings
    var rz = (AP.runway.z0 + AP.runway.z1) / 2;
    push(AP.runway.x, rz, 'asphalt', top(AP.runway.x, rz, AP.runway.w / 2, (AP.runway.z1 - AP.runway.z0) / 2, gy + 0.07, 7));
    for (var dz = AP.runway.z0 + 14; dz < AP.runway.z1 - 8; dz += 16) {
      push(AP.runway.x, dz, 'paintW', top(AP.runway.x, dz, 0.22, 3.4, gy + 0.085, 1));
    }
    [AP.runway.z0 + 5, AP.runway.z1 - 5].forEach(function (tz) {
      for (var bx = -9; bx <= 9; bx += 4.5) push(AP.runway.x + bx, tz, 'paintW', top(AP.runway.x + bx, tz, 1.1, 2.6, gy + 0.085, 1));
    });
    // runway edge lights (instanced, unlit material = they glow at night)
    var lightGeo = new T.BoxGeometry(0.32, 0.32, 0.32);
    var nLights = Math.floor((AP.runway.z1 - AP.runway.z0) / 20) * 2;
    var lights = new T.InstancedMesh(lightGeo, own.rwyLight, nLights);
    var m4 = new T.Matrix4(), li = 0;
    for (var lz = AP.runway.z0 + 6; lz <= AP.runway.z1 - 6 && li < nLights - 1; lz += 20) {
      m4.makeTranslation(AP.runway.x - AP.runway.w / 2 - 1, gy + 0.3, lz); lights.setMatrixAt(li++, m4);
      m4.makeTranslation(AP.runway.x + AP.runway.w / 2 + 1, gy + 0.3, lz); lights.setMatrixAt(li++, m4);
    }
    lights.count = li; root.add(lights);
    // apron + taxiway
    push(AP.apron.x, AP.apron.z, 'plaza', top(AP.apron.x, AP.apron.z, AP.apron.hw, AP.apron.hd, gy + 0.06, 3));
    ribbon([{ x: AP.taxiway.x0, y: gy + 0.05, z: AP.taxiway.z }, { x: AP.taxiway.x1, y: gy + 0.05, z: AP.taxiway.z }], AP.taxiway.w, 'asphalt', 7);
    ribbon([{ x: AP.taxiway.x0, y: gy + 0.065, z: AP.taxiway.z }, { x: AP.taxiway.x1, y: gy + 0.065, z: AP.taxiway.z }], 0.3, 'paintY', 7);
    var gate = signMesh('JADON INTERNATIONAL', 2.0, { color: '#BFE3FF', glow: '#3DD7FF', h: 128 });
    gate.position.set(AP.taxiway.x0 + 2, gy + 3.4, AP.taxiway.z - 7); gate.rotation.y = -Math.PI / 2; root.add(gate);
    // terminal (glass, long axis along z)
    var tm = AP.terminal, th = tm.floors * FLOOR_M + 4.5;
    walls(tm.x, tm.z, tm.w / 2, tm.d / 2, gy, gy + 4.5, 12, 4.5).forEach(function (g) { push(tm.x, tm.z, 'store', g); });
    walls(tm.x, tm.z, tm.w / 2, tm.d / 2, gy + 4.5, gy + th, 12, FLOOR_M * 4, 4.5).forEach(function (g) { push(tm.x, tm.z, 'glass1', g); });
    push(tm.x, tm.z, 'trim', rbox(tm.x, gy + th - 0.2, tm.z, tm.w + 0.64, 1.1, tm.d + 0.64, 0.22));
    push(tm.x, tm.z, 'roof', top(tm.x, tm.z, tm.w / 2, tm.d / 2, gy + th + 0.6, 6));
    addSolid(tm.x, tm.z, tm.w / 2 + 0.3, tm.d / 2 + 0.3, gy + th + 0.6, 'terminal', true);
    var intl = signMesh('INTERNATIONAL', 2.3, { color: '#FFFFFF', glow: '#3DD7FF', h: 128 });
    intl.position.set(tm.x + tm.w / 2 + 0.3, gy + th - 3.4, tm.z); intl.rotation.y = Math.PI / 2; root.add(intl);
    var jia = signMesh('JADON INTERNATIONAL', 1.7, { color: '#FFF3D6', glow: '#FFB02E', h: 128 });
    jia.position.set(tm.x - tm.w / 2 - 0.3, gy + th - 3.2, tm.z); jia.rotation.y = -Math.PI / 2; root.add(jia);
    // control tower
    var tw = AP.tower;
    push(tw.x, tw.z, 'trim', cyl(tw.x, gy + tw.shaftH / 2, tw.z, tw.r, tw.shaftH, 14));
    push(tw.x, tw.z, 'glass0', cyl(tw.x, gy + tw.shaftH + 1.5, tw.z, tw.cabR, 3, 14));
    push(tw.x, tw.z, 'dark', cyl(tw.x, gy + tw.shaftH + 3.5, tw.z, tw.cabR + 0.5, 0.8, 14));
    addSolid(tw.x, tw.z, tw.cabR, tw.cabR, gy + tw.shaftH + 3.9, 'tower');
    var bc = new T.Mesh(new T.SphereGeometry(0.42, 10, 8), own.beacon);
    bc.position.set(tw.x, gy + tw.shaftH + 4.4, tw.z); root.add(bc); anim.beacons.push(bc);
    // hangar
    var hg = AP.hangar;
    walls(hg.x, hg.z, hg.w / 2, hg.d / 2, gy, gy + hg.h * 0.62, 6, FLOOR_M * 2).forEach(function (g) { push(hg.x, hg.z, 'concrete', g); });
    var roofG = new T.SphereGeometry(hg.w / 2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    roofG.scale(1, (hg.h * 0.45) / (hg.w / 2), hg.d / hg.w);
    roofG.translate(hg.x, gy + hg.h * 0.62, hg.z); push(hg.x, hg.z, 'metal', roofG);
    var hdoor = new T.Mesh(new T.PlaneGeometry(hg.w * 0.8, hg.h * 0.58), mats.dark);
    hdoor.position.set(hg.x + hg.w / 2 + 0.06, gy + hg.h * 0.3, hg.z); hdoor.rotation.y = Math.PI / 2; root.add(hdoor);
    addSolid(hg.x, hg.z, hg.w / 2 + 0.3, hg.d / 2 + 0.3, gy + hg.h, 'hangar', true);
    // the parked cartoon plane (nose east, on the apron)
    var plane = new T.Group(); plane.position.set(AP.plane.x, gy + 0.06, AP.plane.z); plane.rotation.y = AP.plane.heading;
    var fus = new T.Mesh(new T.CapsuleGeometry(1.6, 9, 4, 12).rotateX(Math.PI / 2), own.toonW); fus.position.y = 2.1; plane.add(fus);
    var nose = new T.Mesh(new T.SphereGeometry(1.6, 12, 10), own.toonW); nose.position.set(0, 2.1, 6.1); plane.add(nose);
    var stripe = new T.Mesh(new T.BoxGeometry(3.26, 0.5, 10.5), own.toonR); stripe.position.y = 1.75; plane.add(stripe);
    var winBand = new T.Mesh(new T.BoxGeometry(3.24, 0.55, 8.6), mats.dark); winBand.position.y = 2.75; plane.add(winBand);
    var wing = new T.Mesh(new T.BoxGeometry(13.5, 0.22, 2.3), own.toonW); wing.position.set(0, 1.5, 0.4); plane.add(wing);
    [-4.4, 4.4].forEach(function (ex) {
      var eng = new T.Mesh(new T.CylinderGeometry(0.62, 0.62, 1.9, 12).rotateX(Math.PI / 2), mats.metal);
      eng.position.set(ex, 1.15, 0.4); plane.add(eng);
    });
    var fin = new T.Mesh(new T.BoxGeometry(0.24, 3.1, 1.9), own.toonR); fin.position.set(0, 4.3, -5.4); plane.add(fin);
    var stab = new T.Mesh(new T.BoxGeometry(5.4, 0.2, 1.5), own.toonW); stab.position.set(0, 3.1, -5.5); plane.add(stab);
    [[-1.9, 2.6], [1.9, 2.6], [-1.9, -3.4], [1.9, -3.4]].forEach(function (wp) {
      var legM = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 1.1, 6), mats.dark); legM.position.set(wp[0], 0.55, wp[1]); plane.add(legM);
      var wheel = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 0.24, 10).rotateZ(Math.PI / 2), mats.dark); wheel.position.set(wp[0], 0.42, wp[1]); plane.add(wheel);
    });
    var pbc = new T.Mesh(new T.SphereGeometry(0.2, 8, 6), own.beacon); pbc.position.set(0, 3.9, -5.4); plane.add(pbc); anim.beacons.push(pbc);
    plane.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    root.add(plane);
    addSolid(AP.plane.x, AP.plane.z, 2.2, 6.4, gy + 4.2, 'plane');
    // flags of five countries in front of the terminal
    function flagTexture(design) {
      var c = document.createElement('canvas'); c.width = 128; c.height = 84;
      var g = c.getContext('2d');
      if (design === 'usa') {
        for (var i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#b22234'; g.fillRect(0, i * 12, 128, 12); }
        g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, 54, 48);
        g.fillStyle = '#ffffff';
        for (var r2 = 0; r2 < 4; r2++) for (var s2 = 0; s2 < 5; s2++) { g.beginPath(); g.arc(6 + s2 * 11, 7 + r2 * 11, 2.2, 0, 6.3); g.fill(); }
      } else if (design === 'canada') {
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 84);
        g.fillStyle = '#d80621'; g.fillRect(0, 0, 30, 84); g.fillRect(98, 0, 30, 84);
        g.beginPath(); g.moveTo(64, 18); g.lineTo(76, 42); g.lineTo(64, 66); g.lineTo(52, 42); g.closePath(); g.fill();
      } else if (design === 'japan') {
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 84);
        g.fillStyle = '#bc002d'; g.beginPath(); g.arc(64, 42, 17, 0, 6.3); g.fill();
      } else if (design === 'brazil') {
        g.fillStyle = '#009c3b'; g.fillRect(0, 0, 128, 84);
        g.fillStyle = '#ffdf00'; g.beginPath(); g.moveTo(64, 8); g.lineTo(116, 42); g.lineTo(64, 76); g.lineTo(12, 42); g.closePath(); g.fill();
        g.fillStyle = '#002776'; g.beginPath(); g.arc(64, 42, 15, 0, 6.3); g.fill();
      } else { // france
        g.fillStyle = '#0055a4'; g.fillRect(0, 0, 43, 84);
        g.fillStyle = '#ffffff'; g.fillRect(43, 0, 42, 84);
        g.fillStyle = '#ef4135'; g.fillRect(85, 0, 43, 84);
      }
      var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
    }
    AP.flags.forEach(function (f, fi) {
      push(f.x, f.z, 'dark', cyl(f.x, gy + 3.5, f.z, 0.07, 7, 6));
      var fl = new T.Mesh(new T.PlaneGeometry(2.3, 1.5), new T.MeshBasicMaterial({ map: flagTexture(f.design), side: T.DoubleSide, toneMapped: false }));
      fl.position.set(f.x + 1.18, gy + 6.1, f.z); root.add(fl);
      anim.flags.push({ mesh: fl, phase: fi * 1.3 });
    });
    // windsock
    var ws = AP.windsock;
    push(ws.x, ws.z, 'dark', cyl(ws.x, gy + 2.5, ws.z, 0.06, 5, 6));
    var sock = new T.Group(); sock.position.set(ws.x, gy + 4.9, ws.z);
    var cone = new T.Mesh(new T.ConeGeometry(0.42, 1.9, 10).rotateZ(Math.PI / 2), own.tent);
    cone.position.x = 1.0; sock.add(cone); root.add(sock); anim.sock = sock;
    // plane-spotters' viewing spot
    var vw = AP.viewing;
    push(vw.x, vw.z, 'bark', box(vw.x, gy + 0.55, vw.z, 2.6, 0.14, 0.6));
    push(vw.x, vw.z, 'bark', box(vw.x, gy + 0.95, vw.z, 0.5, 0.14, 0.55));
    var vs = signMesh('PLANE SPOTTERS', 0.9, { color: '#BFE3FF', glow: '#3DD7FF', h: 64 });
    vs.position.set(vw.x, gy + 1.8, vw.z + 1.2); root.add(vs);
    var bk = new T.Mesh(new T.SphereGeometry(0.3, 8, 6), own.beacon);
    bk.position.set(AP.beacon.x, gy + 0.3, AP.beacon.z); root.add(bk); anim.beacons.push(bk);
  })();

  /* ================= FOREST ================= */
  var treeCount = 0;
  (function buildForest() {
    var F = L3.FOREST;
    var trees = L3.forestTrees(JL, F.treeCounts[Q] || 300);
    treeCount = trees.length;
    var trunkG = cyl(0, 1.6, 0, 0.16, 3.2, 7);
    function canopy(seed) {
      var g = mergeVertices(new T.IcosahedronGeometry(2.4, 2)), pos = g.attributes.position, rr = JL.rng(seed), v = new T.Vector3();
      for (var k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k); var s2 = 0.82 + rr() * 0.32; v.multiplyScalar(s2); v.y *= 0.85; pos.setXYZ(k, v.x, v.y, v.z); }
      g.computeVertexNormals(); g.translate(0, 4.6, 0); return g;
    }
    var trunks = new T.InstancedMesh(trunkG, mats.bark, trees.length);
    var c1 = new T.InstancedMesh(canopy(5), mats.leaf, trees.length), c2 = new T.InstancedMesh(canopy(9), mats.leaf2, trees.length);
    var m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), p = new T.Vector3(), sc = new T.Vector3();
    var n1 = 0, n2 = 0;
    trees.forEach(function (tr, tri) {
      var y = ground(tr.x, tr.z);
      e.set(0, tr.rot, 0); q.setFromEuler(e); p.set(tr.x, y, tr.z); sc.set(tr.s, tr.s, tr.s);
      m.compose(p, q, sc); trunks.setMatrixAt(tri, m);
      if (tr.v === 0) c1.setMatrixAt(n1++, m); else c2.setMatrixAt(n2++, m);
      addSolid(tr.x, tr.z, 0.25, 0.25, y + 3.4 * tr.s, 'tree');
    });
    c1.count = n1; c2.count = n2;
    [trunks, c1, c2].forEach(function (t) { t.castShadow = true; t.receiveShadow = true; root.add(t); });
    // underbrush + rocks (instanced, no solids)
    var brushN = Q === 'high' ? 120 : Q === 'medium' ? 80 : 50;
    var brush = new T.InstancedMesh(new T.SphereGeometry(0.9, 8, 6), mats.leaf2, brushN);
    var br = JL.rng(JL.hashStr('world3:brush'));
    for (var bi = 0; bi < brushN; bi++) {
      var bx = F.cx + (br() * 2 - 1) * (F.rect.hw - 3), bz = F.cz + (br() * 2 - 1) * (F.rect.hd - 3), by = ground(bx, bz);
      e.set(0, br() * 6.28, 0); q.setFromEuler(e); p.set(bx, by + 0.3, bz); sc.set(0.7 + br(), 0.5 + br() * 0.5, 0.7 + br());
      m.compose(p, q, sc); brush.setMatrixAt(bi, m);
    }
    root.add(brush);
    // campsite: pyramid tent, log benches, fire pit with a flickering flame
    var cs = F.campsite, cgy = ground(cs.x, cs.z);
    var tent = new T.Mesh(new T.ConeGeometry(2.3, cs.tent.h, 4), own.tent);
    tent.position.set(cs.tent.x, cgy + cs.tent.h / 2, cs.tent.z); tent.rotation.y = Math.PI / 4; tent.castShadow = true; root.add(tent);
    addSolid(cs.tent.x, cs.tent.z, 1.5, 1.5, cgy + cs.tent.h, 'tent');
    var doorT = new T.Mesh(new T.PlaneGeometry(1.1, 1.6), mats.dark);
    doorT.position.set(cs.tent.x, cgy + 0.85, cs.tent.z + 1.55); root.add(doorT);
    [[-2.6, 0.4], [2.6, -0.4]].forEach(function (off) {
      var log = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 2.4, 8).rotateZ(Math.PI / 2), mats.bark);
      log.position.set(cs.fire.x + off[0], cgy + 0.24, cs.fire.z + off[1]); log.castShadow = true; root.add(log);
    });
    for (var si = 0; si < 8; si++) {
      var sa = si / 8 * Math.PI * 2;
      push(cs.fire.x, cs.fire.z, 'stone', box(cs.fire.x + Math.sin(sa) * 0.85, cgy + 0.14, cs.fire.z + Math.cos(sa) * 0.85, 0.34, 0.28, 0.34));
    }
    var flame = new T.Mesh(new T.ConeGeometry(0.42, 1.15, 8), own.flame);
    flame.position.set(cs.fire.x, cgy + 0.75, cs.fire.z); root.add(flame); anim.flames.push(flame);
    var glowDisc = new T.Mesh(new T.CircleGeometry(2.6, 18).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
    glowDisc.position.set(cs.fire.x, cgy + 0.1, cs.fire.z); root.add(glowDisc); anim.fireGlow = glowDisc;
    var wsign = signMesh('WHISPERING WOODS', 1.1, { color: '#E9F2DA', glow: '#7CFF8A', h: 96 });
    wsign.position.set(-384, ground(-384, 62) + 2.1, 62); wsign.rotation.y = Math.PI / 2; root.add(wsign);
  })();

  /* ================= RACE TRACK ================= */
  var TRACK = L3.raceTrack();
  (function buildTrack() {
    var S = TRACK.samples, i;
    function ptY(x, z) { return ground(x, z) + 0.06; }
    // asphalt ribbon + edge lines along the spline
    var line = [], lineL = [], lineR = [];
    for (i = 0; i <= S.length; i++) {
      var s = S[i % S.length];
      line.push({ x: s.x, y: ptY(s.x, s.z), z: s.z });
      var nx = Math.cos(s.h), nz = -Math.sin(s.h);
      lineL.push({ x: s.x + nx * (TRACK.width / 2 - 0.35), y: ptY(s.x, s.z) + 0.012, z: s.z + nz * (TRACK.width / 2 - 0.35) });
      lineR.push({ x: s.x - nx * (TRACK.width / 2 - 0.35), y: ptY(s.x, s.z) + 0.012, z: s.z - nz * (TRACK.width / 2 - 0.35) });
    }
    ribbon(line, TRACK.width, 'asphalt', 7);
    ribbon(lineL, 0.3, 'paintW', 7);
    ribbon(lineR, 0.3, 'paintW', 7);
    // red/white curbs on the corners (high-curvature samples)
    for (i = 0; i < S.length; i++) {
      var a = S[i], b = S[(i + 1) % S.length];
      if (a.curve < 0.045) continue;
      var mx = Math.cos(a.h), mz = -Math.sin(a.h), side = (i % 2 === 0) ? 1 : -1;
      var seg = [
        { x: a.x + mx * side * (TRACK.width / 2 + 0.45), y: ptY(a.x, a.z) + 0.02, z: a.z + mz * side * (TRACK.width / 2 + 0.45) },
        { x: b.x + mx * side * (TRACK.width / 2 + 0.45), y: ptY(b.x, b.z) + 0.02, z: b.z + mz * side * (TRACK.width / 2 + 0.45) }
      ];
      ribbon(seg, 0.9, i % 4 < 2 ? 'curbR' : 'paintW', 1);
    }
    // start/finish: checkered strip + gantry + lights
    var s0 = S[0], snx = Math.cos(s0.h), snz = -Math.sin(s0.h);
    var chk = document.createElement('canvas'); chk.width = 88; chk.height = 16;
    var cg = chk.getContext('2d');
    for (var cx2 = 0; cx2 < 11; cx2++) for (var cz2 = 0; cz2 < 2; cz2++) { cg.fillStyle = (cx2 + cz2) % 2 ? '#111' : '#fff'; cg.fillRect(cx2 * 8, cz2 * 8, 8, 8); }
    var chkTex = new T.CanvasTexture(chk); chkTex.colorSpace = T.SRGBColorSpace;
    var startPlane = new T.Mesh(new T.PlaneGeometry(TRACK.width, 2), new T.MeshBasicMaterial({ map: chkTex, toneMapped: false }));
    startPlane.rotation.x = -Math.PI / 2; startPlane.rotation.z = -s0.h;
    startPlane.position.set(s0.x, ptY(s0.x, s0.z) + 0.03, s0.z); root.add(startPlane);
    [-1, 1].forEach(function (sd) {
      var px = s0.x + snx * sd * (TRACK.width / 2 + 1.6), pz = s0.z + snz * sd * (TRACK.width / 2 + 1.6);
      push(px, pz, 'dark', cyl(px, ptY(px, pz) + 3.4, pz, 0.22, 6.8, 8));
      addSolid(px, pz, 0.3, 0.3, ptY(px, pz) + 6.8, 'gantry');
    });
    var trussY = ptY(s0.x, s0.z) + 6.6;
    var truss = new T.Mesh(new T.BoxGeometry(TRACK.width + 3.6, 0.7, 0.7), mats.dark);
    truss.position.set(s0.x, trussY, s0.z); truss.rotation.y = s0.h; root.add(truss);
    var gsign = signMesh('JADON GP', 1.5, { color: '#FFD75E', glow: '#FFB02E', h: 96 });
    gsign.position.set(s0.x, trussY + 1.3, s0.z); gsign.rotation.y = s0.h + Math.PI; root.add(gsign);
    [-1.6, 0, 1.6].forEach(function (off, li2) {
      var lampM = new T.Mesh(new T.SphereGeometry(0.26, 8, 6),
        new T.MeshBasicMaterial({ color: li2 === 2 ? 0x1aff7a : 0xff2a1a, toneMapped: false }));
      lampM.position.set(s0.x + Math.sin(s0.h) * off, trussY - 0.75, s0.z + Math.cos(s0.h) * off); root.add(lampM);
    });
    // grandstand beyond the start straight (steps ascend away from the
    // track so every row sees over the one in front)
    var gs = TRACK.grandstand, ggy = ground(gs.x, gs.z);
    for (var st = 0; st < 5; st++) {
      push(gs.x, gs.z, 'concrete', box(gs.x, ggy + 0.45 + st * 0.85, gs.z - st * 1.5, gs.w, 0.9, 1.6));
    }
    push(gs.x, gs.z, 'trim', box(gs.x, ggy + 8.2, gs.z - 3.4, gs.w + 3, 0.35, 10));
    [-gs.w / 2 + 1, gs.w / 2 - 1].forEach(function (off) {
      push(gs.x + off, gs.z, 'dark', cyl(gs.x + off, ggy + 4.1, gs.z - 6.8, 0.16, 8.2, 8));
      push(gs.x + off, gs.z, 'dark', cyl(gs.x + off, ggy + 4.1, gs.z - 0.2, 0.16, 8.2, 8));
    });
    addSolid(gs.x, gs.z - 3.4, gs.w / 2, 5, ggy + 5.2, 'grandstand');
    var seatCols = [0xff5470, 0x3dd7ff, 0xffd75e, 0x7cffa4, 0xff9e5e, 0xc9b8ff];
    var seatMats = seatCols.map(function (c) { return std({ color: c, roughness: 0.6 }); });
    var gr = JL.rng(JL.hashStr('world3:crowd'));
    for (var ci = 0; ci < 26; ci++) {
      var row = Math.floor(gr() * 5), sx = gs.x + (gr() - 0.5) * (gs.w - 3), sz = gs.z - row * 1.5;
      var sy = ggy + 0.9 + row * 0.85;
      var body = new T.Mesh(new T.CapsuleGeometry(0.26, 0.5, 2, 8), seatMats[ci % seatMats.length]);
      body.position.set(sx, sy + 0.55, sz); body.castShadow = true; root.add(body);
      var head = new T.Mesh(new T.SphereGeometry(0.21, 10, 8), std({ color: 0xe8b88a, roughness: 0.7 }));
      head.position.set(sx, sy + 1.28, sz); root.add(head);
    }
    var gsign2 = signMesh('JADON GP', 1.3, { color: '#FFFFFF', glow: '#FF5470', h: 96 });
    gsign2.position.set(gs.x, ggy + 6.4, gs.z - 0.9); root.add(gsign2);
    // pit lane (infield, parallel to the south straight) + canopies
    var pit = TRACK.pitLane;
    ribbon([{ x: pit.from.x, y: ptY(pit.from.x, pit.from.z), z: pit.from.z }, { x: pit.to.x, y: ptY(pit.to.x, pit.to.z), z: pit.to.z }], 5, 'asphalt', 7);
    for (var pb = 0; pb < pit.boxes; pb++) {
      var px2 = pit.from.x + 7 + pb * ((pit.to.x - pit.from.x - 14) / (pit.boxes - 1));
      push(px2, pit.from.z - 3.4, 'paintW', top(px2, pit.from.z - 3.4, 5.4, 0.14, ptY(px2, pit.from.z) + 0.02, 1));
      push(px2, pit.from.z - 3.4, 'paintW', top(px2, pit.from.z - 6.4, 5.4, 0.14, ptY(px2, pit.from.z) + 0.02, 1));
      if (pb % 2 === 0) {
        push(px2, pit.from.z - 5, 'trim', box(px2, ptY(px2, pit.from.z) + 3.1, pit.from.z - 5, 9, 0.25, 5));
        addSolid(px2, pit.from.z - 5, 4.5, 2.5, ptY(px2, pit.from.z) + 0.4, 'pitbox');
      }
    }
    // tire stacks on the sharpest corners
    var byCurve = S.map(function (s, ix) { return { s: s, ix: ix }; }).sort(function (a, b) { return b.s.curve - a.s.curve; });
    var usedIx = [];
    for (var ti = 0; ti < byCurve.length && usedIx.length < 5; ti++) {
      var cand = byCurve[ti];
      if (usedIx.some(function (u) { return Math.abs(u - cand.ix) < 14; })) continue;
      usedIx.push(cand.ix);
      var ts = cand.s, tnx = Math.cos(ts.h), tnz = -Math.sin(ts.h);
      var tx = ts.x + tnx * (TRACK.width / 2 + 2.2), tz = ts.z + tnz * (TRACK.width / 2 + 2.2), ty = ptY(tx, tz);
      for (var tl = 0; tl < 3; tl++) {
        var tor = new T.TorusGeometry(0.55, 0.2, 8, 16); tor.rotateX(Math.PI / 2); tor.translate(tx, ty + 0.22 + tl * 0.4, tz);
        push(tx, tz, 'dark', tor);
      }
      addSolid(tx, tz, 0.8, 0.8, ty + 1.3, 'tires');
    }
  })();

  /* ================= ROLLER RINK ================= */
  var RK = L3.RINK, rinkY = ground(RK.x, RK.z);
  (function buildRink() {
    var pad = new T.Mesh(new T.CircleGeometry(1, 44), own.ice);
    pad.scale.set(RK.rx, RK.rz, 1); pad.rotation.x = -Math.PI / 2;
    pad.position.set(RK.x, rinkY + 0.09, RK.z); pad.receiveShadow = true; root.add(pad);
    addSolid(RK.x, RK.z, RK.rx - 3, RK.rz - 2.5, rinkY + 0.14, 'rink');
    // border boards + top rail, following the ellipse
    var NSEG = 26;
    for (var i = 0; i < NSEG; i++) {
      var a0 = i / NSEG * Math.PI * 2, a1 = (i + 1) / NSEG * Math.PI * 2;
      var mx = RK.x + Math.cos((a0 + a1) / 2) * RK.rx, mz = RK.z + Math.sin((a0 + a1) / 2) * RK.rz;
      var sdx = Math.cos(a1) * RK.rx - Math.cos(a0) * RK.rx, sdz = Math.sin(a1) * RK.rz - Math.sin(a0) * RK.rz;
      var len = Math.hypot(sdx, sdz), segRot = Math.atan2(-sdz, sdx);
      var bg = new T.BoxGeometry(len + 0.15, 0.55, 0.16);
      bg.rotateY(segRot);
      bg.translate(mx, rinkY + 0.42, mz);
      push(mx, mz, 'trimLight', bg);
      var rg = new T.BoxGeometry(len + 0.15, 0.09, 0.24);
      rg.rotateY(segRot);
      rg.translate(mx, rinkY + 0.76, mz);
      push(mx, mz, 'paintY', rg);
    }
    // disco poles: colored globes + glow pools on the ice (lit at night)
    var discoCols = [0xff5470, 0x3dd7ff, 0xffd75e, 0x7cffa4];
    [[17, 11], [-17, 11], [17, -11], [-17, -11]].forEach(function (off, di) {
      var px = RK.x + off[0], pz = RK.z + off[1];
      push(px, pz, 'dark', cyl(px, rinkY + 2.1, pz, 0.09, 4.2, 8));
      var globe = new T.Mesh(new T.SphereGeometry(0.34, 12, 10), new T.MeshBasicMaterial({ color: discoCols[di], toneMapped: false }));
      globe.position.set(px, rinkY + 4.4, pz); root.add(globe);
      var pool = new T.Mesh(new T.CircleGeometry(3.4, 18).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ color: discoCols[di], transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
      pool.position.set(RK.x + off[0] * 0.55, rinkY + 0.13, RK.z + off[1] * 0.55); root.add(pool);
      anim.disco.push(pool);
    });
    // boombox on a bench at the east edge + sign
    var bb = RK.boombox;
    push(bb.x, bb.z, 'bark', box(bb.x, rinkY + 0.5, bb.z, 2.2, 0.12, 0.6));
    var boom = new T.Group(); boom.position.set(bb.x, rinkY + 0.56, bb.z); boom.rotation.y = -Math.PI / 2;
    var bbody = new T.Mesh(new T.BoxGeometry(1.5, 0.8, 0.4), mats.dark); bbody.position.y = 0.4; boom.add(bbody);
    [-0.4, 0.4].forEach(function (off) {
      var sp = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.06, 14).rotateX(Math.PI / 2), mats.trim);
      sp.position.set(off, 0.42, 0.22); boom.add(sp);
    });
    root.add(boom);
    var rsign = signMesh('ROLLER RINK', 1.2, { color: '#FFE9A8', glow: '#FF9E5E', h: 96 });
    rsign.position.set(RK.x, rinkY + 2.2, RK.z + RK.rz + 2.2); root.add(rsign);
  })();

  /* ================= INTERIORS ================= */
  var IY = L3.INTERIOR_Y;
  var interiorRooms = {};   // id -> { def, group, staffPos, staffLine, screen... }
  var insideId = null, returnPos = null, pending = null;
  var staffIdx = {};

  function interiorMats(def) {
    var themes = {
      theater: { wall: 0x5a1f2b, floor: 0x2b2f3a, accent: 0xff5470 },
      arcade: { wall: 0x2a2140, floor: 0x1d1a2e, accent: 0xb455ff },
      pizza: { wall: 0x8a6a4a, floor: 0x4a3826, accent: 0xffa24a },
      toys: { wall: 0x3a6a8a, floor: 0x2e4a3a, accent: 0xff6b6b },
      icecream: { wall: 0x9adbe8, floor: 0x5a7a8a, accent: 0x7fe3ff }
    };
    var th = themes[def.id] || themes.toys;
    return {
      wall: std({ color: th.wall, roughness: 0.9 }),
      floor: std({ color: th.floor, roughness: 0.95 }),
      ceil: std({ color: 0x22242c, roughness: 1 }),
      accent: std({ color: th.accent, roughness: 0.5, emissive: th.accent, emissiveIntensity: 0.25 }),
      dark: mats.dark, trim: mats.trim, metal: mats.metal
    };
  }
  function roomBox(g, mat, x, y, z, w, h, d) {
    var m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = false; m.receiveShadow = true; g.add(m); return m;
  }
  function buildStaff(g, def, im) {
    var s = def.staff, grp = new T.Group();
    grp.position.set(def.cx + s.dx, IY, def.cz + s.dz);
    var body = new T.Mesh(new T.CapsuleGeometry(0.3, 0.62, 3, 10), std({ color: s.color, roughness: 0.6 }));
    body.position.y = 0.85; grp.add(body);
    var head = new T.Mesh(new T.SphereGeometry(0.26, 12, 10), std({ color: 0xe8b88a, roughness: 0.7 }));
    head.position.y = 1.62; grp.add(head);
    var cap = new T.Mesh(new T.SphereGeometry(0.27, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), im.accent);
    cap.position.y = 1.7; grp.add(cap);
    grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    g.add(grp);
    return new T.Vector3(def.cx + s.dx, IY + 2.1, def.cz + s.dz);
  }
  function buildProp(g, def, prop, im) {
    var x = def.cx + prop.dx, z = def.cz + prop.dz, grp = new T.Group(); grp.position.set(x, IY, z);
    if (prop.kind === 'popcorn') {
      var c = new T.Mesh(new T.BoxGeometry(2.2, 1.1, 0.8), im.accent); c.position.y = 0.55; grp.add(c);
      var gl = new T.Mesh(new T.BoxGeometry(1.6, 0.8, 0.6), mats.store || im.dark); gl.position.y = 1.5; grp.add(gl);
      var pop = new T.Mesh(new T.SphereGeometry(0.5, 10, 8), std({ color: 0xffe9a8, roughness: 0.9 })); pop.scale.y = 0.6; pop.position.y = 1.95; grp.add(pop);
    } else if (prop.kind === 'cabinet') {
      var cab = new T.Mesh(new T.BoxGeometry(0.95, 1.85, 0.8), im.dark); cab.position.y = 0.93; grp.add(cab);
      var scr = new T.Mesh(new T.PlaneGeometry(0.7, 0.85), new T.MeshBasicMaterial({ color: prop.dx < -3 ? 0x3dd7ff : 0xff5470, toneMapped: false }));
      scr.position.set(0, 1.25, 0.41); scr.rotation.x = -0.12; grp.add(scr);
    } else if (prop.kind === 'oven') {
      var ov = new T.Mesh(new T.BoxGeometry(2.4, 2, 1.1), im.metal); ov.position.y = 1; grp.add(ov);
      var mouth = new T.Mesh(new T.PlaneGeometry(1.7, 0.9), new T.MeshBasicMaterial({ color: 0xff7a1a, toneMapped: false }));
      mouth.position.set(0, 0.95, 0.56); grp.add(mouth);
      var chim = new T.Mesh(new T.CylinderGeometry(0.22, 0.22, 1.1, 8), im.metal); chim.position.y = 2.5; grp.add(chim);
    } else if (prop.kind === 'table') {
      var tt = new T.Mesh(new T.CylinderGeometry(0.85, 0.85, 0.08, 14), im.trim); tt.position.y = 0.78; grp.add(tt);
      var tl = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 0.78, 8), im.metal); tl.position.y = 0.39; grp.add(tl);
      [-1.1, 1.1].forEach(function (off) { var st = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 0.45, 10), im.accent); st.position.set(off, 0.23, 0); grp.add(st); });
    } else if (prop.kind === 'shelf') {
      var sh = new T.Mesh(new T.BoxGeometry(2.6, 2.1, 0.5), im.trim); sh.position.y = 1.05; grp.add(sh);
      var cols = [0xff5470, 0x3dd7ff, 0xffd75e, 0x7cffa4, 0xff9e5e];
      for (var bi = 0; bi < 9; bi++) {
        var item = new T.Mesh(new T.BoxGeometry(0.34, 0.3 + (bi % 3) * 0.12, 0.3), std({ color: cols[bi % cols.length], roughness: 0.6 }));
        item.position.set(-0.85 + (bi % 3) * 0.85, 0.5 + Math.floor(bi / 3) * 0.62, 0.3); grp.add(item);
      }
    } else if (prop.kind === 'rocket') {
      var rk2 = new T.Group();
      var bd = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 2.2, 12), own.toonW); bd.position.y = 1.6; rk2.add(bd);
      var ns = new T.Mesh(new T.ConeGeometry(0.5, 1, 12), own.toonR); ns.position.y = 3.2; rk2.add(ns);
      for (var fi = 0; fi < 3; fi++) {
        var fn = new T.Mesh(new T.BoxGeometry(0.08, 0.8, 0.6), own.toonR);
        var fa = fi / 3 * Math.PI * 2; fn.position.set(Math.sin(fa) * 0.55, 0.75, Math.cos(fa) * 0.55); fn.rotation.y = fa; rk2.add(fn);
      }
      grp.add(rk2);
    } else if (prop.kind === 'counter') {
      var ct = new T.Mesh(new T.BoxGeometry(2.6, 1.05, 0.9), im.accent); ct.position.y = 0.53; grp.add(ct);
      var tp = new T.Mesh(new T.BoxGeometry(2.8, 0.1, 1.05), im.trim); tp.position.y = 1.1; grp.add(tp);
    } else if (prop.kind === 'cone') {
      var cn = new T.Mesh(new T.ConeGeometry(1, 2.6, 14), std({ color: 0xd9a35a, roughness: 0.8 }));
      cn.rotation.x = Math.PI; cn.position.y = 1.9; grp.add(cn);
      var sc1 = new T.Mesh(new T.SphereGeometry(1.05, 14, 10), std({ color: 0xffb6d5, roughness: 0.55 })); sc1.position.y = 3.6; grp.add(sc1);
    } else if (prop.kind === 'board') {
      var lines = def.id === 'theater'
        ? [{ text: 'NOW SHOWING', color: '#FFD75E', size: 40, bold: true }, { text: 'THE ONE WITH THE DOG', color: '#FFFFFF', size: 34 }, { text: 'plus: SKATE TRICKS (again)', color: '#9ADBE8', size: 28 }, { text: 'Popcorn refills: YES', color: '#7CFFA4', size: 28 }]
        : def.id === 'pizza'
          ? [{ text: 'MENU', color: '#FFD75E', size: 40, bold: true }, { text: 'Cheese .......... 3 coins', color: '#FFFFFF', size: 30 }, { text: 'Pepperoni ....... 4 coins', color: '#FFFFFF', size: 30 }, { text: 'Mystery Slice ... ?? coins', color: '#FF9E5E', size: 30 }]
          : [{ text: 'FLAVORS', color: '#FFD75E', size: 40, bold: true }, { text: 'Purple (tastes purple)', color: '#C9B8FF', size: 30 }, { text: 'Minty Moon', color: '#7CFFA4', size: 30 }, { text: 'Choco-Lava (safe temp)', color: '#FF9E5E', size: 30 }];
      var bt = boardTexture(lines, 512, 320);
      var bd2 = new T.Mesh(new T.PlaneGeometry(3.4, 2.1), new T.MeshBasicMaterial({ map: bt, toneMapped: false }));
      bd2.position.set(0, 1.9, 0.28); grp.add(bd2);
      var frame = new T.Mesh(new T.BoxGeometry(3.6, 2.3, 0.08), im.trim); frame.position.set(0, 1.9, 0.2); grp.add(frame);
    }
    grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    g.add(grp);
    return grp;
  }
  var theaterScreen = null;   // { mesh, videoMat, posterMat, el, clips, idx }
  function buildInterior(def) {
    var im = interiorMats(def);
    var g = new T.Group(); g.name = 'interior:' + def.id; g.visible = false;
    var cx = def.cx, cz = def.cz, w = def.w, d = def.d, wallH = 3.4;
    // floor + ceiling
    roomBox(g, im.floor, cx, IY - 0.1, cz, w, 0.2, d);
    roomBox(g, im.ceil, cx, IY + wallH + 0.1, cz, w, 0.2, d);
    // walls (door gap 3 wide in the middle of the south wall)
    roomBox(g, im.wall, cx, IY + wallH / 2, cz - d / 2, w, wallH, 0.3);
    roomBox(g, im.wall, cx - w / 2, IY + wallH / 2, cz, 0.3, wallH, d);
    roomBox(g, im.wall, cx + w / 2, IY + wallH / 2, cz, 0.3, wallH, d);
    var segW = (w - 3) / 2;
    roomBox(g, im.wall, cx - (1.5 + segW / 2), IY + wallH / 2, cz + d / 2, segW, wallH, 0.3);
    roomBox(g, im.wall, cx + (1.5 + segW / 2), IY + wallH / 2, cz + d / 2, segW, wallH, 0.3);
    roomBox(g, im.wall, cx, IY + 3.2 + (wallH - 3.2) / 2, cz + d / 2, 3, wallH - 3.2, 0.3);
    // exit door (inside face of the south wall) + sign
    var exitDoor = new T.Mesh(new T.PlaneGeometry(2.6, 3), std({ color: 0x14301c, roughness: 0.5, emissive: 0x1aff7a, emissiveIntensity: 0.12 }));
    exitDoor.position.set(cx, IY + 1.5, cz + d / 2 - 0.17); exitDoor.rotation.y = Math.PI; g.add(exitDoor);
    var exitSign = signMesh('EXIT', 0.55, { color: '#1AFF7A', glow: '#1AFF7A', h: 64 });
    exitSign.position.set(cx, IY + 3.12, cz + d / 2 - 0.2); exitSign.rotation.y = Math.PI; g.add(exitSign);
    // wall solids (absolute top = IY + wallH) + door-side segments
    addSolid(cx, cz - d / 2, w / 2, 0.35, IY + wallH, 'in:' + def.id);
    addSolid(cx - w / 2, cz, 0.35, d / 2, IY + wallH, 'in:' + def.id);
    addSolid(cx + w / 2, cz, 0.35, d / 2, IY + wallH, 'in:' + def.id);
    addSolid(cx - (1.5 + segW / 2), cz + d / 2, segW / 2, 0.35, IY + wallH, 'in:' + def.id);
    addSolid(cx + (1.5 + segW / 2), cz + d / 2, segW / 2, 0.35, IY + wallH, 'in:' + def.id);
    // a welcome mat + name sign over the door inside
    var nameSign = signMesh(def.name.toUpperCase(), 0.8, { color: '#FFF3D6', glow: '#FFB02E', h: 80 });
    nameSign.position.set(cx, IY + 2.9, cz + d / 2 - 0.2); nameSign.rotation.y = Math.PI; g.add(nameSign);
    // theater extras: partition with a wide opening, screen, seats
    if (def.screen) {
      var pz = cz + 5;
      roomBox(g, im.wall, cx - (4 + (w / 2 - 4) / 2), IY + wallH / 2, pz, w / 2 - 4, wallH, 0.3);
      roomBox(g, im.wall, cx + (4 + (w / 2 - 4) / 2), IY + wallH / 2, pz, w / 2 - 4, wallH, 0.3);
      roomBox(g, im.wall, cx, IY + 3.2 + (wallH - 3.2) / 2, pz, 8, wallH - 3.2, 0.3);
      addSolid(cx - (4 + (w / 2 - 4) / 2), pz, (w / 2 - 4) / 2, 0.35, IY + wallH, 'in:theater');
      addSolid(cx + (4 + (w / 2 - 4) / 2), pz, (w / 2 - 4) / 2, 0.35, IY + wallH, 'in:theater');
      var scr = new T.Mesh(new T.PlaneGeometry(12, 3.0), own.screenOff.clone());
      scr.position.set(cx, IY + 1.85, cz - d / 2 + 0.18); g.add(scr);
      var frame2 = new T.Mesh(new T.BoxGeometry(12.7, 3.3, 0.12), im.dark);
      frame2.position.set(cx, IY + 1.85, cz - d / 2 + 0.1); g.add(frame2);
      var seatMat = std({ color: 0xa12336, roughness: 0.8 });
      for (var row = 0; row < 3; row++) for (var seat = 0; seat < 6; seat++) {
        var sx = cx - 6.25 + seat * 2.5, sz = cz - 2 - row * 4;
        var base = new T.Mesh(new T.BoxGeometry(1.7, 0.5, 1.4), seatMat); base.position.set(sx, IY + 0.25, sz); g.add(base);
        var back = new T.Mesh(new T.BoxGeometry(1.7, 1.1, 0.3), seatMat); back.position.set(sx, IY + 0.95, sz + 0.6); g.add(back);
      }
      theaterScreen = { mesh: scr, el: null, tex: null, idx: 0, clips: null };
    }
    // props + staff
    def.props.forEach(function (prop) {
      buildProp(g, def, prop, im);
      if (prop.r >= 2) addSolid(cx + prop.dx, cz + prop.dz, 0.9, 0.9, IY + 1.1, 'in:' + def.id);
    });
    var staffPos = buildStaff(g, def, im);
    scene.add(g);
    interiorRooms[def.id] = { def: def, group: g, staffPos: staffPos };
  }
  L3.INTERIORS.forEach(buildInterior);

  function exteriorDoor(def) {
    if (def.hostKind === 'theater') return L3.THEATER_DOOR;
    var places = hooks.places ? hooks.places() : [];
    for (var i = 0; i < places.length; i++) {
      if (places[i].kind === def.hostKind && places[i].entrance) return places[i].entrance;
    }
    return null;
  }
  function sfx(name, opt) { if (audio && audio.sfx) { try { audio.sfx(name, opt || {}); } catch (e) {} } }
  function toast(msg, ms) { if (hud.toast) hud.toast(msg, ms); }

  function enterInterior(def) {
    if (insideId) return false;
    if (hooks.soloOnly && !hooks.soloOnly()) {
      toast('Interiors are solo adventures — wrap up the friend session first!', 3200);
      return false;
    }
    returnPos = { x: player.pos.x, y: player.pos.y, z: player.pos.z, h: player.heading };
    insideId = def.id;
    interiorRooms[def.id].group.visible = true;
    if (hooks.teleport) hooks.teleport(def.cx, IY, def.cz + def.d / 2 - 2.4);
    if (player) player.heading = Math.PI;
    sfx('door');
    toast(def.name + ' — come on in!', 2400);
    if (def.id === 'theater' && theaterScreen) {
      var cl0 = (hooks.screenClips && hooks.screenClips()) || [];
      if (cl0.length) ensureTheaterVideo(cl0[theaterScreen.idx % cl0.length]);
    }
    return true;
  }
  function exitInterior() {
    if (!insideId) return false;
    interiorRooms[insideId].group.visible = false;
    var rp = returnPos;
    insideId = null; returnPos = null;
    if (rp && hooks.teleport) hooks.teleport(rp.x, rp.y, rp.z);
    if (rp && player) player.heading = rp.h;
    sfx('door');
    return true;
  }
  function nearPrompt() {
    pending = null;
    if (!player || player.mode !== 'walk' || player.ko > 0) return null;
    var px = player.pos.x, pz = player.pos.z;
    if (insideId) {
      var def = L3.interiorById(insideId);
      if (Math.hypot(px - def.cx, pz - (def.cz + def.d / 2 - 1)) < 2.8) {
        pending = { act: 'exit' };
        return { text: 'Head back outside' };
      }
      for (var i = 0; i < def.props.length; i++) {
        var prop = def.props[i];
        if (Math.hypot(px - (def.cx + prop.dx), pz - (def.cz + prop.dz)) < prop.r) {
          pending = { act: 'prop', def: def, prop: prop };
          return { text: prop.label };
        }
      }
      if (Math.hypot(px - (def.cx + def.staff.dx), pz - (def.cz + def.staff.dz)) < 3) {
        pending = { act: 'staff', def: def };
        return { text: 'Talk to ' + def.staff.name };
      }
      return null;
    }
    if (player.pos.y > 3) return null;
    for (var j = 0; j < L3.INTERIORS.length; j++) {
      var d2 = L3.INTERIORS[j], door = exteriorDoor(d2);
      if (door && Math.hypot(px - door.x, pz - door.z) < 3.4) {
        pending = { act: 'enter', def: d2 };
        return { text: 'Go inside ' + d2.name + '?' };
      }
    }
    return null;
  }
  function interact() {
    if (!pending) return false;
    var p = pending; pending = null;
    if (p.act === 'exit') return exitInterior();
    if (p.act === 'enter') return enterInterior(p.def);
    if (p.act === 'staff') {
      var lines = p.def.staff.lines, idx = (staffIdx[p.def.id] || 0) % lines.length;
      staffIdx[p.def.id] = idx + 1;
      var room = interiorRooms[p.def.id];
      if (hud.bubble) hud.bubble(room.staffPos, lines[idx], 3400);
      if (audio && audio.say) { try { audio.say(lines[idx], p.def.staff.voice); } catch (e) {} }
      return true;
    }
    if (p.act === 'prop') {
      if (p.prop.kind === 'watch') { cycleMovie(); return true; }
      if (p.prop.sfx) sfx(p.prop.sfx);
      if (p.prop.toast) toast(p.prop.toast, 3200);
      return true;
    }
    return false;
  }
  function cycleMovie() {
    if (!theaterScreen) return;
    var clips = (hooks.screenClips && hooks.screenClips()) || [];
    if (!clips.length) { toast('The projector is warming up…', 2200); return; }
    theaterScreen.idx = (theaterScreen.idx + 1) % clips.length;
    var name = clips[theaterScreen.idx];
    ensureTheaterVideo(name);
    toast('Now showing: ' + name.replace(/-/g, ' ') + '!', 2600);
    sfx('ding');
  }
  function ensureTheaterVideo(name) {
    if (!theaterScreen) return;
    var base = (hooks.screenBase && hooks.screenBase()) || '';
    if (low) {
      // poster only on low tier, same rule as the city screens
      var lt = new T.TextureLoader();
      lt.load(base + name + '.jpg', function (t) {
        t.colorSpace = T.SRGBColorSpace;
        theaterScreen.mesh.material = new T.MeshBasicMaterial({ map: t, toneMapped: false });
      });
      return;
    }
    if (!theaterScreen.el) {
      var el = document.createElement('video');
      el.loop = true; el.muted = true; el.playsInline = true; el.preload = 'auto';
      theaterScreen.el = el;
      theaterScreen.tex = new T.VideoTexture(el);
      theaterScreen.tex.colorSpace = T.SRGBColorSpace;
      theaterScreen.mesh.material = new T.MeshBasicMaterial({ map: theaterScreen.tex, toneMapped: false });
    }
    theaterScreen.el.src = base + name + '.mp4';
    var pr = theaterScreen.el.play();
    if (pr && pr.catch) pr.catch(function () {});
  }

  /* ---------- finish the static chunks ---------- */
  Object.keys(chunks).forEach(function (k) {
    var c = chunks[k];
    Object.keys(c).forEach(function (mn) {
      var mat = mats[mn]; if (!mat) return;
      var g = mergeGeometries(c[mn]);
      if (!g) return;
      var mesh = new T.Mesh(g, mat);
      mesh.castShadow = mn !== 'walk' && mn !== 'plaza' && mn !== 'grass';
      mesh.receiveShadow = true;
      root.add(mesh);
    });
  });

  /* ---------- per-frame update (zero allocation) ---------- */
  var birdT = 4, rinkNear = false, tmpV = { x: 0, z: 0 };
  function update(dt) {
    var t = ctx.time ? ctx.time() : 0;
    var night = hooks.isNight ? !!hooks.isNight() : false;
    var i, f;
    for (i = 0; i < anim.flags.length; i++) {
      f = anim.flags[i];
      f.mesh.rotation.y = Math.sin(t * 2.1 + f.phase) * 0.22;
      f.mesh.rotation.x = Math.sin(t * 3.3 + f.phase) * 0.05;
    }
    if (anim.sock) {
      anim.sock.rotation.y = Math.sin(t * 0.35) * 0.7;
      anim.sock.rotation.z = Math.sin(t * 1.7) * 0.08;
    }
    for (i = 0; i < anim.beacons.length; i++) {
      anim.beacons[i].visible = night ? (t % 1.3) < 0.75 : true;
    }
    for (i = 0; i < anim.flames.length; i++) {
      f = anim.flames[i];
      f.scale.set(1, 0.85 + Math.sin(t * 11 + i) * 0.18, 1);
    }
    if (anim.fireGlow) anim.fireGlow.material.opacity = night ? 0.34 : 0.13;
    for (i = 0; i < anim.disco.length; i++) {
      anim.disco[i].material.opacity = night ? 0.3 + Math.sin(t * 2.4 + i * 1.7) * 0.1 : 0;
    }
    // theater screen only runs while Jadon is inside watching distance
    if (theaterScreen && theaterScreen.el) {
      var shouldPlay = insideId === 'theater';
      if (shouldPlay && theaterScreen.el.paused) { var pr2 = theaterScreen.el.play(); if (pr2 && pr2.catch) pr2.catch(function () {}); }
      if (!shouldPlay && !theaterScreen.el.paused) theaterScreen.el.pause();
      if (shouldPlay && !theaterScreen.el.src && hooks.screenClips) {
        var cl = hooks.screenClips();
        if (cl && cl.length) ensureTheaterVideo(cl[0]);
      }
    }
    if (!player) return;
    // forest birdsong ambience
    tmpV.x = player.pos.x; tmpV.z = player.pos.z;
    if (L3.rectDist(tmpV.x, tmpV.z, L3.FOREST.rect) <= 0) {
      birdT -= dt;
      if (birdT <= 0) {
        birdT = 7 + Math.random() * 8;
        if (hooks.ambience) hooks.ambience('forest');
      }
    }
    // rink proximity (radio hook)
    var near = Math.hypot(tmpV.x - RK.x, tmpV.z - RK.z) < 30;
    if (near !== rinkNear) {
      rinkNear = near;
      if (hooks.nearRink) hooks.nearRink(near);
    }
  }

  function groundOverride(x, z) {
    for (var i = 0; i < L3.INTERIORS.length; i++) {
      var def = L3.INTERIORS[i];
      if (Math.abs(x - def.cx) < def.w / 2 + 0.6 && Math.abs(z - def.cz) < def.d / 2 + 0.6) return IY;
    }
    return null;
  }

  return {
    update: update,
    nearPrompt: nearPrompt,
    interact: interact,
    inside: function () { return insideId; },
    groundOverride: groundOverride,
    track: TRACK,
    forest: { rect: L3.FOREST.rect, clearings: L3.FOREST.clearings, campsite: L3.FOREST.campsite, birdSpots: L3.forestBirdSpots(JL) },
    airport: L3.AIRPORT,
    rink: RK,
    annexCount: annexCount,
    treeCount: treeCount,
    root: root
  };
}
