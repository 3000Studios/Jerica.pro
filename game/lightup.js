/* TOWER LIGHT-UP — the plaza celebration event (JC-BUILD T2).
   Mirrors dad.js's visit architecture: a timed, state-machined visit
   by named characters who arrive in vehicles, do their thing, gift
   something real, and leave.

   THE LANDMARK: a plaza fountain east of the tower steps (16, -6) —
   District 1 had no fountain, so this module builds it (basin, water,
   a little crystal on top) and owns its trigger.

   TRIGGER: stand at the fountain and triple-tap (touch, the Train 1
   triple-tap tracker pattern from hud-mode.js) — or press E / tap USE
   at the fountain prompt. Free-roam only: never while the Jeep race
   is running, never while driving, never mid-escort-mission.
   COOLDOWN: 10 minutes, persisted as save.towerEvent.lastAt
   (wall-clock ms — a reload can't reset the party).

   THE EVENT: Chunk + the Funny Five roll in as a three-Jeep convoy
   (jeep.js's buildJeep, reused), park around the fountain, and set
   off the Tower Light-Up: the Jerica Tower crystal flares, a beacon
   beam fires into the sky, everybody bounces. Then the gift: the
   CRYSTAL BOARD — save.decks.crystalBoard = true, the crystal deck
   the skateboard (skateboard.js) reads. Gifted once; later parties
   are just parties. */

/* Relative imports (the customize.js -> shop.js precedent): only pure
   builders are borrowed, so sharing the module with jerica-game's
   versioned instance is safe. Relative paths also keep this module
   importable by the Node test suite. */
import { buildJeep } from './jeep.js';
import { buildFigure } from './missions.js';
import { createTripleTapTracker } from './hud-mode.js';

export var FOUNTAIN = { x: 16, z: -6, r: 1.7 };
export var EVENT_COOLDOWN_MS = 10 * 60 * 1000;
export var TRIGGER_RANGE = 5.5;
export var PARTY_SECONDS = 8;

export function ensureEventSave(save) {
  if (!save.towerEvent || typeof save.towerEvent !== 'object') save.towerEvent = { lastAt: 0, count: 0 };
  if (typeof save.towerEvent.lastAt !== 'number') save.towerEvent.lastAt = 0;
  if (typeof save.towerEvent.count !== 'number') save.towerEvent.count = 0;
  if (!save.decks || typeof save.decks !== 'object') save.decks = {};
  if (typeof save.decks.crystalBoard !== 'boolean') save.decks.crystalBoard = false;
  return save;
}

/* Pure cooldown check — unit-tested. */
export function eventReady(lastAt, nowMs, cooldownMs) {
  if (typeof lastAt !== 'number' || lastAt <= 0) return true;
  return (nowMs - lastAt) >= (cooldownMs || EVENT_COOLDOWN_MS);
}

