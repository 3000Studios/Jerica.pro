/* Jadon's City: Rocket the flying dog (2026-12-02).
   A pony-sized golden pup the kid rides. Built procedurally from smooth
   spheres and capsules: warm fur with a cream belly and snout, floppy ears,
   aviator goggles that drop over the eyes in flight, a collar with a bone
   tag, a red saddle, a flowing cape (vertex-animated grid with gold trim),
   a wagging tail chain and little wings that pop out when flying.
   Modes: 'follow' (trots ~3 m behind the player, floats up when the player
   is high), 'ride' (sits under the rider; the core reads `saddle` world
   position for the rider), 'sit', 'stay' (world2: waits at an anchor spot —
   sits, watches the player, sniffs around a small radius, tail goes happy
   when the player looks at him) and 'come' (world2: the called run — full
   speed at the player, one cartoon trip on the way, sets `api.arrived`
   inside ~3 m). Animations: gallop, superman flight with
   flapping ears, tail wag, idle panting, sit, bark head-bob.
   Group origin is on the ground between the paws; +z is the nose.
   No DOM, no per-frame allocation. */
import * as THREE from 'three';
var T = THREE;

var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }
function damp(a, b, rate, dt) { return a + (b - a) * (1 - Math.exp(-rate * dt)); }
function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function smooth01(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }

var BODY_Y = 1.05;      // rig (body centre) height above the ground
var CAPE_SX = 6, CAPE_SY = 10;

