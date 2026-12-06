/* Jadon's City — THE DAD SUMMON (Dadsummon piece, 2026-12-05).
   The Boss's signature set piece. A secret gesture — THREE-FINGER TAP,
   three times in a row — summons Dad:

     1. The radio cuts to "The Room Gets Cold" (Cruise Mix).
     2. A HELICOPTER flies in and hovers over the street.
     3. Dad ZIPLINES down.
     4. He hands Jadon TWO DUAL-WIELD MINI UZIS (jadon-gear's dual gift:
        both hands, double fire rate, gift ammo — lasts the event plus a
        timed bonus, then the rack reverts exactly as it was).
     5. Dad unlimbers the BIG FOAM GATLING and lays out every bad guy in
        the area — real paint balls through the real paint system (peds
        take the real paintHit → dizzy path; mission bad guys take their
        own rescueBonkAt lieDown; Grumble gets sprayed into a giggle and
        runs off) — while hollering the Boss's lines at full volume.
     6. Area clear: Dad grabs the rope, climbs back up, catches his
        helicopter and flies out with a parting line.

   Dad stays no-sell throughout (his module refuses to start mid-duel /
   contest / bee / rescue, and nothing here touches his damage paths —
   he has none). PG-13 paint-and-darts only: stars and giggles, nobody
   gets hurt. Rules: on foot in free roam only (no mission, no match, no
   panel), host-only in multiplayer, 10-minute persisted cooldown.

   Equivalent triggers (the gesture tracker's other doors):
   - controller: LB+RB clicked together, three times (jadon-input's
     `summon` edge);
   - keyboard: H (for Helicopter) tapped three times.
   The gesture itself is documented for grown-ups on the Parents page;
   How to Play only carries a rumor.

   This module owns: the gesture tracker, the helicopter, the target
   snapshot and the radio cut. Dad's body (zipline, gift, gatling,
   climb) lives in jadon-dad.js behind beginSummon(hooks), exactly the
   way the rescue piece split its labour. */

import * as T from 'three';

var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }

export var SUMMON_CD_S = 600;        /* 10 minutes between summons */
export var DUAL_GIFT_S = 90;         /* dual-Uzi gift: the event + a timed bonus */
export var SUMMON_RADIUS = 34;       /* the clear-out area around Jadon */
var COLD_TRACK = 'The Room Gets Cold';

/* ================= the gesture tracker (pure, tested) =================
   Three pulses, each no more than GAP_S after the previous, all inside
   WINDOW_S. A pulse is: one quick three-finger tap (touch), one LB+RB
   chord (pad), or one H tap (keyboard). Fires once, then needs a fresh
   triple — holding or mashing extra fingers never double-fires. */
export function createGestureTracker(opts) {
  opts = opts || {};
  var NEED = opts.need || 3, GAP = opts.gap || 1.15, WINDOW = opts.window || 2.6;
  var times = [];
  function prune(t) { while (times.length && t - times[0] > WINDOW) times.shift(); }
  var api = {
    /* one pulse at time t (seconds, any clock). Returns true exactly on
       the pulse that completes the gesture. */
    pulse: function (t) {
      prune(t);
      if (times.length && t - times[times.length - 1] > GAP) times.length = 0;
      times.push(t);
      if (times.length >= NEED) { times.length = 0; return true; }
      return false;
    },
    /* a touch tap: fingerCount simultaneous fingers, held for durMs.
       Only a quick tap of 3+ fingers counts. */
    touchTap: function (fingers, durMs, t) {
      if (fingers < 3 || durMs > 450) return false;
      return api.pulse(t);
    },
    count: function (t) { prune(t); return times.length; },
    reset: function () { times.length = 0; }
  };
  return api;
}

