/* Jadon's City — JADON STREET LEAGUE (Dadsummon piece, 2026-12-05).
   A full street-racing league: a season of checkpoint races on the
   town's real streets, five named rival kids with their own cars,
   colours, voices and smack talk, league points, divisions
   (Rookie → Pro → Champion), and real rewards.

   Flow: walk up to the League Board by Zoom Gas North → the league
   panel opens (standings + race card) → pick a race → your car and the
   rivals poof to the start grid → 3-2-1-GO → chase the glowing
   checkpoints in order → standings, points and coins at the finish.

   - Races run in ANY car Jadon is driving (his own, a swap car, a
     traffic borrow — if it has wheels, it races).
   - Rival AI is kinematic with a rubber band: they speed up when
     Jadon pulls away and ease off when he is behind, so races stay
     close and funny. Nobody is unbeatable; Vega is just smug about it.
   - Points: 10/7/5/3/2/1. Divisions: Rookie < 25 pts, Pro 25–74,
     Champion 75+. Reaching Pro unlocks the League Stripes paint job;
     winning the Champion's Cup earns the trophy, 300 coins and the
     leagueChampion cutscene moment.
   - No racing while a mission/quest is live. Quit any time from the
     race HUD (last place, no points, no hard feelings).
   - WORLD3 PLUG POINT: when the world3 crew's race track lands, call
     registerTrackCircuit({ id, name, div, laps, checkpoints, par })
     from the integrator (or league.registerTrackCircuit at runtime)
     and the track joins the race card as its own circuit — the league
     reads its checkpoint data exactly like a street circuit's.

   Persistence: 'jcity.league.v1' + the serialize()/restore() bridge
   shape the other systems use, so the unified auto-save can fold it in. */

import * as T from 'three';