export function createDog(ctx) {
  ctx = ctx || {};
  var hi = ctx.quality !== 'low';
  var SPH_W = hi ? 18 : 11, SPH_H = hi ? 12 : 8, CAP_C = hi ? 4 : 3, CAP_R = hi ? 12 : 8;

  /* ---------- materials ---------- */
  var M = {
    fur: new T.MeshStandardMaterial({ color: 0xd98a3d, roughness: 0.82, metalness: 0 }),
    furDark: new T.MeshStandardMaterial({ color: 0xa65a24, roughness: 0.85, metalness: 0 }),
    cream: new T.MeshStandardMaterial({ color: 0xf7dfb5, roughness: 0.85, metalness: 0 }),
    nose: new T.MeshStandardMaterial({ color: 0x2a1c17, roughness: 0.28, metalness: 0.05 }),
    eyeW: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }),
    eyeB: new T.MeshStandardMaterial({ color: 0x1a120e, roughness: 0.12 }),
    shine: new T.MeshBasicMaterial({ color: 0xffffff }),
    tongue: new T.MeshStandardMaterial({ color: 0xff7a92, roughness: 0.45 }),
    mouth: new T.MeshStandardMaterial({ color: 0x5a1f2a, roughness: 0.6 }),
    collar: new T.MeshStandardMaterial({ color: 0x2f7bff, roughness: 0.45 }),
    gold: new T.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.3, metalness: 0.75 }),
    saddle: new T.MeshStandardMaterial({ color: 0xd8342c, roughness: 0.5 }),
    blanket: new T.MeshStandardMaterial({ color: 0x2bb3a3, roughness: 0.75, side: T.DoubleSide }),
    goggle: new T.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.55 }),
    lens: new T.MeshStandardMaterial({ color: 0x7fe8ff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.6, emissive: 0x1a7fa0, emissiveIntensity: 0.35 }),
    wing: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
    cape: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: T.DoubleSide, vertexColors: true })
  };

  /* ---------- shared geometries ---------- */
  var G = {
    sph: new T.SphereGeometry(1, SPH_W, SPH_H),
    sphLo: new T.SphereGeometry(1, hi ? 10 : 7, hi ? 7 : 5),
    torus: new T.TorusGeometry(1, 0.22, hi ? 10 : 6, hi ? 24 : 14),
    disc: new T.CircleGeometry(1, hi ? 20 : 12)
  };
  var meshes = [];
  function mk(geo, mat, parent, x, y, z, sx, sy, sz) {
    var m = new T.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.scale.set(sx || 1, sy == null ? (sx || 1) : sy, sz == null ? (sx || 1) : sz);
    parent.add(m); meshes.push(m);
    return m;
  }
  function sphere(mat, parent, x, y, z, r, sy, sz) { return mk(r < 0.09 ? G.sphLo : G.sph, mat, parent, x, y, z, r, r * (sy || 1), r * (sz || 1)); }
  /* capsule of radius r and straight length len lying along local axis 'x'|'y'|'z' */
  function capsule(mat, parent, x, y, z, r, len, axis) {
    var m = mk(capGeo(r, len), mat, parent, x, y, z, 1, 1, 1);
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    else if (axis === 'x') m.rotation.z = Math.PI / 2;
    return m;
  }
  var capCache = {};
  function capGeo(r, len) {
    var k = r.toFixed(3) + '_' + len.toFixed(3);
    var small = r < 0.07;
    return capCache[k] || (capCache[k] = new T.CapsuleGeometry(r, len, small ? 2 : CAP_C, small ? 8 : CAP_R));
  }
  function pivot(parent, x, y, z) { var o = new T.Object3D(); o.position.set(x || 0, y || 0, z || 0); parent.add(o); return o; }

  /* ---------- rig ---------- */
  var group = new T.Group();
  group.name = 'RocketDog';
  var rig = pivot(group, 0, BODY_Y, 0);
  rig.rotation.order = 'YXZ';

  // torso: long capsule, cream belly underneath, chest puff, back spot
  capsule(M.fur, rig, 0, 0, 0, 0.42, 0.72, 'z');
  var belly = capsule(M.cream, rig, 0, -0.13, 0.02, 0.33, 0.7, 'z'); belly.scale.set(0.95, 1, 1);
  sphere(M.cream, rig, 0, 0.02, 0.5, 0.36, 1.05, 0.9);           // fluffy chest
  sphere(M.fur, rig, 0, 0.05, -0.48, 0.41, 0.95, 0.95);           // round rump
  sphere(M.furDark, rig, 0.25, 0.22, -0.25, 0.2, 0.55, 1.1).rotation.z = -0.5;   // cute side patch

  // saddle blanket (partial open cylinder draped over the back) + saddle + anchor
  var blanketGeo = new T.CylinderGeometry(0.445, 0.445, 0.62, hi ? 24 : 12, 1, true, -1.05, 2.1);
  var blanket = new T.Mesh(blanketGeo, M.blanket);
  blanket.rotation.x = -Math.PI / 2; blanket.position.set(0, 0, -0.05);   // cylinder axis -> z, arc centred on +y
  rig.add(blanket); meshes.push(blanket);
  var saddleBase = capsule(M.saddle, rig, 0, 0.44, -0.05, 0.2, 0.3, 'z'); saddleBase.scale.set(1.35, 0.45, 1);
  sphere(M.saddle, rig, 0, 0.5, 0.18, 0.11, 1.2, 0.8);            // pommel
  sphere(M.saddle, rig, 0, 0.53, -0.3, 0.13, 1, 0.6).scale.x = 0.24; // cantle
  var saddleRing = mk(G.torus, M.gold, rig, 0, 0.47, -0.05, 0.25, 0.32, 0.25); saddleRing.rotation.x = Math.PI / 2;
  sphere(M.gold, rig, 0.34, 0.25, -0.05, 0.06);                    // stirrup studs
  sphere(M.gold, rig, -0.34, 0.25, -0.05, 0.06);
  var saddle = pivot(rig, 0, 0.6, -0.06);
  saddle.name = 'saddle';

  // neck + head
  var neck = pivot(rig, 0, 0.22, 0.62);
  capsule(M.fur, neck, 0, 0.16, 0.06, 0.24, 0.22, 'y').rotation.x = 0.5;
  var collar = mk(G.torus, M.collar, neck, 0, 0.08, 0.02, 0.27, 0.27, 0.3); collar.rotation.x = Math.PI / 2 - 0.45;
  var tag = pivot(neck, 0, -0.08, 0.27);
  var tagM = mk(G.disc, M.gold, tag, 0, -0.05, 0, 0.065); tagM.rotation.x = -0.25;
  mk(G.disc, M.gold, tag, 0, -0.05, -0.002, 0.065).rotation.y = Math.PI;

  var head = pivot(neck, 0, 0.42, 0.2);
  sphere(M.fur, head, 0, 0, 0, 0.36, 0.95, 1.02);
  sphere(M.cream, head, 0, 0.17, 0.25, 0.1, 0.5, 0.5);           // forehead blaze
  // snout & muzzle
  capsule(M.cream, head, 0, -0.1, 0.33, 0.165, 0.16, 'z');
  sphere(M.cream, head, 0.09, -0.12, 0.42, 0.12, 0.85, 0.9);       // cheeks
  sphere(M.cream, head, -0.09, -0.12, 0.42, 0.12, 0.85, 0.9);
  var nose = sphere(M.nose, head, 0, -0.04, 0.58, 0.075, 0.78, 0.75); nose.scale.x = 0.1;
  sphere(M.shine, head, 0.025, -0.015, 0.63, 0.016);
  // jaw (opens on bark / pant) with tongue
  var jaw = pivot(head, 0, -0.17, 0.26);
  sphere(M.mouth, jaw, 0, 0.04, 0.12, 0.1, 0.45, 1.1);
  var jawM = capsule(M.cream, jaw, 0, -0.02, 0.1, 0.1, 0.1, 'z'); jawM.scale.set(1.1, 0.7, 1);
  var tongue = pivot(jaw, 0, 0.0, 0.16);
  var tongueM = capsule(M.tongue, tongue, 0, -0.07, 0.03, 0.055, 0.12, 'y'); tongueM.scale.set(1.35, 1, 0.45);
  // eyes (big, shiny) + brows
  var eyes = [];
  for (var s = -1; s <= 1; s += 2) {
    var eye = pivot(head, s * 0.14, 0.07, 0.29);
    sphere(M.eyeW, eye, 0, 0, 0, 0.085);
    sphere(M.eyeB, eye, s * 0.006, -0.004, 0.055, 0.055);
    sphere(M.shine, eye, -s * 0.012, 0.022, 0.1, 0.016);
    eyes.push(eye);
  }
  var brows = [];
  for (s = -1; s <= 1; s += 2) {
    var b = capsule(M.furDark, head, s * 0.14, 0.19, 0.3, 0.022, 0.07, 'x');
    b.rotation.y = s * 0.25;
    brows.push(b);
  }
  // floppy ears
  var ears = [];
  for (s = -1; s <= 1; s += 2) {
    var ep = pivot(head, s * 0.27, 0.2, -0.04);
    var em = capsule(M.furDark, ep, s * 0.03, -0.2, 0, 0.11, 0.24, 'y');
    em.scale.set(0.55, 1, 1.05); em.rotation.z = s * 0.12;
    ep.userData.side = s;
    ears.push(ep);
  }
  // aviator goggles: pivot at head centre, up on the forehead when grounded, over the eyes in flight
  var goggles = pivot(head, 0, 0, 0);
  for (s = -1; s <= 1; s += 2) {
    var rim = mk(G.torus, M.gold, goggles, s * 0.14, 0.07, 0.345, 0.1, 0.1, 0.12);
    rim.rotation.y = s * 0.28;
    var lens = mk(G.disc, M.lens, goggles, s * 0.14 + s * 0.006, 0.07, 0.352, 0.092); lens.rotation.y = s * 0.28;
  }
  capsule(M.goggle, goggles, 0, 0.07, 0.385, 0.022, 0.06, 'x');   // bridge
  var strap = mk(G.torus, M.goggle, goggles, 0, 0.06, 0.0, 0.365, 0.365, 0.12); strap.rotation.x = Math.PI / 2;

  // legs: hip/shoulder pivot -> knee pivot -> paw
  var LEGS = [
    { x: 0.23, z: 0.48, front: true, off: 0.0 },
    { x: -0.23, z: 0.48, front: true, off: 0.16 },
    { x: 0.24, z: -0.5, front: false, off: 0.52 },
    { x: -0.24, z: -0.5, front: false, off: 0.68 }
  ];
  for (var i = 0; i < 4; i++) {
    var L = LEGS[i];
    L.hip = pivot(rig, L.x, -0.12, L.z);
    if (!L.front) sphere(M.fur, L.hip, 0, 0.02, 0, 0.21, 1.2, 1.05);     // chunky thigh
    else sphere(M.fur, L.hip, 0, 0.02, 0, 0.16, 1.1, 1);
    capsule(M.fur, L.hip, 0, -0.22, 0, L.front ? 0.12 : 0.135, 0.28, 'y');
    L.knee = pivot(L.hip, 0, -0.45, 0);
    capsule(M.fur, L.knee, 0, -0.17, 0, 0.1, 0.22, 'y');
    var paw = sphere(M.cream, L.knee, 0, -0.36, 0.04, 0.15, 0.62, 1.25);
    for (var t = -1; t <= 1; t++) sphere(M.cream, L.knee, t * 0.055, -0.37, 0.18, 0.045, 0.75, 1);  // toe beans
    L.paw = paw;
  }

  // tail chain
  var tail = [];
  var tailParent = pivot(rig, 0, 0.2, -0.82);
  var segLen = 0.15;
  for (i = 0; i < 5; i++) {
    var tp = i === 0 ? tailParent : pivot(tail[i - 1], 0, 0, -segLen);
    var r = 0.085 - i * 0.008;
    capsule(i === 4 ? M.cream : M.fur, tp, 0, 0, -segLen * 0.5, r, segLen * 0.7, 'z');
    tail.push(tp);
  }
  sphere(M.cream, tail[4], 0, 0, -segLen, 0.08, 1, 1.3);           // fluffy tip

  // little wings (scale with flight)
  var wings = [];
  for (s = -1; s <= 1; s += 2) {
    var wp = pivot(rig, s * 0.34, 0.32, 0.28);
    for (var f = 0; f < 3; f++) {
      var fe = capsule(M.wing, wp, s * (0.2 + f * 0.02), 0.03 - f * 0.05, -f * 0.1, 0.06, 0.3 - f * 0.06, 'x');
      fe.scale.set(1, 0.35, 1);
      fe.rotation.y = s * (0.15 + f * 0.25);
    }
    wp.userData.side = s;
    wp.visible = false;
    wings.push(wp);
  }

  /* ---------- cape: vertex-animated grid with gold trim ---------- */
  var capeGeo = new T.PlaneGeometry(1, 1, CAPE_SX, CAPE_SY);
  var NV = (CAPE_SX + 1) * (CAPE_SY + 1);
  var capeU = new Float32Array(NV), capeV = new Float32Array(NV);
  var capeCol = new Float32Array(NV * 3);
  for (var iy = 0; iy <= CAPE_SY; iy++) for (var ix = 0; ix <= CAPE_SX; ix++) {
    var k = iy * (CAPE_SX + 1) + ix;
    capeU[k] = ix / CAPE_SX - 0.5; capeV[k] = iy / CAPE_SY;
  }
  capeGeo.setAttribute('color', new T.BufferAttribute(capeCol, 3));
  var capePos = capeGeo.attributes.position, capeNrm = capeGeo.attributes.normal;
  capePos.setUsage(T.DynamicDrawUsage); capeNrm.setUsage(T.DynamicDrawUsage);
  var capePivot = pivot(neck, 0, 0.2, -0.12);
  var cape = new T.Mesh(capeGeo, M.cape);
  cape.frustumCulled = false;
  capePivot.add(cape); meshes.push(cape);
  var tmpC = new T.Color(), trimC = new T.Color(0xffc83a);
  function setCape(hex) {
    tmpC.set(hex == null ? 0xe53935 : hex);
    for (var j = 0; j < NV; j++) {
      var u = Math.abs(capeU[j]), v = capeV[j];
      var trim = (v >= 0.999 || u >= 0.499) ? 1 : 0;
      var c = trim ? trimC : tmpC;
      capeCol[j * 3] = c.r; capeCol[j * 3 + 1] = c.g; capeCol[j * 3 + 2] = c.b;
    }
    capeGeo.attributes.color.needsUpdate = true;
  }
  setCape(0xe53935);

  var CAPE_W = 0.78, CAPE_L = 1.45, BACK_L = 1.05;
  function updateCape(time, flow, sway) {
    var a = capePos.array;
    var speedW = 4 + flow * 11, amp = 0.035 + flow * 0.11;
    for (var j = 0; j < NV; j++) {
      var u = capeU[j], v = capeV[j];
      var along = v * CAPE_L;
      var over = along > BACK_L ? along - BACK_L : 0;
      var lift = 0.25 + 0.75 * flow;
      var x = u * CAPE_W * (1 + 0.35 * v);
      var z = -(along - over) - over * lift;
      var y = -over * (1 - flow) * 0.95 + flow * along * 0.1;
      // wrap over the back, less when streaming
      y -= u * u * 0.55 * (1 - 0.6 * flow);
      // follow the back's curve down toward the rump
      if (along > 0.75) y -= (Math.min(along, BACK_L) - 0.75) * 0.35 * (1 - flow);
      var w = Math.sin(along * 5.2 - time * speedW + u * 1.7) * amp * v;
      y += w;
      x += Math.sin(time * 1.3 + along * 2) * 0.03 * v + sway * v * 0.25;
      a[j * 3] = x; a[j * 3 + 1] = y + 0.02; a[j * 3 + 2] = z;
    }
    // grid normals from neighbouring vertices (no allocation)
    var n = capeNrm.array, W1 = CAPE_SX + 1;
    for (var gy = 0; gy <= CAPE_SY; gy++) for (var gx = 0; gx <= CAPE_SX; gx++) {
      var c = gy * W1 + gx;
      var l = gy * W1 + (gx > 0 ? gx - 1 : gx), r = gy * W1 + (gx < CAPE_SX ? gx + 1 : gx);
      var up = (gy > 0 ? gy - 1 : gy) * W1 + gx, dn = (gy < CAPE_SY ? gy + 1 : gy) * W1 + gx;
      var ax = a[r * 3] - a[l * 3], ay = a[r * 3 + 1] - a[l * 3 + 1], az = a[r * 3 + 2] - a[l * 3 + 2];
      var bx = a[dn * 3] - a[up * 3], by = a[dn * 3 + 1] - a[up * 3 + 1], bz = a[dn * 3 + 2] - a[up * 3 + 2];
      var nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
      var il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      n[c * 3] = nx * il; n[c * 3 + 1] = ny * il; n[c * 3 + 2] = nz * il;
    }
    capePos.needsUpdate = true; capeNrm.needsUpdate = true;
  }

  /* ---------- bake: merge every pivot's opaque parts into one or two
     vertex-coloured meshes (matte fur / glossy bits) to keep draw calls low ---------- */
  var bakedMats = {
    matte: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }),
    gloss: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.15 })
  };
  var bakedGeos = [];
  var bakeM = new T.Matrix4(), bakeN = new T.Matrix3(), bv = new T.Vector3();
  function bakePivot(pv) {
    var buckets = { matte: [], gloss: [] };
    for (var c = pv.children.length - 1; c >= 0; c--) {
      var ch = pv.children[c];
      if (!ch.isMesh || ch === cape) continue;
      var mt = ch.material;
      if (mt.transparent || mt.side === T.DoubleSide) continue;
      ch.updateMatrix();
      buckets[(mt.roughness != null && mt.roughness < 0.5) || mt.isMeshBasicMaterial ? 'gloss' : 'matte'].push(ch);
    }
    for (var key in buckets) {
      var list = buckets[key];
      if (!list.length) continue;
      var nv = 0, ni = 0;
      for (var a = 0; a < list.length; a++) { nv += list[a].geometry.attributes.position.count; ni += list[a].geometry.index.count; }
      var P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3);
      var I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      var vo = 0, io = 0;
      for (a = 0; a < list.length; a++) {
        var m = list[a], g = m.geometry, gp = g.attributes.position, gn = g.attributes.normal, gi = g.index.array;
        bakeM.copy(m.matrix); bakeN.getNormalMatrix(bakeM);
        var col = m.material.color;
        for (var v = 0; v < gp.count; v++) {
          bv.fromBufferAttribute(gp, v).applyMatrix4(bakeM);
          P[(vo + v) * 3] = bv.x; P[(vo + v) * 3 + 1] = bv.y; P[(vo + v) * 3 + 2] = bv.z;
          bv.fromBufferAttribute(gn, v).applyMatrix3(bakeN).normalize();
          N[(vo + v) * 3] = bv.x; N[(vo + v) * 3 + 1] = bv.y; N[(vo + v) * 3 + 2] = bv.z;
          C[(vo + v) * 3] = col.r; C[(vo + v) * 3 + 1] = col.g; C[(vo + v) * 3 + 2] = col.b;
        }
        for (var q = 0; q < gi.length; q++) I[io + q] = gi[q] + vo;
        vo += gp.count; io += gi.length;
        pv.remove(m);
        var mi = meshes.indexOf(m); if (mi >= 0) meshes.splice(mi, 1);
      }
      var bg = new T.BufferGeometry();
      bg.setAttribute('position', new T.BufferAttribute(P, 3));
      bg.setAttribute('normal', new T.BufferAttribute(N, 3));
      bg.setAttribute('color', new T.BufferAttribute(C, 3));
      bg.setIndex(new T.BufferAttribute(I, 1));
      bg.computeBoundingSphere();
      bakedGeos.push(bg);
      var bm = new T.Mesh(bg, bakedMats[key]);
      bm.name = 'baked_' + key;
      pv.add(bm); meshes.push(bm);
    }
  }
  var pivots = [];
  group.traverse(function (o) { if (!o.isMesh) pivots.push(o); });
  for (i = 0; i < pivots.length; i++) bakePivot(pivots[i]);

  // shadows
  for (i = 0; i < meshes.length; i++) {
    meshes[i].castShadow = hi;
    meshes[i].receiveShadow = false;
  }

  /* ---------- state ---------- */
  var api = {
    group: group,
    saddle: saddle,
    pos: group.position,
    heading: 0,
    mode: 'follow',
    speed: 0,
    fly: 0,
    gallop: 0,
    update: update,
    setCape: setCape,
    bark: bark,
    arrived: false,   // world2: true while a 'come' run is inside ~3 m of the player
    saddleHeight: BODY_Y + 0.6,
    dispose: dispose
  };

  var t = 0, barkT = 0, blinkT = 2.5, blinkK = 0, tiltT = 4, tilt = 0, tiltTarget = 0;
  var sitK = 0, flyK = 0, runK = 0, speedS = 0, bankS = 0, pitchS = 0, yVel = 0, flowS = 0;
  /* world2 stay/come state: anchor + sniff-wander cycle, the called run's
     one cartoon trip, and the "Jadon is looking at me" happy meter */
  var stayInit = false, stayAX = 0, stayAZ = 0, stayPhase = 'sit', stayT = 2.5, stayWX = 0, stayWZ = 0, sniffK = 0;
  var comeInit = false, tripAt = -1, tripT = 0, tripK = 0, lookK = 0;
  var lastX = 0, lastZ = 0, measured = 0, ppX = NaN, ppZ = NaN, ppSpd = 0;
  var tv = new T.Vector3();
  var DEF_STATE = { mode: 'follow', speed: 0, fly: 0, bank: 0, pitch: 0, playerPos: null, playerHeading: 0, moving: false };

  function groundAt(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }

  function bark() {
    barkT = 0.55;
    if (ctx.audio && ctx.audio.sfx) {
      var d = 0;
      if (ctx.camera) d = ctx.camera.position.distanceTo(group.position);
      try { ctx.audio.sfx('bark', { dist: d }); } catch (e) { /* audio optional */ }
    }
    if (ctx.hud && ctx.hud.bubble) {
      head.getWorldPosition(tv);
      try { ctx.hud.bubble(new T.Vector3(tv.x, tv.y + 0.6, tv.z), 'Woof!', 900); } catch (e) { /* hud optional */ }
    }
  }

  function update(dt, state) {
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    state = state || DEF_STATE;
    t += dt;
    var mode = state.mode || 'follow';
    api.mode = mode;
    var p = group.position;
    var pp = state.playerPos;
    var flyTarget = clamp(state.fly || 0, 0, 1), spd = 0, bankT = 0, pitchT = 0;

    /* world2: is Jadon looking at Rocket? (camera/heading cone, stay + sit
       only) — drives the happy tail + head tilt in the pose section */
    var looked = false;
    if (pp && (mode === 'stay' || mode === 'sit')) {
      var ldx = p.x - pp.x, ldz = p.z - pp.z, ld = Math.sqrt(ldx * ldx + ldz * ldz);
      if (ld > 0.5 && ld < 32) {
        var lh = state.lookHeading != null ? state.lookHeading : (state.playerHeading || 0);
        looked = Math.abs(wrapAngle(Math.atan2(ldx, ldz) - lh)) < 0.75;
      }
    }
    lookK = damp(lookK, looked ? 1 : 0, 3.5, dt);

    if (mode === 'ride' && pp) {
      p.copy(pp);
      api.heading = state.playerHeading || 0;
      spd = Math.abs(state.speed || 0);
      bankT = state.bank || 0;
      pitchT = state.pitch || 0;
    } else if ((mode === 'follow' || mode === 'come') && pp) {
      var isCome = mode === 'come';
      var h = state.playerHeading || 0, fx = Math.sin(h), fz = Math.cos(h);
      var tx = pp.x - fx * 3 + fz * 1.1, tz = pp.z - fz * 3 - fx * 1.1;
      var dx = tx - p.x, dz = tz - p.z, dist = Math.sqrt(dx * dx + dz * dz);
      /* follow keeps the old far-snap; a called dog RUNS the whole way */
      if (dist > 70 && !isCome) { p.set(tx, pp.y, tz); dx = dz = 0; dist = 0; measured = 0; lastX = p.x; lastZ = p.z; }
      if (ppX === ppX && dt > 0) { var pvx = pp.x - ppX, pvz = pp.z - ppZ; ppSpd = damp(ppSpd, Math.min(30, Math.sqrt(pvx * pvx + pvz * pvz) / dt), 8, dt); }
      ppX = pp.x; ppZ = pp.z;
      /* world2: the called run arms ONE cartoon trip, partway in */
      if (isCome) {
        if (!comeInit) { comeInit = true; tripAt = dist > 14 ? dist * (0.35 + Math.random() * 0.3) : -1; }
        if (tripAt > 0 && dist < tripAt && tripT <= 0) { tripT = 0.5; tripAt = -1; if (ctx.audio && ctx.audio.sfx) { try { ctx.audio.sfx('bark', { vol: 0.4, pitch: 1.5 }); } catch (e) { /* audio optional */ } } }
        var pdC = Math.sqrt((pp.x - p.x) * (pp.x - p.x) + (pp.z - p.z) * (pp.z - p.z));
        api.arrived = pdC < 3.6;   // the follow target parks ~3.2 m off the player, so arrival must be a touch wider
      } else { comeInit = false; api.arrived = false; }
      if (tripT > 0) tripT = Math.max(0, tripT - dt);
      var want = dist < 0.35 ? 0 : isCome ? Math.min(26, dist * 2.3 + 6) : Math.min(24, dist * 2.3 + ppSpd * smooth01(dist / 1.5));
      if (tripT > 0) want = Math.min(want, 2.5);   // stumbled: paws everywhere for half a second
      speedS = damp(speedS, want, 6, dt);
      if (dist > 0.001) {
        var step = Math.min(speedS * dt, dist);
        p.x += dx / dist * step; p.z += dz / dist * step;
      }
      var pg = groundAt(pp.x, pp.z);
      var high = (pp.y - pg) > 1.2;
      if (high) flyTarget = 1;
      var gy = groundAt(p.x, p.z);
      var ty = high ? Math.max(gy, pp.y - 0.3 + Math.sin(t * 2) * 0.1) : gy;
      if (flyTarget > 0.5 || p.y > gy + 0.05) {
        p.y = damp(p.y, ty, high ? 3.5 : 4.5, dt);
        if (!high && p.y < gy + 0.05) p.y = gy;
      } else p.y = gy;
      if (p.y < gy) p.y = gy;
      if (ctx.pushOut && p.y - gy < 1.5) { try { ctx.pushOut(p, 0.7); } catch (e) { /* optional */ } }
      // face travel direction when moving, else look at the player
      var face;
      if (speedS > 0.6 && dist > 0.3) face = Math.atan2(dx, dz);
      else face = Math.atan2(pp.x - p.x, pp.z - p.z);
      api.heading = wrapAngle(api.heading + wrapAngle(face - api.heading) * (1 - Math.exp(-8 * dt)));
      bankT = clamp(wrapAngle(face - api.heading) * 0.6, -0.5, 0.5) * flyK;
    } else if (mode === 'stay') {
      /* world2: WAIT at the anchor. Sit and watch, trot a little sniff lap
         now and then, never wander off. The anchor comes from the core
         (state.stayX/stayZ); the first stay frame anchors where he is. */
      if (state.stayX != null && (!stayInit || Math.abs(state.stayX - stayAX) > 0.6 || Math.abs(state.stayZ - stayAZ) > 0.6)) { stayAX = state.stayX; stayAZ = state.stayZ; stayInit = true; stayPhase = 'sit'; stayT = 1.5; }
      if (!stayInit) { stayAX = p.x; stayAZ = p.z; stayInit = true; }
      var sdx = 0, sdz = 0, sdist = 0, swant = 0;
      if (stayPhase === 'walk') {
        sdx = stayWX - p.x; sdz = stayWZ - p.z; sdist = Math.sqrt(sdx * sdx + sdz * sdz);
        if (sdist < 0.25) { stayPhase = 'sniff'; stayT = 1.2 + Math.random() * 1.6; }
        else swant = Math.min(2.3, sdist * 2);
      } else {
        stayT -= dt;
        if (stayPhase === 'sit' && stayT <= 0) {
          var roll = Math.random();
          if (roll < 0.4) { var wa = Math.random() * TAU, wr = 0.8 + Math.random() * 1.5; stayWX = stayAX + Math.sin(wa) * wr; stayWZ = stayAZ + Math.cos(wa) * wr; stayPhase = 'walk'; }
          else if (roll < 0.62) { stayPhase = 'sniff'; stayT = 1.3 + Math.random() * 1.4; }
          else stayT = 2.5 + Math.random() * 4;
        } else if (stayPhase === 'sniff' && stayT <= 0) { stayPhase = 'sit'; stayT = 2.5 + Math.random() * 4; }
      }
      sniffK = damp(sniffK, stayPhase === 'sniff' ? 1 : 0, 5, dt);
      speedS = damp(speedS, swant, 6, dt);
      if (sdist > 0.001 && speedS > 0.05) {
        var sstep = Math.min(speedS * dt, sdist);
        p.x += sdx / sdist * sstep; p.z += sdz / sdist * sstep;
      }
      var gyS = groundAt(p.x, p.z);
      p.y = p.y > gyS ? Math.max(gyS, p.y - 6 * dt) : gyS;
      flyTarget = p.y > gyS + 0.3 ? 1 : 0;
      if (ctx.pushOut && p.y - gyS < 1.5) { try { ctx.pushOut(p, 0.7); } catch (e) { /* optional */ } }
      // face where he's trotting; when sitting, watch the player
      var sface = null;
      if (stayPhase === 'walk' && sdist > 0.2) sface = Math.atan2(sdx, sdz);
      else if (pp) sface = Math.atan2(pp.x - p.x, pp.z - p.z);
      if (sface != null) api.heading = wrapAngle(api.heading + wrapAngle(sface - api.heading) * (1 - Math.exp(-6 * dt)));
    } else {
      // sit (or no player): settle to the ground
      var g2 = groundAt(p.x, p.z);
      p.y = p.y > g2 ? Math.max(g2, p.y - 6 * dt) : g2;
      flyTarget = p.y > g2 + 0.3 ? 1 : 0;
      speedS = damp(speedS, 0, 6, dt);
      sniffK = damp(sniffK, 0, 6, dt);
    }

    // measured horizontal speed (for follow/sit) or the core's speed (ride)
    if (dt > 0) {
      var mdx = p.x - lastX, mdz = p.z - lastZ;
      var inst = Math.sqrt(mdx * mdx + mdz * mdz) / dt;
      if (inst > 40) inst = 0;   // teleport
      measured = damp(measured, inst, 10, dt);
    }
    lastX = p.x; lastZ = p.z;
    if (mode !== 'ride') spd = measured;
    api.speed = spd;

    group.rotation.y = api.heading;

    /* blend weights */
    flyK = damp(flyK, flyTarget, 4, dt);
    var sitTarget = ((mode === 'sit' || mode === 'stay') && flyK < 0.3 && spd < 0.4) ? 1 : 0;
    sitK = damp(sitK, sitTarget, 5, dt);
    if (mode !== 'come') tripT = 0;
    tripK = damp(tripK, tripT > 0 ? 1 : 0, 10, dt);
    if (mode !== 'stay' && mode !== 'sit') sniffK = damp(sniffK, 0, 6, dt);
    var moveK = smooth01(spd / 2.5);
    runK = damp(runK, moveK, 6, dt);
    bankS = damp(bankS, bankT, 5, dt);
    pitchS = damp(pitchS, pitchT, 5, dt);
    api.fly = flyK;

    var groundW = (1 - flyK) * (1 - sitK);
    var flyW = flyK * (1 - sitK);

    /* gallop phase: trot at low speed, gallop faster */
    var stride = 1.6 + Math.min(spd, 16) * 0.42;
    api.gallop = (api.gallop + dt * stride * runK + dt * flyK * 0.6) % 1;
    var ph = api.gallop * TAU;
    var amp = (0.35 + 0.55 * smooth01(spd / 8)) * runK;

    /* rig: bob, rock, bank, pitch, sit */
    var bob = Math.abs(Math.sin(ph)) * 0.12 * amp * groundW;
    var hover = Math.sin(t * 2.2) * 0.07 * flyW;
    var breath = Math.sin(t * (runK > 0.5 ? 9 : 3.2)) * 0.012;
    rig.position.y = BODY_Y + bob + hover + breath - sitK * 0.3 - tripK * 0.22;
    rig.position.z = -sitK * 0.08;
    var rock = Math.sin(ph + 0.6) * 0.09 * amp * groundW;
    rig.rotation.x = rock - sitK * 0.5 - pitchS * 0.8 * flyW - flyW * 0.05 + tripK * 0.5;
    rig.rotation.z = -bankS * 0.9 * (0.4 + 0.6 * flyK);

    /* legs */
    for (var li = 0; li < 4; li++) {
      var Lg = LEGS[li];
      var a = ph + Lg.off * TAU;
      var swing = Math.sin(a) * 0.85 * amp;
      var lift = Math.max(0, Math.sin(a + Math.PI / 2)) * 1.1 * amp;
      var hipRun = swing, kneeRun = Lg.front ? lift : -lift;
      var hipFly, kneeFly;
      if (Lg.front) { hipFly = -1.3 + Math.sin(t * 3 + li) * 0.08; kneeFly = 0.5; }
      else { hipFly = 1.25 + Math.sin(t * 3 + li) * 0.08; kneeFly = -0.3; }
      var hipSit, kneeSit;
      if (Lg.front) { hipSit = 0.5; kneeSit = 0; }
      else { hipSit = -1.15; kneeSit = 1.55; }
      Lg.hip.rotation.x = hipRun * groundW + hipFly * flyW + hipSit * sitK;
      Lg.knee.rotation.x = kneeRun * groundW + kneeFly * flyW + kneeSit * sitK;
      Lg.hip.rotation.z = (Lg.x > 0 ? 1 : -1) * 0.12 * sitK * (Lg.front ? 0 : 1);
    }

    /* bark timer, blink, head tilt */
    if (barkT > 0) barkT = Math.max(0, barkT - dt);
    var bk = barkT > 0 ? Math.sin((1 - barkT / 0.55) * Math.PI * 2) : 0;
    var bkPos = bk > 0 ? bk : 0;
    blinkT -= dt;
    if (blinkT <= 0) { blinkK = 0.14; blinkT = 2 + Math.random() * 3.5; }
    if (blinkK > 0) blinkK = Math.max(0, blinkK - dt);
    var blink = blinkK > 0 ? 0.12 : 1;
    tiltT -= dt;
    if (tiltT <= 0) { tiltTarget = (runK < 0.2 && flyK < 0.3 && Math.random() < 0.6) ? (Math.random() < 0.5 ? -0.3 : 0.3) : 0; tiltT = 1.5 + Math.random() * 3; }
    if (lookK > 0.6) tiltTarget = 0.32;   // world2: the classic head tilt when Jadon looks at him
    tilt = damp(tilt, tiltTarget, 5, dt);

    // neck / head (sniffK drops the nose to the ground on a stay sniff lap)
    neck.rotation.x = Math.sin(ph * 2) * 0.05 * amp * groundW + sitK * 0.35 + flyW * 0.25 - bkPos * 0.25 + sniffK * 0.5;
    head.rotation.x = -rig.rotation.x * 0.35 - bkPos * 0.35 + Math.sin(t * 1.7) * 0.03;
    head.rotation.z = tilt * groundW + bankS * 0.3 * flyK;
    head.rotation.y = Math.sin(t * 0.7) * 0.12 * (1 - runK) * (1 - flyK);
    for (var ei = 0; ei < 2; ei++) eyes[ei].scale.y = blink;
    brows[0].position.y = brows[1].position.y = 0.19 + bkPos * 0.04 + flyW * 0.02;

    // jaw: pant when running/idle-happy, open wide on bark; tongue flops out
    var pant = (0.5 + 0.5 * Math.sin(t * (6 + runK * 6))) * 0.18 * (0.4 + 0.6 * runK) * groundW;
    jaw.rotation.x = pant + bkPos * 0.55 + flyW * 0.12;
    var tongueOut = clamp(0.35 + runK * 0.65 + flyW * 0.4 - bkPos, 0.15, 1);
    tongue.scale.set(1, tongueOut, 1);
    tongue.rotation.x = 0.3 + flyW * 0.9 + Math.sin(t * 9) * 0.08 * runK;

    // ears: flop with the gallop, stream & flap in flight
    for (var ej = 0; ej < 2; ej++) {
      var ep2 = ears[ej], es = ep2.userData.side;
      var flop = Math.sin(ph + ej * 0.4) * 0.35 * amp * groundW;
      ep2.rotation.x = flop + flyW * (1.25 + Math.sin(t * 16 + ej) * 0.22) + Math.min(spd, 10) * 0.03 * groundW + bkPos * 0.4;
      ep2.rotation.z = es * (0.12 + 0.25 * Math.abs(Math.sin(ph)) * amp * groundW + flyW * (0.35 + Math.sin(t * 14 + ej * 2) * 0.15)) - tilt * 0.4;
    }

    // goggles: forehead when grounded, over the eyes when flying fast
    goggles.rotation.x = lerp(-0.62, 0, smooth01(flyK * 1.4 - 0.2));

    // tail wag: happy fast wag idle, stream back in flight, tucked-ish when sitting (sweeps the floor);
    // world2: being looked at while waiting = full happy wag
    var wagSpeed = 13 - runK * 5 + bkPos * 6 + lookK * 6;
    var wagAmp = (0.55 - runK * 0.3) * (1 - flyW * 0.6) + sitK * 0.1 + lookK * 0.45;
    for (var ti = 0; ti < tail.length; ti++) {
      var tp2 = tail[ti];
      var curl = ti === 0 ? 0.7 : 0.28;
      var flyCurl = ti === 0 ? -0.1 : 0.03;
      var sitCurl = ti === 0 ? -0.2 : 0.12;
      tp2.rotation.x = curl * groundW + flyCurl * flyW + sitCurl * sitK + Math.sin(t * 9 - ti * 0.5) * 0.05 * flyW;
      tp2.rotation.y = Math.sin(t * wagSpeed - ti * 0.55) * wagAmp * (ti === 0 ? 1 : 0.55);
    }

    // wings
    var ws = smooth01((flyK - 0.08) / 0.7);
    for (var wi = 0; wi < 2; wi++) {
      var wg = wings[wi], side = wg.userData.side;
      wg.visible = ws > 0.01;
      if (!wg.visible) continue;
      wg.scale.setScalar(ws);
      wg.rotation.z = side * (0.25 + Math.sin(t * 11) * 0.55);
      wg.rotation.y = side * -0.25;
    }

    // cape
    flowS = damp(flowS, clamp(spd / 12 + flyK * 0.6, 0, 1), 3, dt);
    updateCape(t, flowS, -bankS * 0.4);
    capePivot.rotation.x = -neck.rotation.x;   // keep the cape tied flat across the shoulders
  }

  function dispose() {
    if (group.parent) group.parent.remove(group);
    for (var g in G) G[g].dispose();
    for (var c in capCache) capCache[c].dispose();
    blanketGeo.dispose(); capeGeo.dispose();
    for (var m in M) M[m].dispose();
    for (var bgI = 0; bgI < bakedGeos.length; bgI++) bakedGeos[bgI].dispose();
    bakedMats.matte.dispose(); bakedMats.gloss.dispose();
  }

  update(0, { mode: 'sit' });
  return api;
}
