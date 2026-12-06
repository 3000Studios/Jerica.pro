/* Jadon's City: Traversal Gear — Silly-String Web Shooter + Jetpack
   (TRAVERSAL PIECE; Boss order 2026-12-05).

   Two findable gadgets that live alongside the hand items (Hands / Grab /
   Blaster) — they are WORN gear, not hand slots, so they work with any item
   in hand:

   1. SILLY-STRING WEB SHOOTER — a toy gadget (in fiction the webs are
      super-sticky silly string). Find it by the Toy Box / Arcade doors.
      Press the GADGET input (pad Y / keyboard X or 5 / touch ZIP!) to fire
      a web at the best building above you; while airborne the FIRE button
      shoots it too. The strand sticks with a thunk, then you SWING:
      pendulum physics with momentum, pump with the stick to gain speed,
      hold Fire to reel in, tap Gadget again to WEB-ZIP toward the anchor,
      Jump to let go and fly off with your speed (plus a little boost).
      Anchor search is generous on purpose: any tall building face or roof
      edge above you within range counts, best-scored toward where the
      camera faces — small misses still stick.

   2. JETPACK — a findable pickup that glows on a rotating rooftop /
      landmark spot (follow the light beam). Once it is yours it stays
      yours: double-jump, then HOLD Jump in the air to fly. Limited fuel:
      it refills slowly on its own, faster on the ground, and gulps full
      speed at a gas station (Zoom Gas is very proud of this). Run dry
      mid-flight and the emergency puff feathers you down — nobody face-
      plants. A little fuel bar appears by the item slots while you fly.

   Both unlocks persist in the unified save (player.webs / player.jetpack,
   see jadon-save.js) and are taught by toast + floatText the first times.

   createTraversal(ctx, hooks): ctx is the shared game CTX (THREE, scene,
   solids, groundY, audio, player, hud, quality, time). hooks (optional):
     input()       -> the live input state (edges + held) for this frame
     camYaw()      -> camera yaw for steering / anchor facing (default heading)
     saveDirty()   -> mark the unified save dirty after an unlock
     uiBlocked()   -> a menu/panel is open: no firing, no pickups
     matchActive() -> a paint match is running: gear stays holstered
     groundSpots() -> [{x, z}] web-shooter pickup spots (shop doors)
     roofSpots()   -> [{x, y, z}] jetpack rooftop spots
     gasNear()     -> player is at a gas station (comedy fast refill)

   While the module drives the player (swinging / jetpack thrust /
   feather-fall) it sets player.travT = 1 and jadon-city's walkStep yields,
   exactly like the troll's flyT. Movement integration is the module's own
   while claimed; on release the player keeps his velocity.

   Performance: the web strand is ONE pooled cylinder mesh re-aimed per
   frame; swing physics is fixed-step (120 Hz) rope-constraint math on
   plain numbers — the same code the headless test drives — with zero
   per-frame allocation (temps and one reusable anchor object only).
   Multiplayer note: like the emote wheel, traversal is local-only for
   now; remote friends see normal movement, no web state is synced.
*/
import * as THREE from 'three';

var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }

/* ================= tuning ================= */
var GRAV = 24;                 // matches jadon-city's GRAV so arcs feel native
var HAND_H = 1.5;              // webs fire from this height on the player

var WEB_RANGE = 30;            // horizontal anchor search radius (generous)
var WEB_MAX_DIST = 34;         // total strand length cap
var WEB_MIN_DIST = 3.5;        // closer than this is a wall, not a swing
var WEB_ABOVE = 2.0;           // anchor must be at least this far above the hand
var ROPE_MIN = 4.5, ROPE_MAX = 30;
var REEL_RATE = 7;             // rope shortening per second while Fire is held
var PUMP_ACCEL = 7.5;          // tangential pump accel from the move stick
var ZIP_IMPULSE = 13;          // web-zip pull speed toward the anchor
var ZIP_ROPE_KEEP = 0.55;      // zip also shortens the rope to this fraction
var RELEASE_BOOST = 1.06;      // let-go velocity multiplier
var RELEASE_UP = 1.2;          // plus this much free lift on release
var STRAND_TIME = 0.07;        // seconds for the strand to fly to the anchor
var SWING_STEP = 1 / 120;      // fixed physics step