export function cooldownLeftSec(lastAt, nowMs, cooldownMs) {
  var left = (cooldownMs || EVENT_COOLDOWN_MS) - (nowMs - (lastAt || 0));
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

var CONVOY = [
  { color: '#ffd21f', park: { x: 23, z: -1, heading: 2.6 } },   /* Chunk drives the gold one */
  { color: '#7fd4ff', park: { x: 21, z: -11, heading: 0.7 } },
  { color: '#b6ff42', park: { x: 27, z: -6, heading: 1.8 } }
];
var GUESTS = [
  { name: 'Chunk', color: '#ffd21f', hair: '#ff7a1a', h: 1.3, spot: { x: 13.5, z: -3.5 } },
  { name: 'Bibi', color: '#7fd4ff', hair: '#2a4a7a', h: 1.25, spot: { x: 18.5, z: -3.2 } },
  { name: 'Zip', color: '#b6ff42', hair: '#ff2bd1', h: 1.25, spot: { x: 13.2, z: -8.6 } },
  { name: 'Pip', color: '#ff9ecf', hair: '#7b2fbe', h: 1.2, spot: { x: 18.8, z: -8.8 } },
  { name: 'Nox', color: '#9d4dff', hair: '#141414', h: 1.28, spot: { x: 16, z: -11 } },
  { name: 'Fizz', color: '#00f5ff', hair: '#ff5da2', h: 1.22, spot: { x: 16, z: -1 } }
];
/* waypoints in/out: west street arm -> plaza -> fountain ring */
var PATH_IN = [{ x: -60, z: 0 }, { x: -20, z: 0 }, { x: 8, z: -1 }];
var PATH_OUT = [{ x: 40, z: 0 }, { x: 95, z: 0 }];

function noopApi() {
  return { update: function () {}, get state() { return { phase: 'idle', ready: true }; }, trigger: function () { return false; }, dispose: function () {} };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.THREE || !ctx.G) return noopApi();
    var T = ctx.THREE, G = ctx.G, save = ctx.save || {};
    ensureEventSave(save);
    var scene = G.scene || null;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;

    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }
    function say(msg, ms) { try { if (ctx.toast) ctx.toast(msg, ms); } catch (e) {} }
    function persist() { try { if (ctx.persist) ctx.persist(); } catch (e) {} }
    function dist(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
    function raceActive() {
      try { var j = ctx.modules && ctx.modules.jeep; return !!(j && j.state && j.state.race && j.state.race.active); } catch (e) { return false; }
    }
    function driving() {
      try { var j = ctx.modules && ctx.modules.jeep; return !!(j && j.state && j.state.driving); } catch (e) { return false; }
    }
    function escortActive() {
      try {
        var m = ctx.modules && ctx.modules.missions;
        if (!m || !m.state || !m.state.active || !m.defs) return false;
        for (var i = 0; i < m.defs.length; i++) if (m.defs[i].id === m.state.active) return m.defs[i].pattern === 'escort';
      } catch (e) {}
      return false;
    }

    /* ---------- the fountain ---------- */
    var fountain = null, fountainCrystal = null;
    try {
      if (scene) {
        fountain = new T.Group(); fountain.name = 'plaza-fountain';
        var stone = new T.MeshStandardMaterial({ color: '#9a8ab0', roughness: 0.95 });
        var basin = new T.Mesh(new T.CylinderGeometry(FOUNTAIN.r, FOUNTAIN.r + 0.25, 0.55, 18), stone);
        basin.position.y = 0.27; basin.castShadow = true; fountain.add(basin);
        var water = new T.Mesh(new T.CylinderGeometry(FOUNTAIN.r - 0.15, FOUNTAIN.r - 0.15, 0.1, 18),
          new T.MeshStandardMaterial({ color: '#7fd4ff', roughness: 0.15, metalness: 0.4, emissive: '#2a7ab0', emissiveIntensity: 0.35 }));
        water.position.y = 0.52; fountain.add(water);
        var column = new T.Mesh(new T.CylinderGeometry(0.16, 0.26, 1.1, 10), stone);
        column.position.y = 1.0; column.castShadow = true; fountain.add(column);
        fountainCrystal = new T.Mesh(new T.OctahedronGeometry(0.34),
          new T.MeshStandardMaterial({ color: '#ff8fd0', emissive: '#ff2bd1', emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.3 }));
        fountainCrystal.position.y = 1.85; fountainCrystal.castShadow = true;
        fountain.add(fountainCrystal);
        fountain.position.set(FOUNTAIN.x, 0, FOUNTAIN.z);
        scene.add(fountain);
      }
    } catch (e) { fountain = null; }

    /* prompt (stacked above the others) */
    var promptEl = null;
    if (hasDom) {
      try {
        promptEl = document.createElement('div');
        promptEl.id = 'fountainPrompt';
        promptEl.style.cssText = 'position:fixed;left:50%;bottom:244px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.88);color:#fff;border:1px solid #ff8fd0;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
        document.body.appendChild(promptEl);
      } catch (e) { promptEl = null; }
    }

    /* triple-tap trigger (Train 1 tracker pattern, touch only) */
    var taps = null;
    try { taps = createTripleTapTracker({ windowMs: 900, radiusPx: 80, count: 3 }); } catch (e) { taps = null; }
    var tapHandler = null;
    try {
      if (typeof document !== 'undefined' && document.addEventListener) {
        tapHandler = function (e) {
          if (!taps || !e) return;
          var hit = taps.push({ t: Date.now(), x: e.clientX || 0, y: e.clientY || 0, pointerType: e.pointerType });
          if (hit) tryTrigger('tap');
        };
        document.addEventListener('pointerdown', tapHandler);
      }
    } catch (e) { tapHandler = null; }

    /* ---------- event state ---------- */
    var S = {
      phase: 'idle',           /* idle | arriving | party | leaving */
      partyT: 0, age: 0,
      jeeps: [],               /* { group, wheels, wp, speed, parked } */
      guests: [],
      beam: null, beamMat: null,
      crystal: null, crystalBase: null,
      light: null
    };

    function towerCrystal() {
      if (S.crystal) return S.crystal;
      try {
        var c = scene && scene.getObjectByName ? scene.getObjectByName('tower-crystal') : null;
        if (c) {
          S.crystal = c;
          if (c.material && typeof c.material.emissiveIntensity === 'number') S.crystalBase = c.material.emissiveIntensity;
        }
      } catch (e) {}
      return S.crystal;
    }

    function spawnConvoy() {
      CONVOY.forEach(function (spec, i) {
        try {
          var j = buildJeep(T, { color: spec.color, name: 'lightup-jeep-' + i, speakers: i === 0 });
          j.position.set(-95 - i * 9, 0, 0);
          j.rotation.y = Math.PI / 2; /* facing +X (east) */
          j.visible = true;
          if (scene) scene.add(j);
          S.jeeps.push({
            group: j, wheels: j.userData.wheels, spec: spec,
            wp: 0, delay: i * 1.1, parked: false, leaving: false
          });
        } catch (e) { /* a missing jeep never kills the party */ }
      });
      GUESTS.forEach(function (spec) {
        try {
          var f = buildFigure(T, spec);
          f.position.set(spec.spot.x, 0, spec.spot.z);
          f.visible = false;
          if (scene) scene.add(f);
          S.guests.push(f);
        } catch (e) {}
      });
    }
    function despawnConvoy() {
      S.jeeps.forEach(function (j) { try { if (scene) scene.remove(j.group); } catch (e) {} });
      S.jeeps = [];
      S.guests.forEach(function (f) { try { if (scene) scene.remove(f); } catch (e) {} });
      S.guests = [];
    }
    function lightUp(on) {
      var c = towerCrystal();
      if (c && c.material) {
        c.material.emissiveIntensity = on ? 3.2 : (S.crystalBase != null ? S.crystalBase : 0.9);
      }
      if (on && scene && !S.beam) {
        try {
          S.beamMat = new T.MeshBasicMaterial({ color: 0xff5da2, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
          S.beam = new T.Mesh(new T.CylinderGeometry(1.6, 3.2, 46, 14, 1, true), S.beamMat);
          S.beam.position.set(0, 84, -34);
          S.beam.name = 'tower-lightup-beam';
          scene.add(S.beam);
          S.light = new T.PointLight(0xff5da2, 900, 90, 1.8);
          S.light.position.set(0, 66, -34);
          scene.add(S.light);
        } catch (e) { S.beam = null; }
      }
      if (!on) {
        try {
          if (S.beam && scene) scene.remove(S.beam);
          if (S.light && scene) scene.remove(S.light);
        } catch (e) {}
        S.beam = null; S.light = null;
      }
    }

    function tryTrigger(how) {
      if (S.phase !== 'idle') return false;
      var pp = G.player;
      if (!pp || dist(pp.x, pp.z, FOUNTAIN.x, FOUNTAIN.z) > TRIGGER_RANGE) return false;
      if (driving()) { say('Hop out of the Jeep first — party time is on foot!'); return false; }
      if (raceActive()) { say('🏁 Finish the race first — then we party!'); return false; }
      if (escortActive()) { say('Walk your guest to their stop first — then we party!'); return false; }
      var now = Date.now();
      if (!eventReady(save.towerEvent.lastAt, now)) {
        say('✨ The tower is still recharging its sparkle — ' + Math.ceil(cooldownLeftSec(save.towerEvent.lastAt, now) / 60) + ' min to go.');
        return false;
      }
      save.towerEvent.lastAt = now;
      save.towerEvent.count += 1;
      persist();
      S.phase = 'arriving';
      spawnConvoy();
      play('car');
      say('🎉 You hear engines — Chunk and the Funny Five are rolling in!', 5000);
      return true;
    }

    function startParty() {
      S.phase = 'party';
      S.partyT = PARTY_SECONDS;
      S.guests.forEach(function (f) { f.visible = true; });
      lightUp(true);
      play('jingle'); play('dance');
      if (!save.decks.crystalBoard) {
        save.decks.crystalBoard = true;
        persist();
        say('🎆 TOWER LIGHT-UP! Chunk + the Funny Five gift you the CRYSTAL BOARD! (B or 🛹 to ride it)', 7000);
      } else {
        say('🎆 TOWER LIGHT-UP! The whole city sparkles!', 6000);
      }
    }
    function startLeaving() {
      S.phase = 'leaving';
      lightUp(false);
      S.guests.forEach(function (f) { f.visible = false; });
      S.jeeps.forEach(function (j) { j.leaving = true; j.wp = 0; j.parked = false; });
      play('car');
      say('👋 The convoy rolls out — triple-tap the fountain again in 10 minutes!');
    }

    function driveJeep(j, dt) {
      if (j.delay > 0) { j.delay -= dt; j.group.visible = j.delay <= 0.35; return; }
      var path = j.leaving ? PATH_OUT : PATH_IN;
      var final = j.leaving ? null : j.spec.park;
      var target = (final && j.wp >= path.length) ? final : path[Math.min(j.wp, path.length - 1)];
      if (!target) { j.parked = true; return; }
      var p = j.group.position;
      var dx = target.x - p.x, dz = target.z - p.z;
      var d = Math.sqrt(dx * dx + dz * dz);
      var speed = j.leaving ? 13 : 10;
      if (d < 0.6) {
        if (final && j.wp >= path.length) {
          j.parked = true;
          j.group.rotation.y = final.heading;
          return;
        }
        j.wp += 1;
        return;
      }
      var want = Math.atan2(dx, dz);
      var diff = want - j.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      j.group.rotation.y += diff * Math.min(1, 5 * dt);
      var stepLen = Math.min(d, speed * dt);
      p.x += Math.sin(j.group.rotation.y) * stepLen;
      p.z += Math.cos(j.group.rotation.y) * stepLen;
      if (j.wheels) j.wheels.all.forEach(function (w) { w.spin.rotation.x += (speed * dt) / 0.48; });
    }

    function step(dt, t) {
      S.age += dt;
      var pp = G.player;
      /* fountain crystal idles + the basin pushes the player out */
      if (fountainCrystal) {
        fountainCrystal.rotation.y += dt * 1.2;
        fountainCrystal.position.y = 1.85 + Math.sin(S.age * 2) * 0.05;
      }
      if (pp && (pp.y || 0) < 0.5) {
        var fd = dist(pp.x, pp.z, FOUNTAIN.x, FOUNTAIN.z);
        if (fd < FOUNTAIN.r + 0.35 && fd > 0.001) {
          var push = (FOUNTAIN.r + 0.35 - fd);
          pp.x += ((pp.x - FOUNTAIN.x) / fd) * push;
          pp.z += ((pp.z - FOUNTAIN.z) / fd) * push;
        }
      }

      /* prompt + E trigger */
      var near = pp && dist(pp.x, pp.z, FOUNTAIN.x, FOUNTAIN.z) <= TRIGGER_RANGE;
      if (promptEl) {
        if (near && S.phase === 'idle') {
          var ready = eventReady(save.towerEvent.lastAt, Date.now());
          promptEl.textContent = ready
            ? '⛲ Plaza Fountain — triple-tap or press E for a surprise!'
            : '⛲ Plaza Fountain — the tower sparkles again in ~' + Math.ceil(cooldownLeftSec(save.towerEvent.lastAt, Date.now()) / 60) + ' min';
          promptEl.style.display = 'block';
        } else promptEl.style.display = 'none';
      }
      var st = (G.input && G.input.state) || null;
      if (near && st && st.interact && S.phase === 'idle') {
        /* only consume the edge if no giver/jeep claimed it first —
           module order means earlier consumers already ran */
        st.interact = false;
        tryTrigger('key');
      }

      /* event state machine */
      if (S.phase === 'arriving') {
        var allParked = S.jeeps.length > 0;
        S.jeeps.forEach(function (j) { driveJeep(j, dt); if (!j.parked) allParked = false; });
        if (allParked) startParty();
      } else if (S.phase === 'party') {
        S.partyT -= dt;
        S.guests.forEach(function (f, i) {
          f.position.y = Math.abs(Math.sin(S.age * 7 + i * 1.3)) * 0.12;
          f.rotation.y += dt * (i % 2 ? 1.2 : -1.2);
        });
        var c = towerCrystal();
        if (c && c.material) c.material.emissiveIntensity = 2.6 + Math.sin(S.age * 9) * 0.9;
        if (S.beamMat) S.beamMat.opacity = 0.22 + Math.abs(Math.sin(S.age * 5)) * 0.18;
        if (S.partyT <= 0) startLeaving();
      } else if (S.phase === 'leaving') {
        var gone = true;
        S.jeeps.forEach(function (j) {
          driveJeep(j, dt);
          if (j.group.position.x < 92) gone = false;
        });
        if (gone || S.jeeps.length === 0) { despawnConvoy(); S.phase = 'idle'; }
      }
    }

    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      update: step,
      trigger: function () { return tryTrigger('api'); },
      get state() {
        return {
          phase: S.phase,
          ready: eventReady(save.towerEvent.lastAt, Date.now()),
          parties: save.towerEvent.count,
          crystalBoard: !!save.decks.crystalBoard,
          fountain: { x: FOUNTAIN.x, z: FOUNTAIN.z }
        };
      },
      dispose: function () {
        try {
          lightUp(false);
          despawnConvoy();
          if (fountain && scene) scene.remove(fountain);
          if (promptEl && promptEl.parentNode) promptEl.parentNode.removeChild(promptEl);
          if (tapHandler && typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('pointerdown', tapHandler);
        } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[lightup] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
