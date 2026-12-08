/* WEBS — blue spider webs for Jerica's City (JC-P3-06, webs worker).
   Two abilities, one button:
     (a) PROJECTILE — shoot a blue web that flies out and splats/sticks
         where it lands (visible blue splat decal + ctx.audio.play('web')).
         Unlimited webs, short cooldown (~0.5 s).
     (b) SWING — when the web hits an anchor point (tower crystal/crown,
         course landings, course spire top) or any surface well above
         Jerica, she attaches and swings on the web line (pendulum
         physics). Press F again or jump to release and fling forward.
   NOTE on Jadon reuse: the Jadon lib was searched for web-swinging
   source (stage-p3/lib/jadon/*.js) — no web/swing mechanic exists there
   (only a rope-visual pattern in jadon-dadsummon.js: a unit cylinder
   scaled/oriented per frame, which this module reuses for the web line).
   The pendulum itself is written from scratch for Jerica's physics
   (gravity 24, jump vy 8.8).
   Controls: KeyF (own keydown listener; Jadon also sees F as its
   'slot0' action, but the base game never reads state.slot — flagged
   for the coordinator in NOTES.md) + on-screen WEB touch button.
   Node-safe: THREE comes from ctx.THREE; every document/window access
   is guarded; init() never throws. No imports — the coordinator passes
   ctx. Never touches base colliders, boot, save key, or HUD. */
export var WEB_COOLDOWN = 0.5;   /* seconds between shots */
export var WEB_RANGE = 45;       /* metres, max web flight */
export var WEB_SPEED = 42;       /* m/s, projectile flight */
export var SWING_PUMP = 7;       /* m/s^2, forward pump while swinging */
export var ANCHOR_SNAP = 3.0;    /* metres: hit within this of an anchor snaps to it */
export var SWING_MIN_HEIGHT = 4; /* metres above Jerica: a plain high hit also anchors */
var GROUND_Y = 0.02; /* metres: plaza slab top (0.01) / street top (0.025).
   The ground plane the aim ray meets in open ground. The ground meshes
   are NOT in G.solidMeshes (buildDistrict only pushes buildings/cafe),
   so the raycast can never hit them — see shoot(). */
var SPLAT_FLOOR_Y = 0.07; /* metres: lowest Y a splat disc may sit at.
   JC-P4-04 (play-test #8 FAIL 1): GROUND_Y sits BELOW the top of
   most downtown ground — N-S street 0.025, E-W street 0.026, pink
   dashes 0.03, district asphalt 0.024, floors 0.03 (0.03 is the
   highest ground plane anywhere in the city). A splat at 0.02 is
   buried under the street/dashes, so the shot "worked" (projectile
   flew, splat exists in the scene) but was invisible from the camera
   — exactly the browser report. 0.07 clears every walkable surface
   by >= 4 cm. The blob (r 0.12, centred on the splat point) still
   reaches the ground, so the splat reads as sitting on the surface,
   not floating. Only ground-level splats are lifted: wall/roof hits
   keep their own Y via Math.max in arriveWeb(). */

var S = null; /* module state, created by init() */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function nowS() {
  if (typeof performance !== 'undefined' && performance.now) return performance.now() / 1000;
  return Date.now() / 1000;
}

/* Built-in anchor points (plain data — no THREE needed). Course anchors
   are appended from ctx.climb at init and refreshed on every shot. */
function builtinAnchors() {
  return [
    { x: 0, y: 66, z: -34, name: 'tower-crystal' },
    { x: 0, y: 62, z: -34, name: 'tower-crown' },
    { x: 0, y: 69.5, z: -34, name: 'tower-crystal-top' }
  ];
}

function allAnchors() {
  var list = builtinAnchors();
  if (S && S.ctx && S.ctx.climb && typeof S.ctx.climb.getAnchors === 'function') {
    try {
      var extra = S.ctx.climb.getAnchors() || [];
      for (var i = 0; i < extra.length; i++) list.push(extra[i]);
    } catch (e) { /* course anchors optional */ }
  }
  return list;
}