var FUEL_MAX = 100;
var FUEL_DRAIN = 26;           // per second of thrust (~3.8 s of full burn)
var FUEL_REGEN_GROUND = 12;    // per second standing around
var FUEL_REGEN_AIR = 3.5;      // per second airborne, not thrusting
var FUEL_GAS = 70;             // per second at a gas station (gulp gulp)
var THRUST_ACCEL = 34;         // upward accel while Jump is held
var CLIMB_MAX = 7.5;           // top climb speed
var JET_SPEED = 9.5;           // horizontal cruise while thrusting
var FEATHER_FALL = -3.2;       // descent cap for feather-fall / emergency puff
var FEATHER_DRAIN = 8;         // fuel per second of feather-fall
var RESERVE_S = 1.2;           // emergency puff seconds after running dry
var JET_SPOT_ROTATE_S = 40;    // unclaimed jetpack moves rooftop this often

/* ================= pure swing physics (headless-tested) =================
   st: { px, py, pz, vx, vy, vz, ax, ay, az, L, pumpX, pumpZ, pump }
   One fixed step of gravity + optional tangential pump + rope constraint.
   The rope only pulls (never pushes): position is clamped back to the
   sphere of radius L around the anchor and the outward radial velocity
   is removed, which is exactly a pendulum with momentum. */
export function swingSubstep(st, h) {
  st.vy -= GRAV * h;
  if (st.pump > 0.01) {
    var dx = st.px - st.ax, dy = st.py - st.ay, dz = st.pz - st.az;
    var dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dl > 1e-6) {
      var ux = dx / dl, uy = dy / dl, uz = dz / dl;
      var along = st.pumpX * ux + st.pumpZ * uz;         // wish dir · rope dir (wish is horizontal)
      var tx = st.pumpX - ux * along, ty = -uy * along, tz = st.pumpZ - uz * along;
      st.vx += tx * PUMP_ACCEL * st.pump * h;
      st.vy += ty * PUMP_ACCEL * st.pump * h;
      st.vz += tz * PUMP_ACCEL * st.pump * h;
    }
  }
  st.px += st.vx * h; st.py += st.vy * h; st.pz += st.vz * h;
  for (var i = 0; i < 2; i++) {
    var ex = st.px - st.ax, ey = st.py - st.ay, ez = st.pz - st.az;
    var d = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (d > st.L && d > 1e-9) {
      var k = st.L / d;
      st.px = st.ax + ex * k; st.py = st.ay + ey * k; st.pz = st.az + ez * k;
      var gx = ex / d, gy = ey / d, gz = ez / d;
      var vr = st.vx * gx + st.vy * gy + st.vz * gz;
      if (vr > 0) { st.vx -= gx * vr; st.vy -= gy * vr; st.vz -= gz * vr; }
    }
  }
}

/* ================= pure anchor search (headless-tested) =================
   solids: [{x, z, hw, hd, h}] axis-aligned buildings. (px, py, pz) is the
   hand position; (fx, fz) the horizontal facing. Returns the anchor point
   on the winning building's top rim {x, y, z, dist} or null. Generous by
   design: anything tall enough above you inside range can win, facing
   just scores it higher — a wild shot still sticks to something. */
