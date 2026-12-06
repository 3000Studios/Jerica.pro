/* Jadon's City: Challenge Modes (Wave 3 Systems).
   Two sibling systems to the Bonk Challenge (jadon-city.js startBonk):

   (a) DELIVERY DASH — grab a pizza at the Pizza Palace door, follow the GPS
       route to another landmark before the countdown runs out. Driving or
       walking (or Rocket) all count. Best seconds-left per route pair is
       saved under SAVE.data.super.challenges.deliveryBest.

   (b) STUNT SCORE — always-on passive scoring while you play (never during
       a delivery run): big air, flips, trampoline boings, near misses and
       drifts build a "run" that banks into coins after 4 s of no new points.
       All-time best lives at SAVE.data.super.challenges.stuntBest.

   House rules honoured here:
   - ES module factory: createChallenges(ctx, hooks).
   - ctx = { THREE, scene, camera, quality, layout, solids, groundY, audio,
             player (live P), hud: { toast, floatText, bubble }, time() }.
   - hooks (all optional, every call is defensive):
       save()        -> the SAVE object (SAVE.data is the persistent bag)
       markDirty()   -> schedule a save write
       renderStats() -> refresh the coin/gem HUD
       setRoute(target, label) / clearRoute()   GPS route (integrator adapter)
       input()       -> this frame's input state (interact edge, handbrake…)
       cityNear()    -> the city's current Use-prompt target, or null. The
                        integrator returns null at the Pizza Palace door so
                        the delivery prompt owns the Use button there (see
                        PATCHES.md); any other non-null value blocks starting.
       traffic()     -> the TRAFFIC array ({x, z, speed, …})
       car()         -> { C, CAR } (or a bare C) for drive state
       uiBlocked()   -> true while any panel is open (timers pause)
       avatarGroup() -> optional avatar THREE.Group; when absent the package
                        floats above Jadon's head instead of riding his back.
   - Persistent state lives under SAVE.data.super.* and is created
     defensively at runtime; jadon-save.js is never edited.
   - No per-frame allocations in update(): all state is preallocated fields,
     module-scope temps only.
   - Timers pause while hooks.uiBlocked() is true or the player is KO'd.
   - Kid-safe: nobody gets hurt, the pizza is only ever "still warm-ish".
*/
import * as THREE from 'three';

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

/* tuning */
var DELIVERY_BASE_S = 25;        // countdown = dist / DELIVERY_DIST_DIV + this
var DELIVERY_DIST_DIV = 6;
var DELIVERY_COOLDOWN_S = 10;
var DELIVERY_REWARD_BASE = 12;   // coins = base + ceil(seconds left)
var DELIVERY_CONSOLATION = 2;
var START_RADIUS = 5.5;          // how close to the Pizza Palace door starts a run
var ARRIVE_WALK = 8, ARRIVE_DRIVE = 15;
var STUNT_BANK_IDLE_S = 4;
var STUNT_FLOAT_GAP_S = 0.8;
var AIR_MIN_S = 0.7;
var NEAR_MISS_R = 3.5, NEAR_MISS_MIN_R = 2.1, NEAR_MISS_SPEED = 10;
var DRIFT_MIN_SPEED = 8, DRIFT_CHUNK_S = 0.5, DRIFT_PTS = 15;
var TIMEOUT_LINES = [
  'The pizza is still warm-ish. The customer shrugs happily.',
  'Slightly late! The pizza is now officially a tomorrow-pizza. Still tasty.',
  'The cheese slid a bit, but nobody minds. Pizza is pizza.'
];

