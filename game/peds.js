/* JERICA'S CITY V12 — PEDESTRIANS (JC-P4-00 Phase A, peds worker).
   Walking people on the streets + a plaza crowd for the full city.
   - ~40 walkers + 4 chatters (44 total): 3 walkers on a sidewalk loop
     around every district block, 3 more on the Diamond Downtown block
     loop, 4 on the plaza loop, 2 chatting pairs standing on the plaza.
   - Built with buildPerson() (the proven jadon-characters rig, same as
     Jerica/DAD) at 'crowd' quality, with deterministic varied looks:
     skin tones, hair styles/colors, eye colors, outfits, heights.
   - Sidewalk loops: rectangular loops around each 180x180 district
     block, exactly 12 m out from the avenue centerlines (roads are
     20 m wide, so 12 m puts the walk line on the sidewalk strip just
     off the road edge, never through a building). Plaza loop hugs the
     Diamond Downtown plaza edge, 2 m clear of the nearest walls
     (ARCADE east face x42, STUDIO west face x-44, HOTEL north face
     z-44, apartment east wall x42).
   - Walkers move 1-1.5 m/s, gentle turn at corners, simple walk bob
     driven straight off the buildPerson pivots (no poseAvatar import:
     that lives in jerica-game.js and would be circular).
   - NO player collision: peds are walk-through by design. Adding a
     collider per ped could trap Jerica between peds; the player walks
     straight through them. (See NOTES.md.)
   - Performance: one shared material cache inside jadon-characters
     (same color = same material); 'crowd' quality geometry; update()
     does no per-frame allocation (precomputed segments, plain numbers).
   - Node-safe: no document/window access at all; init() never throws.
   Integration (see NOTES.md): the coordinator calls init(ctx) once;
   init self-registers update() via ctx.registerUpdate — do NOT register
   it a second time in the hook. $0. */
import { buildPerson } from '/lib/jadon/jadon-characters.js';
import { residentProfile, dialogueFor, reactionFor, canGreet } from './residents.js';

/* ---------------- shared city grid (Phase A, all workers agree) -------- */
export var ROAD_HALF = 10;        /* roads are 20 m wide */
export var SIDEWALK_OFFSET = 12;  /* ped walk line: 12 m from avenue centreline */
export var BLOCK_HALF = 88;       /* cell centre +/- 88 = the sidewalk loop */

export var DISTRICTS = [
  { name: 'Starlight Beach', cx: -200, cz: -400 },
  { name: 'Racing & Aviation', cx: 0, cz: -400 },
  { name: 'Transport Hub', cx: 200, cz: -400 },
  { name: 'Dreamland Park', cx: -200, cz: -200 },
  { name: 'Adventure Mountain', cx: 0, cz: -200 },
  { name: 'Enchanted Kingdom', cx: 200, cz: -200 },
  { name: 'Crystal Shopping', cx: -200, cz: 0 },
  { name: 'Diamond Downtown', cx: 0, cz: 0 },
  { name: 'Neon Entertainment', cx: 200, cz: 0 },
  { name: 'Rainbow Estates', cx: -200, cz: 200 },
  { name: 'Animal Paradise', cx: 0, cz: 200 },
  { name: 'Creative Arts', cx: 200, cz: 200 }
];

/* One sidewalk loop per district: rectangle around the block, corners in
   walking order (west edge south->north, north edge west->east, east
   edge north->south, south edge east->west). */
export var PED_LOOPS = DISTRICTS.map(function (d) {
  var h = BLOCK_HALF;
  return {
    district: d.name, cx: d.cx, cz: d.cz,
    corners: [
      [d.cx - h, d.cz + h], [d.cx - h, d.cz - h],
      [d.cx + h, d.cz - h], [d.cx + h, d.cz + h]
    ]
  };
});

/* Diamond Downtown plaza loop: hugs the 96x96 plaza edge, 2 m clear of
   the nearest walls (see header). Corners in walking order. */
export var PLAZA_LOOP = {
  district: 'Diamond Downtown plaza',
  corners: [[-46, 44], [-46, -46], [44, -46], [44, 44]]
};

/* Chatting pairs standing on the south plaza (open ground, clear of the
   cafe, bakery, spawn lane and both streets). a/b face each other. */
export var CHAT_SPOTS = [
  { a: [-14, 40], b: [-12.6, 41] },
  { a: [10, 42], b: [11.4, 43] }
];