var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerpAng(a, b, k) { var d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * k; }
function fmtTime(ms) {
  if (ms == null) return '—';
  var s = ms / 1000, m = Math.floor(s / 60); s -= m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

/* ================= pure league math (tested) ================= */
export var POINTS_TABLE = [10, 7, 5, 3, 2, 1];
export function pointsFor(place) { return POINTS_TABLE[clamp((place | 0) - 1, 0, POINTS_TABLE.length - 1)] || 0; }
export var DIVISIONS = [
  { id: 'rookie', name: 'Rookie', min: 0 },
  { id: 'pro', name: 'Pro', min: 25 },
  { id: 'champion', name: 'Champion', min: 75 }
];
export function divisionFor(points) {
  var d = DIVISIONS[0];
  for (var i = 0; i < DIVISIONS.length; i++) if (points >= DIVISIONS[i].min) d = DIVISIONS[i];
  return d;
}
/* race progress: whole checkpoints banked, minus the distance still to
   cover to the next one — bigger is further along, always comparable */
export function progressScore(cpDone, distToNext) { return cpDone * 10000 - Math.min(9999, Math.max(0, distToNext)); }

/* ================= rivals ================= */
export var RIVALS = [
  { id: 'tessa', name: 'Tessa Turbo', skin: 'Polka Dots', color: '#ff5fa2', voice: { kind: 'woman', pitch: 1.25, rate: 1.1 }, skill: 0.97,
    lines: { start: ['Try to keep up, Jadon! I painted my car FAST colours!'], pass: ['Tessa Turbo, coming through!'], passed: ['Hey! That was my spot!'], win: ['Told you! Pink is the fastest colour!'], lose: ['Rematch! My polka dots were still drying!'] } },
  { id: 'marco', name: 'Marco Zoom', skin: 'Racing Stripes', color: '#1e6bff', voice: { kind: 'man', pitch: 1.0, rate: 0.98 }, skill: 1.0,
    lines: { start: ['Smooth is fast. Watch and learn.'], pass: ['Smooth. As always.'], passed: ['Hm. Lucky corner.'], win: ['Smooth is fast. Told you.'], lose: ['You were smoother today. Respect.'] } },
  { id: 'kiki', name: 'Kiki Comet', skin: 'Galaxy', color: '#3b1470', voice: { kind: 'woman', pitch: 1.4, rate: 1.15 }, skill: 0.94,
    lines: { start: ['I had THREE breakfasts. I am UNSTOPPABLE!'], pass: ['Wheee! Comet coming!'], passed: ['No fair, I was looking at a cloud!'], win: ['THE COMET WINS! Breakfast is magic!'], lose: ['I regret nothing except the third breakfast!'] } },
  { id: 'ravi', name: 'Ravi Rush', skin: 'Tiger Stripes', color: '#ff8a1c', voice: { kind: 'man', pitch: 1.15, rate: 1.08 }, skill: 0.91,
    lines: { start: ['I am not nervous. YOU are nervous.'], pass: ['I did that on purpose! Mostly!'], passed: ['That is fine. This is fine. Everything is fine.'], win: ['I WON?! I mean — of course I won!'], lose: ['The tiger stripes need a nap.'] } },
  { id: 'vega', name: 'Champ Vega', skin: 'Neon Zap', color: '#19f2ff', voice: { kind: 'man', pitch: 0.85, rate: 0.92 }, skill: 1.06, champ: true,
    lines: { start: ['The champ allows you to race him. You are welcome.'], pass: ['As expected.'], passed: ['...Enjoy it. It will not happen again.'], win: ['The champ remains the champ. Obviously.'], lose: ['Impossible. The trophy was just... resting.'] } }
];

/* ================= circuits (real street intersections) =================
   Roads run on the layout grid: centrelines every 90 m at ±45, ±135,
   ±225, ±315. Every checkpoint sits in the middle of a real road. */
export var CIRCUITS = [
  { id: 'downtown-dash', name: 'Downtown Dash', div: 'rookie', laps: 1, blurb: 'One hot lap around Jadon\'s Tower block.',
    checkpoints: [{ x: 45, z: 45 }, { x: 45, z: -45 }, { x: -45, z: -45 }, { x: -45, z: 45 }] },
  { id: 'park-ring', name: 'Park Ring', div: 'rookie', laps: 1, blurb: 'Around Puppy Park. Mind the ducks.',
    checkpoints: [{ x: -45, z: -45 }, { x: -45, z: -135 }, { x: -135, z: -135 }, { x: -135, z: -45 }] },
  { id: 'grand-tour', name: 'Grand Tour', div: 'pro', laps: 1, blurb: 'The big outer loop. Eight corners, no shortcuts.',
    checkpoints: [{ x: 225, z: 135 }, { x: 225, z: -135 }, { x: 135, z: -225 }, { x: -135, z: -225 }, { x: -225, z: -135 }, { x: -225, z: 135 }, { x: -135, z: 225 }, { x: 135, z: 225 }] },
  { id: 'champions-cup', name: 'Champion\'s Cup', div: 'champion', laps: 2, blurb: 'Two Grand Tour laps against the whole league. For the trophy.',
    checkpoints: [{ x: 225, z: 135 }, { x: 225, z: -135 }, { x: 135, z: -225 }, { x: -135, z: -225 }, { x: -225, z: -135 }, { x: -225, z: 135 }, { x: -135, z: 225 }, { x: 135, z: 225 }] }
];
var trackCircuit = null;   /* WORLD3 PLUG POINT: the race-track circuit lands here */
export function registerTrackCircuit(def) {
  /* Accepts checkpoints as {x, z} objects or [x, z] pairs (world3's
     track data may use either); normalizes to {x, z}. A circuit needs
     at least 3 valid checkpoints or it is rejected. */
  if (!def || !Array.isArray(def.checkpoints) || def.checkpoints.length < 3) return false;
  var cps = [];
  for (var i = 0; i < def.checkpoints.length; i++) {
    var cp = def.checkpoints[i];
    var x = Array.isArray(cp) ? cp[0] : (cp && cp.x), z = Array.isArray(cp) ? cp[1] : (cp && cp.z);
    if (typeof x !== 'number' || typeof z !== 'number' || !isFinite(x) || !isFinite(z)) return false;
    cps.push({ x: x, z: z });
  }
  trackCircuit = { id: def.id || 'race-track', name: def.name || 'Race Track GP', div: def.div || 'pro', laps: def.laps || 2, blurb: def.blurb || 'The real race track!', checkpoints: cps, track: true };
  return true;
}
export function allCircuits() { return trackCircuit ? CIRCUITS.concat([trackCircuit]) : CIRCUITS.slice(); }
export function circuitById(id) { var all = allCircuits(); for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i]; return null; }

