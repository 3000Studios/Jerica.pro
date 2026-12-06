/* Jadon's City layout (2026-12-02).
   Pure, deterministic plan for jadon-city.html: the street grid, kid street
   names, which block holds Jadon's Tower, the toy shop (Toy Box), the arcade, the pizza
   place, the ice cream shop and Puppy Park, road routing for the GPS, the
   sidewalk loops people walk, coin spots and the car radio playlist.
   It is just a game: nothing here reads any business data. No DOM, no
   three.js, no network. tests/jadon-city.test.cjs checks it.
   Units are meters. +x is east, -z is north. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JadonLayout = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var N = 7;              // blocks per side
  var PITCH = 90;         // road centerline spacing
  var ROAD_W = 14;        // curb to curb (two lanes + parking strip)
  var WALK = 4;           // sidewalk width
  var CURB_H = 0.15;
  var HALF = (N / 2) * PITCH;            // 315: outer road centerline
  var BLOCK_HALF = (PITCH - ROAD_W) / 2; // 38: block edge (outer edge of sidewalk)
  var LOT_HALF = BLOCK_HALF - WALK;      // 34: inner edge of sidewalk
  var LANE_OFF = 3.5;                    // right-hand driving lane offset from centerline

  var AVENUES = ['Rocket Ave', 'Comet Ave', 'Puppy Ave', 'Jadon Ave', 'Pizza Ave', 'Turbo Ave', 'Dino Ave', 'Star Ave'];
  var STREETS = ['1st St', '2nd St', '3rd St', '4th St', '5th St', '6th St', '7th St', '8th St'];

  /* Landmark blocks (i, j) -> kind. Center block (3,3) is Jadon's Tower. */
  var SPECIAL = {
    '3,3': { kind: 'tower', name: "Jadon's Tower", door: 'S', color: '#FFD75E', fun: 'Ride the elevator to the roof' },
    '2,2': { kind: 'park', name: 'Puppy Park', color: '#7CFF8A', fun: 'Give Rocket a treat' },
    '1,4': { kind: 'toys', name: 'Toy Box', door: 'N', color: '#FF6B6B', fun: 'Pick a new cape for Rocket' },
    '4,3': { kind: 'arcade', name: 'Mega Arcade', door: 'S', color: '#C98BFF', fun: 'Start the Bonk Challenge' },
    '3,2': { kind: 'pizza', name: 'Pizza Palace', door: 'N', color: '#FFA24A', fun: 'Eat a slice for super strength' },
    '2,4': { kind: 'icecream', name: 'Ice Cream Igloo', door: 'S', color: '#7FE3FF', fun: 'Get a cone for super speed' },
    '5,1': { kind: 'gas', name: 'Zoom Gas North', door: 'S', color: '#3DFF9E', fun: 'Grab nuggets and fruit punch' },
    '1,5': { kind: 'gas', name: 'Zoom Gas South', door: 'N', color: '#3DFF9E', fun: 'Grab nuggets and fruit punch' }
  };

  /* Car radio: instrumental site tracks only (kid-friendly picks). */
  var PLAYLIST = [
    { file: 'assets/city/radio/cruise-voltage.mp3', title: 'Cruise Voltage' },
    { file: 'assets/city/radio/electric-skies.mp3', title: 'Electric Skies' },
    { file: 'assets/city/radio/not-giving-up-tonight.mp3', title: 'Not Giving Up Tonight' },
    { file: 'assets/city/radio/click-clack.mp3', title: 'Click Clack' },
    { file: 'assets/city/radio/tropical-bass-land.mp3', title: 'Tropical Bass Land' },
    { file: 'assets/city/radio/creek-road-lantern.mp3', title: 'Creek Road Lantern' }
  ].map(function (t) { t.artist = 'Jadon FM'; return t; });

  function roadCoord(k) { return (k - N / 2) * PITCH; }
  function blockCenter(i) { return (i - (N - 1) / 2) * PITCH; }
  function key(i, j) { return i + ',' + j; }
  function hashStr(s) { var h = 2166136261 >>> 0; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  
  function districtOfBlock(i, j) {
    return SPECIAL[key(i, j)] ? 'landmark' : 'town';
  }

  /* Four parcels per block. Doors of the north pair face north (-z), the
     south pair face south (+z), so every door opens onto a street. */
  function parcelsOf(i, j) {
    var cx = blockCenter(i), cz = blockCenter(j), o = BLOCK_HALF / 2;
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(function (q, n) {
      var x = cx + q[0] * o, z = cz + q[1] * o;
      var face = q[1] < 0 ? 'N' : 'S';
      return { i: i, j: j, q: n, x: x, z: z, face: face, half: o - 2.5, door: doorPoint(x, cz, face) };
    });
  }
  function doorPoint(x, cz, face) {
    var dz = face === 'N' ? -1 : 1;
    return { x: x, z: cz + dz * (BLOCK_HALF - WALK * 0.55), face: face };
  }

  function buildBlocks() {
    var out = [];
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) {
      var sp = SPECIAL[key(i, j)] || null;
      out.push({ i: i, j: j, x: blockCenter(i), z: blockCenter(j), district: districtOfBlock(i, j), special: sp, parcels: sp ? [] : parcelsOf(i, j) });
    }
    return out;
  }

  /* Landmarks: one building filling the block, door on its stated side. */
  function landmarkList() {
    return Object.keys(SPECIAL).map(function (k) {
      var ij = k.split(',').map(Number), sp = SPECIAL[k];
      var cx = blockCenter(ij[0]), cz = blockCenter(ij[1]);
      var lm = { id: sp.kind + (sp.kind === 'gas' ? ':' + k : ''), kind: sp.kind, name: sp.name, color: sp.color, fun: sp.fun, i: ij[0], j: ij[1], x: cx, z: cz };
      if (sp.door) lm.door = doorPoint(cx, cz, sp.door);
      return lm;
    });
  }

  /* The whole town: landmarks fill their blocks, every other parcel gets a
     procedural building. */
  function plan() {
    var blocks = buildBlocks(), fillers = [];
    blocks.forEach(function (b) { b.parcels.forEach(function (p) { fillers.push(p); }); });
    return { placed: [], fillers: fillers, blocks: blocks, landmarks: landmarkList() };
  }

  /* Deterministic filler building spec for a parcel (procedural, decorative). */
  function fillerSpec(p) {
    var r = rng(hashStr('filler:' + p.i + ',' + p.j + ',' + p.q));
    var dist = Math.hypot(p.x, p.z) / HALF;            // 0 center .. ~1.4 corner
    var tall = Math.max(0, 1 - dist);
    var floors = Math.round(3 + r() * 5 + tall * tall * (10 + r() * 26));
    var styles = ['glass', 'glass', 'concrete', 'brick', 'brick', 'stone'];
    var style = floors > 14 ? (r() < 0.75 ? 'glass' : 'concrete') : styles[Math.floor(r() * styles.length)];
    var w = p.half * (0.78 + r() * 0.22), d = p.half * (0.78 + r() * 0.22);
    return { floors: floors, style: style, w: w, d: d, hue: r(), setback: floors > 12 && r() < 0.7, roofKit: r() };
  }

  /* ---------------- roads + routing ---------------- */
  function nodeId(a, b) { return a * (N + 1) + b; }
  function nodePos(id) { var a = Math.floor(id / (N + 1)), b = id % (N + 1); return { x: roadCoord(a), z: roadCoord(b) }; }
  function clampK(v) { return Math.max(0, Math.min(N, v)); }

  /* Nearest point on any road centerline, with the segment's two end nodes. */
  function snapToRoad(x, z) {
    var best = null;
    function consider(px, pz, n1, n2, axis, idx) {
      var d = Math.hypot(px - x, pz - z);
      if (!best || d < best.d) best = { x: px, z: pz, d: d, n1: n1, n2: n2, axis: axis, idx: idx };
    }
    // vertical roads (avenues) at x = roadCoord(a)
    var a = clampK(Math.round(x / PITCH + N / 2));
    for (var da = -1; da <= 1; da++) {
      var aa = clampK(a + da), rx = roadCoord(aa);
      var cz = Math.max(-HALF, Math.min(HALF, z));
      var b0 = clampK(Math.floor(cz / PITCH + N / 2)); if (b0 >= N) b0 = N - 1;
      consider(rx, cz, nodeId(aa, b0), nodeId(aa, b0 + 1), 'ns', aa);
    }
    var b = clampK(Math.round(z / PITCH + N / 2));
    for (var db = -1; db <= 1; db++) {
      var bb = clampK(b + db), rz = roadCoord(bb);
      var cx = Math.max(-HALF, Math.min(HALF, x));
      var a0 = clampK(Math.floor(cx / PITCH + N / 2)); if (a0 >= N) a0 = N - 1;
      consider(cx, rz, nodeId(a0, bb), nodeId(a0 + 1, bb), 'ew', bb);
    }
    return best;
  }
  function roadName(axis, idx) { return axis === 'ns' ? AVENUES[idx] : STREETS[idx]; }
  function nearestStreetName(x, z) { var s = snapToRoad(x, z); return s ? roadName(s.axis, s.idx) : ''; }

  function neighbors(id) {
    var a = Math.floor(id / (N + 1)), b = id % (N + 1), out = [];
    if (a > 0) out.push(nodeId(a - 1, b)); if (a < N) out.push(nodeId(a + 1, b));
    if (b > 0) out.push(nodeId(a, b - 1)); if (b < N) out.push(nodeId(a, b + 1));
    return out;
  }

  /* Shortest road path from (x0,z0) to (x1,z1): both ends snap to the road,
     Dijkstra over the 64 intersections. Returns polyline points. */
  function route(x0, z0, x1, z1) {
    var s = snapToRoad(x0, z0), t = snapToRoad(x1, z1);
    if (!s || !t) return null;
    var samSeg = (s.n1 === t.n1 && s.n2 === t.n2);
    if (samSeg) return finishRoute([{ x: s.x, z: s.z }, { x: t.x, z: t.z }], t);
    var NN = (N + 1) * (N + 1), S = NN, T = NN + 1;
    var dist = [], prev = [], done = [];
    for (var i = 0; i < NN + 2; i++) { dist[i] = Infinity; prev[i] = -1; done[i] = false; }
    function pos(id) { return id === S ? s : id === T ? t : nodePos(id); }
    function edges(id) {
      if (id === S) return [s.n1, s.n2];
      var e = id < NN ? neighbors(id) : [];
      if (id === t.n1 || id === t.n2) e = e.concat([T]);
      return e;
    }
    dist[S] = 0;
    for (;;) {
      var u = -1, ud = Infinity;
      for (var k = 0; k < NN + 2; k++) if (!done[k] && dist[k] < ud) { ud = dist[k]; u = k; }
      if (u < 0 || u === T) break;
      done[u] = true;
      var pu = pos(u);
      edges(u).forEach(function (v) {
        var pv = pos(v), w = Math.abs(pv.x - pu.x) + Math.abs(pv.z - pu.z);
        if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
      });
    }
    if (!isFinite(dist[T])) return null;
    var ids = []; for (var c = T; c !== -1; c = prev[c]) ids.unshift(c);
    var pts = ids.map(function (id) { var p = pos(id); return { x: p.x, z: p.z }; });
    // drop a node the start/end already sits on (zero-length legs)
    pts = pts.filter(function (p, n) { return n === 0 || Math.hypot(p.x - pts[n - 1].x, p.z - pts[n - 1].z) > 0.5; });
    return finishRoute(pts, t);
  }
  function finishRoute(pts, t) {
    var len = 0;
    for (var i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    return { points: pts, length: len, endRoad: roadName(t.axis, t.idx) };
  }

  /* Next turn on a route, for the turn-by-turn banner. */
  function nextTurn(r) {
    if (!r || r.points.length < 2) return { kind: 'arrive', dist: 0, onto: r ? r.endRoad : '' };
    var p = r.points, acc = 0;
    for (var i = 1; i < p.length; i++) {
      var seg = Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
      acc += seg;
      if (i === p.length - 1) return { kind: 'arrive', dist: acc, onto: r.endRoad };
      var ax = p[i].x - p[i - 1].x, az = p[i].z - p[i - 1].z, bx = p[i + 1].x - p[i].x, bz = p[i + 1].z - p[i].z;
      var cross = ax * bz - az * bx, dot = ax * bx + az * bz;
      if (Math.abs(cross) < 1e-6 && dot > 0) continue; // straight through
      var kind = Math.abs(cross) < 1e-6 ? 'uturn' : (cross > 0 ? 'right' : 'left');
      // which road is the next leg on?
      var onto = Math.abs(bx) > Math.abs(bz) ? STREETS[clampK(Math.round(p[i].z / PITCH + N / 2))] : AVENUES[clampK(Math.round(p[i].x / PITCH + N / 2))];
      return { kind: kind, dist: acc, onto: onto };
    }
    return { kind: 'arrive', dist: acc, onto: r.endRoad };
  }

  function fmtDist(m) {
    if (!(m >= 0)) return '';
    var ft = m * 3.28084;
    if (ft < 528) return (Math.max(10, Math.round(ft / 10) * 10)) + ' ft';
    return (Math.round(ft / 5280 * 10) / 10) + ' mi';
  }

  /* Sidewalk loop around block (i, j): s is meters along the loop (any
     value, it wraps). Returns the point and the walking direction. */
  var LOOP_R = BLOCK_HALF - WALK / 2;      // 36: middle of the sidewalk
  var LOOP_LEN = LOOP_R * 8;
  function sidewalkPoint(i, j, s) {
    var cx = blockCenter(i), cz = blockCenter(j), r = LOOP_R;
    s = ((s % LOOP_LEN) + LOOP_LEN) % LOOP_LEN;
    var side = Math.floor(s / (2 * r)), t = s - side * 2 * r - r;
    if (side === 0) return { x: cx + t, z: cz - r, dx: 1, dz: 0 };        // north edge, heading east
    if (side === 1) return { x: cx + r, z: cz + t, dx: 0, dz: 1 };        // east edge, heading south
    if (side === 2) return { x: cx - t, z: cz + r, dx: -1, dz: 0 };       // south edge, heading west
    return { x: cx - r, z: cz - t, dx: 0, dz: -1 };                       // west edge, heading north
  }
  function blockAt(x, z) {
    var i = Math.max(0, Math.min(N - 1, Math.round(x / PITCH + (N - 1) / 2)));
    var j = Math.max(0, Math.min(N - 1, Math.round(z / PITCH + (N - 1) / 2)));
    return { i: i, j: j };
  }

  /* Ground coins: a few on every sidewalk loop, a ring in Puppy Park. */
  function coinSpots() {
    var out = [];
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) {
      var r = rng(hashStr('coin:' + i + ',' + j)), n = 2 + Math.floor(r() * 2), s0 = r() * LOOP_LEN;
      for (var k = 0; k < n; k++) { var p = sidewalkPoint(i, j, s0 + k * LOOP_LEN / n); out.push({ x: p.x, z: p.z, y: CURB_H + 1.0, kind: 'coin' }); }
    }
    var park = landmarkList().filter(function (l) { return l.kind === 'park'; })[0];
    if (park) for (var a = 0; a < 12; a++) out.push({ x: park.x + Math.sin(a / 12 * Math.PI * 2) * 20, z: park.z + Math.cos(a / 12 * Math.PI * 2) * 20, y: CURB_H + 1.0, kind: 'coin' });
    return out;
  }

  /* Trampolines in Puppy Park, one per lawn quadrant. */
  function trampolines() {
    var park = landmarkList().filter(function (l) { return l.kind === 'park'; })[0];
    if (!park) return [];
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(function (q) { return { x: park.x + q[0] * 19, z: park.z + q[1] * 19, r: 3.2 }; });
  }

  /* ---------------- outskirts: hills, ring road, skate park ----------------
     Everything outside the street grid (square distance > 324) is new in the
     rides expansion: rolling hills, a circular ring road with a roundabout,
     dirt trails and the Turbo Skate Park on the south terrace. The grid, its
     routing and its tests are untouched; this is all additive. */
  var RING_R = 352;                 // ring road centreline radius
  var RING_W = 12;                  // ring road width
  var PARK = { x: 0, z: 374, hw: 31, hd: 18, name: 'Turbo Skate Park' };
  var HILLS = [                     // gaussian bumps {x, z, h, s=sigma m}: off-axis on purpose
    { x: 400, z: -400, h: 13, s: 55 }, { x: -400, z: 400, h: 12, s: 55 },
    { x: -400, z: -400, h: 11, s: 50 }, { x: 400, z: 400, h: 10, s: 50 },
    { x: 405, z: -120, h: 8, s: 42 }, { x: -405, z: 130, h: 8.5, s: 42 },
    { x: 120, z: -408, h: 9, s: 46 }, { x: -140, z: 408, h: 7.5, s: 40 },
    { x: 408, z: 210, h: 6.5, s: 36 }, { x: -408, z: -230, h: 6, s: 36 },
    { x: 250, z: 402, h: 6, s: 34 }, { x: -260, z: -402, h: 6.5, s: 34 }
  ];
  var TRAILS = [                    // dirt trail segments {x0, z0, x1, z1, w}
    { x0: 330, z0: -60, x1: 384, z1: -96, w: 3.2 },
    { x0: -330, z0: 80, x1: -382, z1: 128, w: 3.2 },
    { x0: 120, z0: 330, x1: 168, z1: 384, w: 3.2 }
  ];
  function sstep(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function rectDist(x, z, r) {
    var dx = Math.max(Math.abs(x - r.x) - r.hw, 0), dz = Math.max(Math.abs(z - r.z) - r.hd, 0);
    return Math.hypot(dx, dz);
  }
  function segDist(x, z, s) {
    var dx = s.x1 - s.x0, dz = s.z1 - s.z0, L2 = dx * dx + dz * dz;
    var t = L2 ? ((x - s.x0) * dx + (z - s.z0) * dz) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - (s.x0 + dx * t), z - (s.z0 + dz * t));
  }
  /* Ground height of the outskirts. Exactly 0 across the whole city square
     (and flattened to 0 on the ring road and the skate park pad) so the old
     flat world is unchanged where it already existed. */
  /* WORLD3 (expansion piece): zones registered by the core BEFORE
     buildWorld runs — airport / forest / race track / rink / annex pads
     flatten the hills to their `keep` fraction, surfaces override the
     surface type, and extra trails join TRAILS (so the world's ribbon
     builder draws them). Data lives in jadon-layout3.js (zonesFor). */
  var W3 = { flatten: [], surfaces: [], trails: [] };
  function setWorld3(z) {
    if (!z) return;
    W3.flatten = z.flatten || []; W3.surfaces = z.surfaces || [];
    W3.trails = z.trails || [];
    for (var i = 0; i < W3.trails.length; i++) TRAILS.push(W3.trails[i]);
  }
  function terrainHeight(x, z) {
    var d = Math.max(Math.abs(x), Math.abs(z));
    if (d <= 324) return 0;
    var h = 2.6 * sstep((d - 324) / 110);
    for (var i = 0; i < HILLS.length; i++) {
      var b = HILLS[i], qx = x - b.x, qz = z - b.z;
      h += b.h * Math.exp(-(qx * qx + qz * qz) / (2 * b.s * b.s));
    }
    var rd = Math.abs(Math.hypot(x, z) - RING_R);
    if (rd < 13) h *= sstep(rd / 13);
    var pd = rectDist(x, z, PARK);
    if (pd < 12) h *= sstep(pd / 12);
    for (var zi = 0; zi < W3.flatten.length; zi++) {
      var zn = W3.flatten[zi], zd = rectDist(x, z, zn);
      if (zd < 14) h *= zn.keep + (1 - zn.keep) * sstep(zd / 14);
    }
    return h;
  }
  /* 'city' inside the grid (caller refines to road/walk), else the outskirts
     surface: park concrete, ring-road asphalt, dirt trail or grass. */
  function surfaceAt(x, z) {
    if (rectDist(x, z, PARK) <= 0) return 'park';
    for (var zi = 0; zi < W3.surfaces.length; zi++) {
      if (rectDist(x, z, W3.surfaces[zi]) <= 0) return W3.surfaces[zi].surface;
    }
    if (Math.abs(Math.hypot(x, z) - RING_R) <= RING_W / 2) return 'road';
    var d = Math.max(Math.abs(x), Math.abs(z));
    if (d <= 324) return 'city';
    if (Math.abs(Math.hypot(x, z) - 386) <= 2.2) return 'dirt';
    for (var i = 0; i < TRAILS.length; i++) if (segDist(x, z, TRAILS[i]) <= TRAILS[i].w / 2 + 0.6) return 'dirt';
    return 'grass';
  }

  /* Skate park features, in world coords. Ramp local frame: origin at the
     footprint centre, +z is the up-slope direction of travel, rot rotates
     local +z to (sin rot, cos rot) in the world. Quarter pipe profile: a
     quarter circle of radius r (= h) then a flat deck. Bank: a straight
     slope. rampHeightAt returns -1 outside the footprint. */
  var RAMPS = [
    { kind: 'quarter', x: 0, z: 363.5, rot: Math.PI, w: 16, len: 5.4, h: 3.1, r: 3.1, name: 'Half pipe (north)' },
    { kind: 'quarter', x: 0, z: 384.5, rot: 0, w: 16, len: 5.4, h: 3.1, r: 3.1, name: 'Half pipe (south)' },
    { kind: 'quarter', x: -23, z: 366, rot: -Math.PI / 2, w: 12, len: 5.8, h: 3.6, r: 3.6, name: 'Big quarter' },
    { kind: 'bank', x: 21, z: 385, rot: Math.PI, w: 10, len: 6, h: 1.8, name: 'Bank ramp' }
  ];
  var GRINDS = [                    // grindable rails + ledges {x0, z0, x1, z1, dy: height above the pad}
    { x0: -7, z0: 368, x1: 7, z1: 368, dy: 0.45, name: 'Flat rail' },
    { x0: 14, z0: 359.5, x1: 14, z1: 371.5, dy: 0.45, name: 'Long rail' },
    { x0: 17, z0: 363.4, x1: 23, z1: 363.4, dy: 0.55, name: 'Funbox ledge' }
  ];
  var FUNBOX = { x: 20, z: 366, hw: 3, hd: 2.6, h: 0.55 };   // landable box (a solid in the world)
  function rampLocal(rp, x, z) {
    var dx = x - rp.x, dz = z - rp.z, c = Math.cos(rp.rot), s = Math.sin(rp.rot);
    return { x: dx * c - dz * s, z: dx * s + dz * c };
  }
  function rampHeightAt(rp, x, z) {
    var l = rampLocal(rp, x, z);
    if (Math.abs(l.x) > rp.w / 2 || Math.abs(l.z) > rp.len / 2) return -1;
    var u = l.z + rp.len / 2;                       // 0 at the entry lip, len at the back
    if (rp.kind === 'bank') return rp.h * (u / rp.len);
    if (u >= rp.r) return rp.h;                     // deck
    return rp.r - Math.sqrt(Math.max(0, rp.r * rp.r - u * u));
  }
  function skateParkFeatures() { return { park: PARK, ramps: RAMPS, grinds: GRINDS, funbox: FUNBOX, padH: 0.12 }; }

  /* Ride Rack stands: grab a skateboard, rollerblades or a bike here.
     Toy Box door and Puppy Park gate come from the landmark plan; the third
     rack is at the skate park gate. */
  function rideRacks() {
    var out = [{ x: PARK.x, z: PARK.z - PARK.hd + 2, name: 'Skate Park rack' }];
    landmarkList().forEach(function (lm) {
      if (lm.kind === 'toys' && lm.door) out.push({ x: lm.door.x, z: lm.door.z + (lm.door.face === 'N' ? -2.6 : 2.6), name: 'Toy Box rack' });
      if (lm.kind === 'park') out.push({ x: lm.x, z: lm.z + BLOCK_HALF - 2, name: 'Puppy Park rack' });
    });
    return out;
  }

  return {
    N: N, PITCH: PITCH, ROAD_W: ROAD_W, WALK: WALK, CURB_H: CURB_H, HALF: HALF, BLOCK_HALF: BLOCK_HALF, LOT_HALF: LOT_HALF, LANE_OFF: LANE_OFF,
    RING_R: RING_R, RING_W: RING_W, PARK: PARK, HILLS: HILLS, TRAILS: TRAILS,
    terrainHeight: terrainHeight, surfaceAt: surfaceAt, rectDist: rectDist, segDist: segDist,
    setWorld3: setWorld3, PLAY_BOUND: 560,   /* WORLD3: airport/forest/track live past the old 393 bound */
    skateParkFeatures: skateParkFeatures, rampHeightAt: rampHeightAt, rampLocal: rampLocal, rideRacks: rideRacks,
    AVENUES: AVENUES, STREETS: STREETS, SPECIAL: SPECIAL, PLAYLIST: PLAYLIST, LOOP_R: LOOP_R, LOOP_LEN: LOOP_LEN,
    roadCoord: roadCoord, blockCenter: blockCenter, hashStr: hashStr, rng: rng,
    districtOfBlock: districtOfBlock, parcelsOf: parcelsOf, buildBlocks: buildBlocks, landmarkList: landmarkList,
    plan: plan, fillerSpec: fillerSpec, sidewalkPoint: sidewalkPoint, blockAt: blockAt, coinSpots: coinSpots, trampolines: trampolines,
    snapToRoad: snapToRoad, roadName: roadName, nearestStreetName: nearestStreetName, nodePos: nodePos, nodeId: nodeId, neighbors: neighbors,
    route: route, nextTurn: nextTurn, fmtDist: fmtDist
  };
}));
