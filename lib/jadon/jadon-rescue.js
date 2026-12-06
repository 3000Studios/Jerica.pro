/* Jadon's City: BOLT + DAD RESCUE (2026-12-05, Rescue piece).
   Two character systems in one module:

   1) BOLT — a knee-high rolling robot buddy (hover base, dome head, one big
      eye, spring arms). He putters around near Jadon, lags behind and zooms
      to catch up, and his whole job is comedy SMACK TALK aimed at bad guys
      and the troll, through the game's speech bubbles + TTS in a robot
      voice. He NEVER fights: a bad guy who comes at him gets a robot who
      hides inside a trash can. Toggleable from the pause-menu companion row
      (the Bolt button next to "Talking people"), persisted in the save
      (world.boltOn, mirrored to localStorage 'jcity.bolt').

   2) DAD RESCUE — when Jadon's health hits the low threshold (<= 30%, the
      same line the HUD paints red) with a threat nearby — or the moment he
      is knocked out — Dad ARRIVES: banner + sting, a super-speed sprint-in
      (this module draws the speed streaks + dust), a stylish bonk chain
      through the peds dizzy path (and the missions module's rescueBonkAt
      seam for mission bad guys), a glowing Dad Snack handoff that heals
      Jadon to full through the real heal path, a cool line, and a dash-off
      so fast he leaves a Dad-shaped dust cloud. Dad's own body is driven by
      jadon-dad.js (beginRescue/rescueStep live there); this module owns
      triggers, rules, targets, healing and effects.
      Rules: 240 s wall-clock cooldown (persisted, troll-style), a per-fight
      lockout that only clears once Jadon is back above 60% health, never
      during a paint match, a Dad duel/contest, an open panel, or while
      driving. Dad stays unhurtable — the rescue never touches his no-sell.

   JadonLog: NOT posted. The Adventure Log's event table
   (pieces/content/site/docs/JADONLOG-EVENT-API.md) is a closed list of 8
   types and unknown types return null, so dad_rescue has no home there
   yet; wiring it up needs a new type + template bank on the blog side.

   No per-frame allocation in update: pools and temps are module-scope,
   target snapshots are built once per rescue (an event, not a frame). */
import * as THREE from 'three';

