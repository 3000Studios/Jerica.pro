/* Jadon's City — AMBIENCE (Wave 2 graphics)
   Makes the city feel alive and prettier without touching the city's own
   sun, sky or fog: a distant silhouette skyline whose windows glow after
   dark, waving flags on the landmark poles, lazy chimney smoke, a living
   fountain in Puppy Park, and daylight pollen that turns into fireflies
   at night.

   House rules honoured:
   - ES module, factory createAmbience(ctx, hooks), created in boot(),
     updated once per frame from frame().
   - NO per-frame allocations in update paths: every buffer, pool and
     scratch object is created once at construction (or on a quality
     switch, which is a user event, not a frame).
   - ctx.quality === 'low' (or hooks.quality()/setQuality('low')) means:
     zero smoke sprites, static flags, fewer motes/sparkles, a shorter
     backdrop ring and NO extra light.
   - Time of day is read discretely from hooks.tod() ('day' | 'dusk' |
     'night' — the TODS keys in jadon-city.js) and every visual target is
     lerped, so a TOD change reads as a smooth golden-hour drift instead
     of the city's hard cut. Only THIS module's objects are animated.

   ctx   = { THREE, scene, camera, renderer, quality, layout, solids,
             groundY, audio, player, hud:{toast,floatText,bubble}, time() }
   hooks = { tod() -> 'day'|'dusk'|'night'   (required for TOD blending)
             quality() -> 'high'|'low'       (optional, polled 1x/sec)
             world() -> WORLD object         (optional; park fallback) }
*/
import * as THREE from 'three';
var T = THREE;

/* ---------------- deterministic rng (same family as jadon-layout) ---- */
function rng(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }

/* ---------------- per-TOD targets (only our own objects) --------------
   win:    backdrop window emissiveIntensity
   fill:   our hemisphere fill-light intensity (high tier only)
   fillCol: fill light sky colour (warm at dusk, cool at night)
   mote:   pollen visibility 0..1 (daylight park sparkles)
   fire:   firefly visibility 0..1 (night park sparkles)
   smoke:  smoke tint follows the sky a little                    */
var TOD_TARGETS = {
  day:   { win: 0.04, fill: 0.22, fillCol: 0xcfe0ff, mote: 1.0, fire: 0.0, smokeCol: 0xf4f6f8 },
  dusk:  { win: 0.65, fill: 0.30, fillCol: 0xffc9a0, mote: 0.35, fire: 0.25, smokeCol: 0xe8c9b8 },
  night: { win: 1.55, fill: 0.10, fillCol: 0x8fa8e0, mote: 0.0, fire: 1.0, smokeCol: 0x9aa4b8 }
};
var FLAG_COLORS = [0xff5470, 0x3dd7ff, 0xffd75e, 0x7cff8a, 0xff9f1c, 0xc98bff, 0x3dff9e, 0xff6b6b];

var SMOKE_CAP_HIGH = 60;      // hard pool caps (tests assert these)
var SPARKLE_CAP_HIGH = 28, SPARKLE_CAP_LOW = 10;
var MOTE_CAP_HIGH = 90, MOTE_CAP_LOW = 30;
var TOWER_CAP_HIGH = 72, TOWER_CAP_LOW = 36;

/* Window-grid pixel data, built once. Shared by the CanvasTexture used in
   the browser and the DataTexture fallback used headless (no DOM). */
