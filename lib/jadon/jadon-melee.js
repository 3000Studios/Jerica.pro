/* Jadon's City — MELEE COMBAT (Piece: melee2)
   Punch/kick combo chains with cartoon finishers, grab-carry BODY SLAMS,
   car crushes with wailing alarms, and throw-people-through-the-window
   slapstick. Built on the peds module's existing grab/launch/shockwave
   physics and the base game's slap — this module is the system layer.

   Slapstick rules (hard): nobody is ever hurt. People get dizzy stars,
   bounce, and get back up grumpy. Dad is never a ped, and if the dad piece
   is wired through hooks.dad, every melee path checks him FIRST and routes
   to his noSell() — slams, strikes and shockwaves cannot touch him.

   Performance: one pooled particle system (fixed buffers, ring cursor),
   pooled window overlays, spatial hash for window zones, zero allocations
   in the per-frame update paths (all scratch objects are module-level). */
import * as THREE from 'three';
import { GEAR_STATS } from './jadon-gear.js';   /* GEAR PIECE (train #3) */
var T = THREE;

var CHAIN_WINDOW = 1.1;              // seconds to keep a combo chain alive
var POPS = ['POW!', 'WHAP!', 'BONK!', 'BOP!', 'ZONK!', 'BAM!'];
/* The chain: punch, punch, KICK, punch, SPIN-KICK finisher. A standalone
   kick input performs the KICK move directly and feeds the same chain. */
/* Gear piece: with the Foam Bat in hand (hooks.batEquipped) the same chain
   runs off the bat's move table — bigger launches, HOME RUN! finisher.
   The table itself lives in jadon-gear.js (GEAR_STATS) so the gear
   module's fallback swing and this module can never drift apart. */