function nearestAnchor(pt) {
  var list = allAnchors(), best = null, bestD = Infinity;
  for (var i = 0; i < list.length; i++) {
    var a = list[i];
    var dx = a.x - pt.x, dy = a.y - pt.y, dz = a.z - pt.z;
    var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < bestD) { bestD = d; best = a; }
  }
  return bestD <= ANCHOR_SNAP ? { anchor: best, dist: bestD } : null;
}

/* Aim direction: the camera's world forward. Falls back to cam yaw/pitch
   math when getWorldDirection is unavailable (Node / stub cameras). */
function aimDir(G) {
  var cam = G && G.camera;
  if (cam && typeof cam.getWorldDirection === 'function' && S && S.T3) {
    try {
      var v = new S.T3.Vector3();
      cam.getWorldDirection(v);
      if (v.lengthSq() > 0.0001) { v.normalize(); return { x: v.x, y: v.y, z: v.z }; }
    } catch (e) { /* fall through to yaw/pitch */ }
  }
  var yaw = (G && G.cam) ? G.cam.yaw : 0;
  var pitch = (G && G.cam) ? G.cam.pitch : 0.32;
  var cp = Math.cos(pitch), sp = Math.sin(pitch);
  return { x: Math.sin(yaw) * cp, y: -sp, z: Math.cos(yaw) * cp };
}

function handPos(G) {
  var p = G.player;
  return { x: p.x, y: p.y + 1.25, z: p.z };
}

/* ---- visuals (all guarded: no-ops when THREE/scene is absent) ---- */
function makeRope(T3, scene, radius, color) {
  /* Jadon dadsummon rope pattern: one unit cylinder, scaled/oriented
     per frame. */
  var geo = new T3.CylinderGeometry(radius, radius, 1, 5);
  var mat = new T3.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9 });
  var mesh = new T3.Mesh(geo, mat);
  mesh.visible = false;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

function orientRope(T3, mesh, a, b) {
  var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 0.01) { mesh.visible = false; return; }
  mesh.visible = true;
  mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  mesh.scale.set(1, len, 1);
  var dir = new T3.Vector3(dx / len, dy / len, dz / len);
  mesh.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), dir);
}

function makeSplat(T3, scene, point, from) {
  var group = new T3.Group();
  var discMat = new T3.MeshBasicMaterial({
    color: 0x2fa8ff, transparent: true, opacity: 0.92, side: T3.DoubleSide,
    /* JC-P4-04: polygonOffset (dad.js addSplat precedent) so the disc
       wins the depth test against any near-coplanar ground plane
       instead of z-fighting with it. */
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  var disc = new T3.Mesh(new T3.CircleGeometry(0.38, 12), discMat);
  disc.position.set(point.x, point.y, point.z);
  if (from) disc.lookAt(from.x, from.y, from.z);
  group.add(disc);
  /* blob centre + a few strand spokes so it reads as a splat, not a coin */
  var blobMat = new T3.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.95 });
  var blob = new T3.Mesh(new T3.SphereGeometry(0.12, 8, 6), blobMat);
  blob.position.set(point.x, point.y, point.z);
  group.add(blob);
  for (var i = 0; i < 5; i++) {
    var a = (i / 5) * Math.PI * 2 + 0.5;
    var spoke = new T3.Mesh(new T3.CylinderGeometry(0.02, 0.02, 0.3, 4), discMat);
    var mx = point.x + Math.cos(a) * 0.28, mz = point.z + Math.sin(a) * 0.28;
    spoke.position.set(mx, point.y, mz);
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.y = -a;
    group.add(spoke);
  }
  group.userData.born = nowS();
  scene.add(group);
  return group;
}