/* ================= the summon ================= */
export function createDadSummon(ctx, hooks) {
  hooks = hooks || {};
  var T3 = ctx.THREE || T;
  var scene = ctx.scene, P = ctx.player, audio = ctx.audio;
  var doc = typeof document !== 'undefined' ? document : null;

  function dad() { return hooks.dad ? hooks.dad() : null; }
  function radio() { return hooks.radio ? hooks.radio() : null; }
  function gear() { return hooks.gear ? hooks.gear() : null; }
  function paint() { return hooks.paint ? hooks.paint() : null; }
  function peds() { return hooks.peds ? hooks.peds() : null; }
  function missions() { return hooks.missions ? hooks.missions() : null; }
  function troll() { return hooks.troll ? hooks.troll() : null; }
  function toast(msg, ms) { if (ctx.hud && ctx.hud.toast) ctx.hud.toast(msg, ms); }
  function sfx(name, vol) { if (audio && audio.sfx) { try { audio.sfx(name, { vol: vol == null ? 0.7 : vol }); } catch (e) {} } }
  function groundY(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }

  /* ---------- cooldown (persisted, troll-style) ---------- */
  var LS_KEY = 'jcity.dadsummon';
  function loadCd() {
    try {
      if (ctx.save && ctx.save.data && ctx.save.data.world && ctx.save.data.world.summonCdUntil) return +ctx.save.data.world.summonCdUntil || 0;
    } catch (e) {}
    try { return +localStorage.getItem(LS_KEY) || 0; } catch (e) { return 0; }
  }
  function saveCd(until) {
    try {
      if (ctx.save && ctx.save.data) {
        if (!ctx.save.data.world) ctx.save.data.world = {};
        ctx.save.data.world.summonCdUntil = until;
        if (hooks.markDirty) hooks.markDirty();
      }
    } catch (e) {}
    try { localStorage.setItem(LS_KEY, String(until)); } catch (e) {}
  }
  var cdUntil = loadCd();

  /* ---------- banner + skip chip (module DOM, like the rescue banner) ---------- */
  var bannerEl = null, skipEl = null;
  if (doc) {
    bannerEl = doc.createElement('div');
    bannerEl.className = 'summon-banner'; bannerEl.hidden = true;
    bannerEl.textContent = '🚁 DAD IS COMING!';
    doc.body.appendChild(bannerEl);
    skipEl = doc.createElement('button');
    skipEl.className = 'summon-skip'; skipEl.hidden = true;
    skipEl.textContent = 'Skip ▸';
    skipEl.addEventListener('click', function () { skip(); });
    doc.body.appendChild(skipEl);
  }
  function showChrome(on) {
    if (bannerEl) bannerEl.hidden = !on;
    if (skipEl) skipEl.hidden = !on;
  }

  /* ---------- the helicopter ---------- */
  var heli = buildHeli();
  heli.group.visible = false;
  scene.add(heli.group);
  var H = { mode: 'off', t: 0, x: 0, y: -60, z: 0, hx: 0, hz: 0, hoverY: 0, vx: 0, vz: 0, gone: false, rotor: 0 };
  function buildHeli() {
    var g = new T3.Group();
    var bodyM = new T3.MeshStandardMaterial({ color: 0x2456C8, roughness: 0.42, metalness: 0.25 });
    var stripeM = new T3.MeshStandardMaterial({ color: 0xFF7A1A, roughness: 0.5 });
    var darkM = new T3.MeshStandardMaterial({ color: 0x14181f, roughness: 0.25, metalness: 0.4 });
    var glassM = new T3.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.08, metalness: 0.6 });
    var body = new T3.Mesh(new T3.BoxGeometry(2.0, 1.7, 3.6), bodyM); body.position.y = 0; g.add(body);
    var stripe = new T3.Mesh(new T3.BoxGeometry(2.04, 0.34, 3.64), stripeM); stripe.position.y = -0.28; g.add(stripe);
    var nose = new T3.Mesh(new T3.SphereGeometry(0.98, 14, 10), glassM); nose.position.set(0, 0.08, 1.75); nose.scale.set(1, 0.82, 0.9); g.add(nose);
    var tail = new T3.Mesh(new T3.CylinderGeometry(0.16, 0.3, 3.6, 8).rotateX(Math.PI / 2), bodyM); tail.position.set(0, 0.25, -3.4); g.add(tail);
    var fin = new T3.Mesh(new T3.BoxGeometry(0.12, 1.1, 0.6), stripeM); fin.position.set(0, 0.55, -5.15); g.add(fin);
    var mast = new T3.Mesh(new T3.CylinderGeometry(0.09, 0.09, 0.5, 8), darkM); mast.position.y = 1.05; g.add(mast);
    var rotor = new T3.Group(); rotor.position.y = 1.32;
    var blade1 = new T3.Mesh(new T3.BoxGeometry(7.6, 0.05, 0.42), darkM); rotor.add(blade1);
    var blade2 = new T3.Mesh(new T3.BoxGeometry(0.42, 0.05, 7.6), darkM); rotor.add(blade2);
    g.add(rotor);
    var tailRotor = new T3.Mesh(new T3.BoxGeometry(0.05, 1.3, 0.18), darkM); tailRotor.position.set(0.14, 0.55, -5.15); g.add(tailRotor);
    [-0.85, 0.85].forEach(function (sx) {
      var skid = new T3.Mesh(new T3.CylinderGeometry(0.05, 0.05, 3.0, 6).rotateX(Math.PI / 2), darkM);
      skid.position.set(sx, -1.25, 0); g.add(skid);
      [-0.9, 0.9].forEach(function (sz) {
        var strut = new T3.Mesh(new T3.CylinderGeometry(0.04, 0.04, 0.55, 6), darkM);
        strut.position.set(sx, -1.0, sz); g.add(strut);
      });
    });
    /* the rope: one unit cylinder, scaled/oriented per frame */
    var rope = new T3.Mesh(new T3.CylinderGeometry(0.035, 0.035, 1, 5), new T3.MeshStandardMaterial({ color: 0xFFD21F, roughness: 0.8 }));
    rope.visible = false; g.add(rope);
    /* searchlight pool on the ground */
    var pool = new T3.Mesh(new T3.CircleGeometry(3.4, 20).rotateX(-Math.PI / 2),
      new T3.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.16, blending: T3.AdditiveBlending, depthWrite: false }));
    pool.visible = false; scene.add(pool);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return { group: g, rotor: rotor, tailRotor: tailRotor, rope: rope, pool: pool };
  }
  function heliDoor(out) { out.set(H.x, H.y - 1.15, H.z); return out; }

  /* ---------- targets ---------- */
  /* Snapshot at gatling time: hostile peds + visible mission bad guys +
     Grumble (safe states only). Each entry knows how to report itself
     down. Spray routes through the real systems — see sprayAt(). */
  var targets = [];
  function snapshotTargets() {
    targets.length = 0;
    var pd = peds();
    if (pd && pd.list) {
      for (var i = 0; i < pd.list.length; i++) {
        var p = pd.list[i];
        if (!p || p.state === 'down' || p.state === 'held' || p.state === 'flying') continue;
        if (p.state !== 'chase' && p.state !== 'fight' && (p.anger || 0) < 0.75) continue;
        if (Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > SUMMON_RADIUS) continue;
        targets.push({ kind: 'ped', ref: p, sprayT: 0 });
      }
    }
    var ms = missions();
    if (ms && ms.BAD) {
      Object.keys(ms.BAD).forEach(function (id) {
        var a = ms.BAD[id];
        if (!a || !a.g.visible || a.lieDown) return;
        if (Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) > SUMMON_RADIUS) return;
        targets.push({ kind: 'actor', ref: a, sprayT: 0 });
      });
    }
    var tr = troll();
    if (tr && tr.target && tr.state !== 'CRY' && tr.state !== 'GROW' && tr.state !== 'PICKUP' && tr.state !== 'THROW' && tr.state !== 'FLIGHT') {
      var tp = tr.pos;
      if (tp && Math.hypot(tp.x - P.pos.x, tp.z - P.pos.z) <= SUMMON_RADIUS) targets.push({ kind: 'troll', ref: tr, sprayT: 0 });
    }
    return targets.length;
  }
  function targetPos(t, out) {
    if (t.kind === 'ped') { out.copy(t.ref.center || t.ref.pos); out.y = (t.ref.pos ? t.ref.pos.y : 0) + 1.0; }
    else if (t.kind === 'actor') { out.copy(t.ref.center); }
    else { out.set(t.ref.pos.x, (t.ref.pos.y || 0) + 1.4, t.ref.pos.z); }
    return out;
  }
  function targetDown(t) {
    if (t.kind === 'ped') {
      var p = t.ref;
      return p.state === 'down' || p.state === 'held' || p.state === 'flying' ||
        Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > SUMMON_RADIUS + 14;
    }
    if (t.kind === 'actor') return !!t.ref.lieDown || !t.ref.g.visible;
    var s = t.ref.state;   /* troll: giggled into a run-off, or gone entirely */
    return s === 'RUN_OFF' || s === 'FALL' || s === 'FAREWELL' || s === 'FIZZLE' || s === 'IDLE';
  }
  var _sv = null, _so = null;   /* spray scratch */
  function sprayAt(t) {
    var pt = paint(); if (!pt) return;
    var d = dad(); if (!d) return;
    if (!_sv) { _sv = new T3.Vector3(); _so = new T3.Vector3(); }
    targetPos(t, _sv);
    d.gatlingPos(_so);
    var dx = _sv.x - _so.x, dy = _sv.y - _so.y, dz = _sv.z - _so.z;
    var l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= l; dy /= l; dz /= l;
    for (var i = 0; i < 3; i++) {
      _sv.set(dx + (Math.random() - 0.5) * 0.05, dy + (Math.random() - 0.5) * 0.05, dz + (Math.random() - 0.5) * 0.05).normalize();
      pt.fire(_so, _sv, null, 'me', 1);   /* Dad's paint counts as Jadon's team: the real onPaintHit routes it */
    }
    if (t.kind === 'actor') {
      /* mission actors shrug off ambient paint outside a mission step;
         their own lieDown knockdown is the real dizzy path (the rescue
         piece's seam) — half a second of sustained spray earns it */
      t.sprayT += 0.085 * 3;
      if (t.sprayT > 0.45 && !t.ref.lieDown) {
        var ms = missions();
        if (ms && ms.rescueBonkAt) ms.rescueBonkAt(t.ref.pos.x, t.ref.pos.z, 2.2);
      }
    }
  }
  function currentTarget() {
    for (var i = 0; i < targets.length; i++) if (!targetDown(targets[i])) return targets[i];
    return null;
  }

  /* ---------- the event ---------- */
  var S = { active: false, phase: '', t: 0, radioSaved: null, skip: false };
  var tracker = createGestureTracker();
  var doorV = null;   /* scratch Vector3 for dad hooks */

  function gates() {
    if (S.active) return 'already';
    if (Date.now() < cdUntil) return 'cooldown';
    var d = dad();
    if (!d || d.summonActive()) return 'busy';
    if (P.mode !== 'walk' || P.ko > 0 || P.flyT > 0 || (P.travT || 0) > 0 || P.sitT > 0) return 'notfoot';
    if (hooks.matchActive && hooks.matchActive()) return 'match';
    if (hooks.missionActive && hooks.missionActive()) return 'mission';
    if (hooks.uiBlocked && hooks.uiBlocked()) return 'panel';
    if (hooks.isHost && !hooks.isHost()) return 'guest';
    return null;
  }
  function trySummon() {
    var g = gates();
    if (g === 'cooldown') { toast('Dad is recharging his helicopter. (' + Math.ceil((cdUntil - Date.now()) / 60000) + ' min)', 2600); return false; }
    if (g === 'mission') { toast('Dad is cheering you on — finish this mission first!', 2600); return false; }
    if (g === 'match') { toast('No Dad summons during a paint match!', 2200); return false; }
    if (g === 'notfoot') { toast('The Dad Summon needs two feet on the ground!', 2200); return false; }
    if (g) return false;
    var r = radio();
    S.radioSaved = r && r.savedState ? r.savedState() : null;
    if (r && r.playTrack) r.playTrack('cruise', COLD_TRACK);   /* the room goes cold */
    S.active = true; S.phase = 'heliIn'; S.t = 0; S.skip = false;
    /* the heli comes in over Jadon's shoulder and hovers ahead of him */
    var fx = Math.sin(P.heading), fz = Math.cos(P.heading);
    H.hx = P.pos.x + fx * 9; H.hz = P.pos.z + fz * 9;
    H.hoverY = groundY(H.hx, H.hz) + 13;
    H.x = H.hx + fx * 210; H.z = H.hz + fz * 210; H.y = H.hoverY + 30;
    H.mode = 'in'; H.t = 0; H.gone = false;
    heli.group.visible = true;
    showChrome(true);
    if (bannerEl) bannerEl.textContent = '🚁 DAD IS COMING!';
    sfx('win', 0.6);
    return true;
  }
  function endEvent() {
    S.active = false; S.phase = '';
    showChrome(false);
    cdUntil = Date.now() + SUMMON_CD_S * 1000;
    saveCd(cdUntil);
    var r = radio();
    if (r && r.resumeState && S.radioSaved) r.resumeState(S.radioSaved);
    S.radioSaved = null;
  }
  function cancelEvent(regroupS) {
    S.active = false; S.phase = '';
    showChrome(false);
    H.mode = 'out'; H.t = 0;
    cdUntil = Date.now() + (regroupS || 60) * 1000;
    saveCd(cdUntil);
    var r = radio();
    if (r && r.resumeState && S.radioSaved) r.resumeState(S.radioSaved);
    S.radioSaved = null;
  }
  function skip() {
    if (!S.active) return;
    if (S.phase === 'heliIn') { cancelEvent(60); return; }
    S.skip = true;   /* the gatling wrap-up reads this through areaClear() */
  }

  var dadHooks = {
    anchor: function () { if (!doorV) doorV = new T3.Vector3(); return heliDoor(doorV); },
    ropePos: function () { return { x: H.x, z: H.z }; },
    target: function () {
      var t = currentTarget();
      if (!t) return null;
      if (!doorV) doorV = new T3.Vector3();
      return targetPos(t, doorV);
    },
    spray: function (tgt) {
      var t = currentTarget();
      if (t) sprayAt(t);
    },
    areaClear: function () { return S.skip || !currentTarget(); },
    onGift: function () {
      var g = gear();
      if (g && g.dualGift) g.dualGift(DUAL_GIFT_S);
      toast('DUAL MINI UZIS! Both hands — go go go!', 3200);
      sfx('gem', 0.8);
    },
    onPhase: function (name) {
      if (name === 'gatling') snapshotTargets();
      if (name === 'ride') { H.mode = 'out'; H.t = 0; }   /* Dad is aboard: fly out; gone() ends his ride phase */
      if (name === 'done') {
        if (H.mode === 'hover') { H.mode = 'out'; H.t = 0; }   /* failsafe only (ride normally starts the exit) */
        endEvent();
      }
    },
    gone: function () { return H.gone; }
  };

  /* ---------- gesture sources ---------- */
  var touchPeak = 0, touchT0 = 0;
  var domEl = ctx.renderer && ctx.renderer.domElement ? ctx.renderer.domElement : null;
  if (domEl && domEl.addEventListener) {
    domEl.addEventListener('touchstart', function (e) {
      if (e.touches.length > touchPeak) { if (!touchPeak) touchT0 = performance.now(); touchPeak = e.touches.length; }
    }, { passive: true });
    domEl.addEventListener('touchend', function (e) {
      if (e.touches.length === 0 && touchPeak) {
        var dur = performance.now() - touchT0, peak = touchPeak;
        touchPeak = 0;
        if (tracker.touchTap(peak, dur, performance.now() / 1000)) trySummon();
      }
    }, { passive: true });
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      if (S.active && e.code === 'Escape') { skip(); return; }
      if (e.code === 'KeyH' && tracker.pulse(performance.now() / 1000)) trySummon();
    });
  }

  /* ---------- per-frame ---------- */
  function update(dt) {
    /* pad pulses arrive on the frame input */
    var inp = hooks.input ? hooks.input() : null;
    var nowS = typeof performance !== 'undefined' ? performance.now() / 1000 : (ctx.time ? ctx.time() : 0);
    if (inp && inp.summon && tracker.pulse(nowS)) trySummon();

    /* helicopter flight */
    if (H.mode !== 'off') {
      H.t += dt;
      H.rotor += dt * (H.mode === 'in' || H.mode === 'hover' ? 26 : 18);
      heli.rotor.rotation.y = H.rotor;
      heli.tailRotor.rotation.x = H.rotor * 1.7;
      if (H.mode === 'in') {
        var k = clamp(H.t / 3.6, 0, 1), e = 1 - Math.pow(1 - k, 3);
        H.x = lerp(H.x, H.hx, e * dt * 2.4 + 0.012);
        H.z = lerp(H.z, H.hz, e * dt * 2.4 + 0.012);
        H.y = lerp(H.y, H.hoverY, e * dt * 2.0 + 0.01);
        if (k >= 1 || (Math.hypot(H.hx - H.x, H.hz - H.z) < 1.2 && Math.abs(H.y - H.hoverY) < 0.8)) {
          H.mode = 'hover'; H.t = 0;
          var d = dad();
          if (d && d.beginSummon(dadHooks)) { S.phase = 'event'; if (bannerEl) bannerEl.textContent = '🚁 DAD IS HERE!'; }
          else cancelEvent(60);
        }
      } else if (H.mode === 'hover') {
        H.y = H.hoverY + Math.sin(H.t * 1.7) * 0.35;
        H.x = H.hx + Math.sin(H.t * 0.6) * 0.5;
        H.z = H.hz + Math.cos(H.t * 0.5) * 0.5;
      } else if (H.mode === 'out') {
        H.y += dt * 7;
        H.x += Math.sin(P.heading) * dt * -38;
        H.z += Math.cos(P.heading) * dt * -38;
        if (H.t > 4.2) { H.mode = 'off'; H.gone = true; heli.group.visible = false; heli.pool.visible = false; heli.rope.visible = false; }
      }
      heli.group.position.set(H.x, H.y, H.z);
      heli.group.rotation.y = P.heading + Math.PI;
      /* the light pool tracks the ground under the heli */
      if (H.mode === 'in' || H.mode === 'hover') {
        heli.pool.visible = true;
        heli.pool.position.set(H.x, groundY(H.x, H.z) + 0.06, H.z);
        var ps = 1 + Math.sin(H.t * 9) * 0.05;
        heli.pool.scale.set(ps, ps, ps);
      }
      /* the rope ties the heli door to Dad's hands while he is on it */
      var d2 = dad();
      var onRope = d2 && d2.summonActive && (d2.summonPhase() === 'zip' || d2.summonPhase() === 'climb');
      heli.rope.visible = !!onRope && H.mode === 'hover';
      if (heli.rope.visible && d2) {
        /* Dad hangs from the door (the group's local origin), so the
           rope is a local vertical from the door down to his hands */
        var topY = -1.15, botY = (d2.pos.y + 1.85) - H.y;
        var len = Math.max(0.1, topY - botY);
        heli.rope.scale.set(1, len, 1);
        heli.rope.position.set(0, (topY + botY) / 2, 0);
      }
    }
    if (S.active) S.t += dt;
  }

  return {
    update: update,
    trySummon: trySummon,
    skip: skip,
    tracker: tracker,
    active: function () { return S.active; },
    phase: function () { return S.phase; },
    cooldownLeft: function () { return Math.max(0, Math.ceil((cdUntil - Date.now()) / 1000)); },
    dispose: function () {
      scene.remove(heli.group); scene.remove(heli.pool);
      if (bannerEl) bannerEl.remove();
      if (skipEl) skipEl.remove();
    }
  };
}