export function createChallenges(ctx, hooks) {
  hooks = hooks || {};
  var T = (ctx && ctx.THREE) || THREE;
  var scene = ctx ? ctx.scene : null;
  var P = ctx ? ctx.player : null;
  var hud = (ctx && ctx.hud) || {};
  var audio = (ctx && ctx.audio) || null;
  var L = (ctx && ctx.layout) || null;

  /* ---------- tiny defensive hook wrappers ---------- */
  function sfx(name, opts) {
    if (!audio || !audio.sfx) return false;
    try { return audio.sfx(name, opts) !== false; } catch (e) { return false; }
  }
  function toast(msg, ms) { if (hud.toast) { try { hud.toast(msg, ms); } catch (e) {} } }
  function floatText(pos, text, color) { if (hud.floatText) { try { hud.floatText(pos, text, color); } catch (e) {} } }
  function bubble(pos, text, ms) { if (hud.bubble) { try { hud.bubble(pos, text, ms); } catch (e) {} } }
  function uiBlocked() { try { return hooks.uiBlocked ? !!hooks.uiBlocked() : false; } catch (e) { return false; } }
  function markDirty() {
    try { if (hooks.markDirty) { hooks.markDirty(); return; } } catch (e) {}
    try { var s = saveObj(); if (s && s.markDirty) s.markDirty(); } catch (e) {}
  }
  function renderStats() { try { if (hooks.renderStats) hooks.renderStats(); } catch (e) {} }
  function saveObj() { try { return hooks.save ? hooks.save() : null; } catch (e) { return null; } }
  function input() { try { return hooks.input ? hooks.input() : null; } catch (e) { return null; } }
  function cityNear() { try { return hooks.cityNear ? hooks.cityNear() : null; } catch (e) { return null; } }
  function traffic() { try { return hooks.traffic ? hooks.traffic() : null; } catch (e) { return null; } }
  function carState() {
    try {
      var r = hooks.car ? hooks.car() : null;
      if (!r) return null;
      return r.C || (typeof r.speed === 'number' ? r : null);
    } catch (e) { return null; }
  }
  function setRoute(target, label) { try { if (hooks.setRoute) hooks.setRoute(target, label); } catch (e) {} }
  function clearRoute() { try { if (hooks.clearRoute) hooks.clearRoute(); } catch (e) {} }

  /* ---------- persistent state: SAVE.data.super.challenges ---------- */
  var fallbackSuper = null;   // used only when no save exists at all
  function superBag() {
    var s = saveObj();
    var d = s && s.data;
    if (!d || typeof d !== 'object') {
      if (!fallbackSuper) fallbackSuper = {};
      return fallbackSuper;
    }
    if (!d.super || typeof d.super !== 'object') d.super = {};
    return d.super;
  }
  function challengesBag() {
    var sup = superBag();
    if (!sup.challenges || typeof sup.challenges !== 'object') sup.challenges = {};
    var c = sup.challenges;
    if (!c.deliveryBest || typeof c.deliveryBest !== 'object') c.deliveryBest = {};
    if (typeof c.stuntBest !== 'number' || !(c.stuntBest >= 0)) c.stuntBest = 0;
    return c;
  }

  /* ---------- places (landmarks) ---------- */
  function places() {
    var list = null;
    try { list = hooks.places ? hooks.places() : null; } catch (e) { list = null; }
    if (!list && ctx && ctx.places) list = ctx.places;
    if (!list && L) {
      try {
        if (typeof L.landmarkList === 'function') list = L.landmarkList();
        else if (typeof L.plan === 'function') list = L.plan().landmarks;
        else if (L.landmarks) list = L.landmarks;
      } catch (e) { list = null; }
    }
    return list || [];
  }
  function entranceOf(pl) {
    if (!pl) return null;
    var e = pl.entrance || pl.door || null;
    if (e && typeof e.x === 'number' && typeof e.z === 'number') return e;
    if (typeof pl.x === 'number' && typeof pl.z === 'number') return { x: pl.x, z: pl.z };
    return null;
  }
  function findPlace(kind) {
    var list = places();
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].kind === kind) return list[i];
    return null;
  }
  function groundY(x, z) {
    try { return ctx && ctx.groundY ? (ctx.groundY(x, z) || 0) : 0; } catch (e) { return 0; }
  }

  /* ---------- DOM chips (guarded; the integrator adds the elements) ---------- */
  function el(id) {
    try {
      if (typeof document === 'undefined' || !document.getElementById) return null;
      return document.getElementById(id);
    } catch (e) { return null; }
  }

  /* ================================================================
     DELIVERY DASH
     ================================================================ */
  var pizzaPlace = findPlace('pizza');
  var pizzaDoor = entranceOf(pizzaPlace);

  /* start marker: a spinning pizza box on a little post + a soft ring.
     Built once; hidden while a run is active or on cooldown. */
  var marker = null, markerBox = null;
  function buildMarker() {
    if (!scene || !pizzaDoor) return;
    marker = new T.Group();
    marker.name = 'deliveryDashMarker';
    var post = new T.Mesh(
      new T.CylinderGeometry(0.06, 0.08, 1.1, 8),
      new T.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.7 })
    );
    post.position.y = 0.55; marker.add(post);
    markerBox = new T.Mesh(
      new T.BoxGeometry(0.95, 0.22, 0.95),
      new T.MeshStandardMaterial({ color: 0xffa24a, roughness: 0.45, emissive: 0x903c00, emissiveIntensity: 0.55 })
    );
    markerBox.position.y = 1.35; markerBox.castShadow = true; marker.add(markerBox);
    var lid = new T.Mesh(
      new T.BoxGeometry(0.8, 0.05, 0.8),
      new T.MeshStandardMaterial({ color: 0xffe3b3, roughness: 0.5 })
    );
    lid.position.y = 0.14; markerBox.add(lid);
    var ring = new T.Mesh(
      new T.RingGeometry(1.15, 1.45, 28).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0xffa24a, transparent: true, opacity: 0.55, depthWrite: false, side: T.DoubleSide, toneMapped: false })
    );
    ring.position.y = 0.06; ring.renderOrder = 2; marker.add(ring);
    marker.position.set(pizzaDoor.x, groundY(pizzaDoor.x, pizzaDoor.z), pizzaDoor.z);
    scene.add(marker);
  }

  /* the package: a taped-up box. If the integrator hands us the avatar group
     it rides on Jadon's back; otherwise (the base CTX exposes no avatar) it
     floats above his head with a bob — see REPORT.md. */
  var pkg = null, pkgOnAvatar = false;
  function buildPackage() {
    pkg = new T.Group(); pkg.name = 'deliveryPackage';
    var box = new T.Mesh(
      new T.BoxGeometry(0.46, 0.3, 0.46),
      new T.MeshStandardMaterial({ color: 0xd98d4b, roughness: 0.6 })
    );
    box.castShadow = true; pkg.add(box);
    var tapeMat = new T.MeshStandardMaterial({ color: 0xfff2cf, roughness: 0.5 });
    var tapeA = new T.Mesh(new T.BoxGeometry(0.48, 0.32, 0.1), tapeMat); pkg.add(tapeA);
    var tapeB = new T.Mesh(new T.BoxGeometry(0.1, 0.32, 0.48), tapeMat); pkg.add(tapeB);
    pkg.visible = false;
    var av = null;
    try { av = hooks.avatarGroup ? hooks.avatarGroup() : null; } catch (e) { av = null; }
    if (av && av.add) { av.add(pkg); pkg.position.set(0, 1.02, -0.3); pkgOnAvatar = true; }
    else if (scene) scene.add(pkg);
  }
  buildMarker();
  buildPackage();

  var D = {
    active: false,
    dest: null,            // place object
    destPos: null,         // {x, z} entrance of the destination
    pairKey: '',
    total: 0, left: 0,
    cooldownUntil: 0,
    lastWholeSec: -1,
    promptBubbleAt: -99
  };
  var now = 0;             // module clock: seconds of update() time

  function nearPizza() {
    if (!pizzaDoor || !P || !P.pos) return false;
    if (Math.abs(P.pos.y - groundY(pizzaDoor.x, pizzaDoor.z)) > 4) return false;
    return Math.hypot(P.pos.x - pizzaDoor.x, P.pos.z - pizzaDoor.z) < START_RADIUS;
  }
  function promptVisible() {
    return !D.active && now >= D.cooldownUntil && nearPizza() && !uiBlocked() && !(P && P.ko > 0);
  }

  function startDelivery() {
    if (D.active || !P) return false;
    if (now < D.cooldownUntil) { toast('The Pizza Palace oven needs a breather — one more run in ' + Math.ceil(D.cooldownUntil - now) + 's!'); return false; }
    pizzaPlace = pizzaPlace || findPlace('pizza');
    pizzaDoor = pizzaDoor || entranceOf(pizzaPlace);
    if (!pizzaDoor) { toast('The Pizza Palace is hiding today — no delivery run!'); return false; }
    var list = places(), cands = [];
    for (var i = 0; i < list.length; i++) {
      var pl = list[i];
      if (!pl || pl === pizzaPlace || pl.kind === 'pizza') continue;
      if (entranceOf(pl)) cands.push(pl);
    }
    if (!cands.length) { toast('Nowhere to deliver to right now!'); return false; }
    var dest = cands[Math.floor(Math.random() * cands.length) % cands.length];
    var de = entranceOf(dest);
    var dist = Math.hypot(de.x - pizzaDoor.x, de.z - pizzaDoor.z);
    D.dest = dest;
    D.destPos = { x: de.x, z: de.z };
    D.pairKey = 'pizza>' + (dest.id || dest.kind || dest.name || 'somewhere');
    D.total = dist / DELIVERY_DIST_DIV + DELIVERY_BASE_S;
    D.left = D.total;
    D.lastWholeSec = -1;
    D.active = true;
    if (pkg) pkg.visible = true;
    if (marker) marker.visible = false;
    setRoute(
      { x: de.x, z: de.z, name: dest.name || 'the delivery spot', kind: dest.kind || '', id: dest.id || '', color: dest.color || '#FFA24A', entrance: { x: de.x, z: de.z } },
      'Delivery: ' + (dest.name || 'somewhere tasty')
    );
    sfx('ding');
    toast('DELIVERY DASH! Take this pizza to ' + (dest.name || 'the customer') + ' — ' + Math.ceil(D.left) + ' seconds!', 3600);
    floatText(P.pos, 'HOT PIZZA!', '#FFA24A');
    return true;
  }

  function endDelivery() {
    D.active = false;
    D.cooldownUntil = now + DELIVERY_COOLDOWN_S;
    if (pkg) pkg.visible = false;
    if (marker) marker.visible = true;
    clearRoute();
    hideDeliveryHud();
  }

  function winDelivery() {
    var leftAtWin = D.left;
    var reward = DELIVERY_REWARD_BASE + Math.ceil(leftAtWin);
    P.coins = (P.coins | 0) + reward;
    var bag = challengesBag();
    var prev = bag.deliveryBest[D.pairKey];
    var isBest = typeof prev !== 'number' || leftAtWin > prev;
    if (isBest) bag.deliveryBest[D.pairKey] = Math.round(leftAtWin * 10) / 10;
    markDirty(); renderStats();
    sfx('win');
    floatText(P.pos, 'Delivered! +' + reward + ' coins', '#7CFF8A');
    toast(isBest && typeof prev === 'number'
      ? 'Pizza delivered with ' + Math.ceil(leftAtWin) + 's to spare — new best for this route!'
      : 'Pizza delivered with ' + Math.ceil(leftAtWin) + 's to spare! +' + reward + ' coins', 3600);
    endDelivery();
  }

  function timeoutDelivery() {
    P.coins = (P.coins | 0) + DELIVERY_CONSOLATION;
    markDirty(); renderStats();
    sfx('ding', { vol: 0.5 });
    floatText(P.pos, 'Still warm-ish +' + DELIVERY_CONSOLATION, '#FFD23F');
    toast(TIMEOUT_LINES[Math.floor(Math.random() * TIMEOUT_LINES.length) % TIMEOUT_LINES.length], 3600);
    endDelivery();
  }

  /* delivery HUD chip (#deliveryHud in the integrator's HTML hunk) */
  function showDeliveryHud() {
    var h = el('deliveryHud'); if (!h) return;
    h.hidden = false;
    var t = el('deliveryText');
    if (t) t.textContent = '🍕 To ' + (D.dest && D.dest.name ? D.dest.name : 'the customer');
    var tm = el('deliveryTime');
    if (tm) tm.textContent = Math.max(0, Math.ceil(D.left)) + 's';
  }
  function hideDeliveryHud() { var h = el('deliveryHud'); if (h) h.hidden = true; }
  function showPromptChip(show) {
    var c = el('deliveryPrompt'); if (c) { c.hidden = !show; return !!c; }
    return false;
  }

  function deliveryUpdate(dt, blocked) {
    /* marker idle animation (runs even while panels are open) */
    if (marker) {
      marker.visible = !D.active;
      if (markerBox) { markerBox.rotation.y += dt * 1.8; markerBox.position.y = 1.35 + Math.sin(now * 2.2) * 0.08; }
    }
    /* package follows Jadon (floating fallback path) */
    if (pkg && pkg.visible && !pkgOnAvatar && P && P.pos) {
      pkg.position.set(P.pos.x, P.pos.y + 2.25 + Math.sin(now * 3) * 0.07, P.pos.z);
      pkg.rotation.y += dt * 2.4;
    }
    if (blocked) { if (D.active) showDeliveryHud(); return; }

    if (!D.active) {
      /* start prompt: our own chip, and the interact edge — but only when
         the city has no other Use target (hooks.cityNear() contract). */
      var show = promptVisible();
      if (!showPromptChip(show) && show && now - D.promptBubbleAt > 2.6 && marker) {
        D.promptBubbleAt = now;
        bubble(marker.position, 'DELIVERY DASH! Press Use for a hot pizza run!', 2400);
      }
      if (show) {
        var inp = input();
        if (inp && inp.interact && !cityNear()) startDelivery();
      }
      return;
    }

    /* active run: countdown (already un-paused — blocked returned above) */
    D.left -= dt;
    var whole = Math.ceil(D.left);
    if (whole !== D.lastWholeSec) { D.lastWholeSec = whole; showDeliveryHud(); if (whole <= 5 && whole > 0) sfx('ui', { vol: 0.35 }); }
    if (D.left <= 0) { timeoutDelivery(); return; }
    var rad = P.mode === 'drive' ? ARRIVE_DRIVE : ARRIVE_WALK;
    if (Math.hypot(P.pos.x - D.destPos.x, P.pos.z - D.destPos.z) < rad) winDelivery();
  }

  /* ================================================================
     STUNT SCORE (passive; never while a delivery is active)
     ================================================================ */
  var S = {
    run: 0,                 // points in the current un-banked run
    lastPointAt: -99,
    sessionBest: 0,
    /* previous-frame state (preallocated, no per-frame allocation) */
    wasGround: true,
    airT: 0,
    flipSeen: false,
    prevVelY: 0,
    driftT: 0,
    driftChunk: 0,
    floatAt: -99,
    pendPts: 0,
    pendLabel: '',
    hudAt: -99
  };

  function stuntAward(pts, label, color) {
    if (pts <= 0) return;
    S.run += pts;
    S.lastPointAt = now;
    if (now - S.floatAt >= STUNT_FLOAT_GAP_S) {
      S.floatAt = now;
      floatText(P.pos, label + ' +' + pts, color || '#7FE3FF');
    } else {
      /* throttled: fold this event into the pending float */
      S.pendPts += pts;
      S.pendLabel = label;
    }
    showStuntHud();
  }
  function flushPendingFloat() {
    if (S.pendPts > 0 && now - S.floatAt >= STUNT_FLOAT_GAP_S) {
      S.floatAt = now;
      floatText(P.pos, S.pendLabel + ' +' + S.pendPts, '#7FE3FF');
      S.pendPts = 0; S.pendLabel = '';
    }
  }
  function showStuntHud() {
    var h = el('stuntHud'); if (!h) return;
    h.hidden = !(S.run > 0);
    var v = el('stuntPts'); if (v) v.textContent = S.run;
  }
  function hideStuntHud() { var h = el('stuntHud'); if (h) h.hidden = true; }

  function bankRun() {
    var pts = S.run;
    S.run = 0; S.driftT = 0; S.driftChunk = 0;
    hideStuntHud();
    if (pts <= 0) return;
    if (pts > S.sessionBest) S.sessionBest = pts;
    var bag = challengesBag();
    var newBest = pts > bag.stuntBest;
    if (newBest) bag.stuntBest = pts;
    var coins = Math.round(pts / 50);
    if (coins > 0) { P.coins = (P.coins | 0) + coins; }
    markDirty(); renderStats();
    if (newBest) sfx('win', { vol: 0.6 });
    toast('Stunt run banked: ' + pts + ' pts!' + (coins > 0 ? ' +' + coins + ' coins' : '') + (newBest ? ' New stunt best!' : ''), 3000);
  }

  function stuntUpdate(dt, blocked) {
    if (blocked || D.active || !P) {
      /* paused (or delivering): freeze the bank timer too by nudging the
         last-point stamp forward, so a panel can't bank your run for you */
      if (S.run > 0) S.lastPointAt += dt;
      return;
    }
    flushPendingFloat();
    var mode = P.mode || 'walk';

    if (mode === 'walk') {
      var onGround = !!P.onGround;
      /* air time: accumulate airborne, score on landing */
      if (!onGround) {
        S.airT += dt;
      } else {
        if (!S.wasGround && S.airT > AIR_MIN_S) {
          stuntAward(Math.round(20 + S.airT * 30), 'BIG AIR', '#FFD23F');
        }
        S.airT = 0;
      }
      S.wasGround = onGround;
      /* backflip / front flip: P.flip rises above 0, award when it completes */
      var flip = P.flip || 0;
      if (flip > 0) S.flipSeen = true;
      else if (S.flipSeen) {
        S.flipSeen = false;
        stuntAward(60, (P.flipDir || 1) > 0 ? 'BACKFLIP' : 'FRONT FLIP', '#FF9F1C');
      }
      /* trampoline bounce: vertical velocity snaps up to trampoline speed */
      var vy = P.vel ? P.vel.y : 0;
      if (S.prevVelY < 8 && vy >= 15) stuntAward(30, 'TRAMPOLINE BOING', '#7CFF8A');
      S.prevVelY = vy;
    } else {
      S.wasGround = true; S.airT = 0; S.flipSeen = false;
      S.prevVelY = P.vel ? P.vel.y : 0;
    }

    if (mode === 'drive') {
      var C = carState();
      var inp2 = input();
      var speed = C ? (C.speed || 0) : 0;
      var aSpeed = Math.abs(speed);
      /* near miss: fast pass close to a traffic car, no contact (the band
         starts outside the cars' bump radius, so a score here means the
         driveStep collision shove never fired) */
      if (aSpeed > NEAR_MISS_SPEED) {
        var cars = traffic();
        if (cars) {
          for (var i = 0; i < cars.length; i++) {
            var tc = cars[i];
            if (!tc || typeof tc.x !== 'number') continue;
            var d = Math.hypot(P.pos.x - tc.x, P.pos.z - tc.z);
            if (d < NEAR_MISS_R && d > NEAR_MISS_MIN_R && now - (tc._nmAt || -99) > 2) {
              tc._nmAt = now;
              stuntAward(25, 'NEAR MISS', '#FF7AC6');
              break;   // one near miss per frame is plenty
            }
          }
        }
      }
      /* drift: handbrake held, moving fast, actually steering */
      var steering = (C && Math.abs(C.steer || 0) > 0.1) || (inp2 && Math.abs(inp2.moveX || 0) > 0.35);
      if (inp2 && inp2.handbrakeHeld && aSpeed > DRIFT_MIN_SPEED && steering) {
        S.driftT += dt; S.driftChunk += dt;
        if (S.driftChunk >= DRIFT_CHUNK_S) {
          S.driftChunk -= DRIFT_CHUNK_S;
          stuntAward(DRIFT_PTS, 'DRIFT', '#3DD7FF');
        }
      } else { S.driftT = 0; S.driftChunk = 0; }
    }

    /* banking: 4 s with no new points cashes the run in */
    if (S.run > 0 && now - S.lastPointAt >= STUNT_BANK_IDLE_S) bankRun();
    if (S.run > 0 && now - S.hudAt > 0.25) { S.hudAt = now; showStuntHud(); }
  }

  /* ================================================================
     frame entry
     ================================================================ */
  function update(dt) {
    if (!(dt > 0) || !P) return;
    now += dt;
    var blocked = uiBlocked() || (P.ko > 0);
    deliveryUpdate(dt, blocked);
    stuntUpdate(dt, blocked);
  }

  return {
    update: update,
    /* delivery */
    startDelivery: startDelivery,
    cancelDelivery: function () { if (D.active) { toast('Delivery cancelled — the pizza goes back in the oven.'); endDelivery(); } },
    tryStart: function () { return promptVisible() && !cityNear() ? startDelivery() : false; },
    promptVisible: promptVisible,
    isDeliveryActive: function () { return D.active; },
    deliveryState: function () {
      return {
        active: D.active,
        dest: D.dest ? { id: D.dest.id || '', kind: D.dest.kind || '', name: D.dest.name || '', x: D.destPos.x, z: D.destPos.z } : null,
        pairKey: D.pairKey,
        total: D.total,
        timeLeft: Math.max(0, D.left),
        cooldownLeft: Math.max(0, D.cooldownUntil - now)
      };
    },
    /* stunt */
    stuntState: function () {
      var bag = challengesBag();
      return { run: S.run, sessionBest: S.sessionBest, best: bag.stuntBest };
    },
    bankNow: bankRun,
    /* visuals (for QA / integrator checks) */
    marker: marker,
    packageMesh: pkg,
    packageOnAvatar: pkgOnAvatar
  };
}