function makeAnchorOrb(T3, scene, a) {
  var mat = new T3.MeshBasicMaterial({ color: 0x66d9ff, transparent: true, opacity: 0.85 });
  var orb = new T3.Mesh(new T3.SphereGeometry(0.22, 10, 8), mat);
  orb.position.set(a.x, a.y, a.z);
  orb.name = 'web-anchor-' + (a.name || 'x');
  scene.add(orb);
  return orb;
}

/* ---- hit reporting: other modules (puppy) react to web hits ---- */
function reportHit(info) {
  if (!S) return;
  var i;
  /* registered targets: a splat landing within a target's radius counts
     as a hit on that target (the puppy registers itself this way). */
  for (i = 0; i < S.targets.length; i++) {
    var tg = S.targets[i];
    var mp = tg.mesh && tg.mesh.position ? tg.mesh.position : tg.pos;
    if (!mp) continue;
    var dx = mp.x - info.point.x, dy = mp.y - info.point.y, dz = mp.z - info.point.z;
    var r = tg.radius || tg.data && tg.data.radius || 1.0;
    if (dx * dx + dy * dy + dz * dz <= r * r) {
      info.target = tg.data || null;
      info.targetMesh = tg.mesh || null;
      /* JC-P3-06 integration fix: registerTarget stores the callback
         under tg.data.onHit, but this used to call tg.onHit (never set),
         so data.onHit never fired. Fire BOTH paths now. */
      if (tg.data && typeof tg.data.onHit === 'function') {
        try { tg.data.onHit(info); } catch (e) { /* never break the game */ }
      }
      if (typeof tg.onHit === 'function') {
        try { tg.onHit(info); } catch (e) { /* never break the game */ }
      }
    }
  }
  for (i = 0; i < S.hitFns.length; i++) {
    try { S.hitFns[i](info); } catch (e) { /* never break the game */ }
  }
  /* JC-P4-02 Phase B EDIT 4: a web splat dismisses the ACTIVE kitten/parrot
     too (same rule as the puppy). */
  try {
    if (S.ctx && S.ctx.modules && S.ctx.modules.pets && typeof S.ctx.modules.pets.checkWebHit === 'function' && info && info.point) {
      var petWeb = S.ctx.modules.pets.checkWebHit(info.point.x, info.point.y, info.point.z);
      if (petWeb && petWeb.pet) S.ctx.modules.pets.dismissPet(petWeb.pet);
    }
  } catch (e) { /* pets optional */ }
}

/* ---- shooting ---- */
function raycastTargets() {
  var G = S.ctx.G, meshes = [];
  if (G) {
    if (G.solidMeshes) meshes = meshes.concat(G.solidMeshes);
    if (S.ctx.climb && typeof S.ctx.climb.getMeshes === 'function') {
      try { meshes = meshes.concat(S.ctx.climb.getMeshes() || []); } catch (e) { /* optional */ }
    }
  }
  return meshes;
}

