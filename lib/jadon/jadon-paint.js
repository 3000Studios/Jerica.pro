/* Jadon's City: paintball blaster (2026-12-02).
   Pooled instanced paintballs (60 m/s, slight gravity) tested each frame as
   a segment against building boxes, the ground and round targets
   ({pos, radius, kind, ref}). A hit calls every onHit listener with
   {target|null, point, normal, color, owner, kind}, leaves a splat decal
   (instanced quads aligned to the hit normal, 300-slot ring buffer) on
   buildings and the ground, and pops a little burst of paint drops.
   Splat texture is a procedural DataTexture, so nothing here needs the DOM.
   blasterModel() builds a chunky, bright, obviously-toy blaster.
   No per-frame allocation: pools, typed arrays and reused temps only. */
import * as THREE from 'three';
var T = THREE;

export var PAINT_SPEED = 60;
export var PAINT_GRAVITY = 4;
export var GRENADE_GRAVITY = 12;   // paint grenades arc properly instead of floating like blaster shots
export var SPLAT_MAX = 300;
export var RAINBOW = [0xff3b6b, 0xff8a1f, 0xffd21f, 0x4be36b, 0x2fc6ff, 0x7a5cff, 0xff5cf0];

var BALL_R = 0.06;
var BALL_LIFE = 2.5;
var EPS = 1e-6;

/* ---------- pure hit tests (exported for tests) ---------- */
/* Segment p0 -> p0 + d (t in 0..1) vs axis-aligned box. Returns t or -1;
   writes the face normal into out (x,y,z). */
