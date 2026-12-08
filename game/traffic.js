/* JERICA'S CITY V12 — AMBIENT TRAFFIC (JC-P4-00 Phase A, peds worker).
   Cars driving the avenues on closed rectangular loops.
   - 14 cars on 5 loops: one loop around each of 5 district blocks
     (Diamond Downtown, Dreamland Park, Neon Entertainment, Rainbow
     Estates, Crystal Shopping). Loops run on the avenue centerlines,
     in the RIGHT-HAND lane: lane offset is exactly 5 m from the
     centerline (roads are 20 m wide, so the right lane centre is 5 m
     off centre). Corner order per loop is northbound on the west
     avenue -> eastbound on the north avenue -> southbound on the east
     avenue -> westbound on the south avenue, which is right-hand
     traffic on every leg (verify: northbound on x=-100 sits at
     x=-95 = centreline +5 east; eastbound on z=-100 sits at z=-95;
     southbound on x=100 sits at x=95; westbound on z=100 sits at
     z=95).
   - Cars reuse makeCar()/carGeometries()/carMaterials() from
     lib/city/city-car.js — no car model rebuilt here. ONE shared
     carGeometries() set for all 14 cars; glass/tire/rim/light/under
     materials shared across cars; only the paint material is per-car.
   - Constant 8-12 m/s, wheels spin (spin-group rotation from speed),
     headlights on (emissive is already in the shared materials).
     Cars stop for nothing — no AI, no collision, no player interaction.
   - Performance: precomputed loop segments, plain numbers, no
     per-frame allocation.
   - Node-safe: no document/window access; init() never throws.
   Integration (see NOTES.md): the coordinator calls init(ctx) once;
   init self-registers update() via ctx.registerUpdate — do NOT register
   it a second time in the hook. The repo MUST have
   /lib/city/city-car.js (staged from stage-p3/lib/city/city-car.js with
   its bare 'three' import rewritten to '/lib/three.module.min.js', and
   /lib/utils/BufferGeometryUtils.js alongside it) or this module fails
   to load — see NOTES.md. $0. */
import { carGeometries, carMaterials, makeCar } from '/lib/city/city-car.js';

/* ---------------- shared city grid (Phase A, all workers agree) -------- */
export var LANE_OFFSET = 5;   /* right-lane centre: 5 m off the centreline */

/* Corners in driving order: SW -> NW -> NE -> SE (right-hand traffic
   on every leg, see header). x/z are absolute city coordinates. */
export var TRAFFIC_LOOPS = [
  {
    name: 'Diamond Downtown loop',
    around: 'Diamond Downtown',
    corners: [[-95, 95], [-95, -95], [95, -95], [95, 95]],
    cars: 3
  },
  {
    name: 'Dreamland Park loop',
    around: 'Dreamland Park',
    corners: [[-295, -105], [-295, -295], [-105, -295], [-105, -105]],
    cars: 3
  },
  {
    name: 'Neon Entertainment loop',
    around: 'Neon Entertainment',
    corners: [[105, 95], [105, -95], [295, -95], [295, 95]],
    cars: 3
  },
  {
    name: 'Rainbow Estates loop',
    around: 'Rainbow Estates',
    corners: [[-95, 295], [-95, 105], [95, 105], [95, 295]],
    cars: 3
  },
  {
    name: 'Crystal Shopping loop',
    around: 'Crystal Shopping',
    corners: [[-295, 95], [-295, -95], [-105, -95], [-105, 95]],
    cars: 2
  }
];

export var TRAFFIC_PAINTS = [
  '#FF5252', '#2EC4B6', '#FFD21F', '#3A86FF', '#FF5DA2', '#7ED957',
  '#FF9F1C', '#9D4DFF', '#FFFFFF', '#22223B', '#00B4D8', '#F15BB5',
  '#4CD964', '#FF7A1A'
];
export var TRAFFIC_COUNT = 14;   /* 3+3+3+3+2 — must match TRAFFIC_LOOPS */
export var WHEEL_RADIUS = 0.35;  /* city-car.js tire radius */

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