export var PEDS_PER_BLOCK_LOOP = 3;
export var PEDS_PLAZA_LOOP = 4;
export var PED_CHAT_COUNT = 4;   /* 2 pairs */
export var PED_WALK_COUNT = 40;  /* 12 block loops x3 + plaza loop x4 */
export var PED_COUNT = 44;       /* walkers + chatters */

/* ---------------- deterministic variety (same seed, same person) -------- */
var SKINS = ['#FFDFC4', '#F1C27D', '#E8B08A', '#C68642', '#A0663A', '#8D5524'];
var HAIRS = ['#191008', '#2B1B0E', '#4A2C17', '#6B4423', '#8B5A2B', '#B5522A', '#D9B26F', '#E8E3D8'];
var HAIR_STYLES = ['tousled', 'spiky', 'bun', 'curly', 'flattop', 'ponytail', 'waves', 'balding'];
var EYES = ['#3A2A18', '#5A3A1A', '#2E5A2E', '#2A4A7A', '#6B6B6B'];
var TOP_COLORS = ['#FF5252', '#FF9F1C', '#FFE14D', '#4CD964', '#2EC4B6', '#3A86FF', '#8338EC', '#FF5DA2', '#00B4D8', '#FFFFFF'];
var TOP_TYPES = ['tee', 'tee', 'hoodie', 'jacket', 'uniform'];
var BOTTOM_COLORS = ['#2B4C7E', '#3D3D3D', '#6B4F3A', '#1F7A8C', '#7A7A7A', '#22223B', '#5E548E'];
var SHOE_COLORS = ['#222222', '#FFFFFF', '#B23A48', '#3A3A3A'];

function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pedSpec(seed) {
  var rng = mulberry32(seed * 7919 + 101);
  function pick(a) { return a[(rng() * a.length) | 0]; }
  var adult = rng() > 0.22;
  var topColor = pick(TOP_COLORS);
  return {
    id: 'ped-' + seed, quality: 'crowd', seed: seed,
    height: adult ? 1.58 + rng() * 0.3 : 1.08 + rng() * 0.25,
    build: adult ? pick(['slim', 'average', 'average', 'stocky']) : 'kid',
    skin: pick(SKINS), hairColor: pick(HAIRS), hairStyle: pick(HAIR_STYLES),
    eyeColor: pick(EYES), glasses: rng() < 0.12 ? 'clear' : undefined,
    accent: pick(TOP_COLORS),
    top: { type: pick(TOP_TYPES), color: topColor, sleeves: rng() < 0.4 ? 'long' : undefined },
    bottom: { type: pick(['jeans', 'pants', 'pants', 'shorts']), color: pick(BOTTOM_COLORS) },
    shoes: pick(SHOE_COLORS)
  };
}

