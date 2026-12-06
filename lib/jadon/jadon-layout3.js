/* Jadon's City — WORLD EXPANSION layout (world3 piece, 2026-12-05).
   Pure, deterministic plan for everything the expansion adds beyond the
   street grid: Jadon International Airport (east edge), the Whispering
   Woods forest (west edge), the Jadon GP race track (north edge), the
   Roller Rink (south-west outskirts), the Northgate annex building row
   (densify), and the walk-in interiors registry (rooms live in a lot
   under the city at INTERIOR_Y). No DOM, no three.js, no network —
   same contract as jadon-layout.js. Units are meters. +x east, -z north.

   The terrain/surface hooks live in jadon-layout.js: the core calls
   JL.setWorld3(zonesFor()) BEFORE buildWorld, and terrainHeight /
   surfaceAt consult the registered zones (flattening + surface types),
   while the forest + track-access trails are appended to JL.TRAILS so
   the world's own ribbon builder draws them. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JadonLayout3 = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sstep(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function rectDist(x, z, r) {
    var dx = Math.max(Math.abs(x - r.x) - r.hw, 0), dz = Math.max(Math.abs(z - r.z) - r.hd, 0);
    return Math.hypot(dx, dz);
  }
  function segDist(x, z, s) {
    var dx = s.x1 - s.x0, dz = s.z1 - s.z0, L2 = dx * dx + dz * dz;
    var t = L2 ? ((x - s.x0) * dx + (z - s.z0) * dz) / L2 : 0;
    t = clamp(t, 0, 1);
    return Math.hypot(x - (s.x0 + dx * t), z - (s.z0 + dz * t));
  }
  function polyDist(x, z, pts) {
    var best = Infinity;
    for (var i = 0; i + 1 < pts.length; i++) {
      var d = segDist(x, z, { x0: pts[i].x, z0: pts[i].z, x1: pts[i + 1].x, z1: pts[i + 1].z });
      if (d < best) best = d;
    }
    return best;
  }

  /* ================= AIRPORT — Jadon International (east edge) =================
     Runway runs north-south at x=452 (280 m of asphalt), terminal + tower +
     hangar west of it, taxiway west to the ring road's east point (352, -30).
     Everything sits inside the terrain sheet (|coord| < 490). */
  var AIRPORT = {
    name: 'Jadon International Airport',
    cx: 430, cz: -30,
    runway: { x: 452, z0: -170, z1: 110, w: 26 },
    apron: { x: 428, z: -29, hw: 11, hd: 42 },
    taxiway: { x0: 349, x1: 420, z: -30, w: 9 },
    terminal: { x: 406, z: -30, w: 20, d: 40, floors: 3, style: 'glass' },
    tower: { x: 414, z: 48, r: 2.2, shaftH: 22, cabR: 3.4 },
    hangar: { x: 410, z: -108, w: 22, d: 18, h: 8 },
    plane: { x: 430, z: -58, heading: Math.PI / 2 },   // parked on the apron, nose east
    windsock: { x: 424, z: 96 },
    beacon: { x: 439, z: 118 },
    viewing: { x: 424, z: 128 },
    flags: [   // dressing in front of the terminal (west face), north -> south
      { x: 390.5, z: -52, design: 'usa' },
      { x: 390.5, z: -41, design: 'canada' },
      { x: 390.5, z: -30, design: 'japan' },
      { x: 390.5, z: -19, design: 'brazil' },
      { x: 390.5, z: -8, design: 'france' }
    ],
    flatZone: { x: 431, z: -30, hw: 48, hd: 156, keep: 0 }
  };

  /* ================= FOREST — the Whispering Woods (west edge) =================
     Opposite the airport. A winding dirt trail enters from the dirt ring
     trail (r=386) at (-381, 60), loops past two clearings to the campsite
     and back out. Trees keep off the trail and out of the clearings. */
  var FOREST = {
    name: 'Whispering Woods',
    cx: -440, cz: 60,
    rect: { x: -440, z: 60, hw: 48, hd: 90 },
    trail: [
      { x: -381, z: 60 }, { x: -398, z: 66 }, { x: -412, z: 58 }, { x: -424, z: 74 },
      { x: -431, z: 96 }, { x: -445, z: 102 }, { x: -458, z: 88 }, { x: -466, z: 64 },
      { x: -462, z: 40 }, { x: -448, z: 26 }, { x: -428, z: 30 }, { x: -408, z: 40 },
      { x: -392, z: 48 }
    ],
    trailW: 3.2,
    clearings: [
      { x: -445, z: 102, r: 9 },    // campsite clearing
      { x: -416, z: 64, r: 6 },
      { x: -455, z: 44, r: 5.5 }
    ],
    campsite: { x: -445, z: 102, tent: { x: -449, z: 107, h: 2.7 }, fire: { x: -442, z: 99 } },
    flatZone: { x: -440, z: 60, hw: 48, hd: 90, keep: 0.35 },
    treeCounts: { high: 420, medium: 300, low: 180 }
  };
  /* Deterministic tree placement: rejection-sampled with the layout rng,
     kept >= 3.4 m off the trail centreline, outside clearings (+1.5 m),
     and >= 2.6 m from every other tree. Jadon (r 0.33) threads between
     trunks easily; a car (hw ~1) cannot — trees are car solids. */
  function forestTrees(JL, count) {
    var r = JL.rng(JL.hashStr('world3:forest')), out = [], tries = 0;
    var R = FOREST.rect;
    while (out.length < count && tries < count * 30) {
      tries++;
      var x = R.x + (r() * 2 - 1) * (R.hw - 2), z = R.z + (r() * 2 - 1) * (R.hd - 2);
      if (polyDist(x, z, FOREST.trail) < 3.4) continue;
      var bad = false;
      for (var c = 0; c < FOREST.clearings.length; c++) {
        var cl = FOREST.clearings[c];
        if (Math.hypot(x - cl.x, z - cl.z) < cl.r + 1.5) { bad = true; break; }
      }
      if (bad) continue;
      for (var i = 0; i < out.length; i++) {
        var dx = x - out[i].x, dz = z - out[i].z;
        if (dx * dx + dz * dz < 6.8) { bad = true; break; }
      }
      if (bad) continue;
      out.push({ x: x, z: z, s: 0.8 + r() * 0.55, rot: r() * 6.283, v: r() < 0.5 ? 0 : 1 });
    }
    return out;
  }
  /* Canopy spots the ambience hook can hang birdsong on (data only). */
  function forestBirdSpots(JL) {
    var trees = forestTrees(JL, 60), out = [];
    for (var i = 0; i < trees.length; i += 7) out.push({ x: trees[i].x, y: 5.2 * trees[i].s, z: trees[i].z });
    return out;
  }

  /* ================= RACE TRACK — Jadon GP (north edge) =================
     A closed circuit defined by control points, sampled with a closed
     Catmull-Rom spline. THE LEAGUE CONTRACT: raceTrack() returns
     { id, name, width, totalLength, samples, checkpoints, startPose,
       pitLane, grandstand } — samples are {x, z, h, d} (heading, arc
     length) roughly every 3.5 m; checkpoints are {x, z, r, h, idx, d}
     spaced ~38 m of arc; startPose is {x, z, h} on the start line. */
  var TRACK_CTRL = [
    { x: -78, z: -452 }, { x: 30, z: -458 }, { x: 74, z: -450 }, { x: 84, z: -424 },
    { x: 60, z: -402 }, { x: 18, z: -398 }, { x: -16, z: -408 }, { x: -52, z: -396 },
    { x: -80, z: -410 }, { x: -86, z: -434 }
  ];
  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return {
      x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p0.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p0.x) * t3),
      z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p0.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p0.z) * t3)
    };
  }
  var _track = null;
  function raceTrack() {
    if (_track) return _track;
    var n = TRACK_CTRL.length, raw = [], i, k;
    for (i = 0; i < n; i++) {
      var p0 = TRACK_CTRL[(i + n - 1) % n], p1 = TRACK_CTRL[i], p2 = TRACK_CTRL[(i + 1) % n], p3 = TRACK_CTRL[(i + 2) % n];
      var segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z), steps = Math.max(4, Math.round(segLen / 3.5));
      for (k = 0; k < steps; k++) raw.push(catmull(p0, p1, p2, p3, k / steps));
    }
    // arc lengths + headings + curvature flag (for the curb painting)
    var samples = [], total = 0;
    for (i = 0; i < raw.length; i++) {
      var a = raw[i], b = raw[(i + 1) % raw.length];
      if (i > 0) total += Math.hypot(a.x - raw[i - 1].x, a.z - raw[i - 1].z);
      samples.push({ x: a.x, z: a.z, h: Math.atan2(b.x - a.x, b.z - a.z), d: total, curve: 0 });
    }
    total += Math.hypot(raw[0].x - raw[raw.length - 1].x, raw[0].z - raw[raw.length - 1].z);
    for (i = 0; i < samples.length; i++) {
      var pa = samples[(i + samples.length - 1) % samples.length], pb = samples[(i + 1) % samples.length];
      var dh = pb.h - pa.h;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      samples[i].curve = Math.abs(dh);
    }
    var checkpoints = [], nextAt = 0;
    for (i = 0; i < samples.length; i++) {
      if (samples[i].d >= nextAt) {
        checkpoints.push({ x: samples[i].x, z: samples[i].z, r: 10, h: samples[i].h, idx: checkpoints.length, d: samples[i].d });
        nextAt = samples[i].d + 38;
      }
    }
    var s0 = samples[0];
    _track = {
      id: 'jadon-gp',
      name: 'Jadon GP',
      width: 11,
      totalLength: total,
      samples: samples,
      checkpoints: checkpoints,
      startPose: { x: s0.x, z: s0.z, h: s0.h },
      pitLane: { from: { x: -58, z: -441 }, to: { x: 26, z: -441 }, boxes: 6 },
      grandstand: { x: -6, z: -470, w: 34 },
      flatZone: { x: 0, z: -437, hw: 104, hd: 55, keep: 0 }
    };
    return _track;
  }
  /* Point + heading at arc distance d (wraps). League/helpers convenience. */
  function trackPointAt(track, d) {
    var s = track.samples, total = track.totalLength;
    d = ((d % total) + total) % total;
    var lo = 0, hi = s.length - 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (s[mid].d < d) lo = mid + 1; else hi = mid; }
    var i = lo % s.length, prev = s[(i + s.length - 1) % s.length], cur = s[i];
    var segD = (cur.d - prev.d + total) % total || 1;
    var t = clamp((d - prev.d + total) % total / segD, 0, 1);
    return { x: prev.x + (cur.x - prev.x) * t, z: prev.z + (cur.z - prev.z) * t, h: cur.h };
  }

  /* ================= ROLLER RINK (south-west outskirts) =================
     Open-air oval next to the skate park. Its pad registers as 'park'
     surface (the fastest, grippiest one) — that IS the blade bonus:
     rollerblades already treat park concrete as home turf. */
  var RINK = {
    name: 'Roller Rink',
    x: -128, z: 374, rx: 23, rz: 16,
    flatZone: { x: -128, z: 374, hw: 27, hd: 20, keep: 0 },
    boombox: { x: -103, z: 374 }
  };

  /* ================= ANNEX — Northgate row (densify) =================
     Thirteen new buildings on pads along an arc of radius 370 (between
     the ring road's outer edge at 358 and the dirt ring at 384), facing
     the city. The middle one (a = 0) is the Jadon Cinema — the movie
     theater whose interior is in the INTERIORS registry. Two more low
     buildings sit by the airport taxiway, two cabins at the forest edge. */
  function annexList(JL) {
    var out = [], styles = ['glass', 'brick', 'concrete', 'glass', 'stone'];
    for (var i = 0; i < 13; i++) {
      var a = -1.05 + i * 0.175;
      var r = JL.rng(JL.hashStr('world3:annex:' + i));
      var x = Math.sin(a) * 370, z = -Math.cos(a) * 370;
      if (i === 6) {
        out.push({ x: x, z: z, rot: a, w: 34, d: 24, floors: 2, style: 'brick', name: 'Jadon Cinema', theater: true, billboard: 'JADON CINEMA' });
        continue;
      }
      out.push({
        x: x, z: z, rot: a,
        w: 20 + r() * 7, d: 18 + r() * 6,
        floors: 3 + Math.floor(r() * 13),
        style: styles[Math.floor(r() * styles.length)],
        billboard: i % 4 === 1 ? ['SKY MOTEL', 'BURGER BARN 2', 'SOCKS EMPORIUM', 'GYM - NOW WITH SOCKS'][Math.floor(i / 4) % 4] : null
      });
    }
    out.push({ x: 372, z: 8, rot: Math.PI / 2, w: 18, d: 12, floors: 2, style: 'concrete', name: 'Sky Motel', billboard: 'SKY MOTEL' });
    out.push({ x: 372, z: -64, rot: Math.PI / 2, w: 16, d: 11, floors: 1, style: 'brick', name: 'Runway Diner', billboard: null });
    out.push({ x: -420, z: 44, rot: 0.5, w: 8, d: 7, floors: 1, style: 'brick', name: 'Ranger Cabin', billboard: null });
    out.push({ x: -466, z: 118, rot: -0.4, w: 8, d: 7, floors: 1, style: 'brick', name: 'Scout Cabin', billboard: null });
    return out;
  }
  /* The cinema's street door (south face, toward the ring road). */
  var THEATER_DOOR = { x: 0, z: -356.2 };

  /* ================= INTERIORS registry =================
     Rooms live in a lot UNDER the city at INTERIOR_Y (see world3 notes:
     groundOverride + the pushOut deep-y patch make this work). Local
     frame per room: door on the south wall (+z), spawn just inside it.
     Props/staff use local dx/dz from the room centre. */
  var INTERIOR_Y = -120;
  var INTERIORS = [
    {
      id: 'theater', name: 'Jadon Cinema', hostKind: 'theater',
      cx: -60, cz: -40, w: 46, d: 32, screen: true,
      staff: { name: 'Poppy', voice: { kind: 'woman', pitch: 1.25, rate: 1.05 }, dx: 6, dz: 11.5, color: 0xff5470,
        lines: ['Welcome to Jadon Cinema! The floor is only a LITTLE sticky.', 'No running in the lobby. Dramatic slow-motion walking is fine.', 'The popcorn machine has ONE setting: MORE POPCORN.'] },
      props: [
        { kind: 'popcorn', label: 'Grab popcorn', dx: 9.5, dz: 12, r: 2.6, sfx: 'eat', toast: 'Popcorn! Extra butter, zero regrets.' },
        { kind: 'watch', label: 'Watch the movie', dx: 0, dz: -6, r: 3.4, sfx: 'ding', toast: '' },
        { kind: 'board', label: 'Now showing board', dx: -14, dz: 13.5, r: 2.6, sfx: 'ui', toast: 'NOW SHOWING: the one with the dog. It is always the one with the dog.' }
      ]
    },
    {
      id: 'arcade', name: 'Mega Arcade', hostKind: 'arcade',
      cx: 30, cz: -45, w: 24, d: 18,
      staff: { name: 'Pixel', voice: { kind: 'kid', pitch: 1.5, rate: 1.1 }, dx: -8, dz: 5, color: 0xb455ff,
        lines: ['The claw machine is NOT rigged. The claw is just shy.', 'High score on Bonk Blaster gets their name on the wall. In crayon.', 'Tokens are free. Glory is forever.'] },
      props: [
        { kind: 'cabinet', label: 'Play Bonk Blaster', dx: -6, dz: -6, r: 2.4, sfx: 'coin', toast: 'HIGH SCORE! Pixel wrote your name on the wall. In crayon.' },
        { kind: 'cabinet', label: 'Play Rocket Racer', dx: 0, dz: -6.5, r: 2.4, sfx: 'coin', toast: 'So close! The rocket winked at you.' },
        { kind: 'counter', label: 'Prize counter', dx: 8.5, dz: 4, r: 2.6, sfx: 'gem', toast: 'You traded 9,000 tickets for a pencil. A LEGENDARY pencil.' }
      ]
    },
    {
      id: 'pizza', name: 'Pizza Palace', hostKind: 'pizza',
      cx: 75, cz: 10, w: 22, d: 16,
      staff: { name: 'Chef Tony', voice: { kind: 'man', pitch: 0.8, rate: 0.95 }, dx: -7, dz: -4, color: 0xffa24a,
        lines: ['The secret ingredient? A second, smaller pizza hidden inside the first.', 'We do NOT talk about the pineapple incident.', 'Every pizza is a personal pizza if you believe in yourself.'] },
      props: [
        { kind: 'oven', label: 'Peek in the oven', dx: -8.5, dz: -5.5, r: 2.4, sfx: 'ding', toast: 'A pizza shaped like Rocket is baking. Chef Tony has questions too.' },
        { kind: 'table', label: 'Sit a spell', dx: 3, dz: 2, r: 2.4, sfx: 'ui', toast: 'Best seat in the house. The parmesan is within arm’s reach.' },
        { kind: 'board', label: 'Read the menu', dx: 6, dz: -6.8, r: 2.4, sfx: 'ui', toast: 'MENU: Cheese, Pepperoni, and the Mysterious Third Option (it is also cheese).' }
      ]
    },
    {
      id: 'toys', name: 'Toy Box', hostKind: 'toys',
      cx: -15, cz: 35, w: 20, d: 16,
      staff: { name: 'Buttons', voice: { kind: 'woman', pitch: 1.35, rate: 1.0 }, dx: 6.5, dz: 4.5, color: 0xff6b6b,
        lines: ['The teddy bears unionized. They demand more hugs. Fair.', 'Every kite in here has been crashed exactly once. By me.', 'Shh — the toy dinosaurs are sleeping. They dream of meteor insurance.'] },
      props: [
        { kind: 'rocket', label: 'Toy rocket', dx: -6, dz: -4.5, r: 2.6, sfx: 'whoosh', toast: 'The toy rocket does a loop and lands in the teddy bears. They applaud.' },
        { kind: 'shelf', label: 'Browse the shelves', dx: 0, dz: -6.5, r: 2.6, sfx: 'pop', toast: 'You found a wind-up frog. It winds itself up and hops off importantly.' },
        { kind: 'shelf', label: 'Puzzle shelf', dx: 7.5, dz: -5, r: 2.4, sfx: 'pop', toast: 'A 1,000-piece puzzle of a plain white wall. For advanced puzzlers.' }
      ]
    },
    {
      id: 'icecream', name: 'Ice Cream Igloo', hostKind: 'icecream',
      cx: -70, cz: 30, w: 16, d: 14,
      staff: { name: 'Sprinkles', voice: { kind: 'kid', pitch: 1.6, rate: 1.05 }, dx: -4.5, dz: 3.5, color: 0x7fe3ff,
        lines: ['Flavor of the day: Purple. It tastes like purple.', 'Brain freeze is just your brain doing a little dance.', 'The sprinkles are load-bearing. Do not remove the sprinkles.'] },
      props: [
        { kind: 'counter', label: 'Flavor board', dx: 0, dz: -5.6, r: 2.6, sfx: 'ui', toast: 'TODAY: Purple, Minty Moon, and Choco-Lava (served at a safe temperature).' },
        { kind: 'cone', label: 'Giant cone', dx: 5, dz: -3, r: 2.4, sfx: 'eat', toast: 'The giant cone is decorative. Sprinkles has checked. Thrice.' },
        { kind: 'table', label: 'Booth seat', dx: -4, dz: -2, r: 2.2, sfx: 'ui', toast: 'The booth squeaks a happy squeak when you sit.' }
      ]
    }
  ];
  function interiorById(id) {
    for (var i = 0; i < INTERIORS.length; i++) if (INTERIORS[i].id === id) return INTERIORS[i];
    return null;
  }

  /* ================= zones for jadon-layout.js =================
     flatten: terrainHeight multiplier zones {x, z, hw, hd, keep}
       (keep 0 = dead flat, 0.35 = gentle woods).
     surfaces: surfaceAt overrides {x, z, hw, hd, surface}.
     trails: extra segments appended to JL.TRAILS {x0, z0, x1, z1, w}
       (drawn by the world's own ribbon builder). */
  function zonesFor(JL) {
    var flatten = [AIRPORT.flatZone, FOREST.flatZone, raceTrack().flatZone, RINK.flatZone];
    annexList(JL).forEach(function (b) {
      flatten.push({ x: b.x, z: b.z, hw: b.w / 2 + 4, hd: b.d / 2 + 4, keep: 0.05 });
    });
    var surfaces = [
      { x: AIRPORT.runway.x, z: (AIRPORT.runway.z0 + AIRPORT.runway.z1) / 2, hw: AIRPORT.runway.w / 2, hd: (AIRPORT.runway.z1 - AIRPORT.runway.z0) / 2, surface: 'road' },
      { x: AIRPORT.apron.x, z: AIRPORT.apron.z, hw: AIRPORT.apron.hw, hd: AIRPORT.apron.hd, surface: 'park' },
      { x: (AIRPORT.taxiway.x0 + AIRPORT.taxiway.x1) / 2, z: AIRPORT.taxiway.z, hw: (AIRPORT.taxiway.x1 - AIRPORT.taxiway.x0) / 2, hd: AIRPORT.taxiway.w / 2, surface: 'road' },
      { x: RINK.x, z: RINK.z, hw: RINK.rx, hd: RINK.rz, surface: 'park' }
    ];
    var trails = [];
    for (var i = 0; i + 1 < FOREST.trail.length; i++) {
      trails.push({ x0: FOREST.trail[i].x, z0: FOREST.trail[i].z, x1: FOREST.trail[i + 1].x, z1: FOREST.trail[i + 1].z, w: FOREST.trailW });
    }
    trails.push({ x0: 0, z0: -384, x1: 0, z1: -397, w: 3 });   // dirt ring -> track south gate
    return { flatten: flatten, surfaces: surfaces, trails: trails };
  }

  return {
    AIRPORT: AIRPORT, FOREST: FOREST, RINK: RINK,
    TRACK_CTRL: TRACK_CTRL, raceTrack: raceTrack, trackPointAt: trackPointAt,
    annexList: annexList, THEATER_DOOR: THEATER_DOOR,
    INTERIOR_Y: INTERIOR_Y, INTERIORS: INTERIORS, interiorById: interiorById,
    forestTrees: forestTrees, forestBirdSpots: forestBirdSpots,
    zonesFor: zonesFor, rectDist: rectDist, segDist: segDist, polyDist: polyDist, sstep: sstep
  };
}));