function windowPixels() {
  var W = 32, H = 64, data = new Uint8Array(W * H * 4), r = rng(90210);
  for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
    var i = (y * W + x) * 4;
    var col = x % 4, row = y % 4;                       // window cell = 3px + 1px mullion
    var lit = r() < 0.42;
    if (col === 3 || row === 3 || !lit) { data[i] = 8; data[i + 1] = 10; data[i + 2] = 16; }
    else { data[i] = 255; data[i + 1] = 214; data[i + 2] = 140; }
    data[i + 3] = 255;
  }
  return { data: data, w: W, h: H };
}
function softDotPixels() {
  var S = 64, data = new Uint8Array(S * S * 4);
  for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
    var d = Math.hypot(x - S / 2, y - S / 2) / (S / 2);
    var a = clamp(1 - d, 0, 1); a = a * a * (3 - 2 * a);
    var i = (y * S + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255; data[i + 3] = Math.round(a * 255);
  }
  return { data: data, w: S, h: S };
}
function pixelsToTexture(px, srgb) {
  var tex = null;
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      var cv = document.createElement('canvas'); cv.width = px.w; cv.height = px.h;
      var g = cv.getContext('2d');
      var img = g.createImageData(px.w, px.h); img.data.set(px.data); g.putImageData(img, 0, 0);
      tex = new T.CanvasTexture(cv);
    }
  } catch (e) { tex = null; }
  if (!tex) { tex = new T.DataTexture(px.data, px.w, px.h); tex.needsUpdate = true; }
  if (srgb && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  return tex;
}
/* Ripple rings for the fountain disc (concentric, tileable-ish). */
function ripplePixels() {
  var S = 128, data = new Uint8Array(S * S * 4);
  for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
    var d = Math.hypot(x - S / 2, y - S / 2);
    var v = 0.72 + 0.28 * Math.sin(d * 0.55);
    var i = (y * S + x) * 4;
    data[i] = Math.round(70 * v); data[i + 1] = Math.round(165 * v); data[i + 2] = Math.round(205 * v); data[i + 3] = 255;
  }
  return { data: data, w: S, h: S };
}