var TAU = Math.PI * 2;
function pick(a) { return a[(Math.random() * a.length) | 0]; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrapAng(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function lerpAng(a, b, k) { return a + wrapAng(b - a) * k; }

/* ================= Bolt's smack-talk bank (34 lines) ================= */
export var BOLT_LINES = {
  spot: [
    "Warning: bad guy detected. Badness level: extremely bonkable.",
    "My sensors say that villain is 98% grumpy, 2% hat.",
    "Threat spotted! Activating my bravery subroutine: standing behind Jadon.",
    "Oh no, a bad guy. Anyway. Get him, Jadon.",
    "I ran the numbers. His evil plan has a 0% success rate. I calculated.",
    "Alert! A villain approaches. He looks like he practises being mean in a mirror.",
    "Bad guy at twelve o'clock! That's up, by the way. I am still learning clocks.",
    "My danger meter is beeping. Or that's my tummy. Either way: bonk him."
  ],
  mission: [
    "A mission! I have updated my status to: extremely professional.",
    "New mission accepted. I shall supervise from a safe and heroic distance.",
    "Quest mode: ON. Snacks mode: also ON. I contain multitudes.",
    "Another day, another bad guy whose plans I will politely ruin.",
    "Mission started! I did a little wheel spin. That's my version of a fist pump."
  ],
  bonk: [
    "BONK! Statistically perfect bonk. I checked.",
    "Warning: hero approaching. That's him, not me. I'm the brains.",
    "That bonk had excellent form. Ten out of ten. Judges love it.",
    "He bonked him so hard, my warranty felt it.",
    "Another one down! I am keeping score and it is not close.",
    "Textbook bonking. I wrote the textbook. It's mostly pictures of bonks."
  ],
  hurt: [
    "Hey! That hero is under warranty! MY warranty!",
    "Rude! I am telling the entire robot internet about this.",
    "You bonked my human! Prepare for maximum tutting.",
    "Damage detected! Deploying my strongest glare. Glaring. GLARING.",
    "That was a mistake. He has a DAD, you know. A big one."
  ],
  troll: [
    "The troll bonked him and RAN? Classic troll. Zero stars.",
    "Grumble! My circuits are personally offended!",
    "I have filed a complaint with the Troll Department. It is also me. Complaint denied — bonk him instead.",
    "A wild troll appeared! Use: paintballs. It's super effective, probably."
  ],
  idle: [
    "Beep boop. That means 'you are doing great' in robot.",
    "I have seventeen emergency snacks and zero emergencies. Suspicious.",
    "If anyone asks, I am the brains AND the beauty. Don't tell Rocket.",
    "My hobbies include beeping, booping, and dramatic gasps.",
    "I once out-stared a traffic light. It blinked first.",
    "Hero status: confirmed. Sidekick status: also confirmed. I contain multitudes."
  ],
  hide: [
    "I am a trash can now. Nothing to see here.",
    "Strategic retreat! Into a bin! Genius!",
    "Bolt is unavailable. Please enjoy this ordinary trash can."
  ],
  catchup: [
    "Wait for me! My wheel is small and my dreams are big!",
    "I was NOT lost. I was taking the scenic route. At full speed.",
    "Teleport? No. I simply ran very fast while you weren't looking."
  ],
  on: [
    "BOLT online! Smack talk: fully charged.",
    "Did somebody order a genius robot sidekick? It was me. I ordered me."
  ]
};

var BOLT_VOICE = { kind: 'robot', pitch: 0.55, rate: 1.12 };
var LS_BOLT = 'jcity.bolt', LS_RESCUE = 'jcity.rescue';
var LOW_HP_K = 0.30;          /* the HUD's own low-health line (renderStats) */
var RESCUE_CD_MS = 240000;    /* 4 minutes, wall clock, persisted */

export function createRescue(ctx, opts) {
  opts = opts || {};
  var T = ctx.THREE || THREE;
  var scene = ctx.scene;
  var audio = ctx.audio || null;
  var low = ctx.quality === 'low';
  var peds = opts.peds || null;
  var dad = opts.dad || null;
  var missions = opts.missions || null;

  function groundY(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }
  function ppos() { return ctx.player ? ctx.player.pos : null; }
  function sfx(name, vol) { if (audio && audio.sfx) { try { audio.sfx(name, { vol: vol == null ? 0.7 : vol }); } catch (e) {} } }

  /* ================= persistence (dad pattern: save wins, LS mirror) ===== */
  function worldSlot() {
    try { if (ctx.save && ctx.save.data && ctx.save.data.world) return ctx.save.data.world; } catch (e) {}
    return null;
  }
  function loadBoltOn() {
    var w = worldSlot();
    if (w && typeof w.boltOn === 'boolean') return w.boltOn;
    try { var b = JSON.parse(localStorage.getItem(LS_BOLT)); if (b && typeof b.on === 'boolean') return b.on; } catch (e) {}
    return true;
  }
  function loadCdUntil() {
    var w = worldSlot();
    if (w && typeof w.rescueCdUntil === 'number') return w.rescueCdUntil;
    try { var r = JSON.parse(localStorage.getItem(LS_RESCUE)); if (r && typeof r.cdUntil === 'number') return r.cdUntil; } catch (e) {}
    return 0;
  }
  function persist() {
    var w = worldSlot();
    if (w) {
      w.boltOn = boltOn; w.rescueCdUntil = R.cdUntil;
      try { if (ctx.save.markDirty) ctx.save.markDirty(); } catch (e) {}
    }
    try { localStorage.setItem(LS_BOLT, JSON.stringify({ on: boltOn })); } catch (e) {}
    try { localStorage.setItem(LS_RESCUE, JSON.stringify({ cdUntil: R.cdUntil })); } catch (e) {}
  }

  /* ================= shared temps ================= */
  var now = 0;
  var _v = new T.Vector3();

  /* ================================================================
     BOLT — the smack-talk bot
     ================================================================ */
  var boltOn = loadBoltOn();

  function mat(c, r, m) { return new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.5 : r, metalness: m == null ? 0.35 : m }); }
  var METAL = mat(0xB8C4CE, 0.35, 0.7), DARK = mat(0x2A2F36, 0.4, 0.6),
      BLUE = mat(0x3D8BFF, 0.45, 0.3), CAN = mat(0x7A8288, 0.55, 0.55),
      GLASS = new T.MeshStandardMaterial({ color: 0xBFE8FF, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.38 }),
      EYE_W = new T.MeshBasicMaterial({ color: 0xFFFFFF }),
      EYE_I = new T.MeshBasicMaterial({ color: 0x35E0FF }),
      EYE_P = new T.MeshBasicMaterial({ color: 0x10131A }),
      GLOW = new T.MeshBasicMaterial({ color: 0x35E0FF, transparent: true, opacity: 0.85 }),
      TIP = new T.MeshStandardMaterial({ color: 0xFF4040, emissive: 0xFF2020, emissiveIntensity: 1.4, roughness: 0.4 });

  var bolt = new T.Group(); bolt.name = 'Bolt';
  var boltIn = new T.Group(); bolt.add(boltIn);
  var blob = new T.Mesh(new T.CircleGeometry(0.34, 14).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.28, depthWrite: false }));
  blob.position.y = 0.02; bolt.add(blob);

  var baseDisc = new T.Mesh(new T.CylinderGeometry(0.24, 0.29, 0.09, low ? 10 : 14), DARK);
  baseDisc.position.y = 0.33; baseDisc.castShadow = !low; boltIn.add(baseDisc);
  var glowRing = new T.Mesh(new T.TorusGeometry(0.23, 0.018, 6, 20).rotateX(Math.PI / 2), GLOW);
  glowRing.position.y = 0.29; boltIn.add(glowRing);
  var body = new T.Mesh(new T.CapsuleGeometry(0.155, 0.15, 4, low ? 8 : 12), METAL);
  body.position.y = 0.56; body.castShadow = !low; boltIn.add(body);
  var belly = new T.Mesh(new T.BoxGeometry(0.13, 0.1, 0.02), BLUE);
  belly.position.set(0, 0.55, 0.145); boltIn.add(belly);
  var bellyLight = new T.Mesh(new T.CircleGeometry(0.028, 10), GLOW);
  bellyLight.position.set(0, 0.55, 0.157); boltIn.add(bellyLight);

  function springArm(side) {
    var g = new T.Group(); g.position.set(0.19 * side, 0.64, 0);
    var seg = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.17, 6), DARK);
    seg.position.set(0.05 * side, -0.06, 0); seg.rotation.z = 0.7 * side; g.add(seg);
    var hand = new T.Mesh(new T.SphereGeometry(0.045, 8, 6), BLUE);
    hand.position.set(0.1 * side, -0.14, 0); g.add(hand);
    boltIn.add(g);
    return g;
  }
  var armL = springArm(1), armR = springArm(-1);

  var headG = new T.Group(); headG.position.y = 0.78; boltIn.add(headG);
  var dome = new T.Mesh(new T.SphereGeometry(0.185, low ? 10 : 14, low ? 8 : 10, 0, TAU, 0, Math.PI * 0.58), GLASS);
  dome.position.y = 0.05; headG.add(dome);
  var eyeG = new T.Group(); eyeG.position.set(0, 0.05, 0.05); headG.add(eyeG);
  var eyeWhite = new T.Mesh(new T.SphereGeometry(0.105, 12, 9), EYE_W); eyeWhite.scale.z = 0.62; eyeG.add(eyeWhite);
  var iris = new T.Mesh(new T.CircleGeometry(0.052, 12), EYE_I); iris.position.z = 0.062; eyeG.add(iris);
  var pupil = new T.Mesh(new T.CircleGeometry(0.026, 10), EYE_P); pupil.position.z = 0.064; eyeG.add(pupil);
  var antenna = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.15, 6), DARK);
  antenna.position.set(0.08, 0.24, 0); antenna.rotation.z = -0.25; headG.add(antenna);
  var tipBall = new T.Mesh(new T.SphereGeometry(0.03, 8, 6), TIP);
  tipBall.position.set(0.1, 0.31, 0); headG.add(tipBall);

  /* the world's least convincing disguise */
  var canG = new T.Group(); canG.visible = false; boltIn.add(canG);
  var canBody = new T.Mesh(new T.CylinderGeometry(0.29, 0.25, 0.56, low ? 10 : 14, 1, true), CAN);
  canBody.position.y = 0.3; canG.add(canBody);
  var canLid = new T.Mesh(new T.CylinderGeometry(0.31, 0.31, 0.045, low ? 10 : 14), DARK);
  canLid.position.set(0.05, 0.6, 0); canLid.rotation.z = 0.22; canG.add(canLid);
  var peekEye = new T.Mesh(new T.SphereGeometry(0.05, 8, 6), EYE_I);
  peekEye.position.set(0, 0.55, 0.24); canG.add(peekEye);

  if (scene) scene.add(bolt);
  var bpos = bolt.position;
  var bHeading = 0, bSpeed = 0, hideT = 0, blinkT = 2;
  var bubblePos = new T.Vector3(), center = new T.Vector3();
  var lastSay = -9, lastVoice = -9;
  var cd = { spot: 0, bonk: 0, hurt: 0, hide: 0, catchup: 0 };
  var pollT = 0, idleNext = 35 + Math.random() * 40;
  var prev = { hostiles: 0, bonkScore: 0, hurt: 0, sitT: 0, mission: null, started: false };

  function say(text, force) {
    if (!boltOn) return;
    if (!force && now - lastSay < 2.2) return;
    lastSay = now;
    var pp = ppos(); if (!pp) return;
    var d = Math.hypot(bpos.x - pp.x, bpos.z - pp.z);
    bubblePos.set(bpos.x, bpos.y + 1.35, bpos.z);
    if (d < 45 && ctx.hud && ctx.hud.bubble) ctx.hud.bubble(bubblePos, text, 1600 + text.length * 40);
    if (d < 18 && audio && audio.say && now - lastVoice > 1.8) { lastVoice = now; try { audio.say(text, BOLT_VOICE); } catch (e) {} }
  }
  function sayFrom(arr, force) { say(pick(arr), force); }

  function hostilePeds(range, fromPos) {
    var n = 0;
    if (!peds || !peds.list) return 0;
    for (var i = 0; i < peds.list.length; i++) {
      var p = peds.list[i];
      if (p.state !== 'chase' && p.state !== 'fight') continue;
      if (Math.hypot(p.pos.x - fromPos.x, p.pos.z - fromPos.z) <= range) n++;
    }
    return n;
  }

  function boltTriggers(dt) {
    pollT -= dt;
    var P = ctx.player; if (!P) return;
    /* rising-edge trackers run every frame (cheap field reads) */
    var hurtEdge = prev.hurt <= 0 && P.hurt > 0;
    var sitEdge = prev.sitT <= 0.5 && (P.sitT || 0) > 0.5;
    var bonkDelta = (P.bonkScore | 0) - prev.bonkScore;
    prev.hurt = P.hurt; prev.sitT = P.sitT || 0; prev.bonkScore = P.bonkScore | 0;
    if (!prev.started) { prev.started = true; prev.mission = missions && missions.activeId ? missions.activeId() : null; return; }
    if (sitEdge) { sayFrom(BOLT_LINES.troll, true); return; }
    if (bonkDelta > 0 && now > cd.bonk) { cd.bonk = now + 5; sayFrom(BOLT_LINES.bonk); return; }
    if (hurtEdge && now > cd.hurt && !(R.active || lowHpDanger())) { cd.hurt = now + 6; sayFrom(BOLT_LINES.hurt); return; }
    if (pollT > 0) return;
    pollT = 0.35;
    var mid = missions && missions.activeId ? missions.activeId() : null;
    if (mid !== prev.mission) {
      if (mid && !prev.mission) sayFrom(BOLT_LINES.mission, true);
      prev.mission = mid;
    }
    var h = hostilePeds(15, P.pos);
    if (h > prev.hostiles && now > cd.spot) { cd.spot = now + 7; sayFrom(BOLT_LINES.spot); }
    prev.hostiles = h;
    if (now > idleNext) {
      idleNext = now + 40 + Math.random() * 45;
      if (P.mode === 'walk' && h === 0) sayFrom(BOLT_LINES.idle);
    }
    /* hide check: a hostile ped breathing down Bolt's neck */
    if (hideT <= 0 && hostilePeds(4.5, bpos) > 0) {
      hideT = 1.8;
      if (now > cd.hide) { cd.hide = now + 9; sayFrom(BOLT_LINES.hide, true); }
    }
  }

  function boltUpdate(dt) {
    bolt.visible = boltOn;
    if (!boltOn) return;
    var P = ctx.player, pp = ppos(); if (!P || !pp) return;
    if (hideT > 0) hideT -= dt;
    var hiding = hideT > 0;
    canG.visible = hiding;
    body.visible = headG.visible = armL.visible = armR.visible = belly.visible = bellyLight.visible = !hiding;

    /* anchor: behind-left of Jadon, with a slow putter orbit */
    var fx = Math.sin(P.heading), fz = Math.cos(P.heading);
    var orb = Math.sin(now * 0.35) * 0.55;
    var wx = pp.x - fx * 1.5 + fz * (0.95 + orb) + Math.sin(now * 0.7) * 0.25;
    var wz = pp.z - fz * 1.5 - fx * (0.95 + orb) + Math.cos(now * 0.53) * 0.25;
    var dx = wx - bpos.x, dz = wz - bpos.z, d = Math.hypot(dx, dz);
    if (d > 45) {                       /* the great catch-up: he was in the backpack */
      bpos.x = wx; bpos.z = wz; bSpeed = 0;
      sfx('pop', 0.7);
      if (now > cd.catchup) { cd.catchup = now + 60; sayFrom(BOLT_LINES.catchup); }
      d = 0;
    }
    var spd = d > 8 ? 15 : clamp(d * 2.4, 0, 5.6);
    if (hiding) spd = Math.min(spd, 6.5);   /* a trash can in a hurry is still a trash can */
    if (d > 0.03) {
      var st = Math.min(d, spd * dt);
      bpos.x += dx / d * st; bpos.z += dz / d * st;
      bHeading = lerpAng(bHeading, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
      bSpeed += (spd - bSpeed) * (1 - Math.exp(-8 * dt));
    } else bSpeed += (0 - bSpeed) * (1 - Math.exp(-8 * dt));
    bpos.y += ((groundY(bpos.x, bpos.z)) - bpos.y) * (1 - Math.exp(-14 * dt));
    bolt.rotation.y = bHeading;
    boltIn.position.y = 0.05 * Math.sin(now * 2.7) + (hiding ? -0.16 : 0);
    boltIn.rotation.x = clamp(bSpeed * 0.012, 0, 0.16);
    boltIn.rotation.z = Math.sin(now * 1.9) * 0.02;
    /* arms: lazy wave, frantic when zooming */
    var wv = Math.sin(now * (bSpeed > 8 ? 14 : 3.2)) * (bSpeed > 8 ? 0.7 : 0.22);
    armL.rotation.x = wv; armR.rotation.x = -wv;
    /* the eye tracks Jadon, or the nearest bad guy when hiding */
    var lx = clamp((pp.x - bpos.x) * 0.02, -0.03, 0.03), ly = 0.01;
    eyeG.position.x += (lx - eyeG.position.x) * 0.2;
    eyeG.position.y += ((0.05 + ly) - eyeG.position.y) * 0.2;
    blinkT -= dt;
    if (blinkT <= 0) { blinkT = 2.2 + Math.random() * 3; }
    var bl = blinkT < 0.12 ? 0.15 : 1;
    eyeWhite.scale.y = bl; iris.visible = pupil.visible = bl > 0.5;
    TIP.emissiveIntensity = (Math.sin(now * 4) > 0.4) ? 1.6 : 0.25;
    boltTriggers(dt);
  }

  function toggleBolt() {
    boltOn = !boltOn;
    persist();
    if (boltOn) {
      var pp = ppos();
      if (pp) { bpos.set(pp.x + 1.2, groundY(pp.x + 1.2, pp.z + 1), pp.z + 1); }
      sayFrom(BOLT_LINES.on, true);
    }
    return boltOn;
  }

  /* ================================================================
     DAD RESCUE — triggers, targets, healing, effects
     ================================================================ */
  var R = { active: false, cdUntil: loadCdUntil(), fightLock: false, toppedKo: false, startedAt: 0, doneAt: -99, urgent: false };
  var trigT = 0, lastHurtAt = -99, prevHp = -1, prevKo = 0;

  function lowHpDanger() {
    var P = ctx.player; if (!P) return false;
    return P.hp > 0 && P.hp <= P.maxHp * LOW_HP_K;
  }
  function threatNear(range) {
    var P = ctx.player; if (!P) return false;
    if (hostilePeds(range, P.pos) > 0) return true;
    if (missions && missions.activeId && missions.activeId()) return true;
    if (!peds || !peds.list) return false;
    for (var i = 0; i < peds.list.length; i++) {
      var p = peds.list[i];
      if (p.anger >= 0.75 && p.state !== 'down' && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) <= range * 0.7) return true;
    }
    return false;
  }

  var targetBuf = [];
  function snapshotTargets() {
    targetBuf.length = 0;
    var P = ctx.player; if (!P || !peds || !peds.list) return targetBuf;
    var scored = [];
    for (var i = 0; i < peds.list.length; i++) {
      var p = peds.list[i];
      if (p.state === 'down' || p.state === 'held' || p.state === 'flying' || p.state === 'getup') continue;
      if (p.state !== 'chase' && p.state !== 'fight' && p.anger < 0.75) continue;
      var d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z);
      if (d <= 21) scored.push({ x: p.pos.x, z: p.pos.z, d: d });
    }
    scored.sort(function (a, b) { return a.d - b.d; });
    for (var k = 0; k < scored.length && k < 6; k++) targetBuf.push({ x: scored[k].x, z: scored[k].z });
    return targetBuf;
  }

  function bonkAt(x, z) {
    var n = 0;
    if (peds && peds.list) {
      var best = null, bd = 2.8;
      for (var i = 0; i < peds.list.length; i++) {
        var p = peds.list[i];
        if (p.state === 'down' || p.state === 'held' || p.state === 'flying') continue;
        var d = Math.hypot(p.pos.x - x, p.pos.z - z);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) { peds.getHit(best, 80, dad ? dad.pos : best.pos, 'slap'); n++; }
    }
    if (missions && missions.rescueBonkAt) { try { n += missions.rescueBonkAt(x, z, 3.4) || 0; } catch (e) {} }
    return n;
  }

  function applyHeal() {
    var P = ctx.player; if (!P) return;
    P.hp = P.maxHp;
    if (P.ko > 0) P.ko = 0;
    P.hurt = 0;
    sfx('heal', 0.9); sfx('eat', 0.7);
    if (ctx.hud && ctx.hud.floatText) { center.set(P.pos.x, P.pos.y + 1.6, P.pos.z); ctx.hud.floatText(center, 'FULL HEALTH!', '#7CFF8A'); }
    if (opts.renderStats) { try { opts.renderStats(); } catch (e) {} }
  }

  /* --- effects: speed streaks, dust, the Dad Snack pack --- */
  function makePool(n, build) {
    var pool = [];
    for (var i = 0; i < n; i++) { var o = build(i); o.life = 0; o.max = 1; o.mesh.visible = false; if (scene) scene.add(o.mesh); pool.push(o); }
    return pool;
  }
  var streakPool = makePool(low ? 5 : 9, function () {
    var m = new T.Mesh(new T.PlaneGeometry(1.7, 0.07), new T.MeshBasicMaterial({ color: 0xCFE8FF, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    return { mesh: m, vx: 0, vz: 0 };
  });
  var dustPool = makePool(low ? 6 : 12, function () {
    var m = new T.Mesh(new T.SphereGeometry(0.3, 8, 6), new T.MeshBasicMaterial({ color: 0xCBB89A, transparent: true, opacity: 0, depthWrite: false }));
    m.scale.y = 0.6;
    return { mesh: m, grow: 0 };
  });
  var pack = new T.Group(); pack.visible = false;
  var packBox = new T.Mesh(new T.BoxGeometry(0.26, 0.17, 0.2), new T.MeshStandardMaterial({ color: 0xFFC93D, emissive: 0xB57F00, emissiveIntensity: 0.55, roughness: 0.4 }));
  pack.add(packBox);
  var crossV = new T.Mesh(new T.BoxGeometry(0.07, 0.19, 0.215), new T.MeshBasicMaterial({ color: 0xFFF6E8 })); pack.add(crossV);
  var crossH = new T.Mesh(new T.BoxGeometry(0.28, 0.07, 0.215), new T.MeshBasicMaterial({ color: 0xFFF6E8 })); pack.add(crossH);
  if (scene) scene.add(pack);

  var dadPrev = new T.Vector3(), dadVel = new T.Vector3();
  var streakT = 0, dustT = 0, dadSpeed = 0;
  function spawnFrom(pool, x, y, z) {
    for (var i = 0; i < pool.length; i++) if (pool[i].life <= 0) { var o = pool[i]; o.mesh.position.set(x, y, z); o.mesh.visible = true; return o; }
    return null;
  }
  function effectsUpdate(dt) {
    var i, o;
    for (i = 0; i < streakPool.length; i++) { o = streakPool[i]; if (o.life > 0) { o.life -= dt; o.mesh.position.x += o.vx * dt; o.mesh.position.z += o.vz * dt; o.mesh.material.opacity = 0.55 * Math.max(0, o.life / o.max); if (o.life <= 0) o.mesh.visible = false; } }
    for (i = 0; i < dustPool.length; i++) { o = dustPool[i]; if (o.life > 0) { o.life -= dt; var k = 1 - Math.max(0, o.life / o.max); o.mesh.scale.set(1 + k * o.grow, 0.6 * (1 + k * o.grow), 1 + k * o.grow); o.mesh.material.opacity = 0.5 * (1 - k); if (o.life <= 0) o.mesh.visible = false; } }
    if (!dad) { pack.visible = false; return; }
    dadVel.subVectors(dad.pos, dadPrev).divideScalar(Math.max(dt, 0.001));
    dadPrev.copy(dad.pos);
    dadSpeed = Math.hypot(dadVel.x, dadVel.z);
    if (R.active && dadSpeed > 11) {
      streakT -= dt; dustT -= dt;
      if (streakT <= 0) {
        streakT = 0.035;
        o = spawnFrom(streakPool, dad.pos.x - dadVel.x * 0.03 + (Math.random() - 0.5) * 0.5, dad.pos.y + 0.7 + Math.random() * 0.8, dad.pos.z - dadVel.z * 0.03 + (Math.random() - 0.5) * 0.5);
        if (o) { o.max = o.life = 0.26; o.vx = -dadVel.x * 0.25; o.vz = -dadVel.z * 0.25; o.mesh.rotation.y = Math.atan2(dadVel.x, dadVel.z) + Math.PI / 2; o.mesh.scale.x = 0.7 + dadSpeed * 0.03; }
      }
      if (dustT <= 0) {
        dustT = 0.07;
        o = spawnFrom(dustPool, dad.pos.x + (Math.random() - 0.5) * 0.4, dad.pos.y + 0.16, dad.pos.z + (Math.random() - 0.5) * 0.4);
        if (o) { o.max = o.life = 0.5; o.grow = 1.4; }
      }
    }
    /* the snack pack arcs Dad -> Jadon during the handoff */
    var info = dad.rescueInfo ? dad.rescueInfo() : null;
    if (R.active && info && info.phase === 'handoff' && ctx.player) {
      var P = ctx.player, k = clamp(info.t / 0.55, 0, 1);
      pack.visible = true;
      pack.position.set(
        dad.pos.x + (P.pos.x - dad.pos.x) * k,
        dad.pos.y + 1.35 + (P.pos.y + 1.15 - (dad.pos.y + 1.35)) * k + Math.sin(k * Math.PI) * 0.85,
        dad.pos.z + (P.pos.z - dad.pos.z) * k
      );
      pack.rotation.y += dt * 7; pack.rotation.x += dt * 3;
      var s = 1 + Math.sin(now * 10) * 0.08; pack.scale.set(s, s, s);
    } else pack.visible = false;
  }
  function dadDustCloud() {
    if (!dad) return;
    for (var i = 0; i < 3; i++) {
      var o = spawnFrom(dustPool, dad.pos.x + (i - 1) * 0.45, dad.pos.y + 0.5 + (i === 1 ? 0.7 : 0.2), dad.pos.z + (Math.random() - 0.5) * 0.3);
      if (o) { o.max = o.life = 0.9; o.grow = 2.6; }
    }
  }

  var hooks = {
    targets: snapshotTargets,
    bonkAt: bonkAt,
    heal: applyHeal,
    onPhase: function (phase) {
      if (phase === 'in') {
        if (opts.banner) { try { opts.banner('DAD INCOMING!', 2300); } catch (e) {} }
        else if (ctx.hud && ctx.hud.toast) ctx.hud.toast('DAD INCOMING!', 2300);
        sfx('win', 0.45);
      } else if (phase === 'out') {
        dadDustCloud();
      } else if (phase === 'done') {
        R.active = false;
        R.cdUntil = Date.now() + RESCUE_CD_MS;
        R.fightLock = true; R.doneAt = now;
        persist();
      }
    }
  };

  function gatesOpen(isKo) {
    var P = ctx.player; if (!P || !dad) return false;
    if (R.active || (dad.rescueActive && dad.rescueActive())) return false;
    if (Date.now() < R.cdUntil || R.fightLock) return false;
    if (dad.duelActive && dad.duelActive()) return false;
    if (dad.rangeActive && dad.rangeActive()) return false;
    if (dad.panelOpen && dad.panelOpen()) return false;
    if (opts.matchActive && opts.matchActive()) return false;
    if (opts.uiBlocked && opts.uiBlocked()) return false;
    if (P.mode !== 'walk') return false;
    if (isKo && P.ko <= 0) return false;
    if (isKo) {
      var dd = Math.hypot(dad.pos.x - P.pos.x, dad.pos.z - P.pos.z);
      if (dd > 130) return false;   /* beyond that even Dad's urgent sprint can't beat the respawn */
      return threatNear(26) || (now - lastHurtAt < 6) || !!(missions && missions.activeId && missions.activeId());
    }
    return threatNear(19) || (now - lastHurtAt < 4);
  }

  function tryStart(isKo) {
    if (!gatesOpen(isKo)) return false;
    var P = ctx.player;
    R.urgent = !!isKo;
    if (isKo) topUpKo();
    if (!dad.beginRescue || !dad.beginRescue(hooks, isKo)) { R.urgent = false; return false; }
    R.active = true; R.toppedKo = isKo; R.startedAt = now;
    dadPrev.copy(dad.pos);
    return true;
  }
  function topUpKo() {
    var P = ctx.player; if (!P || !dad || P.ko <= 0) return;
    var dd = Math.hypot(dad.pos.x - P.pos.x, dad.pos.z - P.pos.z);
    var eta = dd > 10 ? dd / (R.urgent ? 36 : 26) : 0.4;
    P.ko = Math.min(6, Math.max(P.ko, eta + 1.9));
  }

  function rescueUpdate(dt) {
    var P = ctx.player; if (!P) return;
    if (prevHp >= 0 && P.hp < prevHp) lastHurtAt = now;
    if (prevKo <= 0 && P.ko > 0) R.koPending = true;   /* latch: the throttle below must never eat a KO */
    prevHp = P.hp; prevKo = P.ko;
    /* the lockout is a post-rescue grace latch: it clears only once Jadon
       is healthy again AND the fight is well past (45 s) — the heal alone
       must not eat it, or "never twice in one fight" would be fiction */
    if (R.fightLock && P.hp > P.maxHp * 0.6 && now - R.doneAt > 45) R.fightLock = false;
    if (R.active) {
      if (P.ko > 0 && !R.toppedKo) { topUpKo(); R.toppedKo = true; }
      if (dad && dad.rescueActive && !dad.rescueActive()) {  /* safety: never wedge */
        R.active = false; R.cdUntil = Date.now() + RESCUE_CD_MS; R.fightLock = true; R.doneAt = now; persist();
      }
      return;
    }
    trigT -= dt;
    if (trigT > 0) return;
    trigT = 0.15;
    if (R.koPending) { R.koPending = false; if (tryStart(true)) return; }
    if (lowHpDanger()) tryStart(false);
  }

  /* ================= frame ================= */
  function update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    now += dt;
    rescueUpdate(dt);
    boltUpdate(dt);
    effectsUpdate(dt);
  }

  function dispose() {
    [bolt, pack].forEach(function (g) { if (g.parent) g.parent.remove(g); });
    streakPool.concat(dustPool).forEach(function (o) { if (o.mesh.parent) o.mesh.parent.remove(o.mesh); });
  }

  if (dad) dadPrev.copy(dad.pos);
  var api = {
    update: update,
    toggleBolt: toggleBolt,
    boltOn: function () { return boltOn; },
    boltState: function () { return { on: boltOn, hiding: hideT > 0, speed: bSpeed }; },
    boltGroup: bolt, boltPos: bpos,
    rescueActive: function () { return R.active; },
    rescueState: R,
    lines: BOLT_LINES,
    /* test + integrator seams */
    _tryStart: tryStart, _gatesOpen: gatesOpen, _bonkAt: bonkAt, _targets: snapshotTargets,
    dispose: dispose
  };
  return api;
}