function shoot() {
  if (!S || !S.ctx || !S.ctx.G || !S.ctx.G.player) return false;
  /* F while swinging = release (checked BEFORE the cooldown so a
     fresh attach never traps you on the line for 0.5 s) */
  if (S.swing) { releaseSwing(false); return true; }
  var tNow = nowS();
  if (tNow < S.cooldownUntil) return false;
  S.cooldownUntil = tNow + WEB_COOLDOWN;
  var G = S.ctx.G, p = G.player;
  var origin = handPos(G), dir = aimDir(G);
  var target = { x: origin.x + dir.x * WEB_RANGE, y: origin.y + dir.y * WEB_RANGE, z: origin.z + dir.z * WEB_RANGE };
  var hit = null;
  if (G.raycaster && S.T3 && typeof G.raycaster.set === 'function') {
    try {
      var o = new S.T3.Vector3(origin.x, origin.y, origin.z);
      var d = new S.T3.Vector3(dir.x, dir.y, dir.z);
      G.raycaster.set(o, d);
      G.raycaster.far = WEB_RANGE;
      var hits = G.raycaster.intersectObjects(raycastTargets(), false);
      if (hits && hits.length) {
        var h = hits[0];
        target = { x: h.point.x, y: h.point.y, z: h.point.z };
        hit = { point: target, distance: h.distance };
      }
    } catch (e) { /* raycast failed — web still flies to max range */ }
  }
  /* JC-P4-03 fix #5: the ground is NOT a raycast target (buildDistrict
     never pushes the ground/plaza/street meshes into G.solidMeshes),
     but the aim ray ALWAYS points down (camera pitch is clamped to
     0.05–0.55 rad, so dir.y < 0 on every shot). With no mesh hit the
     web used to fly to max range — up to 22 m UNDER the ground — and
     arriveWeb() only splatted on a hit, so the common open-ground shot
     vanished with no splat, no anchor and no feedback: exactly the
     play-test #7 "F produces no web" report. Land on the ground plane
     instead: a real, visible landing point a few metres ahead. */
  if (!hit && dir.y < -0.0001) {
    var tGround = (GROUND_Y - origin.y) / dir.y;
    if (tGround > 0 && tGround <= WEB_RANGE) {
      target = { x: origin.x + dir.x * tGround, y: GROUND_Y, z: origin.z + dir.z * tGround };
      hit = { point: target, distance: tGround };
    }
  }
  /* decide anchor BEFORE the projectile arrives (deterministic) */
  var snap = nearestAnchor(target);
  var anchor = null;
  if (snap) anchor = snap.anchor;
  else if (hit && target.y > p.y + SWING_MIN_HEIGHT) anchor = { x: target.x, y: target.y, z: target.z, name: 'surface' };
  var web = {
    from: origin, target: target, anchor: anchor, hit: !!hit,
    pos: { x: origin.x, y: origin.y, z: origin.z },
    blob: null, line: null, arrived: false
  };
  if (S.T3 && G.scene) {
    try {
      var blobMat = new S.T3.MeshBasicMaterial({ color: 0x9fdcff });
      /* JC-P4-04: blob 0.13 -> 0.18 (nearly 2x cross-section) + line
         0.025 -> 0.035. The flight lasts ~5 frames at 42 m/s, so the
         old 13 cm dot was effectively invisible to a human watching
         the screen — part of the play-test #8 "no blue projectile"
         report. Flight speed is unchanged (gameplay feel). */
      web.blob = new S.T3.Mesh(new S.T3.SphereGeometry(0.18, 8, 6), blobMat);
      web.blob.position.set(origin.x, origin.y, origin.z);
      web.blob.frustumCulled = false;
      G.scene.add(web.blob);
      web.line = makeRope(S.T3, G.scene, 0.035, 0xbfe6ff);
    } catch (e) { web.blob = null; web.line = null; }
  }
  S.webs.push(web);
  if (S.ctx.audio) { try { S.ctx.audio.play('web'); } catch (e) { /* audio optional */ } }
  return true;
}

function arriveWeb(web) {
  web.arrived = true;
  var G = S.ctx.G;
  if (S.T3 && G.scene) {
    try {
      if (web.blob) { G.scene.remove(web.blob); web.blob = null; }
      if (web.line) { G.scene.remove(web.line); web.line = null; }
      /* JC-P4-03 fix #5: a web that arrives ALWAYS leaves a splat.
         (Before, only raycast hits splatted, so a miss flew to max
         range and vanished.) Clamp the splat to the ground plane so a
         max-range sky shot can never bury its splat underground.
         JC-P4-04: the clamp floor is SPLAT_FLOOR_Y (0.07), NOT
         GROUND_Y (0.02) — 0.02 is under the street (0.025) and dash
         (0.03) tops, which buried every spawn-area splat. */
      var splatAt = { x: web.target.x, y: Math.max(web.target.y, SPLAT_FLOOR_Y), z: web.target.z };
      var splat = makeSplat(S.T3, G.scene, splatAt, web.from);
      S.splats.push(splat);
      if (S.splats.length > 12) {
        var old = S.splats.shift();
        try { G.scene.remove(old); } catch (e) { /* ignore */ }
      }
    } catch (e) { /* visuals optional */ }
  }
  var info = { point: web.target, anchor: web.anchor || null, hit: web.hit, kind: web.anchor ? 'anchor' : 'splat' };
  reportHit(info);
  if (web.anchor) attachSwing(web.anchor);
}