var BAT_MOVES = GEAR_STATS.bat.moves;
var MOVES = [
  { kind: 'punch', range: 1.9, dur: 0.30, dmg: 8,  whoosh: 0.5, score: 1 },
  { kind: 'punch', range: 1.9, dur: 0.30, dmg: 8,  whoosh: 0.55, score: 1 },
  { kind: 'kick',  range: 2.15, dur: 0.34, dmg: 10, whoosh: 0.7, score: 1 },
  { kind: 'punch', range: 2.0, dur: 0.30, dmg: 8,  whoosh: 0.6, score: 1 },
  { kind: 'finisher', range: 2.4, dur: 0.46, dmg: 15, whoosh: 0.9, score: 2 }
];
var POOL = 260;                      // particle pool size (fixed)
var MAX_PINS = 6;                    // simultaneous pinned peds (slams/windows)
var MAX_CRUSH = 8;                   // simultaneous crushed cars
var ALARM_SECONDS = 7;               // car alarm wail + light flashing
var REPAIR_AFTER = 40;               // crushed cars pop back out after this
var WIN_TTL = 25;                    // broken-window overlay lifetime (s)

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function createMelee(ctx, hooks) {
  hooks = hooks || {};
  var scene = ctx.scene, P = ctx.player, audio = ctx.audio;
  var now = 0;

  function sfx(name, o) { if (audio && audio.sfx) audio.sfx(name, o || {}); }
  function distToPlayer(x, z) { return Math.hypot(x - P.pos.x, z - P.pos.z); }
  function floatText(pos, text, color) { if (ctx.hud && ctx.hud.floatText) ctx.hud.floatText(pos, text, color); }
  function dadApi() { try { return hooks.dad ? hooks.dad() : null; } catch (e) { return null; } }

  /* ================= particle pool (glass, stars, dust) ================= */
  var pGeo = new T.BufferGeometry();
  var pPos = new Float32Array(POOL * 3), pCol = new Float32Array(POOL * 3);
  var pVel = new Float32Array(POOL * 3), pLife = new Float32Array(POOL), pMax = new Float32Array(POOL), pGrav = new Float32Array(POOL);
  for (var i = 0; i < POOL; i++) { pPos[i * 3 + 1] = -999; }
  pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new T.BufferAttribute(pCol, 3));
  var pMat = new T.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, sizeAttenuation: true });
  var points = new T.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  var pCursor = 0;
  var _c = new T.Color();
  function burst(x, y, z, count, hex, speed, up, life, grav) {
    _c.set(hex);
    for (var n = 0; n < count; n++) {
      var k = pCursor; pCursor = (pCursor + 1) % POOL;
      var i3 = k * 3, a = Math.random() * Math.PI * 2, r = (0.3 + Math.random() * 0.7) * speed;
      pPos[i3] = x; pPos[i3 + 1] = y; pPos[i3 + 2] = z;
      pVel[i3] = Math.cos(a) * r; pVel[i3 + 1] = up * (0.4 + Math.random() * 0.8); pVel[i3 + 2] = Math.sin(a) * r;
      var shade = 0.75 + Math.random() * 0.35;
      pCol[i3] = _c.r * shade; pCol[i3 + 1] = _c.g * shade; pCol[i3 + 2] = _c.b * shade;
      pLife[k] = pMax[k] = life * (0.6 + Math.random() * 0.7); pGrav[k] = grav;
    }
  }
  function stepParticles(dt) {
    var any = false;
    for (var k = 0; k < POOL; k++) {
      if (pLife[k] <= 0) continue;
      any = true; pLife[k] -= dt;
      var i3 = k * 3;
      if (pLife[k] <= 0) { pPos[i3 + 1] = -999; continue; }
      pVel[i3 + 1] -= pGrav[k] * dt;
      pPos[i3] += pVel[i3] * dt; pPos[i3 + 1] += pVel[i3 + 1] * dt; pPos[i3 + 2] += pVel[i3 + 2] * dt;
      if (pPos[i3 + 1] < 0.05 && pVel[i3 + 1] < 0) { pPos[i3 + 1] = 0.05; pVel[i3 + 1] *= -0.4; pVel[i3] *= 0.7; pVel[i3 + 2] *= 0.7; }
    }
    if (any) { pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true; }
  }

  /* ================= window zones (storefront glass) =================
     Derived from the building solids: ground-floor facade segments.
     A flying ped crossing one at speed smashes through: burst + the SFX
     pack's real glass recording + a pooled broken-window overlay, then he
     pops back out a beat later, dizzy and unharmed. */
  var zones = [], zoneHash = new Map();
  function zoneKey(x, z) { return ((x / 8) | 0) + ':' + ((z / 8) | 0); }
  (function buildZones() {
    var solids = ctx.solids || [];
    for (var s = 0; s < solids.length; s++) {
      var b = solids[s];
      if (!b || b.h == null || b.h < 4.5) continue;
      for (var f = 0; f < 4; f++) {
        var alongX = f < 2;                       // facades facing ±z, then ±x
        var sign = (f % 2 === 0) ? 1 : -1;
        var faceOff = alongX ? b.hd : b.hw;
        var halfLen = alongX ? b.hw : b.hd;
        if (halfLen < 1.6) continue;
        var nSeg = Math.max(1, Math.floor((halfLen * 2) / 3.1));
        for (var q = 0; q < nSeg; q++) {
          var off = -halfLen + (q + 0.5) * (halfLen * 2 / nSeg);
          var zone = {
            x: b.x + (alongX ? off : sign * (faceOff + 0.07)),
            z: b.z + (alongX ? sign * (faceOff + 0.07) : off),
            nx: alongX ? 0 : sign, nz: alongX ? sign : 0,
            tx: alongX ? 1 : 0, tz: alongX ? 0 : 1,
            halfW: Math.min(1.15, halfLen / nSeg - 0.35),
            y0: 0.85, y1: 2.75, brokenAt: -99
          };
          if (zone.halfW < 0.4) continue;
          zones.push(zone);
          var key = zoneKey(zone.x, zone.z);
          if (!zoneHash.has(key)) zoneHash.set(key, []);
          zoneHash.get(key).push(zone);
        }
      }
    }
  })();

  /* broken-window overlays: pooled planes with a canvas crack texture */
  var crackTex = null;
  try {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var g2 = cv.getContext('2d');
    g2.fillStyle = 'rgba(10,14,20,0.88)'; g2.fillRect(0, 0, 128, 128);
    g2.strokeStyle = 'rgba(200,230,255,0.9)'; g2.lineWidth = 1.4;
    for (var r = 0; r < 9; r++) {
      var ang = r / 9 * Math.PI * 2 + 0.3;
      g2.beginPath(); g2.moveTo(64, 64);
      g2.lineTo(64 + Math.cos(ang) * (34 + (r % 3) * 12), 64 + Math.sin(ang) * (34 + (r % 3) * 12)); g2.stroke();
    }
    g2.beginPath(); g2.arc(64, 64, 20, 0, Math.PI * 2); g2.stroke();
    g2.beginPath(); g2.arc(64, 64, 38, 0, Math.PI * 2); g2.stroke();
    crackTex = new T.CanvasTexture(cv);
  } catch (e) { crackTex = null; }
  var overlayMat = new T.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0.95, depthWrite: false, side: T.DoubleSide, color: crackTex ? 0xffffff : 0x18222e });
  var overlayGeo = new T.PlaneGeometry(2.3, 1.9);
  var overlays = [];
  for (var oi = 0; oi < 10; oi++) {
    var om = new T.Mesh(overlayGeo, overlayMat);
    om.visible = false; om.renderOrder = 3;
    scene.add(om);
    overlays.push({ mesh: om, t: 0 });
  }
  var overlayCursor = 0;
  function showOverlay(zone) {
    var o = overlays[overlayCursor]; overlayCursor = (overlayCursor + 1) % overlays.length;
    o.t = WIN_TTL;
    o.mesh.visible = true;
    o.mesh.position.set(zone.x + zone.nx * 0.03, (zone.y0 + zone.y1) / 2, zone.z + zone.nz * 0.03);
    o.mesh.rotation.set(0, Math.atan2(zone.nx, zone.nz), 0);
  }

  /* ================= pins (ped held in place for a beat) =================
     Melee update runs AFTER peds update in the frame loop, so pinning a
     ped's position + zeroing velocity here wins the frame, every frame,
     without fighting the peds module's own physics. */
  var pins = [];
  function pin(p, x, y, z, dur, onDone) {
    for (var i = 0; i < pins.length; i++) if (pins[i].p === p) { pins[i].t = dur; pins[i].onDone = onDone; return; }
    if (pins.length >= MAX_PINS) pins.shift();
    pins.push({ p: p, x: x, y: y, z: z, t: dur, onDone: onDone });
  }

  /* ================= car crush + alarm ================= */
  var crushes = [];   // {g, body, mats, t (alarm), age, squash, headI, tailI, alarmHandle}
  function findCrush(g) { for (var i = 0; i < crushes.length; i++) if (crushes[i].g === g) return crushes[i]; return null; }
  function startAlarm(c) {
    var pack = audio && audio.sfxpack;
    if (pack && pack.play) { try { c.alarmHandle = pack.play('alarm', { loop: true, dist: distToPlayer(c.g.position.x, c.g.position.z) }); } catch (e) { c.alarmHandle = null; } }
    if (!c.alarmHandle) sfx('alarm', { dist: distToPlayer(c.g.position.x, c.g.position.z) });
  }
  function stopAlarm(c) {
    if (c.alarmHandle && c.alarmHandle.stop) { try { c.alarmHandle.stop(); } catch (e) {} }
    c.alarmHandle = null;
    if (c.mats) {
      if (c.mats.tail) c.mats.tail.emissiveIntensity = c.tailI;
      if (c.mats.head) c.mats.head.emissiveIntensity = c.headI;
    }
  }
  function crushCar(g) {
    if (!g || !g.userData || !g.userData.body) return null;
    var c = findCrush(g);
    if (c) { c.t = ALARM_SECONDS; return c; }        // re-slam: restart the wail
    if (crushes.length >= MAX_CRUSH) { var old = crushes.shift(); stopAlarm(old); if (old.body) old.body.scale.y = 1; }
    c = {
      g: g, body: g.userData.body, mats: g.userData.mats || null, t: ALARM_SECONDS, age: 0, squash: 0,
      headI: g.userData.mats && g.userData.mats.head ? g.userData.mats.head.emissiveIntensity : 0.6,
      tailI: g.userData.mats && g.userData.mats.tail ? g.userData.mats.tail.emissiveIntensity : 1.1,
      alarmHandle: null, flash: 0, sfxT: 0
    };
    crushes.push(c);
    startAlarm(c);
    return c;
  }
  function repairCar(c) {
    stopAlarm(c);
    if (c.body) c.body.scale.y = 1;
    crushes.splice(crushes.indexOf(c), 1);
  }
  function stepCrushes(dt) {
    for (var i = crushes.length - 1; i >= 0; i--) {
      var c = crushes[i];
      if (hooks.isDriven && hooks.isDriven(c.g)) { repairCar(c); continue; }
      c.age += dt;
      if (c.squash < 1) {                            // squash-in with a bounce
        c.squash = Math.min(1, c.squash + dt / 0.22);
        var k = c.squash, over = Math.sin(k * Math.PI) * 0.06;
        if (c.body) c.body.scale.y = 1 - 0.45 * k + over * (1 - k);
      } else if (c.age > REPAIR_AFTER) {               // slow pop-back repair
        if (c.body) { c.body.scale.y = Math.min(1, c.body.scale.y + dt * 0.25); if (c.body.scale.y >= 1) { repairCar(c); continue; } }
      }
      if (c.t > 0) {                                   // alarm: flash the lights
        c.t -= dt; c.flash += dt;
        var on = (c.flash % 0.56) < 0.28;
        if (c.mats) {
          if (c.mats.tail) c.mats.tail.emissiveIntensity = on ? 2.6 : 0.15;
          if (c.mats.head) c.mats.head.emissiveIntensity = on ? 1.8 : 0.1;
        }
        if (!c.alarmHandle && audio && !audio.sfxpack) { c.sfxT -= dt; if (c.sfxT <= 0) { c.sfxT = 1.4; sfx('alarm', { dist: distToPlayer(c.g.position.x, c.g.position.z) }); } }
        if (c.t <= 0) stopAlarm(c);
      }
    }
  }

  /* ================= combo chain ================= */
  var chain = { n: 0, t: -9 };
  var comboShown = false;
  function setCombo(n) { comboShown = n > 0; if (hooks.setCombo) hooks.setCombo(n); }
  function strike(isKick) {
    if (P.mode !== 'walk' || P.ko > 0 || P.attack > 0) return false;
    var dad = dadApi();
    if (dad && dad.meleeCheck && dad.meleeCheck()) return true;   // Dad catches it — bat included, cool as ever
    if (now - chain.t > CHAIN_WINDOW) chain.n = 0;
    var idx = isKick ? 2 : chain.n;
    var bat = false;
    try { bat = !!(hooks.batEquipped && hooks.batEquipped()); } catch (e) { bat = false; }
    var table = bat ? BAT_MOVES : MOVES;
    var move = table[idx];
    P.attack = move.dur;
    P.attackArm = -P.attackArm;
    if (move.kind === 'kick' || move.kind === 'finisher') P.kick = 0.3;
    sfx('whoosh', { vol: move.whoosh });
    var PEDS = hooks.peds();
    var p = hooks.pedInFront ? hooks.pedInFront(move.range) : null;
    var hit = false;
    if (p && PEDS) {
      hit = true;
      PEDS.slap(p, P.pos);
      var fx = Math.sin(P.heading), fz = Math.cos(P.heading);
      if (move.kind === 'bat' || move.kind === 'batbig') {
        PEDS.launch(p, fx * move.lx, move.ly, fz * move.lx, move.dmg, false);
        sfx('punch', { vol: 0.85 });
        burst(p.pos.x, p.pos.y + 1.3, p.pos.z, 8, 0xFFE14D, 2.0, 2.0, 0.5, 5);
        floatText(p.pos, move.kind === 'batbig' ? 'WHACK!!' : 'WHACK!', '#FFE14D');
        if (hooks.rumble) hooks.rumble(0.6, 0.8, 120);
      } else if (move.kind === 'homerun') {
        var hdir = { x: fx, y: 0.55, z: fz };
        PEDS.throwPed(p, hdir, move.power);
        sfx('ooh', { vol: 0.9 }); sfx('pop', { vol: 0.9 });
        burst(p.pos.x, p.pos.y + 1.4, p.pos.z, 14, 0xFFD23F, 2.6, 2.4, 0.6, 5);
        floatText(p.pos, 'HOME RUN!', '#FFD23F');
        if (hooks.shake) hooks.shake(0.35);
        if (hooks.rumble) hooks.rumble(1, 1, 200);
      } else if (move.kind === 'kick') {
        PEDS.launch(p, fx * 6.5, 3.2, fz * 6.5, move.dmg, false);
        sfx('punch', { vol: 0.8 });
        floatText(p.pos, 'KICK!', '#7CFF8A');
      } else if (move.kind === 'finisher') {
        var dir = { x: fx, y: 0.55, z: fz };
        PEDS.throwPed(p, dir, 16);
        sfx('punch', { vol: 1 }); sfx('pop', { vol: 0.9 });
        burst(p.pos.x, p.pos.y + 1.4, p.pos.z, 12, 0xFFD23F, 2.4, 2.2, 0.55, 5);
        floatText(p.pos, 'SPIN KICK!', '#FFD23F');
        if (hooks.shake) hooks.shake(0.3);
        if (hooks.rumble) hooks.rumble(0.9, 1, 180);
      } else {
        sfx('pop', { vol: 0.6 });
        floatText(p.pos, POPS[(Math.random() * POPS.length) | 0], '#FFFFFF');
        if (hooks.rumble) hooks.rumble(0.4, 0.6, 90);
      }
      if (hooks.score) hooks.score(move.score);
    } else if (hooks.remoteBonk) hooks.remoteBonk(move);
    chain.n = (move.kind === 'finisher' || move.kind === 'homerun') ? 0 : idx + 1;
    chain.t = now;
    if (hit) setCombo(idx + 1);            // chip shows hits landed (5 on the finisher)
    return true;
  }

  /* ================= body slam ================= */
  function slam() {
    var PEDS = hooks.peds();
    var p = hooks.held ? hooks.held() : null;
    if (!p || !PEDS) return false;
    if (hooks.clearHeld) hooks.clearHeld();
    var dad = dadApi();
    if (dad && dad.shockCheck) dad.shockCheck();                  // Dad plants his feet, unmoved
    var fx = Math.sin(P.heading), fz = Math.cos(P.heading);
    var sx = P.pos.x + fx * 1.2, sz = P.pos.z + fz * 1.2;
    var cars = hooks.cars ? hooks.cars() : [];
    var best = null, bd = 2.7;
    for (var i = 0; i < cars.length; i++) {
      var c = cars[i]; if (!c || !c.g) continue;
      var d = Math.hypot(c.x - sx, c.z - sz);
      if (d < bd) { bd = d; best = c; }
    }
    P.attack = 0.34; P.kick = 0;                                   // slam pose uses the attack swing
    if (best) {
      /* --- slam onto a car: CRUNCH, shake, alarm, stars --- */
      var gy = ctx.groundY ? ctx.groundY(sx, sz) : 0;
      pin(p, best.x, gy + 1.52, best.z, 0.5, function (pp) {
        PEDS.launch(pp, (pp.pos.x - best.x) * 1.5 + fx * 3.5, 4.6, (pp.pos.z - best.z) * 1.5 + fz * 3.5, 12, false);
      });
      p.pos.set(best.x, gy + 1.52, best.z);
      crushCar(best.g);
      sfx('crash', { vol: 0.9 }); sfx('thud', { vol: 1 });
      burst(best.x, gy + 1.7, best.z, 16, 0xFFD23F, 2.8, 2.6, 0.6, 5);
      burst(best.x, gy + 1.2, best.z, 10, 0xB8BEC6, 2.0, 1.4, 0.5, 6);
      floatText(p.pos, 'CAR SLAM!', '#FF9F1C');
      if (ctx.cine) ctx.cine.moment('carSlam', { x: best.x, y: gy + 1.52, z: best.z });   /* CUTSCENES integrator edit */
      try { if (typeof window !== 'undefined' && window.JadonLog) window.JadonLog.post('car_slam', { vehicle: 'a city car', who: 'a very surprised passenger' }); } catch (e) {}   /* Adventure Log (SPEC-4) */
      if (hooks.shake) hooks.shake(0.55);
      if (hooks.rumble) hooks.rumble(1, 1, 260);
      if (hooks.score) hooks.score(2);
      return true;
    }
    /* --- ground slam --- */
    var gy2 = ctx.groundY ? ctx.groundY(sx, sz) : 0;
    p.pos.set(sx, gy2 + 0.15, sz);
    PEDS.shockwave(p.pos, 2.4, 5);                                 // held ped is skipped by shockwave
    PEDS.launch(p, fx * 1.5, 1.4, fz * 1.5, 12, false);
    sfx('thud', { vol: 1 }); sfx('punch', { vol: 0.7 });
    burst(sx, gy2 + 0.5, sz, 12, 0xFFD23F, 2.2, 2.4, 0.55, 5);
    burst(sx, gy2 + 0.2, sz, 10, 0xC9A876, 2.6, 1.0, 0.45, 3);
    floatText(p.pos, 'SLAM!', '#FF9F1C');
    if (hooks.shake) hooks.shake(0.35);
    if (hooks.rumble) hooks.rumble(0.9, 0.9, 200);
    if (hooks.score) hooks.score(2);
    return true;
  }

  /* ground-pound / shock hook: lets Dad no-sell nearby pounds */
  function shockAt() { var dad = dadApi(); if (dad && dad.shockCheck) dad.shockCheck(); }

  /* ================= window throws ================= */
  var flyPrev = new Map();   // ped -> {x,y,z} last frame while flying
  var _sv = { x: 0, y: 0, z: 0 };
  function stepWindows(dt) {
    var PEDS = hooks.peds();
    if (!PEDS || !PEDS.list) return;
    var list = PEDS.list;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p.state !== 'flying') { if (flyPrev.has(p)) flyPrev.delete(p); continue; }
      var prev = flyPrev.get(p);
      if (!prev) { flyPrev.set(p, { x: p.pos.x, y: p.pos.y, z: p.pos.z }); continue; }
      _sv.x = p.pos.x - prev.x; _sv.y = p.pos.y - prev.y; _sv.z = p.pos.z - prev.z;
      var speed = dt > 0 ? Math.hypot(_sv.x, _sv.z) / dt : 0;
      prev.x = p.pos.x; prev.y = p.pos.y; prev.z = p.pos.z;
      if (speed < 6) continue;
      var pinned = false;
      for (var pi = 0; pi < pins.length; pi++) if (pins[pi].p === p) { pinned = true; break; }
      if (pinned) continue;
      var cell = zoneHash.get(zoneKey(p.pos.x, p.pos.z));
      if (!cell) continue;
      for (var q = 0; q < cell.length; q++) {
        var zn = cell[q];
        /* signed distance along the outward normal: < 0 on the street side, > 0 inside */
        var dNow = (p.pos.x - zn.x) * zn.nx + (p.pos.z - zn.z) * zn.nz;
        var dPrev = (prev.x - _sv.x - zn.x) * zn.nx + (prev.z - _sv.z - zn.z) * zn.nz;
        if (dPrev > 0.02 || dNow < -0.35) continue;   // was not outside, or has not reached the glass yet
        var tang = (p.pos.x - zn.x) * zn.tx + (p.pos.z - zn.z) * zn.tz;
        if (Math.abs(tang) > zn.halfW) continue;
        if (p.pos.y < zn.y0 - 0.35 || p.pos.y > zn.y1 + 0.35) continue;
        /* SMASH — through the window */
        zn.brokenAt = now;
        showOverlay(zn);
        burst(zn.x, clamp(p.pos.y, zn.y0, zn.y1), zn.z, 26, 0xCDEFFF, 3.0, 1.6, 0.7, 7);
        burst(zn.x, clamp(p.pos.y, zn.y0, zn.y1), zn.z, 8, 0xFFFFFF, 1.6, 1.2, 0.5, 6);
        sfx('glass', { dist: distToPlayer(zn.x, zn.z) });
        floatText(p.pos, 'THROUGH THE WINDOW!', '#7CFF8A');
        if (hooks.score) hooks.score(2);
        var inward = { x: zn.x - zn.nx * 1.3, z: zn.z - zn.nz * 1.3 };
        var gy = ctx.groundY ? ctx.groundY(inward.x, inward.z) : 0;
        (function (pp, znn, ix, iz, igy) {
          pin(pp, ix, igy + 1.25, iz, 0.7, function (ppp) {
            PEDS.launch(ppp, znn.nx * 7, 3.6, znn.nz * 7, 8, false);
            burst(znn.x, igy + 1.6, znn.z, 7, 0xCDEFFF, 1.8, 1.4, 0.5, 6);
          });
          pp.pos.set(ix, igy + 1.25, iz);
        })(p, zn, inward.x, inward.z, gy);
        flyPrev.delete(p);
        break;
      }
    }
  }

  /* ================= per-frame update ================= */
  function update(dt) {
    now = ctx.time ? ctx.time() : now + dt;
    if (chain.n > 0 && now - chain.t > CHAIN_WINDOW) chain.n = 0;
    if (comboShown && now - chain.t > CHAIN_WINDOW) setCombo(0);
    /* pins first: they must win over the peds module's own step */
    for (var i = pins.length - 1; i >= 0; i--) {
      var pn = pins[i];
      pn.t -= dt;
      pn.p.pos.set(pn.x, pn.y, pn.z);
      if (pn.p.vel) pn.p.vel.set(0, 0, 0);
      if (pn.t <= 0) { pins.splice(i, 1); if (pn.onDone) pn.onDone(pn.p); }
    }
    stepWindows(dt);
    stepCrushes(dt);
    stepParticles(dt);
    for (var oi2 = 0; oi2 < overlays.length; oi2++) {
      var o = overlays[oi2];
      if (o.t > 0) { o.t -= dt; if (o.t <= 0) o.mesh.visible = false; }
    }
  }

  function dispose() {
    for (var i = 0; i < crushes.length; i++) stopAlarm(crushes[i]);
    crushes.length = 0;
    scene.remove(points);
    for (var j = 0; j < overlays.length; j++) scene.remove(overlays[j].mesh);
  }

  return {
    strike: strike, slam: slam, shockAt: shockAt, update: update, dispose: dispose,
    chain: function () { return chain.n; },
    zones: function () { return zones.length; },
    crushCount: function () { return crushes.length; }
  };
}
