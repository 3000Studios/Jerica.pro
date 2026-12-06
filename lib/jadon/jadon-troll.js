/* Jadon's City: Grumble the Troll (random encounter, spec: specs/TROLL-EVENT.md).
   A prankster troll who sneaks up on Jadon, bonks him with a foam squeaky mallet,
   laughs, runs off, trips on nothing, and cries big cartoon tears. Help him up and
   he pays +100 paintballs and refills grenades; splat him with paint instead and
   he inflates to 3x size, scoops Jadon up and throws him clear across the city to
   the landing trampoline, where the super fast Comet GT turbo car is parked.
   All slapstick: nobody is hurt, no health is ever lost, both endings friendly.

   State machine:
     IDLE -> SNEAK -> KNOCKDOWN -> LAUGH -> RUN_OFF -> FALL -> CRY (choice point)
     CRY --Use--> HELP_UP -> REWARD -> FAREWELL -> IDLE (cooldown)
     CRY --paint--> GROW -> PICKUP -> THROW -> FLIGHT -> LANDING -> FAREWELL -> IDLE
     early states --player drives off / rides Rocket / opens a panel--> FIZZLE

   Built as one Group from the same primitives the peds/chicken use (capsules,
   spheres, cones), procedurally animated. No per-frame allocation in update:
   temps and pools only.

   createTroll(ctx, hooks): ctx is the shared game CTX (THREE, scene, groundY,
   pushOut, audio, player, hud, layout, time). hooks are all optional:
     isHost()       multiplayer: only the host runs the event (default true)
     matchActive()  suppress while a paint match is running (default false)
     uiBlocked()    suppress / fizzle while a menu or panel is open
     questActive()  suppress while a quest/mission objective is active
     steer()        -1..1 stick input for mid-flight steering (default 0)
     isNight()      headlamp prop at night (default false)
     renderStats()  HUD refresh after the reward lands
     spawnTurboCar(x, z, heading)  place the drivable Comet GT at a landing zone
*/
import * as THREE from 'three';