function attachSwing(anchor) {
  var G = S.ctx.G, p = G.player;
  var hand = handPos(G);
  var dx = hand.x - anchor.x, dy = hand.y - anchor.y, dz = hand.z - anchor.z;
  var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  len = clamp(len, 3, WEB_RANGE);
  S.swing = {
    anchor: { x: anchor.x, y: anchor.y, z: anchor.z },
    len: len,
    vel: { x: p.vx || 0, y: p.vy || 0, z: p.vz || 0 }
  };
  p.grounded = false;
  if (S.T3 && G.scene && !S.swingLine) {
    try { S.swingLine = makeRope(S.T3, G.scene, 0.035, 0xd6f2ff); } catch (e) { S.swingLine = null; }
  }
  if (S.ctx.toast) { try { S.ctx.toast('🕸 Swinging! F or jump to let go'); } catch (e) { /* ignore */ } }
}

function releaseSwing(boost) {
  if (!S || !S.swing) return;
  var G = S.ctx.G, p = G.player;
  if (boost && p) {
    p.vx = S.swing.vel.x * 1.15;
    p.vz = S.swing.vel.z * 1.15;
    p.vy = Math.max(S.swing.vel.y, 0) + 2.5;
  } else if (p) {
    p.vx = S.swing.vel.x; p.vy = S.swing.vel.y; p.vz = S.swing.vel.z;
  }
  S.swing = null;
  if (S.swingLine) { try { S.swingLine.visible = false; } catch (e) { /* ignore */ } }
}

/* Pure pendulum step (no THREE) — exported for Node testing. */
export function stepSwing(state, dt, input) {
  /* state: {anchor:{x,y,z}, len, hand:{x,y,z}, vel:{x,y,z}, yaw} */
  var a = state.anchor, hand = state.hand, vel = state.vel;
  vel.y -= 24 * dt; /* same gravity as the base game */
  /* pump: camera-forward / strafe, projected onto the tangent plane */
  var mx = (input && input.moveX) || 0, my = (input && input.moveY) || 0;
  if (mx !== 0 || my !== 0) {
    var sy = Math.sin(state.yaw || 0), cy = Math.cos(state.yaw || 0);
    var fx = sy * my - cy * mx, fz = cy * my + sy * mx; /* camera-relative ground input */
    var rx = hand.x - a.x, ry = hand.y - a.y, rz = hand.z - a.z;
    var rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
    var nx = rx / rl, ny = ry / rl, nz = rz / rl;
    var dot = fx * nx + fz * nz; /* fwd has no y component */
    var tx = fx - nx * dot, ty = 0 - ny * dot, tz = fz - nz * dot;
    var tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (tl > 0.001) {
      vel.x += (tx / tl) * SWING_PUMP * dt;
      vel.y += (ty / tl) * SWING_PUMP * dt;
      vel.z += (tz / tl) * SWING_PUMP * dt;
    }
  }
  hand.x += vel.x * dt; hand.y += vel.y * dt; hand.z += vel.z * dt;
  var dx = hand.x - a.x, dy = hand.y - a.y, dz = hand.z - a.z;
  var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist > state.len) {
    var ux = dx / dist, uy = dy / dist, uz = dz / dist;
    hand.x = a.x + ux * state.len; hand.y = a.y + uy * state.len; hand.z = a.z + uz * state.len;
    var vr = vel.x * ux + vel.y * uy + vel.z * uz;
    if (vr > 0) { vel.x -= ux * vr; vel.y -= uy * vr; vel.z -= uz * vr; }
  }
  return state;
}