function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- live state -------------------------------------------- */
var state = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.G || !ctx.G.scene) {
      try { console.warn('[traffic] no scene in ctx, traffic off'); } catch (e) { /* ignore */ }
      return null;
    }
    if (ctx.WORLD && typeof ctx.WORLD.half === 'number' && ctx.WORLD.half < 500) {
      try { console.warn('[traffic] WORLD.half is ' + ctx.WORLD.half + ' (Phase A grid expects 500); loops still built on the shared grid'); } catch (e) { /* ignore */ }
    }
    var scene = ctx.G.scene;
    /* ONE shared geometry set for every car; non-paint materials shared
       too (base set built once, paint swapped per car). */
    var geo = carGeometries();
    var baseMats = carMaterials('#888888', false);
    var cars = [];
    var ci = 0;
    var li, k;
    for (li = 0; li < TRAFFIC_LOOPS.length; li++) {
      var def = TRAFFIC_LOOPS[li];
      var loop = buildLoop(def.corners);
      for (k = 0; k < def.cars; k++) {
        var paint = TRAFFIC_PAINTS[ci % TRAFFIC_PAINTS.length];
        var paintMats = carMaterials(paint, false);
        var mats = {
          paint: paintMats.paint,
          glass: baseMats.glass, tire: baseMats.tire, rim: baseMats.rim,
          head: baseMats.head, tail: baseMats.tail, under: baseMats.under
        };
        var group = makeCar(geo, mats);
        /* deterministic stagger + speed: spread cars around the loop */
        var rng = mulberry32(ci * 131 + 17);
        var s = ((k + 0.5) / def.cars) * loop.total;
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
        var wheels = (group.userData && group.userData.wheels) || [];
        var spins = [];
        for (var w = 0; w < wheels.length; w++) {
          if (wheels[w].userData && wheels[w].userData.spin) spins.push(wheels[w].userData.spin);
        }
        cars.push({
          group: group, spins: spins, loop: loop,
          seg: seg, segS: segS,
          speed: 8 + rng() * 4,             /* 8-12 m/s */
          heading: loop.segs[seg].heading,
          paint: paint
        });
        ci++;
      }
    }
    state = { cars: cars };
    if (typeof ctx.registerUpdate === 'function') {
      try { ctx.registerUpdate(update); } catch (e) { /* hook registers instead */ }
    }
    return { update: update, getCars: getCars, count: cars.length };
  } catch (err) {
    try { console.warn('[traffic] init failed (traffic off, game plays on):', err && err.message ? err.message : err); } catch (e) { /* ignore */ }
    return null;
  }
}

export function getCars() {
  return state ? state.cars : [];
}

export function update(dt, t) {
  if (!state) return;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  var cars = state.cars;
  var i, car, loop, seg, w;
  for (i = 0; i < cars.length; i++) {
    car = cars[i];
    loop = car.loop;
    car.segS += car.speed * dt;
    while (car.segS >= loop.segs[car.seg].len) {
      car.segS -= loop.segs[car.seg].len;
      car.seg = (car.seg + 1) % loop.segs.length;
    }
    seg = loop.segs[car.seg];
    car.group.position.set(
      seg.x1 + seg.dx * car.segS,
      0,
      seg.z1 + seg.dz * car.segS
    );
    /* turn toward the segment heading (fast enough to look like a
       corner, slow enough not to snap) */
    var diff = wrapAngle(seg.heading - car.heading);
    car.heading += diff * Math.min(1, 5 * dt);
    car.group.rotation.y = car.heading;
    /* wheels spin from road speed */
    var spin = car.speed * dt / WHEEL_RADIUS;
    for (w = 0; w < car.spins.length; w++) car.spins[w].rotation.x += spin;
  }
}