export function findAnchorIn(solids, px, py, pz, fx, fz) {
  var best = null, bestScore = -Infinity;
  for (var i = 0; i < solids.length; i++) {
    var s = solids[i];
    if (!s || s.h == null || s.h < py + WEB_ABOVE) continue;
    var ax = clamp(px, s.x - s.hw, s.x + s.hw);
    var az = clamp(pz, s.z - s.hd, s.z + s.hd);
    var dx = ax - px, dz = az - pz;
    var dh = Math.sqrt(dx * dx + dz * dz);
    if (dh > WEB_RANGE) continue;
    var ay = s.h + 0.25;
    var dy = ay - py;
    var dist = Math.sqrt(dh * dh + dy * dy);
    if (dist > WEB_MAX_DIST || dist < WEB_MIN_DIST) continue;
    var dot = dh > 0.01 ? (dx * fx + dz * fz) / dh : 1;
    if (dot < -0.25 && dist > 12) continue;             // not way behind you, unless it is close
    var score = dot * 22 - dist * 0.55 + Math.min(10, dy) * 0.35;
    if (score > bestScore) { bestScore = score; best = { x: ax, y: ay, z: az, dist: dist }; }
  }
  return best;
}

/* ================= the module ================= */
export function createTraversal(ctx, hooks) {
  hooks = hooks || {};
  var T = ctx.THREE || THREE;
  var scene = ctx.scene, audio = ctx.audio || null, hud = ctx.hud || {};
  var player = ctx.player;
  var solids = ctx.solids || [];
  var low = ctx.quality === 'low';

  function now() { return ctx.time ? ctx.time() : 0; }
  function inp() { return hooks.input ? hooks.input() : null; }
  function camYaw() { return hooks.camYaw ? hooks.camYaw() : player.heading; }
  function uiBlocked() { return hooks.uiBlocked ? !!hooks.uiBlocked() : false; }
  function matchActive() { return hooks.matchActive ? !!hooks.matchActive() : false; }
  function toast(t, ms) { if (hud.toast) hud.toast(t, ms); }
  function floatText(pos, t, c) { if (hud.floatText) hud.floatText(pos, t, c); }
  function sfx(n, o) { if (audio && audio.sfx) audio.sfx(n, o); }
  function saveDirty() { if (hooks.saveDirty) hooks.saveDirty(); }

  /* roof-aware ground from the solids list (same rule as the city's groundAt) */
  function groundAt(x, z, y) {
    var g = ctx.groundY ? ctx.groundY(x, z) : 0;
    for (var k = 0; k < solids.length; k++) {
      var s = solids[k];
      if (Math.abs(x - s.x) < s.hw && Math.abs(z - s.z) < s.hd && y >= s.h - 0.45 && s.h > g) g = s.h;
    }
    return g;
  }
  /* the city's pushOut, with the above-the-roof guard the swing needs */
  function pushOutLocal(o, r) {
    for (var k = 0; k < solids.length; k++) {
      var s = solids[k];
      if (o.y >= s.h - 0.4) continue;
      var dx = o.x - s.x, dz = o.z - s.z;
      var ox = s.hw + r - Math.abs(dx), oz = s.hd + r - Math.abs(dz);
      if (ox > 0 && oz > 0) { if (ox < oz) o.x += ox * (dx < 0 ? -1 : 1); else o.z += oz * (dz < 0 ? -1 : 1); }
    }
  }

  function std(c, o) { return new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.55, metalness: 0.05 }, o || {})); }

  /* ---------- shared temps (zero per-frame allocation) ---------- */
  var tmpA = new T.Vector3(), tmpB = new T.Vector3(), tmpC = new T.Vector3();
  var UP = new T.Vector3(0, 1, 0);
  var swing = { px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0, L: 10, pumpX: 0, pumpZ: 0, pump: 0 };
  var anchorHit = null;   // reused {x, y, z, dist}

  /* ================= WEBS ================= */
  var webState = 0;               // 0 idle, 1 strand flying, 2 swinging
  var strandT = 0, swingT = 0, swingAcc = 0, zipCd = 0, noAnchorAt = -9;

  var strand = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1, 5, 1, true),
    new T.MeshBasicMaterial({ color: 0xffffff }));
  strand.visible = false; strand.frustumCulled = false; scene.add(strand);
  var blob = new T.Mesh(new T.SphereGeometry(0.16, 10, 8),
    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: 0x555555 }));
  blob.visible = false; scene.add(blob);

  function handPos(out) { out.set(player.pos.x, player.pos.y + HAND_H, player.pos.z); return out; }

  function findAnchor() {
    var yaw = camYaw();
    handPos(tmpC);
    anchorHit = findAnchorIn(solids, tmpC.x, tmpC.y, tmpC.z, Math.sin(yaw), Math.cos(yaw));
    return anchorHit;
  }

  function tryFireWeb() {
    if (!player.hasWebs || webState !== 0) return false;
    if (player.mode !== 'walk' || player.ko > 0 || uiBlocked() || matchActive()) return false;
    var hit = findAnchor();
    if (!hit) {
      if (now() - noAnchorAt > 1.2) { noAnchorAt = now(); floatText(player.pos, 'No building to stick to!', '#FFE9A8'); sfx('pop', { pitch: 1.6, vol: 0.35 }); }
      return false;
    }
    swing.ax = hit.x; swing.ay = hit.y; swing.az = hit.z;
    swing.L = clamp(hit.dist * 0.97, ROPE_MIN, ROPE_MAX);
    webState = 1; strandT = 0;
    strand.visible = true; blob.visible = true;
    blob.position.set(hit.x, hit.y, hit.z);
    sfx('whoosh', { pitch: 1.5, vol: 0.5 });
    return true;
  }

  function attachWeb() {
    webState = 2; swingT = 0; swingAcc = 0;
    swing.px = player.pos.x; swing.py = player.pos.y + HAND_H; swing.pz = player.pos.z;
    swing.vx = player.vel.x; swing.vy = player.vel.y; swing.vz = player.vel.z;
    if (player.onGround) { swing.vy = Math.max(swing.vy, 5); swing.py += 0.15; }   // hop into the swing
    player.travT = 1; player.onGround = false;
    sfx('pop', { pitch: 0.55, vol: 0.7 });                                        // the thunk
    floatText(player.pos, 'THWIP!', '#FFFFFF');
  }

  function detachWeb(boost) {
    webState = 0; strand.visible = false; blob.visible = false;
    if (player.travT > 0 && jetState === 0) player.travT = 0;
    if (boost) {
      player.vel.x = swing.vx * RELEASE_BOOST; player.vel.z = swing.vz * RELEASE_BOOST;
      player.vel.y = swing.vy * RELEASE_BOOST + RELEASE_UP;
      player.jumps = 1;                       // one air-jump left after a release
      sfx('whoosh', { pitch: 1.1, vol: 0.45 });
    }
  }

  function updateStrandVisual(tipX, tipY, tipZ) {
    handPos(tmpA); tmpB.set(tipX, tipY, tipZ);
    tmpC.subVectors(tmpB, tmpA);
    var len = tmpC.length();
    if (len < 0.01) { strand.visible = false; return; }
    strand.visible = true;
    strand.position.copy(tmpA).addScaledVector(tmpC, 0.5);
    strand.scale.set(1, len, 1);
    strand.quaternion.setFromUnitVectors(UP, tmpC.normalize());
  }

  function stepSwing(dt, s) {
    swingAcc += dt;
    var steps = 0;
    while (swingAcc >= SWING_STEP && steps < 12) {
      // pump: push the stick toward where the camera faces to gain speed
      swing.pumpX = Math.sin(camYaw()); swing.pumpZ = Math.cos(camYaw());
      swing.pump = s && s.moveY > 0.3 ? s.moveY : 0;
      swingSubstep(swing, SWING_STEP);
      swingAcc -= SWING_STEP; steps++;
    }
    if (steps === 12) swingAcc = 0;
    player.pos.set(swing.px, swing.py - HAND_H, swing.pz);
    player.vel.set(swing.vx, swing.vy, swing.vz);
    pushOutLocal(player.pos, 0.33);
    swing.px = player.pos.x; swing.py = player.pos.y + HAND_H; swing.pz = player.pos.z;
    var hs = Math.hypot(swing.vx, swing.vz);
    if (hs > 1) player.heading = Math.atan2(swing.vx, swing.vz);
    player.moving = true; player.onGround = false;
  }

  /* ================= JETPACK ================= */
  var jetState = 0;               // 0 off, 1 thrusting, 2 feather / reserve glide
  var fuel = FUEL_MAX, reserveT = 0, lowFuelAt = -9, gasCheerAt = -9;

  var pack = new T.Group();
  var tankM = std(0xd8dee6, { metalness: 0.65, roughness: 0.3 });
  var packBody = new T.Mesh(new T.BoxGeometry(0.44, 0.56, 0.2), std(0xff4757, { roughness: 0.4 }));
  packBody.position.y = 0; pack.add(packBody);
  var tankL = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 0.5, 10), tankM); tankL.position.set(-0.15, 0.02, 0); pack.add(tankL);
  var tankR = tankL.clone(); tankR.position.x = 0.15; pack.add(tankR);
  var flameM = new T.MeshBasicMaterial({ color: 0xffa502, transparent: true, opacity: 0.9 });
  var flameL = new T.Mesh(new T.ConeGeometry(0.07, 0.42, 8), flameM); flameL.rotation.x = Math.PI; flameL.position.set(-0.15, -0.48, 0); pack.add(flameL);
  var flameR = flameL.clone(); flameR.position.x = 0.15; pack.add(flameR);
  pack.visible = false; scene.add(pack);

  var fuelEl = null, fuelFillEl = null, fuelShown = -1;
  function fuelBar() {
    if (typeof document === 'undefined') return;
    if (!fuelEl) { fuelEl = document.getElementById('jetFuel'); fuelFillEl = document.getElementById('jetFuelFill'); }
    if (!fuelEl || !fuelFillEl) return;
    var show = player.hasJetpack && (jetState > 0 || fuel < FUEL_MAX - 0.5) ? 1 : 0;
    var pct = Math.round(fuel);
    if (show !== fuelShown) { fuelShown = show; fuelEl.hidden = !show; }
    if (show && pct !== fuelBar._p) { fuelBar._p = pct; fuelFillEl.style.width = pct + '%'; fuelFillEl.style.background = pct < 25 ? '#ff4757' : pct < 55 ? '#ffa502' : '#2ed573'; }
  }

  function landJet() {
    var g = groundAt(player.pos.x, player.pos.z, player.pos.y);
    player.pos.y = g; player.vel.y = 0; player.onGround = true; player.jumps = 0; player.airTime = 0;
    jetState = 0; if (webState !== 2) player.travT = 0;
    sfx('land', { vol: 0.7 });
  }

  function stepJet(dt, s) {
    // horizontal steering, camera-relative (same basis as walkStep)
    var fx = Math.sin(camYaw()), fz = Math.cos(camYaw()), rx = -Math.cos(camYaw()), rz = Math.sin(camYaw());
    var f = s ? s.moveY : 0, r = s ? s.moveX : 0;
    var wx = fx * f + rx * r, wz = fz * f + rz * r;
    var wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
    if (jetState === 1) {
      player.vel.y = Math.min(CLIMB_MAX, player.vel.y + THRUST_ACCEL * dt);
      var k = Math.min(1, dt * 5);
      player.vel.x = lerp(player.vel.x, wx * JET_SPEED, k);
      player.vel.z = lerp(player.vel.z, wz * JET_SPEED, k);
      fuel -= FUEL_DRAIN * dt;
      if (fuel <= 0) { fuel = 0; jetState = 2; reserveT = RESERVE_S; floatText(player.pos, 'Out of juice — emergency puff!', '#FFA502'); }
    } else {   // feather-fall / reserve glide: gentle hands, capped descent
      player.vel.y = Math.max(FEATHER_FALL, player.vel.y - GRAV * 0.35 * dt);
      var k2 = Math.min(1, dt * 3.5);
      player.vel.x = lerp(player.vel.x, wx * JET_SPEED * 0.55, k2);
      player.vel.z = lerp(player.vel.z, wz * JET_SPEED * 0.55, k2);
      if (reserveT > 0) reserveT -= dt; else fuel -= FEATHER_DRAIN * dt;
      if (fuel <= 0 && reserveT <= 0) { fuel = 0; jetState = 0; player.travT = 0; return; }
    }
    player.pos.x += player.vel.x * dt; player.pos.z += player.vel.z * dt; player.pos.y += player.vel.y * dt;
    pushOutLocal(player.pos, 0.33);
    var hs = Math.hypot(player.vel.x, player.vel.z);
    if (hs > 1.2) player.heading = Math.atan2(player.vel.x, player.vel.z);
    player.moving = hs > 0.5; player.onGround = false;
    if (player.pos.y <= groundAt(player.pos.x, player.pos.z, player.pos.y)) landJet();
  }

  function updateJet(dt, s) {
    if (!player.hasJetpack) { pack.visible = false; return; }
    pack.visible = true;
    // ride on the player's back
    var bx = -Math.sin(player.heading), bz = -Math.cos(player.heading);
    pack.position.set(player.pos.x + bx * 0.3, player.pos.y + 1.02, player.pos.z + bz * 0.3);
    pack.rotation.y = player.heading;
    var thrusting = jetState === 1;
    flameL.visible = flameR.visible = thrusting;
    if (thrusting) { var fl = 0.8 + Math.sin(now() * 41) * 0.25 + Math.sin(now() * 67) * 0.12; flameL.scale.set(1, fl, 1); flameR.scale.set(1, 1.15 - fl * 0.3, 1); }

    var airborne = !player.onGround && player.mode === 'walk' && player.ko <= 0;
    if (jetState === 0 && webState !== 2 && airborne && s && s.jumpHeld && fuel > 0 &&
        (player.jumps >= 2 || player.airTime > 0.25)) {
      jetState = 1; player.travT = 1; sfx('whoosh', { pitch: 0.8, vol: 0.6 }); floatText(player.pos, 'JETPACK!', '#7CF7FF');
    }
    if (jetState === 1 && !(s && s.jumpHeld)) { jetState = 2; reserveT = 0; }        // let go: feather down on what's left
    if (jetState === 0 && webState !== 2 && airborne && fuel > 0 && player.vel.y < -4.5 &&
        player.pos.y - groundAt(player.pos.x, player.pos.z, player.pos.y) < 7) {
      jetState = 2; player.travT = 1;                                                // safe auto-land glide
    }
    if (jetState > 0) stepJet(dt, s);
    // refills
    if (jetState === 0) {
      if (player.onGround) fuel = Math.min(FUEL_MAX, fuel + FUEL_REGEN_GROUND * dt);
      else fuel = Math.min(FUEL_MAX, fuel + FUEL_REGEN_AIR * dt);
    }
    if (hooks.gasNear && hooks.gasNear() && fuel < FUEL_MAX) {
      fuel = Math.min(FUEL_MAX, fuel + FUEL_GAS * dt);
      if (fuel >= FUEL_MAX && now() - gasCheerAt > 30) { gasCheerAt = now(); floatText(player.pos, 'Gulp gulp… FULL!', '#2ED573'); sfx('drink', { vol: 0.6 }); }
    }
    if (fuel < 25 && jetState === 1 && now() - lowFuelAt > 4) { lowFuelAt = now(); floatText(player.pos, 'Jetpack is thirsty!', '#FFA502'); }
    fuelBar();
  }

  /* ================= PICKUPS ================= */
  function ringBase(color) {
    var g = new T.Group();
    var ring = new T.Mesh(new T.TorusGeometry(0.85, 0.07, 8, 24).rotateX(Math.PI / 2),
      new T.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.7, roughness: 0.4 }));
    ring.position.y = 0.12; g.add(ring);
    return g;
  }

  // --- web shooter pickup(s): little red gadget on a ring by the shop doors ---
  var webPicks = [];
  function buildWebPick(x, z) {
    var g = new T.Group();
    var body = new T.Mesh(new T.BoxGeometry(0.34, 0.22, 0.5), std(0xe84118, { roughness: 0.35 }));
    body.position.y = 0.62; g.add(body);
    var nozzle = new T.Mesh(new T.CylinderGeometry(0.07, 0.1, 0.24, 10).rotateX(Math.PI / 2), std(0x3742fa, { roughness: 0.35 }));
    nozzle.position.set(0, 0.66, 0.34); g.add(nozzle);
    var blobM = new T.Mesh(new T.SphereGeometry(0.13, 10, 8), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0x888888 }));
    blobM.position.set(0, 0.86, 0.1); g.add(blobM);
    g.add(ringBase(0x70a1ff));
    g.position.set(x, ctx.groundY ? ctx.groundY(x, z) : 0, z);
    scene.add(g);
    webPicks.push({ g: g, x: x, z: z, y: g.position.y });
  }

  // --- jetpack pickup: pack on a ring + a light beam you can see across town ---
  var jetPick = null, jetSpotIdx = 0, jetSpotAt = 0, jetSpotsCache = null;
  function buildJetPick(x, y, z) {
    if (jetPick) { scene.remove(jetPick.g); }
    var g = new T.Group();
    var p2 = pack.clone(); p2.visible = true;
    p2.children.forEach(function (c) { if (c.geometry && c.geometry.type === 'ConeGeometry') c.visible = false; });
    p2.position.y = 0.75; g.add(p2);
    g.add(ringBase(0xffa502));
    var beam = new T.Mesh(new T.CylinderGeometry(0.55, 0.9, 30, 12, 1, true),
      new T.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: low ? 0.1 : 0.16, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    beam.position.y = 15; g.add(beam);
    g.position.set(x, y, z);
    scene.add(g);
    jetPick = { g: g, x: x, y: y, z: z };
  }
  function jetSpots() {
    if (!jetSpotsCache) jetSpotsCache = hooks.roofSpots ? (hooks.roofSpots() || []) : [];
    return jetSpotsCache;
  }
  function placeJetPick() {
    var spots = jetSpots();
    if (!spots.length) return;
    var sp = spots[jetSpotIdx % spots.length];
    buildJetPick(sp.x, sp.y, sp.z);
    jetSpotAt = now();
  }

  var spotsBuilt = false;
  function buildPickups() {
    spotsBuilt = true;
    if (!player.hasWebs) {
      var gs = hooks.groundSpots ? (hooks.groundSpots() || []) : [];
      for (var i = 0; i < gs.length; i++) buildWebPick(gs[i].x, gs[i].z);
    }
    if (!player.hasJetpack) placeJetPick();
  }

  function updatePickups(dt) {
    var t = now();
    var i, k;
    if (!player.hasWebs) {
      for (i = 0; i < webPicks.length; i++) {
        k = webPicks[i];
        k.g.rotation.y += dt * 1.6;
        k.g.position.y = k.y + Math.sin(t * 2.2 + i) * 0.1;
        if (player.mode === 'walk' && Math.abs(player.pos.x - k.x) < 1.5 && Math.abs(player.pos.z - k.z) < 1.5 && Math.abs(player.pos.y - k.y) < 2.2) {
          player.hasWebs = true; saveDirty();
          for (var j = 0; j < webPicks.length; j++) webPicks[j].g.visible = false;
          sfx('win', { vol: 0.6 });
          toast('SILLY-STRING WEB SHOOTER! Jump, then tap Y / X / ZIP! in the air to swing. Hold Fire to reel in, tap it again to ZIP!', 5200);
          floatText(player.pos, 'WEB SHOOTER!', '#70A1FF');
        }
      }
    }
    if (!player.hasJetpack && jetPick) {
      jetPick.g.rotation.y += dt * 1.2;
      if (player.mode === 'walk' && Math.abs(player.pos.x - jetPick.x) < 1.8 && Math.abs(player.pos.z - jetPick.z) < 1.8 && Math.abs(player.pos.y - jetPick.y) < 2.6) {
        player.hasJetpack = true; fuel = FUEL_MAX; saveDirty();
        scene.remove(jetPick.g); jetPick = null;
        sfx('win', { vol: 0.7 });
        toast('JETPACK! Double-jump, then HOLD Jump in the air to fly. It sips fuel — gas stations refill it fast!', 5200);
        floatText(player.pos, 'JETPACK!', '#FFA502');
      } else if (t - jetSpotAt > JET_SPOT_ROTATE_S) {
        jetSpotIdx++; placeJetPick();          // still unclaimed: the beam moves to another roof
      }
    }
  }

  /* ================= per-frame ================= */
  function update(dt) {
    if (!spotsBuilt) buildPickups();
    var s = inp();
    // safety: if anything else took the player over (car, Rocket, KO), let go cleanly
    if (webState === 2 && (player.mode !== 'walk' || player.ko > 0)) detachWeb(false);
    if (jetState > 0 && (player.mode !== 'walk' || player.ko > 0)) { jetState = 0; if (webState !== 2) player.travT = 0; }
    updatePickups(dt);

    /* --- web input: gadget button fires (and zips); fire-in-air fires too --- */
    if (webState === 0 && s && s.gadget) tryFireWeb();
    else if (webState === 0 && s && s.fire && player.hasWebs && !player.onGround && player.mode === 'walk') tryFireWeb();

    if (webState === 1) {
      strandT += dt;
      var k = Math.min(1, strandT / STRAND_TIME);
      handPos(tmpA);
      updateStrandVisual(lerp(tmpA.x, swing.ax, k), lerp(tmpA.y, swing.ay, k), lerp(tmpA.z, swing.az, k));
      if (strandT >= STRAND_TIME) attachWeb();
    } else if (webState === 2) {
      swingT += dt;
      if (zipCd > 0) zipCd -= dt;
      if (s && s.gadget && zipCd <= 0) {                       // WEB-ZIP toward the anchor
        zipCd = 0.35;
        tmpA.set(swing.ax - swing.px, swing.ay - swing.py, swing.az - swing.pz).normalize();
        swing.vx += tmpA.x * ZIP_IMPULSE; swing.vy += tmpA.y * ZIP_IMPULSE; swing.vz += tmpA.z * ZIP_IMPULSE;
        swing.L = Math.max(ROPE_MIN, swing.L * ZIP_ROPE_KEEP);
        sfx('bounce', { pitch: 1.25, vol: 0.55 }); floatText(player.pos, 'ZIP!', '#7CF7FF');
      }
      if (s && s.fireHeld) swing.L = Math.max(ROPE_MIN, swing.L - REEL_RATE * dt);   // reel in
      if (s && s.jump) { detachWeb(true); }                                          // let go, keep the speed
      else {
        stepSwing(dt, s);
        updateStrandVisual(swing.ax, swing.ay, swing.az);
        // ground contact ends the swing (after a grace beat so ground launches can start)
        var g = groundAt(player.pos.x, player.pos.z, player.pos.y);
        if (swingT > 0.3 && player.pos.y <= g + 0.02 && swing.vy <= 0.5) {
          player.pos.y = g; player.vel.y = 0; player.onGround = true; player.jumps = 0;
          detachWeb(false); if (jetState === 0) player.travT = 0;
          sfx('land', { vol: 0.5 });
        }
      }
    }

    updateJet(dt, s);
  }

  return {
    update: update,
    tryFireWeb: tryFireWeb,
    anchorAvailable: function () { return !!findAnchor(); },
    swinging: function () { return webState === 2; },
    flying: function () { return jetState > 0; },
    fuel: function () { return fuel; }
  };
}