/* ---- per-frame update ---- */
function update(dt, t) {
  if (!S || !S.ctx || !S.ctx.G || !S.ctx.G.player) return;
  var G = S.ctx.G, p = G.player;
  dt = clamp(dt || 0.016, 0, 0.05);
  var i;
  /* consume a queued web press (keyboard listener / touch button) */
  if (S.queued) { S.queued = false; try { shoot(); } catch (e) { /* never break the frame */ } }
  /* projectiles in flight */
  for (i = S.webs.length - 1; i >= 0; i--) {
    var w = S.webs[i];
    var dx = w.target.x - w.pos.x, dy = w.target.y - w.pos.y, dz = w.target.z - w.pos.z;
    var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    var stepLen = WEB_SPEED * dt;
    if (dist <= Math.max(stepLen, 0.4)) {
      w.pos.x = w.target.x; w.pos.y = w.target.y; w.pos.z = w.target.z;
      S.webs.splice(i, 1);
      try { arriveWeb(w); } catch (e) { /* never break the frame */ }
    } else {
      w.pos.x += (dx / dist) * stepLen;
      w.pos.y += (dy / dist) * stepLen;
      w.pos.z += (dz / dist) * stepLen;
      if (S.T3) {
        try {
          if (w.blob) w.blob.position.set(w.pos.x, w.pos.y, w.pos.z);
          if (w.line) orientRope(S.T3, w.line, handPos(G), w.pos);
        } catch (e) { /* visuals optional */ }
      }
    }
  }
  /* splat fade-out (4 s visible, gone at 5 s) */
  var tNow = nowS();
  for (i = S.splats.length - 1; i >= 0; i--) {
    var sp = S.splats[i], age = tNow - (sp.userData.born || tNow);
    if (age > 5) {
      S.splats.splice(i, 1);
      try { G.scene.remove(sp); } catch (e) { /* ignore */ }
    } else if (age > 4 && sp.children) {
      try {
        for (var j = 0; j < sp.children.length; j++) {
          if (sp.children[j].material) sp.children[j].material.opacity = 0.92 * (5 - age);
        }
      } catch (e) { /* ignore */ }
    }
  }
  /* swing */
  if (S.swing) {
    var st = (G.input && G.input.state) || {};
    /* release: jump edge (base step already consumed it for a ground
       jump — grounded is false while swinging, so it reaches us intact) */
    if (st.jump) { releaseSwing(true); return; }
    if (p.y <= 0.05 && p.grounded) { releaseSwing(false); return; }
    var hand = handPos(G);
    var swingState = {
      anchor: S.swing.anchor, len: S.swing.len, hand: hand,
      vel: S.swing.vel, yaw: G.cam ? G.cam.yaw : 0
    };
    try { stepSwing(swingState, dt, { moveX: st.moveX || 0, moveY: st.moveY || 0 }); } catch (e) { /* keep last state */ }
    p.x = swingState.hand.x; p.y = swingState.hand.y - 1.25; p.z = swingState.hand.z;
    p.vx = S.swing.vel.x; p.vy = S.swing.vel.y; p.vz = S.swing.vel.z;
    p.grounded = false;
    if (p.y < 0) p.y = 0;
    if (S.T3 && S.swingLine) {
      try { orientRope(S.T3, S.swingLine, handPos(G), S.swing.anchor); } catch (e) { /* ignore */ }
    }
  }
  /* anchor orb pulse (visual only) */
  if (S.T3 && S.orbs) {
    try {
      var pulse = 1 + 0.25 * Math.sin(t * 3);
      for (i = 0; i < S.orbs.length; i++) S.orbs[i].scale.set(pulse, pulse, pulse);
    } catch (e) { /* ignore */ }
  }
}

function queueShot() { if (S) S.queued = true; }