var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }
function wrapAng(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function lerpAng(a, b, k) { return a + wrapAng(b - a) * k; }

/* tuning (spec values) */
var COOLDOWN_S = 600;          // 10 minutes of play between events
var FIZZLE_CD_S = 120;         // short cooldown when an early beat fizzles
var ROLL_PER_S = 1 / 90;       // 1-in-90 chance per second of free roam
var PITY_S = 360;              // 6 minutes of free roam forces the next roll
var SNEAK_GIVE_UP_S = 8;       // chasing a running Jadon: Grumble gives up
var CRY_AWAY_S = 60;           // walk away from the choice point for 60 s
var REWARD_PAINT = 100;
var GROW_SCALE = 3;

var BASE_LINES = {
  gotcha: 'GOTCHA, JADON!',
  shield: 'MY MALLET! IT BOUNCED OFF?!',
  laugh: "NYEH-heh-heh! You shoulda seen your face!",
  cry: '*sniff* …I bonked too close to the sun…',
  nudge: "Maybe try the OTHER thing this time? Just sayin'.",
  thanks: "You're alright, Jadon. Here — for your blaster. A hundred!",
  cousin: 'My cousin drives a REALLY fast car. Tell him Grumble sent ya.',
  big: 'Oh. Oh no. You have chosen… THE BIG OPTION.',
  up: 'UP WE GO, LITTLE BUDDY.',
  whee: 'WHEEEEE!',
  stick: "STIIIICK THE LANDING!",
  aww: 'Aww.',
  hmph: 'Hmph. Fine.',
  giggle: 'Hee hee!'
};
var BASE_VOICE = { kind: 'man', pitch: 0.5, rate: 0.92, char: 'grumble' };   /* VOICE PIECE char tag kept (train #4 union) */

/* WORLD3 (troll family): createTroll takes an optional third argument,
   def = { id, name, baseScale, colors:{skin, skinDark, belly, hair, tie,
   umb}, voice:{kind, pitch, rate}, lines:{...}, zoneOff:{x, z}, rollMul,
   cdPrefix }. With no def this is exactly the original Grumble, original
   storage keys included. jadon-trollfam.js builds the family from it. */
export function createTroll(ctx, hooks, def) {
  hooks = hooks || {};
  var DEF = def || {};
  var NAME = DEF.name || 'Grumble';
  var BASE_SCALE = DEF.baseScale || 1;
  var LINES = Object.assign({}, BASE_LINES, DEF.lines || {});
  var VOICE = Object.assign({}, BASE_VOICE, DEF.voice || {});
  var CDP = DEF.cdPrefix || 'jcity.troll.';
  var T = ctx.THREE || THREE;
  var scene = ctx.scene, audio = ctx.audio || null, hud = ctx.hud || {};
  var L = ctx.layout;
  var player = ctx.player;
  var low = ctx.quality === 'low';

  function groundY(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }
  function now() { return ctx.time ? ctx.time() : 0; }
  function isHost() { return hooks.isHost ? !!hooks.isHost() : true; }
  function uiBlocked() { return hooks.uiBlocked ? !!hooks.uiBlocked() : false; }
  function questActive() { return hooks.questActive ? !!hooks.questActive() : false; }
  function matchActive() { return hooks.matchActive ? !!hooks.matchActive() : false; }
  function isNight() { return hooks.isNight ? !!hooks.isNight() : false; }

  /* ---------- persistent bits: cooldown + branch nudge (guarded storage) ---------- */
  var store = {
    get: function (k) { try { var v = window.localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  var cdWallUntil = store.get(CDP + 'cdUntil') || 0;
  var nudge = store.get(CDP + 'nudge') || { b: '', n: 0 };
  function setCooldown(seconds, wallSeconds) {
    cdUntil = now() + seconds;
    cdWallUntil = Date.now() + wallSeconds * 1000;
    store.set(CDP + 'cdUntil', cdWallUntil);
  }
  function recordEnding(branch) {
    if (nudge.b === branch) nudge.n++; else { nudge.b = branch; nudge.n = 1; }
    store.set(CDP + 'nudge', nudge);
  }

  /* ---------- materials / geometry (shared, built once) ---------- */
  function std(c, o) { var m = new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.6, metalness: 0.02 }, o || {})); return m; }
  var COL = DEF.colors || {};
  var M = {
    skin: std(COL.skin != null ? COL.skin : 0x6aa84f, { roughness: 0.55 }),
    skinDark: std(COL.skinDark != null ? COL.skinDark : 0x598f42, { roughness: 0.55 }),
    belly: std(COL.belly != null ? COL.belly : 0xcfe8a8, { roughness: 0.65 }),
    hair: std(COL.hair != null ? COL.hair : 0xff8a1c, { roughness: 0.5 }),
    tie: std(COL.tie != null ? COL.tie : 0xff3b5c, { roughness: 0.45 }),
    tieDot: std(0xffffff, { roughness: 0.45 }),
    eyeW: new T.MeshBasicMaterial({ color: 0xffffff }),
    eyeB: new T.MeshBasicMaterial({ color: 0x1a1a22 }),
    mallet: std(0xffd23f, { roughness: 0.4 }),
    malletH: std(0x8a5a2b, { roughness: 0.6 }),
    umb: std(COL.umb != null ? COL.umb : 0x8338ec, { roughness: 0.5 }),
    shoe: std(0x5a3e2b, { roughness: 0.6 }),
    tear: new T.MeshBasicMaterial({ color: 0x54b9ff, transparent: true, opacity: 0.85, depthWrite: false }),
    star: new T.MeshBasicMaterial({ color: 0xffe14d, side: T.DoubleSide, toneMapped: false }),
    blob: new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
    lamp: new T.MeshBasicMaterial({ color: 0xfff2b0, toneMapped: false }),
    trampFrame: std(0x2b4c7e, { roughness: 0.4, metalness: 0.3 }),
    trampTop: std(0xff5252, { roughness: 0.55 }),
    trampRing: std(0xffffff, { roughness: 0.55 })
  };
  var starShape = (function () {
    var sh = new T.Shape();
    for (var k = 0; k < 10; k++) {
      var r = k % 2 ? 0.04 : 0.1, a = k / 10 * TAU + Math.PI / 2;
      if (k === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return new T.ShapeGeometry(sh);
  })();

  /* ---------- Grumble model ---------- */
  var G = new T.Group(); G.name = NAME;
  var rig = new T.Group(); G.add(rig);                    // bobs / sits (y offset)
  var upper = new T.Group(); upper.position.y = 0.52; rig.add(upper);   // bow / lean pivot at the hips
  var parts = {};
  function mesh(parent, geo, mat, x, y, z, shadow) {
    var m = new T.Mesh(geo, mat); m.position.set(x, y, z);
    if (shadow && !low) m.castShadow = true;
    parent.add(m); return m;
  }
  // legs hang from the rig (hip pivots at y 0.44)
  function leg(sx) {
    var p = new T.Group(); p.position.set(sx * 0.16, 0.44, 0); rig.add(p);
    mesh(p, new T.CapsuleGeometry(0.09, 0.22, 2, 7).translate(0, -0.2, 0), M.skinDark, 0, 0, 0, true);
    mesh(p, new T.BoxGeometry(0.15, 0.09, 0.26).translate(0, 0, 0.04), M.shoe, 0, -0.4, 0.02, false);
    return p;
  }
  parts.legL = leg(-1); parts.legR = leg(1);
  // round body + belly
  parts.body = mesh(upper, new T.SphereGeometry(0.42, 16, 12).scale(1.05, 0.92, 0.95), M.skin, 0, 0.14, 0, true);
  mesh(upper, new T.SphereGeometry(0.3, 12, 10).scale(1, 0.85, 0.62), M.belly, 0, 0.06, 0.17, false);
  // head
  var head = new T.Group(); head.position.set(0, 0.62, 0.02); upper.add(head); parts.head = head;
  mesh(head, new T.SphereGeometry(0.3, 16, 12), M.skin, 0, 0, 0, true);
  [-1, 1].forEach(function (sx) {   // big ears
    var e = mesh(head, new T.SphereGeometry(0.14, 10, 8).scale(1.5, 0.55, 0.85), M.skinDark, sx * 0.33, 0.06, 0, false);
    e.rotation.z = sx * -0.35;
  });
  [-0.11, 0, 0.11].forEach(function (x, i) {   // tufty orange hair
    var h = mesh(head, new T.ConeGeometry(0.055, 0.17 + (i === 1 ? 0.05 : 0), 7), M.hair, x, 0.31, 0, false);
    h.rotation.z = -x * 1.6;
  });
  parts.eyeL = mesh(head, new T.SphereGeometry(0.058, 8, 6), M.eyeW, -0.11, 0.07, 0.25, false);
  parts.eyeR = mesh(head, new T.SphereGeometry(0.058, 8, 6), M.eyeW, 0.11, 0.07, 0.25, false);
  mesh(head, new T.SphereGeometry(0.03, 6, 5), M.eyeB, -0.11, 0.07, 0.3, false);
  mesh(head, new T.SphereGeometry(0.03, 6, 5), M.eyeB, 0.11, 0.07, 0.3, false);
  [-1, 1].forEach(function (sx) {   // brows
    var b = mesh(head, new T.BoxGeometry(0.11, 0.03, 0.02), M.hair, sx * 0.11, 0.17, 0.26, false);
    b.rotation.z = sx * -0.25; if (sx < 0) parts.browL = b; else parts.browR = b;
  });
  mesh(head, new T.SphereGeometry(0.075, 8, 6), M.skinDark, 0, -0.03, 0.27, false);   // nose
  parts.mouth = mesh(head, new T.TorusGeometry(0.075, 0.016, 6, 12, Math.PI), M.eyeB, 0, -0.06, 0.26, false);
  parts.mouth.rotation.z = Math.PI;   // smile (arc opening up)
  // night headlamp (one prop swap, per spec)
  var lamp = new T.Group(); lamp.position.set(0, 0.24, 0.22); head.add(lamp);
  mesh(lamp, new T.CylinderGeometry(0.045, 0.055, 0.05, 10).rotateX(Math.PI / 2), M.tie, 0, 0, 0, false);
  mesh(lamp, new T.CircleGeometry(0.036, 10), M.lamp, 0, 0, 0.028, false);
  lamp.visible = false; parts.lamp = lamp;
  // tears (CRY)
  function tear(sx) {
    var t = mesh(head, new T.SphereGeometry(0.05, 8, 6).scale(0.55, 1.15, 0.55), M.tear, sx * 0.14, -0.1, 0.24, false);
    t.visible = false; return t;
  }
  parts.tearL = tear(-1); parts.tearR = tear(1);
  // bow tie at the neck (counter-scaled while BIG so it looks tiny, per spec)
  var tie = new T.Group(); tie.position.set(0, 0.36, 0.33); upper.add(tie); parts.tie = tie;
  [-1, 1].forEach(function (sx) {
    var c = mesh(tie, new T.ConeGeometry(0.055, 0.11, 8), M.tie, sx * 0.055, 0, 0, false);
    c.rotation.z = sx * Math.PI / 2;
  });
  mesh(tie, new T.SphereGeometry(0.04, 8, 6), M.tieDot, 0, 0, 0.01, false);
  // arms (shoulder pivots), mallet in the right hand, umbrella in the left
  function arm(sx) {
    var p = new T.Group(); p.position.set(sx * 0.4, 0.36, 0); upper.add(p);
    mesh(p, new T.CapsuleGeometry(0.075, 0.4, 2, 7).translate(0, -0.26, 0), M.skin, 0, 0, 0, true);
    mesh(p, new T.SphereGeometry(0.085, 8, 6), M.skinDark, 0, -0.55, 0, false);
    return p;
  }
  parts.armL = arm(-1); parts.armR = arm(1);
  var mallet = new T.Group(); mallet.position.set(0, -0.58, 0.06); parts.armR.add(mallet); parts.mallet = mallet;
  mesh(mallet, new T.CylinderGeometry(0.025, 0.025, 0.34, 8).rotateX(Math.PI / 2), M.malletH, 0, 0, 0.1, false);
  mesh(mallet, new T.CapsuleGeometry(0.1, 0.18, 3, 10).rotateX(Math.PI / 2), M.mallet, 0, 0, 0.3, true);
  var umb = new T.Group(); umb.position.set(0, -0.58, 0.04); umb.rotation.x = 0.5; parts.armL.add(umb);
  mesh(umb, new T.CylinderGeometry(0.016, 0.016, 0.52, 6), M.malletH, 0, -0.1, 0, false);
  mesh(umb, new T.ConeGeometry(0.17, 0.12, 10), M.umb, 0, -0.38, 0, false);
  // blob shadow
  var blob = mesh(G, new T.CircleGeometry(0.46, 14).rotateX(-Math.PI / 2), M.blob, 0, 0.02, 0, false);
  blob.renderOrder = 1;
  G.visible = false;
  if (scene) scene.add(G);

  /* circling stars for Jadon's bonk + reward sparkles (small pools) */
  var stars = [];
  for (var si = 0; si < 3; si++) { var sm = new T.Mesh(starShape, M.star); sm.visible = false; sm.renderOrder = 4; if (scene) scene.add(sm); stars.push(sm); }
  var sparks = [];
  for (var ki = 0; ki < 10; ki++) { var km = new T.Mesh(starShape, M.star); km.visible = false; km.renderOrder = 4; if (scene) scene.add(km); sparks.push({ m: km, vx: 0, vy: 0, vz: 0, life: 0 }); }

  /* ---------- landing zones: trampoline + Comet GT ---------- */
  var zones = [], zonesReady = false, rideStar = null, landedOnce = false;
  function buildZone(x, z) {
    var g = new T.Group(); g.position.set(x, groundY(x, z), z);
    var top = mesh(g, new T.CylinderGeometry(1.7, 1.7, 0.22, 20), M.trampFrame, 0, 0.42, 0, true);
    mesh(g, new T.CylinderGeometry(1.45, 1.45, 0.06, 20), M.trampTop, 0, 0.55, 0, false);
    mesh(g, new T.TorusGeometry(1.45, 0.045, 8, 24).rotateX(Math.PI / 2), M.trampRing, 0, 0.58, 0, false);
    for (var i = 0; i < 4; i++) {
      var a = i / 4 * TAU + 0.4;
      mesh(g, new T.CylinderGeometry(0.06, 0.08, 0.45, 6), M.trampFrame, Math.cos(a) * 1.35, 0.2, Math.sin(a) * 1.35, false);
    }
    if (scene) scene.add(g);
    return { x: x, z: z, mesh: g, top: top, squash: 0, carX: x - 5.5, carZ: z - 2.5, carH: 0.7, carSpawned: false };
  }
  function ensureZones() {
    if (zonesReady) return; zonesReady = true;
    var rx = L.roadCoord(5), rz = L.roadCoord(5), zo = DEF.zoneOff || { x: 0, z: 0 };
    zones.push(buildZone(rx + 2 + zo.x, rz + 2 + zo.z));
    zones.push(buildZone(-rx - 2 + zo.x, -rz - 2 + zo.z));
    spawnCar(zones[0], true);
    // floating gold star over the first Comet GT until Jadon lands there once
    rideStar = new T.Mesh(starShape, M.star);
    rideStar.scale.setScalar(4); rideStar.renderOrder = 4;
    rideStar.position.set(zones[0].carX, groundY(zones[0].carX, zones[0].carZ) + 2.6, zones[0].carZ);
    if (scene) scene.add(rideStar);
  }
  function spawnCar(zone, first) {
    if (zone.carSpawned) return;
    zone.carSpawned = true;
    if (hooks.spawnTurboCar) { try { hooks.spawnTurboCar(zone.carX, zone.carZ, zone.carH); } catch (e) { zone.carSpawned = false; } }
    /* the NEW RIDE! callout itself fires on the first landing, not when the car appears */
  }
  function pickZone(fx, fz) {
    var d0 = Math.hypot(zones[0].x - fx, zones[0].z - fz), d1 = Math.hypot(zones[1].x - fx, zones[1].z - fz);
    return d1 > d0 ? zones[1] : zones[0];
  }

  /* ---------- state ---------- */
  var S = 'IDLE', stateT = 0, phase = Math.random() * TAU;
  var pos = G.position;   // alias: the group IS the position
  var heading = 0, scaleNow = 1, speedBoost = 1, speedBoostT = 0;
  var rollT = 0, pityT = 0, cdUntil = 0, awayT = 0, nudgeSaid = false, stingT = -1, stingN = 0, sobT = 0;   /* sobT: SOUND piece */
  var runTx = 0, runTz = 0, watchFreeze = false, sneakT = 0, gaveUp = false;
  var fly = null;   // {fx,fz,tx,tz, dur, h, u, steer, zone}
  var cryFromShoot = false, rewardDone = false;
  var center = new T.Vector3(0, -100, 0);
  var bubblePos = new T.Vector3();
  var target = { pos: center, radius: 0.8, kind: 'troll', ref: null };

  function sfx(name, vol, pitch) { if (audio && audio.sfx) { try { audio.sfx(name, { vol: vol == null ? 0.8 : vol, pitch: pitch || 1, dist: distP() }); } catch (e) {} } }
  /* Adventure Log (SPEC-4 wiring) */
  function logEvent(type, data) { try { if (typeof window !== 'undefined' && window.JadonLog) window.JadonLog.post(type, data); } catch (e) {} }
  function distP() { return player ? Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z) : 0; }
  function say(text, ms) {
    bubblePos.set(pos.x, pos.y + 1.62 * scaleNow, pos.z);
    if (hud.bubble) hud.bubble(bubblePos, text, ms || (1800 + text.length * 45));
    if (audio && audio.say) { try { audio.say(text, VOICE); } catch (e) {} }
  }
  function setState(s) { S = s; stateT = 0; }
  function facePlayer(k) {
    if (!player) return;
    heading = lerpAng(heading, Math.atan2(player.pos.x - pos.x, player.pos.z - pos.z), k || 1);
  }
  function moveToward(tx, tz, speed, dt, faceMove) {
    var dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return 0;
    var step = Math.min(d, speed * dt);
    pos.x += dx / d * step; pos.z += dz / d * step;
    pos.y = groundY(pos.x, pos.z);
    if (ctx.pushOut) ctx.pushOut(pos, 0.45);
    if (faceMove !== false) heading = lerpAng(heading, Math.atan2(dx, dz), Math.min(1, dt * 10));
    phase += dt * speed * 2.4;
    return d - step;
  }
  function playerSpeed() { return player ? Math.hypot(player.vel.x, player.vel.z) : 0; }
  function canRun() {
    if (!player || player.alive === false || player.mode !== 'walk') return false;
    if (player.ko > 0 || player.sitT > 0 || player.flyT > 0) return false;
    if (uiBlocked() || questActive() || matchActive() || !isHost()) return false;
    if (hooks.familyGate && !hooks.familyGate()) return false;   // WORLD3: only the family's armed troll may start an event
    return true;
  }
  function cooldownLeft() {
    var a = cdUntil - now(), b = (cdWallUntil - Date.now()) / 1000;
    return Math.max(a, b, 0);
  }

  /* ---------- beats ---------- */
  function startSneak() {
    ensureZones();
    var fx = Math.sin(player.heading), fz = Math.cos(player.heading);
    var placed = false;
    for (var i = 0; i < 4 && !placed; i++) {
      var ang = (i === 0 ? 0 : i === 1 ? 0.8 : i === 2 ? -0.8 : 1.8);
      var bx = -fx * Math.cos(ang) - fz * Math.sin(ang), bz = -fz * Math.cos(ang) + fx * Math.sin(ang);
      pos.set(player.pos.x + bx * 17, 0, player.pos.z + bz * 17);
      pos.y = groundY(pos.x, pos.z);
      if (ctx.pushOut) ctx.pushOut(pos, 0.5);
      if (Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z) > 9) placed = true;
    }
    heading = Math.atan2(player.pos.x - pos.x, player.pos.z - pos.z);
    scaleNow = BASE_SCALE; G.scale.setScalar(BASE_SCALE); parts.tie.scale.setScalar(1);
    parts.lamp.visible = isNight();
    parts.mallet.visible = true;
    G.visible = true;
    sneakT = 0; gaveUp = false; stingT = 0; stingN = 0;
    setState('SNEAK');
  }
  function startKnockdown() {
    setState('KNOCKDOWN');
    facePlayer(1);
    /* gear piece: a charged Shield Vest bubble eats the mallet instead —
       hooks.shieldBlock (the gear module's tryBlock) pops the shield and
       plays its own glass-bell + SHIELD POP! float text. Jadon stays on
       his feet and Grumble cannot believe it. The beat still runs its
       course (KNOCKDOWN -> LAUGH -> RUN_OFF), just with no victim. */
    var blocked = false;
    if (hooks.shieldBlock) { try { blocked = !!hooks.shieldBlock(); } catch (e) { blocked = false; } }
    if (blocked) {
      sfx('squawk', 0.9, 1.9);            // foam mallet SQUEAK, off the bubble
      sfx('bounce', 0.5, 1.3);
      say(LINES.shield, 1700);
      return;
    }
    if (player) { player.sitT = 4.0; }   // sits through KNOCKDOWN + LAUGH, stands at the end of LAUGH
    sfx('squawk', 0.9, 1.7);              // foam mallet SQUEAK
    sfx('thud', 0.5, 1);
    if (hud.floatText && player) hud.floatText(player.pos, 'BONK!', '#FFD23F');
    say(LINES.gotcha, 1500);
    stars.forEach(function (s) { s.visible = true; });
  }
  function startLaugh() { setState('LAUGH'); facePlayer(1); say(LINES.laugh, 2400); sfx('laugh', 0.85, 0.55); }   /* SOUND piece: pack laugh pitched down = troll giggle */
  function startRunOff() {
    setState('RUN_OFF');
    // run toward the nearest open pavement: sample his block's sidewalk loop for
    // the point that best matches "away from Jadon" (never into traffic lanes)
    var ax = pos.x - player.pos.x, az = pos.z - player.pos.z, al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    var b = L.blockAt(pos.x, pos.z), best = -1e9;
    runTx = pos.x + ax * 12; runTz = pos.z + az * 12;
    for (var i = 0; i < 24; i++) {
      var p = L.sidewalkPoint(b.i, b.j, i / 24 * L.LOOP_LEN);
      var dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz);
      if (d < 4) continue;
      var score = (dx / (d || 1)) * ax + (dz / (d || 1)) * az - Math.abs(d - 13) * 0.04;
      if (score > best) { best = score; runTx = p.x; runTz = p.z; }
    }
  }
  function startCry() {
    setState('CRY'); awayT = 0; nudgeSaid = false; sobT = 0;
    parts.tearL.visible = parts.tearR.visible = true;
    parts.mouth.rotation.z = 0;   // frown
    say(LINES.cry, 3000);
    sfx('sob', 0.7, 1);   /* SOUND piece */
  }
  function endCry() {
    parts.tearL.visible = parts.tearR.visible = false;
    parts.mouth.rotation.z = Math.PI;
  }
  function startGrow() {
    endCry(); setState('GROW');
    say(LINES.big, 2200);
    sfx('bounce', 0.7, 0.6);
  }
  function startPickup() {
    setState('PICKUP');
    say(LINES.up, 1600);
    sfx('whoosh', 0.7, 0.6);   /* SOUND piece: the big lift-off */
    if (player) player.flyT = 999;   // the module drives the player until the landing
  }
  function releaseThrow() {
    var zone = pickZone(pos.x, pos.z);
    spawnCar(zone, false);
    var fx = player.pos.x, fz = player.pos.z;
    var dx = zone.x - fx, dz = zone.z - fz, dist = Math.hypot(dx, dz);
    fly = {
      fx: fx, fz: fz, fy: player.pos.y, tx: zone.x, tz: zone.z,
      rx: -dz / (dist || 1), rz: dx / (dist || 1),
      dur: clamp(dist / 30, 3.5, 6.5), h: clamp(dist * 0.3, 9, 30), u: 0, steer: 0, zone: zone
    };
    setState('FLIGHT');
    if (hud.bubble && player) hud.bubble(player.pos, LINES.whee, 2400);
    sfx('whoosh', 0.8, 1);
  }
  function landPlayer() {
    var zone = fly.zone;
    player.pos.set(zone.x, groundY(zone.x, zone.z), zone.z);
    player.vel.set(0, 0, 0); player.flyT = 0; player.onGround = true;
    player.heading = Math.atan2(zone.carX - zone.x, zone.carZ - zone.z);
    zone.squash = 0.35;
    logEvent('troll_thrown', { vehicle: 'Comet GT', place: zone.name || 'the trampoline landing zone' });
    sfx('bounce', 0.9, 0.9);
    if (hud.floatText) hud.floatText(player.pos, 'STICK THE LANDING!', '#7CFF8A');
    if (!landedOnce) {
      landedOnce = true;
      if (rideStar) { rideStar.visible = false; }
      var cp = new T.Vector3(zone.carX, groundY(zone.carX, zone.carZ), zone.carZ);
      if (hud.floatText) hud.floatText(cp, 'NEW RIDE!', '#FFD23F');
    }
    if (hud.toast) hud.toast(NAME + ': "' + LINES.stick + '"', 2400);
    fly = null;
    setState('FAREWELL');
    recordEnding('S'); setCooldown(COOLDOWN_S, COOLDOWN_S);
  }
  function giveReward() {
    if (rewardDone || !player) return; rewardDone = true;
    player.ammo = (player.ammo || 0) + REWARD_PAINT;
    logEvent('troll_helped', { reward: '+100 paintballs' });
    if ('grenades' in player) player.grenades = player.grenadesMax || 3;
    if (hud.floatText) hud.floatText(player.pos, '+100 PAINTBALLS', '#7CFF8A');
    sfx('coin', 0.8, 1); sfx('win', 0.45, 1);
    for (var i = 0; i < sparks.length; i++) {
      var s = sparks[i];
      s.m.position.set(player.pos.x, player.pos.y + 1.2, player.pos.z);
      s.vx = (Math.random() - 0.5) * 3; s.vy = 2 + Math.random() * 2.5; s.vz = (Math.random() - 0.5) * 3;
      s.life = 0.9; s.m.visible = true;
    }
    if (hooks.renderStats) { try { hooks.renderStats(); } catch (e) {} }
  }
  function finishEvent(branch, cdSeconds) {
    if (branch) recordEnding(branch);
    setCooldown(cdSeconds, cdSeconds);
    setState('FAREWELL');
  }
  function startFizzle(fromCry, line) {
    if (fromCry) endCry();
    if (player && player.flyT > 0 && S !== 'FLIGHT') { player.flyT = 0; player.vel.set(0, 0, 0); }
    if (line) say(line, 1400);
    setCooldown(fromCry ? COOLDOWN_S : FIZZLE_CD_S, fromCry ? COOLDOWN_S : FIZZLE_CD_S);
    setState('FIZZLE');
  }
  function hideAndIdle() {
    G.visible = false; scaleNow = BASE_SCALE; G.scale.setScalar(BASE_SCALE);
    stars.forEach(function (s) { s.visible = false; });
    center.set(0, -100, 0);
    setState('IDLE'); rollT = 0; pityT = 0;
  }

  /* ---------- external interactions (wired up in jadon-city.js) ---------- */
  function onPaint(h) {
    if (!h || h.owner !== 'me') return;
    if (S === 'CRY') { startGrow(); return; }
    if (S === 'SNEAK' || S === 'LAUGH' || S === 'RUN_OFF' || S === 'FALL') giggle();
  }
  function onBlast(x, z, r) {   // future paint-grenade AoE hook (Piece 2)
    if (S === 'CRY' && Math.hypot(pos.x - x, pos.z - z) < r + 1) startGrow();
  }
  function giggle() {
    speedBoost = 1.6; speedBoostT = 1.5;
    sfx('squawk', 0.5, 1.9);
    if (Math.random() < 0.7) say(LINES.giggle, 1100);
  }
  function wantsPrompt() {
    return S === 'CRY' && player && player.mode === 'walk' && Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) < 2.8;
  }
  function helpUp() {
    if (S !== 'CRY') return;
    endCry(); rewardDone = false;
    facePlayer(1);
    say(LINES.thanks, 2600);
    setState('HELP_UP');
  }

  /* ---------- per-state posing ---------- */
  function pose(dt, t) {
    var armL = parts.armL, armR = parts.armR, legL = parts.legL, legR = parts.legR;
    var moving = 0;
    // defaults: relaxed walk cycle amounts are set by the states below
    upper.rotation.x = lerp(upper.rotation.x, 0, Math.min(1, dt * 8));
    upper.rotation.z = 0; rig.position.y = 0; rig.rotation.x = 0;
    head.rotation.set(0, 0, 0);
    armL.rotation.set(0, 0, 0.12); armR.rotation.set(0, 0, -0.12);
    legL.rotation.set(0, 0, 0); legR.rotation.set(0, 0, 0);
    parts.mallet.visible = (S === 'SNEAK' || S === 'KNOCKDOWN');
    switch (S) {
      case 'SNEAK': {
        var sw = Math.sin(phase * 3);
        legL.rotation.x = sw * 0.35; legR.rotation.x = -sw * 0.35;
        rig.position.y = Math.abs(Math.sin(phase * 3)) * 0.035;
        upper.rotation.x = 0.16;
        if (!watchFreeze) {   // statue-still + innocent whistle while Jadon is looking
          armL.rotation.x = -2.5; armR.rotation.x = -2.5;
          armL.rotation.z = 0.5 + Math.sin(t * 13) * 0.12; armR.rotation.z = -0.5 - Math.cos(t * 12) * 0.12;
        } else {
          armL.rotation.x = -2.5; armR.rotation.x = -2.5;
          head.rotation.y = 0.55;
        }
        break;
      }
      case 'KNOCKDOWN': {
        var k = stateT / 1.5;
        armR.rotation.x = stateT < 0.4 ? lerp(-0.4, -2.7, stateT / 0.4) : lerp(-2.7, -0.7, clamp((stateT - 0.4) / 0.25, 0, 1));
        armL.rotation.x = -0.4;
        upper.rotation.x = -0.1 * Math.sin(k * Math.PI);
        break;
      }
      case 'LAUGH': {
        upper.rotation.x = -0.16 + Math.sin(t * 9) * 0.045;
        head.rotation.x = -0.25;
        armR.rotation.x = -1.45;             // pointing at Jadon
        armL.rotation.x = -0.85; armL.rotation.z = 0.55;   // hand on belly
        break;
      }
      case 'RUN_OFF': {
        var w = t * 11;
        armL.rotation.x = w % TAU; armR.rotation.x = (w + Math.PI) % TAU;   // windmill arms
        var sw2 = Math.sin(phase * 3.4);
        legL.rotation.x = sw2 * 0.8; legR.rotation.x = -sw2 * 0.8;
        upper.rotation.x = 0.24;
        break;
      }
      case 'FALL': {
        if (stateT < 0.75) {   // one full somersault
          var u = stateT / 0.75;
          rig.rotation.x = -u * TAU;
          rig.position.y = Math.sin(u * Math.PI) * 0.45;
        } else sitPose(dt, t, false);
        break;
      }
      case 'CRY': sitPose(dt, t, true); break;
      case 'HELP_UP': {
        var b = stateT < 0.6 ? stateT / 0.6 : stateT < 1.3 ? 1 : 1 - (stateT - 1.3) / 0.7;
        upper.rotation.x = b * 0.95;          // a bow so deep the tie touches the ground
        armL.rotation.x = -0.3; armR.rotation.x = -0.3;
        break;
      }
      case 'GROW': {
        armL.rotation.z = 0.9; armR.rotation.z = -0.9;
        armL.rotation.x = -0.5; armR.rotation.x = -0.5;
        break;
      }
      case 'PICKUP': case 'THROW': {
        armL.rotation.x = -1.25; armR.rotation.x = -1.25;
        if (S === 'THROW') G.rotation.y = heading + stateT * 5.5;   // pitcher wind-up spin
        break;
      }
      case 'FAREWELL': case 'FIZZLE': {
        var sw3 = Math.sin(phase * 2.2);
        legL.rotation.x = sw3 * 0.5; legR.rotation.x = -sw3 * 0.5;
        armL.rotation.x = -sw3 * 0.4; armR.rotation.x = sw3 * 0.4;
        if (S === 'FAREWELL' && scaleNow <= 1) { armR.rotation.x = -2.6 + Math.sin(t * 6) * 0.25; armR.rotation.z = -0.4; }   // wave
        break;
      }
    }
    if (S !== 'THROW') G.rotation.y = heading;
    // stars circle Jadon's head while he is sitting dazed
    var showStars = (S === 'KNOCKDOWN' || S === 'LAUGH') && player;
    stars.forEach(function (s, i) {
      s.visible = !!showStars;
      if (showStars) {
        var a = t * 2.6 + i / 3 * TAU;
        s.position.set(player.pos.x + Math.cos(a) * 0.34, player.pos.y + 1.62, player.pos.z + Math.sin(a) * 0.34);
        s.rotation.z = a;
      }
    });
  }
  function sitPose(dt, t, crying) {
    rig.position.y = -0.16;
    parts.legL.rotation.x = -1.5; parts.legR.rotation.x = -1.5;
    upper.rotation.x = 0.14;
    parts.armL.rotation.x = -0.35; parts.armR.rotation.x = -0.35;
    if (crying) {
      upper.position.y = 0.52 + Math.sin(t * 26) * 0.008;   // shoulders shaking
      head.rotation.x = 0.38;
      var pulse = 0.8 + Math.sin(t * 7) * 0.35;
      parts.tearL.scale.set(1, pulse, 1); parts.tearR.scale.set(1, 1.6 - pulse, 1);
    } else upper.position.y = 0.52;
  }

  /* ---------- update ---------- */
  function update(dt) {
    if (!(dt > 0)) return;
    ensureZones();
    var t = now();
    stateT += dt;
    if (speedBoostT > 0) { speedBoostT -= dt; if (speedBoostT <= 0) speedBoost = 1; }
    // zone dressing: NEW RIDE star bobs, trampolines un-squash
    if (rideStar && rideStar.visible) { rideStar.rotation.z = t * 1.5; rideStar.position.y = groundY(zones[0].carX, zones[0].carZ) + 2.6 + Math.sin(t * 2) * 0.15; }
    zones.forEach(function (z) { if (z.squash > 0) { z.squash -= dt; z.mesh.scale.y = 1 - Math.sin(clamp(z.squash / 0.35, 0, 1) * Math.PI) * 0.35; if (z.squash <= 0) z.mesh.scale.y = 1; } });
    // reward sparkles
    for (var i = 0; i < sparks.length; i++) {
      var sp = sparks[i]; if (sp.life <= 0) continue;
      sp.life -= dt; sp.vy -= 5 * dt;
      sp.m.position.x += sp.vx * dt; sp.m.position.y += sp.vy * dt; sp.m.position.z += sp.vz * dt;
      sp.m.rotation.z += dt * 4;
      if (sp.life <= 0) sp.m.visible = false;
    }

    if (S === 'IDLE') {
      center.set(0, -100, 0);
      if (canRun()) {
        rollT += dt; pityT += dt;
        if (cooldownLeft() <= 0 && (pityT >= PITY_S || Math.random() < ROLL_PER_S * (DEF.rollMul || 1) * dt)) { rollT = 0; pityT = 0; startSneak(); }
      } else { rollT = 0; }
      return;
    }

    // an active event: keep the paint target glued to Grumble
    center.set(pos.x, pos.y + 0.78 * scaleNow, pos.z);
    target.radius = 0.55 * scaleNow + 0.3;

    // universal fizzle checks for the pre-choice beats
    if ((S === 'SNEAK' || S === 'KNOCKDOWN' || S === 'LAUGH' || S === 'RUN_OFF' || S === 'FALL' || S === 'CRY')) {
      if (player.mode !== 'walk' || uiBlocked()) { startFizzle(S === 'CRY', S === 'CRY' ? LINES.hmph : null); pose(dt, t); return; }
      if (Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) > 130) { startFizzle(S === 'CRY', null); pose(dt, t); return; }
    }

    switch (S) {
      case 'SNEAK': {
        sneakT += dt;
        // pizzicato sneak sting: three soft plucks at the start
        if (stingT >= 0) { stingT += dt; if (stingT >= 0.3) { stingT = 0; stingN++; sfx('pop', 0.25, 1.5); if (stingN >= 3) stingT = -1; } }
        var dx = player.pos.x - pos.x, dz = player.pos.z - pos.z, d = Math.hypot(dx, dz);
        var fx = Math.sin(player.heading), fz = Math.cos(player.heading);
        // Jadon faces Grumble when his heading aligns with the player->Grumble direction (-dx,-dz)
        watchFreeze = d > 0.01 && (-(dx * fx + dz * fz)) / d > 0.35;
        var spd = playerSpeed();
        if (spd > 6.2) {   // Jadon is running: the chase gives up after 8 s
          if (sneakT > SNEAK_GIVE_UP_S && !gaveUp) { gaveUp = true; say(LINES.aww, 1200); startFizzle(false, null); break; }
        }
        if (!watchFreeze) {
          moveToward(player.pos.x, player.pos.z, 2.6 * speedBoost, dt);
          if (Math.random() < dt * 2.2) sfx('step', 0.12, 1.35);   // tip… tip… tip…
        }
        if (d < 1.15) startKnockdown();
        break;
      }
      case 'KNOCKDOWN': if (stateT >= 1.5) startLaugh(); break;
      case 'LAUGH': if (stateT >= 2.5) startRunOff(); break;
      case 'RUN_OFF': {
        var left = moveToward(runTx, runTz, 7 * speedBoost, dt);
        if (left < 0.4 || stateT > 3.2) { setState('FALL'); sfx('lose', 0.4, 0.7); }   // sad trombone
        break;
      }
      case 'FALL': if (stateT >= 1.5) startCry(); break;
      case 'CRY': {
        facePlayer(Math.min(1, dt * 3));
        sobT += dt; if (sobT > 2.6) { sobT = 0; sfx('sob', 0.45, 0.95 + Math.random() * 0.1); }   /* SOUND piece: he keeps sniffling */
        if (distP() > 6) { awayT += dt; if (awayT >= CRY_AWAY_S) { startFizzle(true, LINES.hmph); break; } }
        else awayT = 0;
        if (!nudgeSaid && stateT > 3 && nudge.b && nudge.n >= 2) { nudgeSaid = true; say(LINES.nudge, 2400); }
        break;
      }
      case 'HELP_UP': {
        facePlayer(Math.min(1, dt * 4));
        if (stateT >= 2) { giveReward(); say(LINES.cousin, 2600); finishEvent('H', COOLDOWN_S); }
        break;
      }
      case 'GROW': {
        var u = clamp(stateT / 1.6, 0, 1);
        scaleNow = BASE_SCALE * (1 + (GROW_SCALE - 1) * (1 - Math.pow(1 - u, 3)));
        scaleNow *= 1 + Math.sin(stateT * 16) * 0.02 * (1 - u);   // balloon wobble
        G.scale.setScalar(scaleNow);
        parts.tie.scale.setScalar(BASE_SCALE / scaleNow);
        if (stateT < 1.6 && Math.random() < dt * 7) sfx('bounce', 0.3, 0.6 + u * 0.8);   // inflate squeaks
        if (stateT >= 2) startPickup();
        break;
      }
      case 'PICKUP': {
        facePlayer(Math.min(1, dt * 5));
        // Jadon rests in Grumble's hands, in front of the big chest
        var fx2 = Math.sin(heading), fz2 = Math.cos(heading);
        player.pos.set(pos.x + fx2 * 1.15 * scaleNow * 0.55, pos.y + 0.78 * scaleNow, pos.z + fz2 * 1.15 * scaleNow * 0.55);
        player.vel.set(0, 0, 0);
        player.heading = heading + Math.PI;
        if (stateT >= 1.5) setState('THROW');
        break;
      }
      case 'THROW': {
        var fx3 = Math.sin(heading), fz3 = Math.cos(heading);
        player.pos.set(pos.x + fx3 * 1.7, pos.y + 0.85 * scaleNow, pos.z + fz3 * 1.7);
        player.vel.set(0, 0, 0);
        if (stateT >= 1) releaseThrow();
        break;
      }
      case 'FLIGHT': {
        if (uiBlocked()) { fly.u = 1; }   // a panel opened mid-flight: land safely, right now
        var steerIn = hooks.steer ? (hooks.steer() || 0) : 0;
        fly.steer = clamp(fly.steer + steerIn * 7 * dt, -7, 7);
        fly.u += dt / fly.dur;
        var uu = clamp(fly.u, 0, 1), arc = Math.sin(uu * Math.PI);
        player.pos.x = lerp(fly.fx, fly.tx, uu) + fly.rx * fly.steer * arc;
        player.pos.z = lerp(fly.fz, fly.tz, uu) + fly.rz * fly.steer * arc;
        player.pos.y = lerp(fly.fy, groundY(fly.tx, fly.tz), uu) + arc * fly.h;
        player.vel.set(0, 0, 0);
        player.heading = Math.atan2(fly.tx - fly.fx, fly.tz - fly.fz);
        if (fly.u >= 1) landPlayer();
        break;
      }
      case 'FAREWELL': case 'FIZZLE': {
        // wander off toward the nearest sidewalk, then vanish
        var b2 = L.blockAt(pos.x, pos.z), lp = L.sidewalkPoint(b2.i, b2.j, 0);
        moveToward(lp.x, lp.z, S === 'FIZZLE' ? 3.2 : 2.4, dt);
        if (scaleNow > BASE_SCALE) {   // the BIG shrink happens on the walk away (he is far from Jadon by now)
          scaleNow = Math.max(BASE_SCALE, scaleNow - dt * 0.8);
          G.scale.setScalar(scaleNow); parts.tie.scale.setScalar(BASE_SCALE / scaleNow);
        }
        if (stateT > 4 && distP() > 34) hideAndIdle();
        else if (stateT > 14) hideAndIdle();
        break;
      }
    }
    pose(dt, t);
  }

  var api = {
    update: update,
    target: target,
    onPaint: onPaint,
    onBlast: onBlast,
    onGiggle: giggle,
    wantsPrompt: wantsPrompt,
    helpUp: helpUp,
    group: G,
    name: NAME,
    promptName: function () { return NAME; },
    isActive: function () { return S !== 'IDLE'; },
    cooldownLeft: cooldownLeft,
    get state() { return S; },
    get pos() { return pos; }
  };
  target.ref = api;
  return api;
}