/* ---------------- loop math (precomputed, no per-frame allocation) ------ */
function buildLoop(corners) {
  var segs = [];
  var total = 0;
  var i, x1, z1, x2, z2, dx, dz, len;
  for (i = 0; i < corners.length; i++) {
    x1 = corners[i][0]; z1 = corners[i][1];
    x2 = corners[(i + 1) % corners.length][0]; z2 = corners[(i + 1) % corners.length][1];
    dx = x2 - x1; dz = z2 - z1;
    len = Math.sqrt(dx * dx + dz * dz);
    segs.push({ x1: x1, z1: z1, dx: dx / len, dz: dz / len, len: len, start: total, heading: Math.atan2(dx, dz) });
    total += len;
  }
  return { corners: corners, segs: segs, total: total };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/* ---------------- live state -------------------------------------------- */
var state = null;

function makeWalker(scene, loop, seed, stagger) {
  var spec = pedSpec(seed);
  var group = buildPerson(spec);
  var pivots = group.userData.pivots || {};
  var hipY = pivots.hips ? pivots.hips.position.y : 0;
  /* deterministic stagger: spread walkers around the loop */
  var s = (stagger * loop.total) % loop.total;
  var seg = 0;
  while (seg < loop.segs.length - 1 && s >= loop.segs[seg].start + loop.segs[seg].len) seg++;
  var segS = s - loop.segs[seg].start;
  group.position.set(
    loop.segs[seg].x1 + loop.segs[seg].dx * segS,
    0,
    loop.segs[seg].z1 + loop.segs[seg].dz * segS
  );
  group.rotation.y = loop.segs[seg].heading;
  scene.add(group);
  var rng = mulberry32(seed * 31 + 7);
  return {
    group: group, pivots: pivots, hipY: hipY, loop: loop,
    seg: seg, segS: segS,
    speed: 1.0 + rng() * 0.5,          /* 1-1.5 m/s */
    phase: rng() * Math.PI * 2,
    heading: loop.segs[seg].heading,
    standing: false, seed: seed, profile: residentProfile(seed),
    pauseT: 0, lastGreetMs: 0, talkTurn: 0, dodgeX: 0, dodgeZ: 0
  };
}

function makeChatter(scene, spot, seed, which) {
  var spec = pedSpec(seed);
  var group = buildPerson(spec);
  var pivots = group.userData.pivots || {};
  var p = which === 0 ? spot.a : spot.b;
  var q = which === 0 ? spot.b : spot.a;
  group.position.set(p[0], 0, p[1]);
  group.rotation.y = Math.atan2(q[0] - p[0], q[1] - p[1]);
  scene.add(group);
  return {
    group: group, pivots: pivots, hipY: pivots.hips ? pivots.hips.position.y : 0,
    loop: null, seg: 0, segS: 0, speed: 0, phase: 0,
    heading: group.rotation.y, standing: true, seed: seed, profile: residentProfile(seed),
    pauseT: 0, lastGreetMs: 0, talkTurn: 0, dodgeX: 0, dodgeZ: 0
  };
}

/* Simple procedural walk: swing thighs/knees/arms off the pivots, bob
   the hips. Mirrors poseAvatar's language (same pivot names) without
   importing the game module. */
function poseWalk(ped, dt) {
  var piv = ped.pivots;
  ped.phase += ped.speed * dt * 2.1;
  var sw = Math.sin(ped.phase);
  var sw2 = Math.sin(ped.phase + Math.PI);
  if (piv.thighL) piv.thighL.rotation.x = sw * 0.55;
  if (piv.thighR) piv.thighR.rotation.x = sw2 * 0.55;
  if (piv.kneeL) piv.kneeL.rotation.x = Math.max(0, sw2) * 0.7;
  if (piv.kneeR) piv.kneeR.rotation.x = Math.max(0, sw) * 0.7;
  if (piv.shoulderL) piv.shoulderL.rotation.x = sw2 * 0.4;
  if (piv.shoulderR) piv.shoulderR.rotation.x = sw * 0.4;
  if (piv.spine) piv.spine.rotation.x = 0.05;
  if (piv.hips) piv.hips.position.y = ped.hipY + Math.abs(Math.cos(ped.phase)) * 0.03;
}

function poseIdle(ped, t) {
  var piv = ped.pivots;
  var b = Math.sin(t * 1.3 + ped.seed) * 0.015;
  if (piv.spine) piv.spine.rotation.x = 0.02 + b;
  if (piv.shoulderL) piv.shoulderL.rotation.x = b;
  if (piv.shoulderR) piv.shoulderR.rotation.x = b;
  if (piv.head) piv.head.rotation.y = Math.sin(t * 0.45 + ped.seed * 1.7) * 0.18;
  if (piv.thighL) piv.thighL.rotation.x = 0;
  if (piv.thighR) piv.thighR.rotation.x = 0;
  if (piv.kneeL) piv.kneeL.rotation.x = 0;
  if (piv.kneeR) piv.kneeR.rotation.x = 0;
}

export function init(ctx) {
  try {
    if (!ctx || !ctx.G || !ctx.G.scene) {
      try { console.warn('[peds] no scene in ctx, peds off'); } catch (e) { /* ignore */ }
      return null;
    }
    if (ctx.WORLD && typeof ctx.WORLD.half === 'number' && ctx.WORLD.half < 500) {
      try { console.warn('[peds] WORLD.half is ' + ctx.WORLD.half + ' (Phase A grid expects 500); loops still built on the shared grid'); } catch (e) { /* ignore */ }
    }
    var scene = ctx.G.scene;
    var loops = PED_LOOPS.map(function (l) { return buildLoop(l.corners); });
    var plaza = buildLoop(PLAZA_LOOP.corners);
    var peds = [];
    var seed = 1;
    var i, j;
    /* 3 walkers on every district block loop */
    for (i = 0; i < loops.length; i++) {
      for (j = 0; j < PEDS_PER_BLOCK_LOOP; j++) {
        peds.push(makeWalker(scene, loops[i], seed++, (j + 0.5) / PEDS_PER_BLOCK_LOOP));
      }
    }
    /* 4 walkers on the plaza loop */
    for (j = 0; j < PEDS_PLAZA_LOOP; j++) {
      peds.push(makeWalker(scene, plaza, seed++, (j + 0.5) / PEDS_PLAZA_LOOP));
    }
    /* 2 chatting pairs standing on the plaza */
    for (i = 0; i < CHAT_SPOTS.length; i++) {
      peds.push(makeChatter(scene, CHAT_SPOTS[i], seed++, 0));
      peds.push(makeChatter(scene, CHAT_SPOTS[i], seed++, 1));
    }
    state = { peds: peds, loops: loops, plaza: plaza, ctx: ctx, lastGlobalGreetMs: 0 };
    if (typeof ctx.registerUpdate === 'function') {
      try { ctx.registerUpdate(update); } catch (e) { /* hook registers instead */ }
    }
    return { update: update, getPeds: getPeds, count: peds.length };
  } catch (err) {
    try { console.warn('[peds] init failed (peds off, game plays on):', err && err.message ? err.message : err); } catch (e) { /* ignore */ }
    return null;
  }
}

export function getPeds() {
  return state ? state.peds : [];
}

export function update(dt, t) {
  if (!state) return;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  var peds = state.peds;
  var i, ped, loop, seg;
  var player = (state.ctx && state.ctx.G) ? state.ctx.G.player : null;
  var nowMs = Date.now();
  for (i = 0; i < peds.length; i++) {
    ped = peds[i];
    /* Residents react to Jerica: greet (pause + face + line) in friendly
       range, step aside when she is about to walk through them. */
    if (player && isFinite(player.x) && isFinite(player.z)) {
      var dx = ped.group.position.x - player.x;
      var dz = ped.group.position.z - player.z;
      var dist = Math.sqrt(dx * dx + dz * dz);
      var pSpeed = Math.sqrt((player.vx || 0) * (player.vx || 0) + (player.vz || 0) * (player.vz || 0));
      var react = reactionFor(ped.seed, dist, pSpeed).action;
      if (react === 'step-aside' && dist > 0.01) {
        ped.dodgeX = (dx / dist) * 0.9;
        ped.dodgeZ = (dz / dist) * 0.9;
        if (canGreet(nowMs, ped.lastGreetMs, state.lastGlobalGreetMs) && state.ctx.toast) {
          state.ctx.toast('💬 ' + ped.profile.name + ': "' + dialogueFor(ped.seed, 'startled', ped.talkTurn++) + '"', 2600);
          ped.lastGreetMs = nowMs; state.lastGlobalGreetMs = nowMs;
        }
      } else if (react === 'greet' && canGreet(nowMs, ped.lastGreetMs, state.lastGlobalGreetMs)) {
        ped.pauseT = 2.4;
        ped.heading = Math.atan2(player.x - ped.group.position.x, player.z - ped.group.position.z);
        ped.group.rotation.y = ped.heading;
        if (state.ctx.toast) {
          var situation = (ped.talkTurn % 3 === 2) ? 'hint' : 'greet';
          state.ctx.toast('💬 ' + ped.profile.name + ' (' + ped.profile.role + '): "' + dialogueFor(ped.seed, situation, ped.talkTurn++) + '"', 3600);
        }
        ped.lastGreetMs = nowMs; state.lastGlobalGreetMs = nowMs;
      }
    }
    ped.dodgeX *= Math.max(0, 1 - 2.2 * dt);
    ped.dodgeZ *= Math.max(0, 1 - 2.2 * dt);
    if (ped.pauseT > 0) {
      ped.pauseT -= dt;
      ped.group.position.x += ped.dodgeX * dt * 2;
      ped.group.position.z += ped.dodgeZ * dt * 2;
      poseIdle(ped, t || 0);
      continue;
    }
    if (ped.standing) {
      ped.group.position.x += ped.dodgeX * dt * 2;
      ped.group.position.z += ped.dodgeZ * dt * 2;
      poseIdle(ped, t || 0); continue;
    }
    loop = ped.loop;
    ped.segS += ped.speed * dt;
    while (ped.segS >= loop.segs[ped.seg].len) {
      ped.segS -= loop.segs[ped.seg].len;
      ped.seg = (ped.seg + 1) % loop.segs.length;
    }
    seg = loop.segs[ped.seg];
    ped.group.position.set(
      seg.x1 + seg.dx * ped.segS + ped.dodgeX,
      Math.abs(Math.sin(ped.phase)) * 0.035,
      seg.z1 + seg.dz * ped.segS + ped.dodgeZ
    );
    /* gentle turn toward the segment heading */
    var diff = wrapAngle(seg.heading - ped.heading);
    ped.heading += diff * Math.min(1, 4 * dt);
    ped.group.rotation.y = ped.heading;
    poseWalk(ped, dt);
  }
}