function onKeyDown(e) {
  if (!e || e.code !== 'KeyF' || e.repeat) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  queueShot();
}

function makeTouchButton() {
  if (typeof document === 'undefined' || !document.createElement || !document.body) return null;
  try {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'webBtn';
    b.textContent = '🕸 WEB';
    b.setAttribute('aria-label', 'Shoot a web (F)');
    /* JC-P4-02: left edge, clear of the right-side phone panel (z-60),
       which covered this button whenever a dialog was open (play-test
       #6: in the DOM, not visible, click "covered").
       JC-P4-03 (HUD fix, play-test #7 defect #1): the button was
       body-level `position:fixed; z-index:26` — below the z-40 .game
       shell, so it was invisible and unclickable. It now lives inside
       #app (`position:absolute`, same screen spot, z-index 30: above
       the canvas + touch layer, below the .panel dialogs at z-40 and
       the body-level z-60 dialogs, so the cutscene overlay still
       covers it during cinematics). */
    b.style.cssText = 'position:absolute;left:14px;top:340px;z-index:30;width:64px;height:64px;' +
      'border-radius:50%;border:2px solid rgba(160,220,255,.9);background:rgba(20,60,120,.72);' +
      'color:#dff3ff;font:800 12px/1.1 system-ui,sans-serif;cursor:pointer;' +
      'touch-action:none;user-select:none;-webkit-user-select:none;';
    b.addEventListener('pointerdown', function (ev) {
      if (ev.preventDefault) ev.preventDefault();
      queueShot();
    });
    var host = document.getElementById('app') || document.body;
    if (host) host.appendChild(b);
    return b;
  } catch (e) { return null; }
}

export function init(ctx) {
  try {
    ctx = ctx || {};
    S = {
      ctx: ctx,
      T3: ctx.THREE || null,
      cooldownUntil: 0,
      webs: [], splats: [], targets: [], hitFns: [],
      swing: null, swingLine: null, orbs: [],
      queued: false, touchBtn: null
    };
    var G = ctx.G;
    /* anchor glow markers (subtle) — builtin tower anchors only.
       Course anchors are drawn by climb.js (it owns those meshes);
       webs still SNAPS to course anchors via allAnchors(). */
    if (S.T3 && G && G.scene) {
      try {
        var anchors = builtinAnchors();
        for (var i = 0; i < anchors.length; i++) S.orbs.push(makeAnchorOrb(S.T3, G.scene, anchors[i]));
      } catch (e) { /* markers optional */ }
    }
    /* KeyF listener (own edge detection; never calls input.poll, so no
       edge is ever consumed from the base game) */
    if (typeof window !== 'undefined' && window.addEventListener) {
      try { window.addEventListener('keydown', onKeyDown); } catch (e) { /* ignore */ }
    }
    S.touchBtn = makeTouchButton();
    if (ctx.registerUpdate) {
      try { ctx.registerUpdate(update); } catch (e) { /* hook optional */ }
    }
    /* public API on ctx for other modules (puppy, phone, coordinator) */
    ctx.webs = {
      shoot: shoot,
      onHit: function (fn) { if (typeof fn === 'function') S.hitFns.push(fn); },
      registerTarget: function (mesh, data, radius) {
        S.targets.push({ mesh: mesh, data: data || {}, radius: radius || (data && data.radius) || 1.0 });
      },
      unregisterTarget: function (mesh) {
        S.targets = S.targets.filter(function (tg) { return tg.mesh !== mesh; });
      },
      isSwinging: function () { return !!S.swing; },
      releaseSwing: function () { releaseSwing(false); },
      getAnchors: allAnchors,
      cooldown: WEB_COOLDOWN
    };
    return ctx.webs;
  } catch (err) {
    if (typeof console !== 'undefined' && console.warn) console.warn('[webs] init failed (soft):', err && err.message ? err.message : err);
    return null;
  }
}

export { update };
export default { init: init, update: update };