export function createAmbience(ctx, hooks) {
  hooks = hooks || {};
  var scene = ctx.scene;
  var layout = ctx.layout || {};
  var quality = (hooks.quality && hooks.quality()) || ctx.quality || 'high';
  var low = quality === 'low';
  var now = 0;

  var group = new T.Group(); group.name = 'ambience'; scene.add(group);

  function groundAt(x, z) { try { return ctx.groundY ? ctx.groundY(x, z) : 0; } catch (e) { return 0; } }
  function landmarks() {
    try {
      if (layout.plan) { var p = layout.plan(); if (p && p.landmarks) return p.landmarks; }
      if (layout.landmarkList) return layout.landmarkList();
    } catch (e) { /* fall through */ }
    try { var w = hooks.world && hooks.world(); if (w && w.places) return w.places; } catch (e) { /* ignore */ }
    return [];
  }
  var HALF = layout.HALF || 315;

  /* ============ 1. DISTANT-CITY BACKDROP ============ */
  var winTex = pixelsToTexture(windowPixels(), true);
  var towerMat = new T.MeshStandardMaterial({
    color: 0x232a38, roughness: 0.95, metalness: 0.0,
    emissive: 0xffd68c, emissiveMap: winTex, emissiveIntensity: TOD_TARGETS.day.win
  });
  var towerGeo = new T.BoxGeometry(1, 1, 1); towerGeo.translate(0, 0.5, 0);   // scale.y = height
  var towerCap = low ? TOWER_CAP_LOW : TOWER_CAP_HIGH;
  var towers = new T.InstancedMesh(towerGeo, towerMat, TOWER_CAP_HIGH);
  towers.frustumCulled = false; towers.castShadow = false; towers.receiveShadow = false;
  {
    var r = rng(4242), m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sc = new T.Vector3(), col = new T.Color();
    for (var ti = 0; ti < TOWER_CAP_HIGH; ti++) {
      var a = (ti / TOWER_CAP_HIGH) * Math.PI * 2 + (r() - 0.5) * 0.09;
      var dist = HALF + 190 + r() * 300;                       // 505..805 m: beyond the world's own skyline ring
      var h = 26 + r() * r() * 150, wdt = 15 + r() * 24;
      e.set(0, a + (r() - 0.5) * 0.6, 0); q.setFromEuler(e);
      v.set(Math.sin(a) * dist, -2, Math.cos(a) * dist); sc.set(wdt, h, wdt);
      m4.compose(v, q, sc); towers.setMatrixAt(ti, m4);
      towers.setColorAt(ti, col.setHSL(0.6, 0.12, 0.75 + r() * 0.25));
    }
    towers.count = towerCap;
    if (towers.instanceMatrix) towers.instanceMatrix.needsUpdate = true;
  }
  group.add(towers);

  /* our one extra light: a soft hemisphere fill (high tier only) */
  var fill = null;
  if (!low) { fill = new T.HemisphereLight(0xcfe0ff, 0x55483a, TOD_TARGETS.day.fill); group.add(fill); }

  /* ============ 2. WAVING FLAGS at the landmarks ============ */
  var flags = [];   // {mesh, base:Float32Array, phase, pole}
  {
    var lms = landmarks();
    var poleMat = new T.MeshStandardMaterial({ color: 0x8a9099, roughness: 0.4, metalness: 0.8 });
    var poleGeo = new T.CylinderGeometry(0.09, 0.12, 7, 6);
    for (var fi = 0; fi < lms.length; fi++) {
      var lm = lms[fi];
      var fx = lm.x + 10, fz = lm.z + 10;                    // block corner, clear of the building face
      var fy = groundAt(fx, fz);
      var pole = new T.Mesh(poleGeo, poleMat); pole.position.set(fx, fy + 3.5, fz); group.add(pole);
      var hex = 0xff5470;
      try { hex = lm.color ? new T.Color(lm.color).getHex() : FLAG_COLORS[fi % FLAG_COLORS.length]; } catch (e2) { hex = FLAG_COLORS[fi % FLAG_COLORS.length]; }
      var fgeo = new T.PlaneGeometry(3.1, 1.9, 6, 2); fgeo.translate(1.55, 0, 0);   // hoist edge at x=0
      var flag = new T.Mesh(fgeo, new T.MeshStandardMaterial({ color: hex, roughness: 0.8, side: T.DoubleSide, emissive: hex, emissiveIntensity: 0.12 }));
      flag.position.set(fx, fy + 6.1, fz);
      flag.rotation.y = (fi * 0.7) % (Math.PI * 2);
      group.add(flag);
      flags.push({ mesh: flag, base: fgeo.getAttribute('position').array.slice(), phase: fi * 1.37 });
    }
  }
  function waveFlags() {
    for (var i = 0; i < flags.length; i++) {
      var f = flags[i], pos = f.mesh.geometry.getAttribute('position'), arr = pos.array, base = f.base;
      for (var k = 0; k < pos.count; k++) {
        var bx = base[k * 3], u = bx / 3.1;                   // 0 at hoist, 1 at fly end
        arr[k * 3 + 2] = Math.sin(u * 4.2 - now * 6 + f.phase) * 0.34 * u;
        arr[k * 3 + 1] = base[k * 3 + 1] + Math.sin(u * 3.1 - now * 5 + f.phase) * 0.10 * u;
      }
      pos.needsUpdate = true;
    }
  }

  /* ============ 3. CHIMNEY SMOKE (pooled sprites) ============ */
  var smokeTex = pixelsToTexture(softDotPixels(), false);
  var emitters = [];   // {x,y,z}
  {
    var solids = ctx.solids || [];
    var tall = [];
    for (var si = 0; si < solids.length; si++) { var s = solids[si]; if (s && s.h >= 22) tall.push(s); }
    tall.sort(function (a2, b2) { return b2.h - a2.h; });
    for (var ei = 0; ei < Math.min(6, tall.length); ei++) emitters.push({ x: tall[ei].x, y: tall[ei].h + 0.8, z: tall[ei].z });
  }
  var smokePool = [];   // {sprite, age, life, x,y,z, drift}
  var smokeCursor = 0, smokeTimer = 0;
  function buildSmoke(cap) {
    for (var i = 0; i < cap; i++) {
      var mat = new T.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false, color: 0xf4f6f8 });
      var sp = new T.Sprite(mat); sp.visible = false; sp.renderOrder = 4; group.add(sp);
      smokePool.push({ sprite: sp, age: 0, life: 0, x: 0, y: -999, z: 0, drift: 0 });
    }
  }
  if (!low && emitters.length) buildSmoke(SMOKE_CAP_HIGH);
  var _smokeCol = new T.Color();
  function stepSmoke(dt) {
    if (!smokePool.length) return;
    smokeTimer -= dt;
    if (smokeTimer <= 0 && emitters.length) {
      smokeTimer = 0.38;
      var p = smokePool[smokeCursor]; smokeCursor = (smokeCursor + 1) % smokePool.length;
      var em = emitters[(Math.random() * emitters.length) | 0];
      p.x = em.x + (Math.random() - 0.5) * 1.5; p.y = em.y; p.z = em.z + (Math.random() - 0.5) * 1.5;
      p.age = 0; p.life = 4.5 + Math.random() * 2.5; p.drift = (Math.random() - 0.5) * 0.5;
      p.sprite.visible = true;
    }
    for (var i = 0; i < smokePool.length; i++) {
      var q = smokePool[i];
      if (!q.sprite.visible) continue;
      q.age += dt;
      if (q.age >= q.life) { q.sprite.visible = false; q.sprite.material.opacity = 0; continue; }
      var u = q.age / q.life;
      q.y += dt * 1.25; q.x += q.drift * dt;
      q.sprite.position.set(q.x, q.y, q.z);
      var sc2 = 1.6 + u * 4.2; q.sprite.scale.set(sc2, sc2, 1);
      q.sprite.material.opacity = 0.34 * Math.sin(Math.PI * Math.min(1, u));   // fade in + out
    }
  }

  /* ============ 4. FOUNTAIN WATER (Puppy Park) ============ */
  var park = null;
  { var lms2 = landmarks(); for (var pi = 0; pi < lms2.length; pi++) if (lms2[pi].kind === 'park') { park = lms2[pi]; break; } }
  if (!park) { try { var w2 = hooks.world && hooks.world(); if (w2 && w2.places) for (var pj = 0; pj < w2.places.length; pj++) if (w2.places[pj].kind === 'park') { park = w2.places[pj]; break; } } catch (e3) { /* ignore */ } }
  var waterDisc = null, shimmer = null, rippleTex = null;
  var sparkPos = null, sparkGeo = null, sparkVel = null, sparkLife = null, sparkCap = 0;
  if (park) {
    var gy = groundAt(park.x, park.z);                       // CURB_H on the park block
    rippleTex = pixelsToTexture(ripplePixels(), true);
    waterDisc = new T.Mesh(
      new T.CircleGeometry(5.9, 40).rotateX(-Math.PI / 2),
      new T.MeshStandardMaterial({ map: rippleTex, color: 0xbfe6ff, roughness: 0.15, metalness: 0.35, transparent: true, opacity: 0.92 })
    );
    waterDisc.position.set(park.x, gy + 0.62, park.z); group.add(waterDisc);   // matches buildPark's water height
    shimmer = new T.Mesh(
      new T.RingGeometry(5.9, 6.7, 40).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.25, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })
    );
    shimmer.position.set(park.x, gy + 0.64, park.z); shimmer.renderOrder = 2; group.add(shimmer);
    /* sparkle jet: pooled points looping up the fountain column and falling back */
    sparkCap = low ? SPARKLE_CAP_LOW : SPARKLE_CAP_HIGH;
    sparkPos = new Float32Array(sparkCap * 3); sparkVel = new Float32Array(sparkCap * 2); sparkLife = new Float32Array(sparkCap);
    for (var ki = 0; ki < sparkCap; ki++) { sparkLife[ki] = Math.random(); sparkPos[ki * 3 + 1] = -999; }
    sparkGeo = new T.BufferGeometry();
    sparkGeo.setAttribute('position', new T.BufferAttribute(sparkPos, 3));
    var sparkPts = new T.Points(sparkGeo, new T.PointsMaterial({ color: 0xd8f4ff, size: 0.22, transparent: true, opacity: 0.9, depthWrite: false, map: smokeTex, blending: T.AdditiveBlending }));
    sparkPts.frustumCulled = false; sparkPts.name = 'fountainSparkles'; group.add(sparkPts);
  }
  function stepFountain(dt) {
    if (!park) return;
    if (rippleTex) { rippleTex.offset.set(Math.sin(now * 0.35) * 0.03, (now * 0.02) % 1); }
    if (waterDisc) waterDisc.material.opacity = 0.88 + Math.sin(now * 2.2) * 0.05;
    if (shimmer) { shimmer.material.opacity = 0.16 + 0.13 * (0.5 + 0.5 * Math.sin(now * 1.7)); var s3 = 1 + Math.sin(now * 1.7) * 0.02; shimmer.scale.set(s3, 1, s3); }
    if (!sparkPos) return;
    var gy2 = groundAt(park.x, park.z) + 0.65;
    for (var i = 0; i < sparkCap; i++) {
      sparkLife[i] += dt / 1.6;
      if (sparkLife[i] >= 1) {   // respawn at the column top, spilling outward
        sparkLife[i] = 0;
        var a = Math.random() * Math.PI * 2, rr = Math.random() * 0.9;
        sparkPos[i * 3] = park.x + Math.cos(a) * rr * 0.3; sparkPos[i * 3 + 1] = gy2 + 3.4; sparkPos[i * 3 + 2] = park.z + Math.sin(a) * rr * 0.3;
        sparkVel[i * 2] = Math.cos(a) * (0.8 + rr); sparkVel[i * 2 + 1] = Math.sin(a) * (0.8 + rr);
      }
      var u = sparkLife[i];
      sparkPos[i * 3] += sparkVel[i * 2] * dt; sparkPos[i * 3 + 2] += sparkVel[i * 2 + 1] * dt;
      sparkPos[i * 3 + 1] = gy2 + 3.4 * (1 - u * u) + 0.1;   // parabolic fall back to the basin
    }
    sparkGeo.getAttribute('position').needsUpdate = true;
  }

  /* ============ 5. POLLEN by day / FIREFLIES by night ============ */
  var moteCap = low ? MOTE_CAP_LOW : MOTE_CAP_HIGH;
  var motePos = new Float32Array(MOTE_CAP_HIGH * 3), moteSeed = new Float32Array(MOTE_CAP_HIGH * 2);
  var moteGeo = new T.BufferGeometry();
  var motePts = null, moteMat = null;
  if (park) {
    var mr = rng(777);
    for (var mi = 0; mi < MOTE_CAP_HIGH; mi++) {
      var ma = mr() * Math.PI * 2, md = 4 + mr() * 30;
      motePos[mi * 3] = park.x + Math.cos(ma) * md;
      motePos[mi * 3 + 1] = groundAt(park.x, park.z) + 0.4 + mr() * 2.8;
      motePos[mi * 3 + 2] = park.z + Math.sin(ma) * md;
      moteSeed[mi * 2] = mr() * Math.PI * 2; moteSeed[mi * 2 + 1] = 0.4 + mr() * 0.9;
    }
    moteGeo.setAttribute('position', new T.BufferAttribute(motePos, 3));
    moteGeo.setDrawRange(0, moteCap);
    moteMat = new T.PointsMaterial({ color: 0xfff6c8, size: 0.18, transparent: true, opacity: 0.4, depthWrite: false, map: smokeTex, blending: T.AdditiveBlending });
    motePts = new T.Points(moteGeo, moteMat); motePts.frustumCulled = false; motePts.name = 'parkMotes'; group.add(motePts);
  }
  function stepMotes(dt, moteAmt, fireAmt) {
    if (!motePts) return;
    var vis = Math.max(moteAmt, fireAmt);
    motePts.visible = vis > 0.02;
    if (!motePts.visible) return;
    /* pollen: pale + steady; fireflies: greener, bigger, blinking */
    moteMat.color.setHex(0xfff6c8).lerp(_fireCol, fireAmt);
    moteMat.size = lerp(0.18, 0.30, fireAmt);
    moteMat.opacity = lerp(0.38 * moteAmt, (0.55 + 0.35 * Math.sin(now * 2.6)) * fireAmt, fireAmt > moteAmt ? 1 : 0);
    if (moteAmt >= fireAmt) moteMat.opacity = 0.38 * moteAmt;
    var wander = lerp(0.35, 1.15, fireAmt);
    for (var i = 0; i < moteCap; i++) {
      var s0 = moteSeed[i * 2], sp = moteSeed[i * 2 + 1];
      motePos[i * 3] += Math.sin(now * sp + s0) * wander * dt;
      motePos[i * 3 + 1] += Math.cos(now * sp * 0.7 + s0 * 2) * 0.22 * dt;
      motePos[i * 3 + 2] += Math.cos(now * sp * 0.85 + s0) * wander * dt;
    }
    moteGeo.getAttribute('position').needsUpdate = true;
  }
  var _fireCol = new T.Color(0xb6ff7a);

  /* ============ TOD blending state ============ */
  var cur = { win: TOD_TARGETS.day.win, fill: TOD_TARGETS.day.fill, mote: 1, fire: 0 };
  var curFillCol = new T.Color(TOD_TARGETS.day.fillCol), wantFillCol = new T.Color(TOD_TARGETS.day.fillCol);
  var curSmokeCol = new T.Color(TOD_TARGETS.day.smokeCol), wantSmokeCol = new T.Color(TOD_TARGETS.day.smokeCol);
  var lastTod = null;
  function todName() {
    try { var n = hooks.tod && hooks.tod(); if (n && TOD_TARGETS[n]) return n; } catch (e) { /* ignore */ }
    return 'day';
  }

  /* ============ quality ============ */
  function setQuality(q) {
    if (q !== 'low' && q !== 'high') return quality;
    quality = q; low = q === 'low';
    towers.count = low ? TOWER_CAP_LOW : TOWER_CAP_HIGH;
    if (low) {
      for (var i = 0; i < smokePool.length; i++) { group.remove(smokePool[i].sprite); smokePool[i].sprite.material.dispose(); }
      smokePool.length = 0;
      if (fill) fill.visible = false;
      moteCap = MOTE_CAP_LOW; if (moteGeo) moteGeo.setDrawRange(0, moteCap);
    } else {
      if (!smokePool.length && emitters.length) buildSmoke(SMOKE_CAP_HIGH);
      if (fill) fill.visible = true;
      moteCap = MOTE_CAP_HIGH; if (moteGeo) moteGeo.setDrawRange(0, moteCap);
    }
    return quality;
  }
  var qualityTimer = 0;

  /* ============ per-frame update (zero allocations) ============ */
  var waveTimer = 0;
  function update(dt) {
    dt = clamp(dt || 0.016, 0, 0.1);
    now += dt;
    /* poll an external quality hook once a second */
    qualityTimer -= dt;
    if (qualityTimer <= 0) {
      qualityTimer = 1;
      if (hooks.quality) { var q2 = hooks.quality(); if (q2 && q2 !== quality) setQuality(q2); }
    }
    /* TOD targets, lerped at ~2.5%/frame-second so changes feel gradual */
    var name = todName(); lastTod = name;
    var tgt = TOD_TARGETS[name];
    var k = 1 - Math.exp(-dt * 1.6);
    cur.win = lerp(cur.win, tgt.win, k);
    cur.fill = lerp(cur.fill, tgt.fill, k);
    cur.mote = lerp(cur.mote, tgt.mote, k);
    cur.fire = lerp(cur.fire, tgt.fire, k);
    wantFillCol.setHex(tgt.fillCol); curFillCol.lerp(wantFillCol, k);
    wantSmokeCol.setHex(tgt.smokeCol); curSmokeCol.lerp(wantSmokeCol, k);
    towerMat.emissiveIntensity = cur.win;
    if (fill && fill.visible) { fill.intensity = cur.fill; fill.color.copy(curFillCol); }
    if (smokePool.length) { _smokeCol.copy(curSmokeCol); for (var si2 = 0; si2 < smokePool.length; si2++) smokePool[si2].sprite.material.color.copy(_smokeCol); }
    /* flags at 15 Hz, high tier only (low tier = static flags) */
    if (!low) { waveTimer -= dt; if (waveTimer <= 0) { waveTimer = 1 / 15; waveFlags(); } }
    stepSmoke(dt);
    stepFountain(dt);
    stepMotes(dt, cur.mote, cur.fire);
  }

  function dispose() {
    scene.remove(group);
    group.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (mm) { if (mm.map && mm.map !== winTex && mm.map !== smokeTex && mm.map !== rippleTex) mm.map.dispose(); mm.dispose(); }); }
    });
    winTex.dispose(); smokeTex.dispose(); if (rippleTex) rippleTex.dispose();
    flags.length = 0; smokePool.length = 0; emitters.length = 0;
  }

  function stats() {
    return {
      quality: quality, tod: lastTod,
      towers: towers.count, towerCap: TOWER_CAP_HIGH,
      flags: flags.length,
      smokePool: smokePool.length, smokeCap: SMOKE_CAP_HIGH,
      smokeActive: smokePool.reduce(function (n, p) { return n + (p.sprite.visible ? 1 : 0); }, 0),
      emitters: emitters.length,
      sparklePool: sparkCap, sparkleCap: SPARKLE_CAP_HIGH,
      motePool: moteCap, moteCap: MOTE_CAP_HIGH,
      hasFountain: !!waterDisc, hasFillLight: !!fill,
      winEmissive: cur.win, winTarget: TOD_TARGETS[lastTod || 'day'].win,
      moteAmt: cur.mote, fireAmt: cur.fire
    };
  }

  return {
    update: update, dispose: dispose, setQuality: setQuality, stats: stats,
    todTargets: TOD_TARGETS,
    group: group
  };
}