export function segBox(px, py, pz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, out) {
  var tmin = 0, tmax = 1, nx = 0, ny = 0, nz = 0, t1, t2, s;
  // x
  if (Math.abs(dx) < EPS) { if (px < minX || px > maxX) return -1; }
  else {
    t1 = (minX - px) / dx; t2 = (maxX - px) / dx; s = -1;
    if (t1 > t2) { var tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; nx = s; ny = 0; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  // y
  if (Math.abs(dy) < EPS) { if (py < minY || py > maxY) return -1; }
  else {
    t1 = (minY - py) / dy; t2 = (maxY - py) / dy; s = -1;
    if (t1 > t2) { var ty = t1; t1 = t2; t2 = ty; s = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = s; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  // z
  if (Math.abs(dz) < EPS) { if (pz < minZ || pz > maxZ) return -1; }
  else {
    t1 = (minZ - pz) / dz; t2 = (maxZ - pz) / dz; s = -1;
    if (t1 > t2) { var tz = t1; t1 = t2; t2 = tz; s = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (tmin === 0 && nx === 0 && ny === 0 && nz === 0) {
    // started inside the box: push out along the direction we came from
    var l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    out.x = -dx / l; out.y = -dy / l; out.z = -dz / l;
    return 0;
  }
  out.x = nx; out.y = ny; out.z = nz;
  return tmin;
}

/* Segment p0 -> p0 + d (t in 0..1) vs sphere. Returns t or -1. */
export function segSphere(px, py, pz, dx, dy, dz, cx, cy, cz, r) {
  var mx = px - cx, my = py - cy, mz = pz - cz;
  var a = dx * dx + dy * dy + dz * dz;
  var c = mx * mx + my * my + mz * mz - r * r;
  if (c <= 0) return 0;                       // starts inside
  if (a < EPS) return -1;
  var b = mx * dx + my * dy + mz * dz;
  if (b > 0) return -1;                        // moving away
  var disc = b * b - a * c;
  if (disc < 0) return -1;
  var t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}

/* ---------- procedural splat texture (no DOM) ---------- */
function splatTexture() {
  var N = 64, data = new Uint8Array(N * N * 4);
  var seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  var lobes = [], i;
  for (i = 0; i < 9; i++) lobes.push({ a: rnd() * Math.PI * 2, k: 0.12 + rnd() * 0.14, w: 0.25 + rnd() * 0.35 });
  var drops = [];
  for (i = 0; i < 7; i++) { var ang = rnd() * Math.PI * 2, d = 0.62 + rnd() * 0.3; drops.push({ x: Math.cos(ang) * d, y: Math.sin(ang) * d, r: 0.04 + rnd() * 0.06 }); }
  for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
    var u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1;
    var r = Math.sqrt(u * u + v * v), a = Math.atan2(v, u);
    var edge = 0.5;
    for (i = 0; i < lobes.length; i++) {
      var da = Math.abs(((a - lobes[i].a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      edge += lobes[i].k * Math.max(0, 1 - da / lobes[i].w);
    }
    edge += Math.sin(a * 7) * 0.025;
    var on = r < edge;
    for (i = 0; i < drops.length && !on; i++) {
      var ex = u - drops[i].x, ey = v - drops[i].y;
      if (ex * ex + ey * ey < drops[i].r * drops[i].r) on = true;
    }
    var o = (y * N + x) * 4;
    var shade = on ? Math.round(255 * (0.82 + 0.18 * (1 - Math.min(1, r / edge)))) : 255;
    data[o] = shade; data[o + 1] = shade; data[o + 2] = shade; data[o + 3] = on ? 255 : 0;
  }
  var tex = new T.DataTexture(data, N, N, T.RGBAFormat);
  tex.magFilter = T.LinearFilter; tex.minFilter = T.LinearFilter;
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ---------- toy blaster (shared geometry/material cache) ---------- */
var blasterKit = null;
function roundedBox(w, h, d, r, seg) {
  var g = new T.BoxGeometry(w, h, d, seg, seg, seg);
  var p = g.attributes.position, hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
  for (var i = 0; i < p.count; i++) {
    var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    var cx = Math.max(-hw, Math.min(hw, x)), cy = Math.max(-hh, Math.min(hh, y)), cz = Math.max(-hd, Math.min(hd, z));
    var ox = x - cx, oy = y - cy, oz = z - cz, l = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
    p.setXYZ(i, cx + ox / l * r, cy + oy / l * r, cz + oz / l * r);
  }
  g.computeVertexNormals();
  return g;
}
function getBlasterKit() {
  if (blasterKit) return blasterKit;
  function mat(c, o) { var m = new T.MeshStandardMaterial({ color: c, roughness: 0.38, metalness: 0.05 }); if (o) for (var k in o) m[k] = o[k]; return m; }
  blasterKit = {
    geo: {
      body: roundedBox(0.13, 0.12, 0.34, 0.04, 4),
      grip: roundedBox(0.07, 0.17, 0.085, 0.03, 3),
      stock: roundedBox(0.1, 0.1, 0.14, 0.035, 3),
      barrel: new T.CylinderGeometry(0.034, 0.034, 0.26, 18),
      tip: new T.CylinderGeometry(0.048, 0.044, 0.06, 18),
      ring: new T.TorusGeometry(0.042, 0.012, 8, 20),
      pump: roundedBox(0.075, 0.06, 0.12, 0.025, 3),
      hopper: new T.SphereGeometry(0.075, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hopperNeck: new T.CylinderGeometry(0.03, 0.04, 0.05, 14),
      ball: new T.SphereGeometry(0.022, 10, 8),
      guard: new T.TorusGeometry(0.045, 0.011, 8, 18, Math.PI * 1.2),
      trigger: roundedBox(0.018, 0.05, 0.022, 0.008, 2),
      tank: new T.CapsuleGeometry(0.035, 0.11, 4, 12),
      star: new T.OctahedronGeometry(0.03, 0),
      sight: new T.TorusGeometry(0.022, 0.007, 6, 14)
    },
    mat: {
      body: mat(0x2f7bff),
      accent: mat(0x7cf03a),
      grip: mat(0xff3fa4),
      tip: mat(0xff7a00, { emissive: new T.Color(0xff5500), emissiveIntensity: 0.35 }),
      yellow: mat(0xffd21f),
      white: mat(0xffffff),
      purple: mat(0x9a5cff),
      dome: new T.MeshStandardMaterial({ color: 0xbff4ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45 }),
      balls: RAINBOW.map(function (c) { return mat(c, { roughness: 0.25 }); })
    }
  };
  return blasterKit;
}

export function blasterModel() {
  var K = getBlasterKit(), G = K.geo, M = K.mat;
  var g = new T.Group();
  g.name = 'ToyBlaster';
  function add(geo, m, x, y, z, rx, ry, rz) {
    var o = new T.Mesh(geo, m);
    o.position.set(x, y, z);
    if (rx) o.rotation.x = rx; if (ry) o.rotation.y = ry; if (rz) o.rotation.z = rz;
    o.castShadow = true;
    g.add(o); return o;
  }
  // barrel points +z (Object3D.lookAt friendly); grip origin at (0,0,0)
  add(G.body, M.body, 0, 0.07, 0.06);
  add(G.stock, M.purple, 0, 0.06, -0.15);
  add(G.grip, M.grip, 0, -0.03, -0.02, 0.28);
  add(G.barrel, M.accent, 0, 0.085, 0.32, Math.PI / 2);
  add(G.ring, M.yellow, 0, 0.085, 0.24);
  add(G.ring, M.yellow, 0, 0.085, 0.33);
  add(G.tip, M.tip, 0, 0.085, 0.47, Math.PI / 2);                   // bright orange toy tip
  add(G.pump, M.yellow, 0, 0.02, 0.3);
  add(G.guard, M.white, 0, 0.0, 0.07, 0, Math.PI / 2, Math.PI * 0.9);
  add(G.trigger, M.white, 0, 0.0, 0.06, 0.3);
  add(G.tank, M.purple, 0, -0.04, -0.17, Math.PI / 2);
  add(G.hopperNeck, M.yellow, 0, 0.15, 0.08);
  add(G.hopper, M.dome, 0, 0.19, 0.08);
  for (var i = 0; i < 7; i++) {
    var a = i / 7 * Math.PI * 2;
    add(G.ball, M.balls[i], Math.cos(a) * 0.035, 0.2 + (i % 2) * 0.02, 0.08 + Math.sin(a) * 0.035);
  }
  add(G.sight, M.yellow, 0, 0.15, 0.2);
  add(G.star, M.yellow, 0.067, 0.08, 0.04, 0, 0, Math.PI / 4).scale.set(0.35, 1, 1);
  add(G.star, M.accent, -0.067, 0.08, 0.1, 0, 0, Math.PI / 4).scale.set(0.35, 1, 1);
  var muzzle = new T.Object3D(); muzzle.position.set(0, 0.085, 0.5); g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.toy = true;
  return g;
}

/* ---------- paint system ---------- */
export function createPaint(ctx, opts) {
  ctx = ctx || {};
  opts = opts || {};
  var hi = ctx.quality !== 'low';
  var MAXB = hi ? 96 : 48;
  var MAXP = hi ? 220 : 80;
  var BURST = hi ? 12 : 5;
  var sfxOn = opts.sfx !== false;
  var scene = ctx.scene || null;

  /* balls */
  var bGeo = new T.SphereGeometry(BALL_R, hi ? 10 : 6, hi ? 8 : 5);
  var bMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.05, emissive: 0x222222 });
  var balls = new T.InstancedMesh(bGeo, bMat, MAXB);
  balls.instanceMatrix.setUsage(T.DynamicDrawUsage);
  balls.frustumCulled = false; balls.count = 0; balls.name = 'paintballs';
  var bAlive = new Uint8Array(MAXB);
  var bP = new Float32Array(MAXB * 3), bV = new Float32Array(MAXB * 3), bLife = new Float32Array(MAXB), bSize = new Float32Array(MAXB);
  var bBig = new Uint8Array(MAXB);              // 1 = paint grenade (lobbed balloon, big splat)
  var bGrav = new Float32Array(MAXB);           // gravity scale per ball (grenades fall faster than they fly)
  var bCol = []; var bOwner = new Array(MAXB);
  for (var i = 0; i < MAXB; i++) { bCol.push(new T.Color()); bOwner[i] = null; bGrav[i] = 1; }
  balls.setColorAt(0, bCol[0]);
  var nextBall = 0;

  /* splats */
  var sTex = splatTexture();
  var sGeo = new T.PlaneGeometry(1, 1);
  var sMat = new T.MeshLambertMaterial({ map: sTex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: T.DoubleSide });
  var splatMesh = new T.InstancedMesh(sGeo, sMat, SPLAT_MAX);
  splatMesh.count = 0; splatMesh.frustumCulled = false; splatMesh.name = 'paintSplats';
  splatMesh.receiveShadow = hi;
  splatMesh.setColorAt(0, bCol[0]);
  var splats = { mesh: splatMesh, max: SPLAT_MAX, count: 0, head: 0 };

  /* burst particles */
  var pGeo = new T.IcosahedronGeometry(0.035, 0);
  var pMat = new T.MeshBasicMaterial({ color: 0xffffff });
  var parts = new T.InstancedMesh(pGeo, pMat, MAXP);
  parts.instanceMatrix.setUsage(T.DynamicDrawUsage);
  parts.frustumCulled = false; parts.count = 0; parts.name = 'paintBurst';
  parts.setColorAt(0, bCol[0]);
  var pAlive = new Uint8Array(MAXP), pP = new Float32Array(MAXP * 3), pV = new Float32Array(MAXP * 3), pLife = new Float32Array(MAXP), pMax = new Float32Array(MAXP);
  var pCol = []; for (i = 0; i < MAXP; i++) pCol.push(new T.Color());
  var nextPart = 0;

  var root = new T.Group(); root.name = 'paint';
  root.add(balls, splatMesh, parts);
  if (scene) scene.add(root);

  var listeners = [];
  var rainbowI = 0;

  /* temps */
  var m4 = new T.Matrix4(), q = new T.Quaternion(), qr = new T.Quaternion(), sc = new T.Vector3(), v3 = new T.Vector3(), nrm = new T.Vector3(), zAxis = new T.Vector3(0, 0, 1), boxN = { x: 0, y: 0, z: 0 };

  function pickColor(c, out) {
    if (c == null || c === 'rainbow') { out.setHex(RAINBOW[rainbowI++ % RAINBOW.length]); return out; }
    if (c.isColor) return out.copy(c);
    return out.set(c);
  }
  function camDist(x, y, z) {
    if (!ctx.camera) return 0;
    var c = ctx.camera.position, dx = c.x - x, dy = c.y - y, dz = c.z - z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  function sfx(name, x, y, z, vol) {
    if (!sfxOn || !ctx.audio || !ctx.audio.sfx) return;
    try { ctx.audio.sfx(name, { vol: vol, dist: camDist(x, y, z), pitch: 0.9 + Math.random() * 0.25 }); } catch (e) { /* audio optional */ }
  }

  function fire(origin, dir, color, owner, size) {
    var k = -1;
    for (var n = 0; n < MAXB; n++) { var j = (nextBall + n) % MAXB; if (!bAlive[j]) { k = j; break; } }
    if (k < 0) k = nextBall;                     // pool full: recycle the oldest slot
    nextBall = (k + 1) % MAXB;
    var l = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z) || 1;
    bAlive[k] = 1; bSize[k] = size || 1;         // missions piece: per-ball splat size (Splat Cannon)
    bP[k * 3] = origin.x; bP[k * 3 + 1] = origin.y; bP[k * 3 + 2] = origin.z;
    bV[k * 3] = dir.x / l * PAINT_SPEED; bV[k * 3 + 1] = dir.y / l * PAINT_SPEED; bV[k * 3 + 2] = dir.z / l * PAINT_SPEED;
    bLife[k] = BALL_LIFE;
    bBig[k] = 0; bGrav[k] = 1;
    pickColor(color, bCol[k]);
    bOwner[k] = owner == null ? null : owner;
    sfx('pew', origin.x, origin.y, origin.z, 0.55);
    return k;
  }

  /* Paint grenade: a big soft paint balloon lobbed with an exact velocity
     (the caller does the arc maths). Bursts on impact into one big splat;
     onHit listeners get big: true so they can splash whoever is nearby. */
  function lob(origin, vel, color, owner) {
    var k = -1;
    for (var n = 0; n < MAXB; n++) { var j = (nextBall + n) % MAXB; if (!bAlive[j]) { k = j; break; } }
    if (k < 0) k = nextBall;
    nextBall = (k + 1) % MAXB;
    bAlive[k] = 1;
    bP[k * 3] = origin.x; bP[k * 3 + 1] = origin.y; bP[k * 3 + 2] = origin.z;
    bV[k * 3] = vel.x; bV[k * 3 + 1] = vel.y; bV[k * 3 + 2] = vel.z;
    bLife[k] = 5;
    bSize[k] = 1;
    bBig[k] = 1; bGrav[k] = GRENADE_GRAVITY / PAINT_GRAVITY;
    pickColor(color, bCol[k]);
    bOwner[k] = owner == null ? null : owner;
    sfx('pew', origin.x, origin.y, origin.z, 0.3);
    return k;
  }

  function addSplat(x, y, z, nx, ny, nz, col, size) {
    var k = splats.head;
    splats.head = (k + 1) % SPLAT_MAX;
    if (splats.count < SPLAT_MAX) splats.count++;
    nrm.set(nx, ny, nz);
    q.setFromUnitVectors(zAxis, nrm);
    qr.setFromAxisAngle(zAxis, Math.random() * Math.PI * 2);
    q.multiply(qr);
    var s = size * (0.75 + Math.random() * 0.5);
    sc.set(s, s, s);
    v3.set(x + nx * 0.025, y + ny * 0.025, z + nz * 0.025);
    m4.compose(v3, q, sc);
    splatMesh.setMatrixAt(k, m4);
    splatMesh.setColorAt(k, col);
    splatMesh.count = splats.count;
    splatMesh.instanceMatrix.needsUpdate = true;
    splatMesh.instanceColor.needsUpdate = true;
  }

  function burst(x, y, z, nx, ny, nz, col) {
    for (var n = 0; n < BURST; n++) {
      var k = nextPart; nextPart = (nextPart + 1) % MAXP;
      pAlive[k] = 1;
      pP[k * 3] = x + nx * 0.05; pP[k * 3 + 1] = y + ny * 0.05; pP[k * 3 + 2] = z + nz * 0.05;
      var rx = Math.random() * 2 - 1, ry = Math.random() * 2 - 1, rz = Math.random() * 2 - 1;
      var sp = 2 + Math.random() * 3.5;
      pV[k * 3] = (nx * 1.2 + rx) * sp; pV[k * 3 + 1] = (ny * 1.2 + ry + 0.6) * sp; pV[k * 3 + 2] = (nz * 1.2 + rz) * sp;
      pLife[k] = pMax[k] = 0.35 + Math.random() * 0.35;
      pCol[k].copy(col);
    }
  }

  function emit(target, x, y, z, nx, ny, nz, col, owner, kind, big) {
    if (!listeners.length) return;
    var info = {
      target: target, kind: kind, big: !!big,
      point: new T.Vector3(x, y, z), normal: new T.Vector3(nx, ny, nz),
      color: '#' + col.getHexString(), colorHex: col.getHex(), owner: owner
    };
    for (var n = 0; n < listeners.length; n++) {
      try { listeners[n](info); } catch (e) { if (typeof console !== 'undefined') console.warn('paint onHit', e); }
    }
  }

  function skipTarget(tg, owner) {
    if (owner == null) return false;
    if (tg.ref === owner || tg === owner) return true;
    if (owner === 'me' && tg.kind === 'player') return true;
    if (tg.ref && tg.ref.id != null && tg.ref.id === owner) return true;
    return false;
  }

  function update(dt, targets) {
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    var solids = ctx.solids || null;
    var gyF = ctx.groundY || null;
    var ballN = 0;
    for (var k = 0; k < MAXB; k++) {
      if (!bAlive[k]) continue;
      var o = k * 3;
      var px = bP[o], py = bP[o + 1], pz = bP[o + 2];
      bV[o + 1] -= PAINT_GRAVITY * bGrav[k] * dt;
      var dx = bV[o] * dt, dy = bV[o + 1] * dt, dz = bV[o + 2] * dt;
      var bestT = 2, hx = 0, hy = 1, hz = 0, hitTarget = null, hitKind = null;

      // ground
      var g1 = gyF ? gyF(px + dx, pz + dz) : 0;
      if (py + dy <= g1) {
        var g0 = gyF ? gyF(px, pz) : 0;
        var t0 = py <= g0 ? 0 : (py - g1) / ((py - (py + dy)) || EPS);
        if (t0 < 0) t0 = 0; if (t0 > 1) t0 = 1;
        bestT = t0; hx = 0; hy = 1; hz = 0; hitKind = 'ground';
      }
      // solids (cheap AABB broadphase on the segment bounds)
      if (solids) {
        var sx0 = dx < 0 ? px + dx : px, sx1 = dx < 0 ? px : px + dx;
        var sz0 = dz < 0 ? pz + dz : pz, sz1 = dz < 0 ? pz : pz + dz;
        var sy0 = dy < 0 ? py + dy : py;
        for (var si = 0; si < solids.length; si++) {
          var b = solids[si];
          if (sx1 < b.x - b.hw || sx0 > b.x + b.hw || sz1 < b.z - b.hd || sz0 > b.z + b.hd || sy0 > b.h) continue;
          var tb = segBox(px, py, pz, dx, dy, dz, b.x - b.hw, 0, b.z - b.hd, b.x + b.hw, b.h, b.z + b.hd, boxN);
          if (tb >= 0 && tb < bestT) { bestT = tb; hx = boxN.x; hy = boxN.y; hz = boxN.z; hitKind = 'solid'; hitTarget = null; }
        }
      }
      // round targets
      if (targets) {
        for (var ti = 0; ti < targets.length; ti++) {
          var tg = targets[ti];
          if (!tg || !tg.pos || skipTarget(tg, bOwner[k])) continue;
          var ts = segSphere(px, py, pz, dx, dy, dz, tg.pos.x, tg.pos.y, tg.pos.z, tg.radius || 0.5);
          if (ts >= 0 && ts < bestT) {
            bestT = ts; hitTarget = tg; hitKind = tg.kind || 'target';
            var cx = px + dx * ts - tg.pos.x, cy = py + dy * ts - tg.pos.y, cz = pz + dz * ts - tg.pos.z;
            var cl = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1;
            hx = cx / cl; hy = cy / cl; hz = cz / cl;
          }
        }
      }

      if (bestT <= 1) {
        var ix = px + dx * bestT, iy = py + dy * bestT, iz = pz + dz * bestT;
        var col = bCol[k];
        var big = bBig[k] === 1;
        bAlive[k] = 0; bBig[k] = 0;
        if (!hitTarget) addSplat(ix, iy, iz, hx, hy, hz, col, big ? 2.6 : (hitKind === 'ground' ? 0.75 : 0.65) * (bSize[k] || 1));
        burst(ix, iy, iz, hx, hy, hz, col);
        if (big) { burst(ix, iy, iz, hx, hy, hz, col); burst(ix, iy, iz, hx, hy, hz, col); }
        sfx('splat', ix, iy, iz, hitTarget ? 0.9 : 0.6);
        emit(hitTarget, ix, iy, iz, hx, hy, hz, col, bOwner[k], hitKind, big);
        bOwner[k] = null;
        continue;
      }

      px += dx; py += dy; pz += dz;
      bP[o] = px; bP[o + 1] = py; bP[o + 2] = pz;
      bLife[k] -= dt;
      if (bLife[k] <= 0 || py < -50) { bAlive[k] = 0; bOwner[k] = null; continue; }
      // stretch slightly along velocity for a speedy look (grenades fly round and fat)
      v3.set(px, py, pz);
      nrm.set(bV[o], bV[o + 1], bV[o + 2]).normalize();
      q.setFromUnitVectors(zAxis, nrm);
      if (bBig[k]) sc.set(3.4, 3.4, 3.4); else { var bs = bSize[k] || 1; sc.set(bs, bs, 1.8 * bs); }
      m4.compose(v3, q, sc);
      balls.setMatrixAt(ballN, m4);
      balls.setColorAt(ballN, bCol[k]);
      ballN++;
    }
    balls.count = ballN;
    if (ballN) { balls.instanceMatrix.needsUpdate = true; balls.instanceColor.needsUpdate = true; }

    var partN = 0;
    for (var pk = 0; pk < MAXP; pk++) {
      if (!pAlive[pk]) continue;
      pLife[pk] -= dt;
      if (pLife[pk] <= 0) { pAlive[pk] = 0; continue; }
      var po = pk * 3;
      pV[po + 1] -= 14 * dt;
      pP[po] += pV[po] * dt; pP[po + 1] += pV[po + 1] * dt; pP[po + 2] += pV[po + 2] * dt;
      var s = pLife[pk] / pMax[pk];
      v3.set(pP[po], pP[po + 1], pP[po + 2]);
      q.identity(); sc.set(s, s, s);
      m4.compose(v3, q, sc);
      parts.setMatrixAt(partN, m4);
      parts.setColorAt(partN, pCol[pk]);
      partN++;
    }
    parts.count = partN;
    if (partN) { parts.instanceMatrix.needsUpdate = true; parts.instanceColor.needsUpdate = true; }
  }

  function onHit(cb) {
    if (typeof cb !== 'function') return function () {};
    listeners.push(cb);
    return function off() { var n = listeners.indexOf(cb); if (n >= 0) listeners.splice(n, 1); };
  }

  function clear() {
    bAlive.fill(0); pAlive.fill(0);
    for (var n = 0; n < MAXB; n++) bOwner[n] = null;
    balls.count = 0; parts.count = 0;
    splats.count = 0; splats.head = 0; splatMesh.count = 0;
  }

  function activeCount() { var c = 0; for (var n = 0; n < MAXB; n++) c += bAlive[n]; return c; }

  function dispose() {
    clear();
    if (root.parent) root.parent.remove(root);
    bGeo.dispose(); bMat.dispose(); sGeo.dispose(); sMat.dispose(); sTex.dispose(); pGeo.dispose(); pMat.dispose();
    balls.dispose(); splatMesh.dispose(); parts.dispose();
    listeners.length = 0;
  }

  return {
    fire: fire,
    lob: lob,
    update: update,
    splats: splats,
    blasterModel: blasterModel,
    clear: clear,
    onHit: onHit,
    group: root,
    active: activeCount,
    dispose: dispose
  };
}