var COINS_TABLE = [60, 40, 25, 15, 10, 5];
var BASE_SPEED = { rookie: 20.5, pro: 23.5, champion: 25.5 };

/* ================= the league ================= */
export function createLeague(ctx, hooks) {
  hooks = hooks || {};
  var T3 = ctx.THREE || T;
  var scene = ctx.scene, P = ctx.player, audio = ctx.audio;
  var doc = typeof document !== 'undefined' ? document : null;
  var LS_KEY = 'jcity.league.v1';

  function toast(msg, ms) { if (ctx.hud && ctx.hud.toast) ctx.hud.toast(msg, ms); }
  function sfx(name, vol) { if (audio && audio.sfx) { try { audio.sfx(name, { vol: vol == null ? 0.7 : vol }); } catch (e) {} } }
  function say(pos, text, voice) {
    if (ctx.hud && ctx.hud.bubble) ctx.hud.bubble(pos, text);
    if (audio && audio.say) { try { audio.say(text, voice); } catch (e) {} }
  }
  function groundY(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }
  function missionActive() { return hooks.missionActive ? !!hooks.missionActive() : false; }

  /* ---------- state + persistence ---------- */
  var S = { points: 0, cupWon: false, paintJob: false, races: 0, wins: 0, standings: {}, best: {} };
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) {}
    if (hooks.markDirty) hooks.markDirty();
  }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(LS_KEY); } catch (e) {}
    if (raw) { try { var d = JSON.parse(raw); if (d) { S.points = d.points | 0; S.cupWon = !!d.cupWon; S.paintJob = !!d.paintJob; S.races = d.races | 0; S.wins = d.wins | 0; S.standings = d.standings || {}; S.best = d.best || {}; } } catch (e) {} }
    RIVALS.forEach(function (r) { if (S.standings[r.id] == null) S.standings[r.id] = 0; });
  }
  load();

  /* ---------- the board ---------- */
  var boardPos = { x: 141, z: -141 };
  try {
    var plan = ctx.layout && ctx.layout.plan ? ctx.layout.plan() : null;
    var lms = plan && plan.landmarks ? plan.landmarks : [];
    for (var li = 0; li < lms.length; li++) {
      if (lms[li].kind === 'gas' && /North/.test(lms[li].name || '')) {
        var dp = lms[li].door || lms[li];
        boardPos = { x: dp.x + 6, z: dp.z + 5 };
        break;
      }
    }
  } catch (e) {}
  var board = buildBoard(boardPos);
  scene.add(board);
  function buildBoard(at) {
    var g = new T3.Group();
    var postM = new T3.MeshStandardMaterial({ color: 0x2B2F36, roughness: 0.6 });
    [-0.7, 0.7].forEach(function (px) {
      var post = new T3.Mesh(new T3.CylinderGeometry(0.07, 0.07, 1.6, 8), postM);
      post.position.set(px, 0.8, 0); g.add(post);
    });
    var panelM = new T3.MeshStandardMaterial({ color: 0x101418, roughness: 0.4 });
    var panel = new T3.Mesh(new T3.BoxGeometry(2.0, 1.15, 0.1), panelM); panel.position.y = 1.75; g.add(panel);
    /* checkered flag strip across the top */
    var chkB = new T3.MeshBasicMaterial({ color: 0x111111 }), chkW = new T3.MeshBasicMaterial({ color: 0xf5f5f5 });
    for (var cx = 0; cx < 8; cx++) for (var cy = 0; cy < 2; cy++) {
      var sq = new T3.Mesh(new T3.BoxGeometry(0.24, 0.12, 0.02), (cx + cy) % 2 ? chkB : chkW);
      sq.position.set(-0.84 + cx * 0.24, 2.2 - cy * 0.12, 0.06); g.add(sq);
    }
    g.position.set(at.x, groundY(at.x, at.z), at.z);
    g.rotation.y = Math.atan2(P.pos.x - at.x, P.pos.z - at.z);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  /* ---------- checkpoint markers ---------- */
  var cpMeshes = [];
  function buildCpMeshes(circuit) {
    clearCpMeshes();
    circuit.checkpoints.forEach(function (cp, i) {
      var m = new T3.Group();
      var ring = new T3.Mesh(new T3.TorusGeometry(5.2, 0.32, 10, 28).rotateX(Math.PI / 2),
        new T3.MeshBasicMaterial({ color: 0xFFD21F, transparent: true, opacity: 0.85, toneMapped: false }));
      ring.position.y = 1.1; m.add(ring);
      var beam = new T3.Mesh(new T3.CylinderGeometry(0.5, 0.9, 26, 10, 1, true),
        new T3.MeshBasicMaterial({ color: 0xFFD21F, transparent: true, opacity: 0.13, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide }));
      beam.position.y = 13; m.add(beam);
      m.position.set(cp.x, groundY(cp.x, cp.z), cp.z);
      m.visible = false;
      m.userData.ring = ring;
      scene.add(m);
      cpMeshes.push(m);
    });
  }
  function clearCpMeshes() { cpMeshes.forEach(function (m) { scene.remove(m); }); cpMeshes = []; }
  function showCp(idx) {
    var finalCp = !!(race && race.racers[0].cpDone >= race.totalCps - 1);
    cpMeshes.forEach(function (m, i) {
      m.visible = i === idx;
      if (m.visible) m.userData.ring.material.color.set(finalCp ? 0x3DFF8B : 0xFFD21F);
    });
  }

  /* ---------- DOM: prompt chip, race HUD, panel ---------- */
  var chipEl = null, hudEl = null, posEl = null, cpEl = null, timeEl = null, countEl = null, panelEl = null;
  if (doc) {
    chipEl = doc.createElement('div');
    chipEl.className = 'league-chip'; chipEl.hidden = true;
    chipEl.textContent = '🏁 League Board — press Use';
    doc.body.appendChild(chipEl);
    hudEl = doc.createElement('div');
    hudEl.className = 'league-hud'; hudEl.hidden = true;
    posEl = doc.createElement('div'); posEl.className = 'league-pos'; posEl.textContent = '–';
    cpEl = doc.createElement('div'); cpEl.className = 'league-cp'; cpEl.textContent = '';
    timeEl = doc.createElement('div'); timeEl.className = 'league-time'; timeEl.textContent = '0:00.0';
    var quitEl = doc.createElement('button');
    quitEl.className = 'league-quit'; quitEl.textContent = 'Quit race';
    quitEl.addEventListener('click', function () { forfeit(); });
    hudEl.appendChild(posEl); hudEl.appendChild(cpEl); hudEl.appendChild(timeEl); hudEl.appendChild(quitEl);
    doc.body.appendChild(hudEl);
    countEl = doc.createElement('div');
    countEl.className = 'league-count'; countEl.hidden = true;
    doc.body.appendChild(countEl);
    panelEl = doc.createElement('div');
    panelEl.className = 'league-panel'; panelEl.hidden = true;
    doc.body.appendChild(panelEl);
  }
  function panelOpen() { return !!(panelEl && !panelEl.hidden); }
  function closePanel() { if (panelEl) panelEl.hidden = true; }

  /* ---------- race state ---------- */
  var race = null;
  function locksInput() { return !!(race && race.state === 'count'); }
  function racing() { return !!(race && (race.state === 'count' || race.state === 'race')); }

  function gridSlots(circuit) {
    var cps = circuit.checkpoints;
    var a = cps[0], b = cps[1];
    var dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    var px = -dz, pz = dx;   /* grid right */
    var slots = [];
    for (var i = 0; i < 6; i++) {
      var row = Math.floor(i / 2), side = i % 2 ? 1 : -1;
      slots.push({ x: a.x - dx * (4 + row * 7) + px * side * 3.4, z: a.z - dz * (4 + row * 7) + pz * side * 3.4, h: Math.atan2(dx, dz) });
    }
    return slots;
  }
  function fieldFor(circuit) {
    /* Rookie races: 4 rivals (Vega stays home polishing the trophy).
       Pro: all five. The Cup: all five, Vega at full smug. */
    if (circuit.div === 'rookie') return RIVALS.filter(function (r) { return !r.champ; });
    return RIVALS.slice();
  }
  function startRace(circuit) {
    if (race) return false;
    if (missionActive()) { toast('Finish your mission first — the league can wait!', 2600); return false; }
    if (P.mode !== 'drive') { toast('Hop in a car first — any car! Then pick your race.', 2800); return false; }
    closePanel();
    buildCpMeshes(circuit);
    var slots = gridSlots(circuit);
    var field = fieldFor(circuit);
    var racers = [];
    /* the player takes slot 2 (middle of the grid — earn the front!) */
    if (hooks.placePlayerCar) hooks.placePlayerCar(slots[2]);
    racers.push({ id: 'jadon', name: 'Jadon', you: true, cpDone: 0, lap: 1, prog: 0, finished: false, finishMs: null });
    field.forEach(function (def, i) {
      var slot = slots[i < 2 ? i : i + 1];
      var car = hooks.makeRivalCar ? hooks.makeRivalCar(def) : null;
      var r = { id: def.id, def: def, car: car, cpDone: 0, lap: 1, prog: 0, speed: 0, heading: slot.h, finished: false, finishMs: null, saidPass: 0 };
      if (car) {
        car.position.set(slot.x, groundY(slot.x, slot.z), slot.z);
        car.rotation.y = slot.h;
        scene.add(car);
      }
      r.x = slot.x; r.z = slot.z;
      racers.push(r);
    });
    race = { circuit: circuit, state: 'count', t: 0, countT: 0, racers: racers, totalCps: circuit.checkpoints.length * circuit.laps, offCarT: 0, hudT: 0 };
    if (hudEl) hudEl.hidden = false;
    showCp(0);
    racers.forEach(function (r) {
      if (!r.you && Math.random() < 0.7) say({ x: r.x, y: 1.6, z: r.z }, r.def.lines.start[(Math.random() * r.def.lines.start.length) | 0], r.def.voice);
    });
    sfx('horn', 0.7);
    return true;
  }
  function playerNextCp() {
    var r = race.racers[0];
    var idx = r.cpDone % race.circuit.checkpoints.length;
    return race.circuit.checkpoints[idx];
  }
  function stepPlayer() {
    var r = race.racers[0];
    if (r.finished) return;
    var cp = playerNextCp();
    var d = Math.hypot(cp.x - P.pos.x, cp.z - P.pos.z);
    r.prog = progressScore(r.cpDone, d);
    if (d < 11) {
      r.cpDone++;
      if (r.cpDone >= race.totalCps) { finishRacer(r); return; }
      if (r.cpDone % race.circuit.checkpoints.length === 0) { r.lap++; toast('Final lap!', 1400); }
      sfx('gem', 0.5);
      showCp(r.cpDone % race.circuit.checkpoints.length);
    }
  }
  function stepRival(r, dt) {
    if (r.finished) return;
    var cps = race.circuit.checkpoints;
    var cp = cps[r.cpDone % cps.length];
    var dx = cp.x - r.x, dz = cp.z - r.z, d = Math.hypot(dx, dz);
    r.prog = progressScore(r.cpDone, d);
    if (d < 10) {
      r.cpDone++;
      if (r.cpDone >= race.totalCps) { finishRacer(r); return; }
      if (r.cpDone % cps.length === 0) r.lap++;
      return;
    }
    var want = Math.atan2(dx, dz);
    var err = Math.abs(((want - r.heading + Math.PI * 3) % TAU) - Math.PI);
    r.heading = lerpAng(r.heading, want, clamp(dt * 2.2, 0, 1));
    /* rubber band: chase the player's progress, never out of reach */
    var you = race.racers[0];
    var diffCp = (you.prog - r.prog) / 10000;
    var band = clamp(1 + diffCp * 0.055, 0.82, 1.22);
    var top = BASE_SPEED[race.circuit.div] * r.def.skill * band;
    var target = top * clamp(1 - err * 0.55, 0.35, 1);
    r.speed += clamp(target - r.speed, -14 * dt, 7 * dt);
    r.x += Math.sin(r.heading) * r.speed * dt;
    r.z += Math.cos(r.heading) * r.speed * dt;
    if (r.car) {
      r.car.position.set(r.x, groundY(r.x, r.z), r.z);
      r.car.rotation.y = r.heading;
    }
    /* smack talk on swaps */
    if (race.state === 'race' && race.t - r.saidPass > 6) {
      var wasBehind = r._wasBehind;
      var behind = r.prog < you.prog;
      if (wasBehind !== undefined && wasBehind !== behind) {
        r.saidPass = race.t;
        var bank = behind ? r.def.lines.passed : r.def.lines.pass;
        say({ x: r.x, y: 1.6, z: r.z }, bank[(Math.random() * bank.length) | 0], r.def.voice);
      }
      r._wasBehind = behind;
    }
  }
  function standings() {
    return race.racers.slice().sort(function (a, b) { return (b.finished ? 1e9 - b.finishMs : b.prog) - (a.finished ? 1e9 - a.finishMs : a.prog); });
  }
  function finishRacer(r) {
    r.finished = true; r.finishMs = Math.round(race.t * 1000);
    if (r.you) {
      sfx('win', 0.8);
      endRace(false);
    }
  }
  function endRace(forfeited) {
    var order = standings();
    var myPlace = 0;
    order.forEach(function (r, i) { if (r.you) myPlace = i + 1; });
    if (forfeited) myPlace = order.length;
    var divBefore = divisionFor(S.points).id;
    order.forEach(function (r, i) {
      var place = i + 1;
      if (r.you) {
        if (!forfeited) {
          S.points += pointsFor(place);
          var coins = COINS_TABLE[clamp(place - 1, 0, COINS_TABLE.length - 1)];
          if (hooks.addCoins) hooks.addCoins(coins);
          if (place === 1) S.wins++;
          var tm = r.finishMs;
          if (tm && (!S.best[race.circuit.id] || tm < S.best[race.circuit.id])) S.best[race.circuit.id] = tm;
        }
      } else {
        S.standings[r.id] = (S.standings[r.id] || 0) + pointsFor(place);
      }
    });
    S.races++;
    var notes = [];
    var divAfter = divisionFor(S.points);
    if (!forfeited && divAfter.id !== divBefore) {
      notes.push('PROMOTED! You are now ' + divAfter.name + ' division!');
      if (divAfter.id === 'pro' && !S.paintJob) {
        S.paintJob = true;
        if (hooks.grantPaintJob) hooks.grantPaintJob();
        notes.push('Reward: the League Stripes paint job is on your car!');
      }
      sfx('win', 0.9);
    }
    if (!forfeited && race.circuit.id === 'champions-cup' && myPlace === 1 && !S.cupWon) {
      S.cupWon = true;
      if (hooks.addCoins) hooks.addCoins(300);
      notes.push('🏆 CHAMPION\'S CUP CHAMPION! +300 coins and the big trophy!');
      if (hooks.cineMoment) hooks.cineMoment('leagueChampion');
    }
    save();
    showResults(order, myPlace, forfeited, notes);
    cleanupRace();
  }
  function forfeit() {
    if (!race || race.state !== 'race') return;
    toast('Race forfeited — the rivals wave kindly.', 2400);
    endRace(true);
  }
  function cleanupRace() {
    if (!race) return;
    race.racers.forEach(function (r) { if (r.car) scene.remove(r.car); });
    race = null;
    clearCpMeshes();
    if (hudEl) hudEl.hidden = true;
    if (countEl) countEl.hidden = true;
  }
  function showResults(order, myPlace, forfeited, notes) {
    if (!panelEl) return;
    panelEl.innerHTML = '';
    var h = doc.createElement('h3');
    h.textContent = forfeited ? '🏁 Race over (forfeited)' : '🏁 ' + race.circuit.name + ' — Results';
    panelEl.appendChild(h);
    var sub = doc.createElement('p');
    sub.textContent = forfeited ? 'Last place this time. The league believes in you anyway.' :
      'You finished ' + ['1st', '2nd', '3rd', '4th', '5th', '6th'][myPlace - 1] + '! +' + pointsFor(myPlace) + ' league points, +' + COINS_TABLE[clamp(myPlace - 1, 0, 5)] + ' coins.';
    panelEl.appendChild(sub);
    order.forEach(function (r, i) {
      var row = doc.createElement('div');
      row.className = 'league-row' + (r.you ? ' you' : '');
      row.textContent = (i + 1) + '. ' + (r.you ? 'Jadon (you!)' : r.def.name) + ' — ' + (r.finished ? fmtTime(r.finishMs) : 'still racing') + ' · +' + pointsFor(i + 1) + ' pts';
      panelEl.appendChild(row);
    });
    (notes || []).forEach(function (n) {
      var p = doc.createElement('p'); p.className = 'league-note'; p.textContent = n; panelEl.appendChild(p);
    });
    var close = doc.createElement('button');
    close.className = 'league-btn'; close.textContent = 'Back to the city';
    close.addEventListener('click', closePanel);
    panelEl.appendChild(close);
    panelEl.hidden = false;
  }
  function openPanel() {
    if (!panelEl || race) return;
    panelEl.innerHTML = '';
    var div = divisionFor(S.points);
    var h = doc.createElement('h3');
    h.textContent = '🏁 Jadon Street League';
    panelEl.appendChild(h);
    var sub = doc.createElement('p');
    sub.textContent = 'Your division: ' + div.name + ' · ' + S.points + ' points' + (S.cupWon ? ' · 🏆 Cup Champion' : '') + (S.paintJob ? ' · League Stripes owned' : '');
    panelEl.appendChild(sub);
    var sh = doc.createElement('h4'); sh.textContent = 'Season standings'; panelEl.appendChild(sh);
    var table = [{ id: 'jadon', name: 'Jadon (you!)', pts: S.points }].concat(RIVALS.map(function (r) { return { id: r.id, name: r.name, pts: S.standings[r.id] || 0 }; }));
    table.sort(function (a, b) { return b.pts - a.pts; });
    table.forEach(function (row, i) {
      var el = doc.createElement('div');
      el.className = 'league-row' + (row.id === 'jadon' ? ' you' : '');
      el.textContent = (i + 1) + '. ' + row.name + ' — ' + row.pts + ' pts';
      panelEl.appendChild(el);
    });
    var rh = doc.createElement('h4'); rh.textContent = 'Race card'; panelEl.appendChild(rh);
    allCircuits().forEach(function (c) {
      var need = DIVISIONS.filter(function (d) { return d.id === c.div; })[0];
      var locked = S.points < (need ? need.min : 0);
      var b = doc.createElement('button');
      b.className = 'league-btn race';
      b.textContent = (locked ? '🔒 ' : '🏁 ') + c.name + ' (' + (need ? need.name : c.div) + (c.laps > 1 ? ', ' + c.laps + ' laps' : '') + ')' + (S.best[c.id] ? ' · best ' + fmtTime(S.best[c.id]) : '') + (locked ? ' — needs ' + need.min + ' pts' : '');
      b.disabled = locked;
      if (!locked) b.addEventListener('click', function () { startRace(c); });
      panelEl.appendChild(b);
      var bl = doc.createElement('p'); bl.className = 'league-blurb'; bl.textContent = c.blurb; panelEl.appendChild(bl);
    });
    var close = doc.createElement('button');
    close.className = 'league-btn'; close.textContent = 'Close';
    close.addEventListener('click', closePanel);
    panelEl.appendChild(close);
    panelEl.hidden = false;
  }

  /* ---------- per-frame ---------- */
  var boardGlowT = 0;
  function update(dt) {
    boardGlowT += dt;
    board.rotation.y += Math.sin(boardGlowT * 0.8) * 0.0006;   /* a gentle attention sway */
    /* board prompt (challenges pattern: our own chip + the interact
       edge, only when the city's Use prompt is not already claimed) */
    var nearBoard = !race && !panelOpen() && !(hooks.uiBlocked && hooks.uiBlocked()) && P.mode === 'walk' && Math.hypot(P.pos.x - boardPos.x, P.pos.z - boardPos.z) < 4.2;
    if (chipEl) chipEl.hidden = !nearBoard;
    if (nearBoard) {
      var inp = hooks.input ? hooks.input() : null;
      var near = hooks.cityNear ? hooks.cityNear() : null;
      if (inp && inp.interact && !near) openPanel();
    }
    if (!race) return;
    if (race.state === 'count') {
      race.countT += dt;
      var n = Math.ceil(3.2 - race.countT);
      if (countEl) {
        countEl.hidden = false;
        countEl.textContent = race.countT >= 3.2 ? 'GO!' : String(Math.max(1, n));
      }
      if (race.countT >= 3.2) { race.state = 'race'; race.t = 0; sfx('win', 0.5); if (countEl) setTimeout(function () { countEl.hidden = true; }, 600); }
      race.racers.forEach(function (r) { if (!r.you) stepRival(r, 0); });
      return;
    }
    race.t += dt;
    stepPlayer();
    if (!race) return;   /* the player may have just finished */
    race.racers.forEach(function (r) { if (!r.you) stepRival(r, dt); });
    /* rivals finishing after the player is handled by finishRacer →
       the race only ends on the player's finish or a forfeit; rivals
       who finish first simply bank their time */
    if (P.mode !== 'drive') {
      race.offCarT += dt;
      if (race.offCarT > 6) { toast('Out of the car too long — race forfeited!', 2400); endRace(true); return; }
    } else race.offCarT = 0;
    if (race.t > 600) { endRace(true); return; }
    race.hudT -= dt;
    if (race.hudT <= 0 && hudEl) {
      race.hudT = 0.12;
      var order = standings();
      var myIdx = 0;
      order.forEach(function (r, i) { if (r.you) myIdx = i; });
      posEl.textContent = ['1st', '2nd', '3rd', '4th', '5th', '6th'][myIdx] || '–';
      var me = race.racers[0];
      cpEl.textContent = 'Checkpoint ' + Math.min(me.cpDone + 1, race.totalCps) + ' / ' + race.totalCps + (race.circuit.laps > 1 ? ' · Lap ' + Math.min(me.lap, race.circuit.laps) + '/' + race.circuit.laps : '');
      timeEl.textContent = fmtTime(race.t * 1000);
      /* pulse the active checkpoint ring */
      var act = cpMeshes[me.cpDone % cpMeshes.length];
      if (act && act.visible) { var sc = 1 + Math.sin(race.t * 5) * 0.06; act.userData.ring.scale.set(sc, sc, sc); }
    }
  }

  return {
    update: update,
    locksInput: locksInput,
    racing: racing,
    panelOpen: panelOpen,
    startRace: startRace,
    forfeit: forfeit,
    registerTrackCircuit: registerTrackCircuit,
    circuits: allCircuits,
    state: S,
    serialize: function () { return { league: { points: S.points, cupWon: S.cupWon, paintJob: S.paintJob, races: S.races, wins: S.wins, standings: S.standings, best: S.best } }; },
    restore: function (data) {
      if (!data || !data.league) return;
      var d = data.league;
      S.points = d.points | 0; S.cupWon = !!d.cupWon; S.paintJob = !!d.paintJob; S.races = d.races | 0; S.wins = d.wins | 0;
      S.standings = d.standings || {}; S.best = d.best || {};
      RIVALS.forEach(function (r) { if (S.standings[r.id] == null) S.standings[r.id] = 0; });
    },
    dispose: function () {
      cleanupRace();
      scene.remove(board);
      [chipEl, hudEl, countEl, panelEl].forEach(function (el) { if (el) el.remove(); });
    }
  };
}
