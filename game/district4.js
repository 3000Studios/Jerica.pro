/* DISTRICT 4 — DREAMLAND AMUSEMENT PARK (JC-BUILD T5).
   Real playable geometry west of District 1, built in the same
   patterns as game/district2.js / district3.js (the Train 3
   templates): procedural canvas textures (fillRect / fillText
   only), AABB colliders collected at build time from a pure
   exported builder, eye-level signage on the face the player sees.

   Layout (world coords, District 1 plaza ends at x = -48):
     - ground slab x -100..-52, z -48..48 (carnival tile)
     - Dreamland Midway: a north–south fairground path at x = -74,
       joining the District 1 east–west street (z = 0) which already
       runs the full width of the world — that crossing, under the
       entrance arch at x = -54, is the road connection.
     - a ROTATING ferris wheel (centre -86.5, -30) and a ROTATING
       carousel (centre -86, 26), both fenced with collider rings
       so players can watch but never clip the moving parts; both
       tick from init()'s update with shared materials and no
       per-frame allocations.
     - a fairground stalls row along the midway.
     - string-light poles (emissive bulbs whose intensity follows
       the day cycle — see stringLightIntensity).
     - ONE enterable interior: the Arcade (x -97..-85, z 2..14),
       door on its east face onto the midway side, built with the
       Crystal Café pattern. Inside, the middle cabinet runs a
       playable balloon-pop mini-game (see init): 20 seconds of
       tap-the-balloon, coins per pop through the save economy,
       best score persisted as save.dreamland.arcadeBest.
     - Fifi the fairground host (missions.js giver) stands on the
       midway by the wheel fence.

   buildDistrict4(T, H) is pure geometry + colliders; H carries
   jerica-game.js's shared helpers. init(ctx) adds the animation
   tick, the string-light day-cycle response and the Arcade
   mini-game prompt/overlay. Everything guarded — init never throws. */

export var DISTRICT4 = { minX: -100, maxX: -52, minZ: -48, maxZ: 48, midwayX: -74 };
export var FERRIS = { x: -86.5, z: -30, r: 7, fence: { minX: -95, maxX: -78, minZ: -39, maxZ: -21 } };
export var CAROUSEL = { x: -86, z: 26, r: 5, fence: { minX: -92.5, maxX: -79.5, minZ: 19.5, maxZ: 32.5 } };
export var ARCADE = { minX: -97, maxX: -85, minZ: 2, maxZ: 14, doorZ: 8, doorHalf: 1.1, face: 'east' };
export var BALLOON_SPOT = { x: -91, z: 5.4, r: 2.4 };
export var BALLOON_ROUND_SECONDS = 20;

export var FAIR_STALLS = [
  { x: -66, z: -14 }, { x: -66, z: -6 }, { x: -66, z: 6 }, { x: -66, z: 14 },
  { x: -82, z: 44 }, { x: -70, z: 44 }
];

/* string-light pole positions (x, z) — kept clear of the two ride
   fences so the midway stays walkable end to end */
export var LIGHT_POLES = [
  [-68.5, -40], [-68.5, -20], [-68.5, 0], [-68.5, 20], [-68.5, 40],
  [-79.5, -44], [-79.5, -12], [-79.5, 12], [-79.5, 44]
];

export function insideArcade(x, z) {
  var a = ARCADE;
  return x > a.minX + 0.4 && x < a.maxX - 0.4 && z > a.minZ + 0.4 && z < a.maxZ - 0.4;
}

/* Pure location label for the HUD status line (jerica-game step()). */
export function labelAt(x, z) {
  if (insideArcade(x, z)) return 'Inside the Dreamland Arcade';
  if (x >= DISTRICT4.minX && x <= DISTRICT4.maxX && z >= DISTRICT4.minZ && z <= DISTRICT4.maxZ) {
    return 'Dreamland Amusement Park';
  }
  return null;
}

/* Day-cycle response for the string lights: bright at night,
   gentle by day. t is the graphics day phase in [0,1) — 0 = deep
   night, 0.5 = midday (the story.js isNightPhase convention).
   Pure — unit-tested. */
export function stringLightIntensity(t) {
  if (typeof t !== 'number' || isNaN(t)) return 0.9;
  var x = ((t % 1) + 1) % 1;
  return (x < 0.16 || x > 0.9) ? 1.7 : 0.55;
}

/* ---------------- Arcade mini-game: pure economy helpers -------- */
export function ensureDreamlandSave(save) {
  if (!save.dreamland || typeof save.dreamland !== 'object') save.dreamland = {};
  if (typeof save.dreamland.arcadeBest !== 'number' || isNaN(save.dreamland.arcadeBest) || save.dreamland.arcadeBest < 0) {
    save.dreamland.arcadeBest = 0;
  }
  return save.dreamland;
}

/* One coin per popped balloon — right in the established economy
   (a great round rivals a small mission, never beats one). */
export function balloonPrize(pops) {
  return Math.max(0, Math.floor(typeof pops === 'number' && !isNaN(pops) ? pops : 0));
}

export function arcadeRoundResult(pops, best) {
  var p = balloonPrize(pops);
  var b = typeof best === 'number' && !isNaN(best) && best > 0 ? Math.floor(best) : 0;
  return { prize: p, best: Math.max(b, p), isRecord: p > b };
}

/* Fence ring colliders for a ride: four thin walls forming a closed
   square — watch the ride, never clip it. */
function fenceColliders(f) {
  var t = 0.3;
  return [
    { minX: f.minX, maxX: f.maxX, minZ: f.minZ - t / 2, maxZ: f.minZ + t / 2 },
    { minX: f.minX, maxX: f.maxX, minZ: f.maxZ - t / 2, maxZ: f.maxZ + t / 2 },
    { minX: f.minX - t / 2, maxX: f.minX + t / 2, minZ: f.minZ, maxZ: f.maxZ },
    { minX: f.maxX - t / 2, maxX: f.maxX + t / 2, minZ: f.minZ, maxZ: f.maxZ }
  ];
}

/* The full District 4 collider set — pure, Node-testable. The build
   uses exactly this list, so what is tested is what collides. */
export function buildDistrict4Colliders() {
  var out = [];
  var a = ARCADE, t = 0.4;
  /* arcade: east wall (x = maxX) with the door gap at doorZ */
  out.push({ minX: a.maxX - t / 2, maxX: a.maxX + t / 2, minZ: a.minZ, maxZ: a.doorZ - a.doorHalf });
  out.push({ minX: a.maxX - t / 2, maxX: a.maxX + t / 2, minZ: a.doorZ + a.doorHalf, maxZ: a.maxZ });
  out.push({ minX: a.minX - t / 2, maxX: a.minX + t / 2, minZ: a.minZ, maxZ: a.maxZ });
  out.push({ minX: a.minX, maxX: a.maxX, minZ: a.minZ - t / 2, maxZ: a.minZ + t / 2 });
  out.push({ minX: a.minX, maxX: a.maxX, minZ: a.maxZ - t / 2, maxZ: a.maxZ + t / 2 });
  /* arcade furniture: 3 cabinets on the north wall + the prize counter */
  [-94, -91, -88].forEach(function (cx) {
    out.push({ minX: cx - 0.8, maxX: cx + 0.8, minZ: 2.9, maxZ: 3.8 });
  });
  out.push({ minX: -87.4, maxX: -85.8, minZ: 10.6, maxZ: 12.6 }); /* prize counter */
  /* ride fences (closed rings) */
  out = out.concat(fenceColliders(FERRIS.fence), fenceColliders(CAROUSEL.fence));
  /* entrance arch poles */
  [-3.4, 3.4].forEach(function (off) {
    out.push({ minX: -54.25, maxX: -53.75, minZ: off - 0.25, maxZ: off + 0.25 });
  });
  /* stalls */
  FAIR_STALLS.forEach(function (s) {
    out.push({ minX: s.x - 1.2, maxX: s.x + 1.2, minZ: s.z - 0.5, maxZ: s.z + 0.5 });
  });
  /* string-light poles */
  LIGHT_POLES.forEach(function (p) {
    out.push({ minX: p[0] - 0.2, maxX: p[0] + 0.2, minZ: p[1] - 0.2, maxZ: p[1] + 0.2 });
  });
  return out;
}

/* Animation state filled by the build, ticked by init's update.
   Shared materials only; the tick writes transforms, never allocates. */
var anim = { wheel: null, cabins: [], carousel: null };
var bulbMats = [];

export function buildDistrict4(T, H) {
  anim = { wheel: null, cabins: [], carousel: null };
  bulbMats = [];
  var group = new T.Group(); group.name = 'district4';
  var solidMeshes = [];
  var colliders = buildDistrict4Colliders();

  function std(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.9 : rough, metalness: 0.05 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  function box(w, h, d, material, x, y, z, name, solid) {
    var m = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    if (name) m.name = name;
    group.add(m);
    if (solid) solidMeshes.push(m);
    return m;
  }
  function signPlane(text, color, w, h, x, y, z, ry, name) {
    var m = new T.Mesh(new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map: H.signTexture(text, color), transparent: true, fog: false }));
    m.position.set(x, y, z);
    m.rotation.y = ry || 0;
    m.name = name || ('sign-' + text.toLowerCase().replace(/[^a-z]+/g, '-'));
    group.add(m);
    return m;
  }
  function flat(w, d, material, x, y, z, name) {
    var m = new T.Mesh(new T.PlaneGeometry(w, d), material);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true;
    if (name) m.name = name;
    group.add(m);
    return m;
  }

  /* ground slab: carnival tile (plaza family, fairground colours) */
  var slabTex = H.canvasTex(256, 256, function (g) {
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? '#e8d8f2' : '#dcc4ea';
        g.fillRect(j * 64 + 2, i * 64 + 2, 60, 60);
        g.fillStyle = (i + j) % 2 ? '#ff5da2' : '#ffd21f';
        g.fillRect(j * 64 + 27, i * 64 + 27, 10, 10);
      }
    }
    g.fillStyle = 'rgba(70,40,90,0.5)';
    for (i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, 256); g.fillRect(0, i * 64 - 1, 256, 2); }
  }, 12, 24);
  var slab = new T.Mesh(new T.PlaneGeometry(48, 96), new T.MeshStandardMaterial({ map: slabTex, roughness: 1 }));
  slab.rotation.x = -Math.PI / 2; slab.position.set(-76, 0.012, 0); slab.receiveShadow = true; group.add(slab);

  /* the Midway: warm gravel path with a pink centre line */
  flat(8, 96, std('#cbb7d9', 1), DISTRICT4.midwayX, 0.02, 0, 'dreamland-midway');
  var dashMat = std('#ff5da2', 0.8);
  for (var dz = -46; dz <= 46; dz += 8) {
    if (Math.abs(dz) < 5) continue; /* keep the z=0 crossing clear */
    var dash = new T.Mesh(new T.PlaneGeometry(0.4, 3), dashMat);
    dash.rotation.x = -Math.PI / 2; dash.position.set(DISTRICT4.midwayX, 0.028, dz); group.add(dash);
  }

  /* entrance arch over the z=0 street at the district edge — the
     sign faces EAST, toward District 1: the face the arriving
     player actually sees. */
  var archMat = std('#7b2fbe', 0.6);
  [-3.4, 3.4].forEach(function (off) {
    var pole = new T.Mesh(new T.CylinderGeometry(0.14, 0.18, 6.2, 10), archMat);
    pole.position.set(-54, 3.1, off); pole.castShadow = true; group.add(pole);
  });
  var beam = box(0.5, 0.5, 9.6, archMat, -54, 6.2, 0, 'dreamland-arch-beam', false);
  beam.castShadow = true;
  signPlane('DREAMLAND AMUSEMENT PARK', '#ffd21f', 11, 1.8, -53.6, 5.2, 0, Math.PI / 2, 'district4-sign');

  /* ---- the ferris wheel (rotates in init's update) ---- */
  (function buildWheel() {
    var cx = FERRIS.x, cz = FERRIS.z, hubY = 8.2;
    var frameMat = std('#ff5da2', 0.55);
    var base = box(6, 0.5, 6, std('#7b2fbe', 0.7), cx, 0.25, cz, 'ferris-base', false);
    base.castShadow = true;
    [-1, 1].forEach(function (s) {
      var leg = box(0.45, 9.4, 0.45, frameMat, cx + s * 2.4, 4.4, cz, null, false);
      leg.rotation.z = s * 0.27;
    });
    var wheel = new T.Group(); wheel.name = 'ferris-wheel';
    wheel.position.set(cx, hubY, cz);
    var rim = new T.Mesh(new T.TorusGeometry(FERRIS.r, 0.22, 8, 28), frameMat);
    rim.rotation.y = Math.PI / 2; rim.castShadow = true; wheel.add(rim);
    var rim2 = new T.Mesh(new T.TorusGeometry(FERRIS.r * 0.55, 0.14, 8, 20), frameMat);
    rim2.rotation.y = Math.PI / 2; wheel.add(rim2);
    for (var i = 0; i < 4; i++) {
      var spoke = new T.Mesh(new T.BoxGeometry(0.16, FERRIS.r * 2, 0.16), frameMat);
      spoke.rotation.x = i * Math.PI / 4; wheel.add(spoke);
    }
    var hub = new T.Mesh(new T.SphereGeometry(0.7, 12, 10),
      new T.MeshStandardMaterial({ color: new T.Color('#ffd21f'), emissive: new T.Color('#ffd21f'), emissiveIntensity: 0.7, roughness: 0.4 }));
    wheel.add(hub);
    var cabinCols = ['#ff5da2', '#7fd4ff', '#ffd21f', '#7fe3b0', '#b78cff', '#ff7a1a', '#ff8fb0', '#4ad8c2'];
    var cabinMat = cabinCols.map(function (c) { return std(c, 0.6); });
    for (var ci = 0; ci < 8; ci++) {
      var ang = ci / 8 * Math.PI * 2;
      var pivot = new T.Group();
      pivot.position.set(0, Math.sin(ang) * FERRIS.r, Math.cos(ang) * FERRIS.r);
      var cabin = new T.Mesh(new T.BoxGeometry(1.5, 1.1, 1.5), cabinMat[ci]);
      cabin.position.y = -0.85; cabin.castShadow = true;
      cabin.name = 'ferris-cabin-' + ci;
      pivot.add(cabin);
      wheel.add(pivot);
      anim.cabins.push(pivot);
    }
    group.add(wheel);
    anim.wheel = wheel;
    /* fence rails (visual match for the fence colliders) */
    var fenceMat = std('#f4f0fa', 0.7);
    var f = FERRIS.fence;
    [[f.minX, f.minZ, f.maxX - f.minX, 0.3], [f.minX, f.maxZ, f.maxX - f.minX, 0.3]].forEach(function (r) {
      box(r[2], 0.9, r[3], fenceMat, r[0] + r[2] / 2, 0.45, r[1], null, false);
    });
    [[f.minX, f.minZ], [f.maxX, f.minZ]].forEach(function (p) {
      box(0.3, 0.9, f.maxZ - f.minZ, fenceMat, p[0], 0.45, (f.minZ + f.maxZ) / 2, null, false);
    });
    signPlane('FERRIS WHEEL', '#ff5da2', 5.5, 0.9, f.maxX + 0.4, 1.8, cz, Math.PI / 2, 'ferris-sign');
  })();

  /* ---- the carousel (rotates in init's update) ---- */
  (function buildCarousel() {
    var cx = CAROUSEL.x, cz = CAROUSEL.z;
    var deck = new T.Mesh(new T.CylinderGeometry(CAROUSEL.r + 0.6, CAROUSEL.r + 0.6, 0.3, 20), std('#b3541e', 0.8));
    deck.position.set(cx, 0.15, cz); deck.receiveShadow = true; group.add(deck);
    var spin = new T.Group(); spin.name = 'carousel-spin';
    spin.position.set(cx, 0.3, cz);
    var centre = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 3.4, 12), std('#ffd21f', 0.5));
    centre.position.y = 1.7; centre.castShadow = true; spin.add(centre);
    var horseCols = ['#ff5da2', '#7fd4ff', '#ffffff', '#b78cff', '#7fe3b0', '#ffd21f'];
    var poleMat2 = std('#c9a0ff', 0.4);
    for (var i = 0; i < 6; i++) {
      var a = i / 6 * Math.PI * 2, hx = Math.cos(a) * 3.4, hz = Math.sin(a) * 3.4;
      var pole = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 3.0, 8), poleMat2);
      pole.position.set(hx, 1.5, hz); spin.add(pole);
      var horse = new T.Mesh(new T.BoxGeometry(1.1, 0.6, 0.4), std(horseCols[i], 0.7));
      horse.position.set(hx, 1.25 + (i % 2) * 0.35, hz);
      horse.rotation.y = -a; horse.castShadow = true;
      horse.name = 'carousel-horse-' + i;
      spin.add(horse);
    }
    var canopy = new T.Mesh(new T.ConeGeometry(5.6, 1.8, 14), std('#ff5da2', 0.75));
    canopy.position.y = 4.1; canopy.castShadow = true; spin.add(canopy);
    group.add(spin);
    anim.carousel = spin;
    var f = CAROUSEL.fence, fenceMat = std('#f4f0fa', 0.7);
    [[f.minX, f.minZ, f.maxX - f.minX], [f.minX, f.maxZ, f.maxX - f.minX]].forEach(function (r) {
      box(r[2], 0.9, 0.3, fenceMat, r[0] + r[2] / 2, 0.45, r[1], null, false);
    });
    [[f.minX], [f.maxX]].forEach(function (p) {
      box(0.3, 0.9, f.maxZ - f.minZ, fenceMat, p[0], 0.45, (f.minZ + f.maxZ) / 2, null, false);
    });
    signPlane('CAROUSEL', '#7fd4ff', 4.6, 0.85, f.maxX + 0.4, 1.8, cz, Math.PI / 2, 'carousel-sign');
  })();

  /* ---- fairground stalls row (market-stall family) ---- */
  var stallWood = std('#8a5a3a', 0.85);
  var awnPink = H.awningTexture('#ff5da2', '#ffffff');
  var awnGold = H.awningTexture('#ffd21f', '#ffffff');
  FAIR_STALLS.forEach(function (s, i) {
    box(2.4, 1.0, 1.0, stallWood, s.x, 0.5, s.z, 'fair-stall-' + i, false);
    [-1.1, 1.1].forEach(function (off) {
      var post = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 2.3, 8), stallWood);
      post.position.set(s.x + off, 1.15, s.z); group.add(post);
    });
    var canopy = new T.Mesh(new T.BoxGeometry(2.9, 0.1, 2.0),
      new T.MeshStandardMaterial({ map: i % 2 ? awnGold : awnPink, roughness: 0.85 }));
    canopy.position.set(s.x, 2.35, s.z); canopy.castShadow = true; group.add(canopy);
    var goods = new T.Mesh(new T.BoxGeometry(2.0, 0.3, 0.7), std(['#ffd21f', '#ff5da2', '#7fe3b0', '#7fd4ff', '#b78cff', '#ff7a1a'][i % 6], 0.6));
    goods.position.set(s.x, 1.15, s.z); group.add(goods);
  });
  signPlane('GAMES · PRIZES · POPCORN', '#ff5da2', 6.5, 1.0, -66, 3.2, -18.5, Math.PI / 2, 'fair-stalls-sign');

  /* ---- string-light poles: emissive bulbs, day-cycle aware ---- */
  var poleMat = std('#2a2438', 0.5);
  var bulbMat = new T.MeshStandardMaterial({
    color: new T.Color('#ffe9a8'), emissive: new T.Color('#ffca3a'),
    emissiveIntensity: 0.9, roughness: 0.4
  });
  bulbMats.push(bulbMat);
  LIGHT_POLES.forEach(function (p) {
    var pole = new T.Mesh(new T.CylinderGeometry(0.07, 0.1, 4.4, 8), poleMat);
    pole.position.set(p[0], 2.2, p[1]); pole.castShadow = true; group.add(pole);
    var bulb = new T.Mesh(new T.SphereGeometry(0.22, 10, 8), bulbMat);
    bulb.position.set(p[0], 4.5, p[1]); group.add(bulb);
    var arm = new T.Mesh(new T.BoxGeometry(0.08, 0.08, 1.6), bulbMat);
    arm.position.set(p[0], 4.35, p[1]); group.add(arm);
  });

  /* ---- the Arcade (Crystal Café pattern, door on the east face) ---- */
  (function buildArcade() {
    var a = ARCADE, t = 0.4, h = 4.5, cx = (a.minX + a.maxX) / 2, cz = (a.minZ + a.maxZ) / 2;
    var wallMat = new T.MeshStandardMaterial({ map: H.plasterTexture('#b78cff'), roughness: 0.9 });
    var trimMat = std('#7b2fbe', 0.8);
    function wall(w, d, x, z) {
      var m = new T.Mesh(new T.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, h / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      group.add(m); solidMeshes.push(m);
      return m;
    }
    /* east wall (x = maxX) with the door gap + lintel */
    wall(t, a.doorZ - a.doorHalf - a.minZ, a.maxX, (a.minZ + a.doorZ - a.doorHalf) / 2);
    wall(t, a.maxZ - (a.doorZ + a.doorHalf), a.maxX, (a.doorZ + a.doorHalf + a.maxZ) / 2);
    var lintel = new T.Mesh(new T.BoxGeometry(t, h - 2.6, a.doorHalf * 2), wallMat);
    lintel.position.set(a.maxX, 2.6 + (h - 2.6) / 2, a.doorZ); group.add(lintel); solidMeshes.push(lintel);
    wall(t, a.maxZ - a.minZ, a.minX, cz);
    wall(a.maxX - a.minX, t, cx, a.minZ);
    wall(a.maxX - a.minX, t, cx, a.maxZ);
    var filler = new T.Mesh(new T.BoxGeometry(a.maxX - a.minX + 0.6, 3, a.maxZ - a.minZ + 0.6),
      new T.MeshStandardMaterial({ map: H.facadeTexture('glass', '#8a5adf'), roughness: 0.85 }));
    filler.position.set(cx, h + 1.5, cz); group.add(filler); solidMeshes.push(filler);
    var roof = new T.Mesh(new T.BoxGeometry(a.maxX - a.minX + 1.0, 0.4, a.maxZ - a.minZ + 1.0), trimMat);
    roof.position.set(cx, h + 3.2, cz); roof.castShadow = true; group.add(roof);
    var floor = flat(a.maxX - a.minX, a.maxZ - a.minZ, std('#2a2438', 0.95), cx, 0.03, cz, 'arcade-floor');
    floor.receiveShadow = true;
    var ceil = new T.Mesh(new T.PlaneGeometry(a.maxX - a.minX, a.maxZ - a.minZ), std('#241a3a', 1));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, h - 0.05, cz); group.add(ceil);
    signPlane('ARCADE', '#ffd21f', 6.5, 1.4, a.maxX + 0.55, 3.2, a.doorZ, Math.PI / 2, 'arcade-sign');
    var glowMat = new T.MeshStandardMaterial({ color: new T.Color('#00f5ff'), emissive: new T.Color('#00f5ff'), emissiveIntensity: 1.3, roughness: 0.4 });
    [-1, 1].forEach(function (sgn) {
      var trim = new T.Mesh(new T.BoxGeometry(0.16, 2.6, 0.16), glowMat);
      trim.position.set(a.maxX + 0.28, 1.3, a.doorZ + sgn * (a.doorHalf + 0.15));
      group.add(trim);
    });
    /* cabinets: the middle one (under the BALLOON POP sign) is the
       playable balloon-pop cabinet */
    var cabCols = ['#ff5da2', '#00f5ff', '#ffd21f'];
    [-94, -91, -88].forEach(function (ccx, i) {
      box(1.6, 1.9, 0.8, std(cabCols[i], 0.6), ccx, 0.95, 3.4, 'arcade-cabinet-' + i, false);
      var screen = new T.Mesh(new T.PlaneGeometry(1.1, 0.8),
        new T.MeshStandardMaterial({ color: new T.Color('#0a1030'), emissive: new T.Color(cabCols[i]), emissiveIntensity: 0.8, roughness: 0.3 }));
      screen.position.set(ccx, 1.45, 3.85); group.add(screen);
    });
    signPlane('BALLOON POP — PLAY ME!', '#ff5da2', 4.6, 0.8, -91, 2.6, 3.9, 0, 'balloon-pop-sign');
    box(1.6, 1.05, 2.0, std('#ff7a1a', 0.7), -86.6, 0.53, 11.6, 'arcade-counter', false);
    signPlane('PRIZES', '#ffffff', 2.6, 0.6, -85.2, 2.4, 11.6, Math.PI / 2, 'arcade-prizes-sign');
    var li = new T.PointLight(0xd9c8ff, 22, 15, 1.6);
    li.position.set(cx, 3.8, cz); group.add(li);
  })();

  return { group: group, solidMeshes: solidMeshes, colliders: colliders };
}

/* ---------------- live hooks (init) ----------------
   Animation tick (wheel + carousel + string lights), plus the
   Arcade balloon-pop mini-game: walk to the middle cabinet, press
   E / tap USE, and a tap-the-balloon panel opens — the game's
   pointer conventions (real DOM buttons, SFX via ctx.audio),
   20 seconds, 1 coin per pop into save.coins, best score latched
   in save.dreamland.arcadeBest. Prompt styling follows missions.js. */
function noopApi() {
  return { update: function () {}, get state() { return { wheel: false, arcadeOpen: false }; }, dispose: function () {} };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.G) return noopApi();
    var G = ctx.G, save = ctx.save || {};
    ensureDreamlandSave(save);
    var hasDom = typeof document !== 'undefined' && document && document.createElement;
    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }
    function say(msg, ms) { try { if (ctx.toast) ctx.toast(msg, ms); } catch (e) {} }
    function persist() { try { if (ctx.persist) ctx.persist(); } catch (e) {} }
    function dist(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }

    /* --- prompt (missions.js convention) --- */
    var promptEl = null;
    if (hasDom) {
      try {
        promptEl = document.createElement('div');
        promptEl.id = 'district4Prompt';
        promptEl.style.cssText = 'position:fixed;left:50%;bottom:172px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.88);color:#fff;border:1px solid #ffd21f;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
        document.body.appendChild(promptEl);
      } catch (e) { promptEl = null; }
    }

    /* --- balloon-pop overlay --- */
    var overlay = null, fieldEl = null, scoreEl = null, timeEl = null, bestEl = null;
    var round = null; /* { pops, left, spawnTimer, tickTimer, balloons: [] } */
    function clearBalloons() {
      if (!round) return;
      round.balloons.forEach(function (b) { try { if (b.el.parentNode) b.el.parentNode.removeChild(b.el); } catch (e) {} });
      round.balloons = [];
    }
    function stopTimers() {
      if (!round) return;
      if (round.spawnTimer) { clearInterval(round.spawnTimer); round.spawnTimer = null; }
      if (round.tickTimer) { clearInterval(round.tickTimer); round.tickTimer = null; }
    }
    function closeArcade() {
      stopTimers(); clearBalloons(); round = null;
      if (overlay) overlay.style.display = 'none';
    }
    function endRound() {
      var pops = round ? round.pops : 0;
      stopTimers(); clearBalloons();
      var res = arcadeRoundResult(pops, save.dreamland.arcadeBest);
      if (res.isRecord) save.dreamland.arcadeBest = res.best;
      if (res.prize > 0) save.coins = (typeof save.coins === 'number' ? save.coins : 0) + res.prize;
      persist();
      play('jingle');
      if (scoreEl) scoreEl.textContent = 'Time! You popped ' + pops + ' balloon' + (pops === 1 ? '' : 's') + ' — +' + res.prize + ' coins!' + (res.isRecord && pops > 0 ? ' NEW BEST! 🏆' : '');
      if (bestEl) bestEl.textContent = 'Best: ' + save.dreamland.arcadeBest;
      round = null;
      say('🎈 Balloon Pop: ' + pops + ' popped, +' + res.prize + ' coins!', 4500);
    }
    function spawnBalloon() {
      if (!round || !fieldEl) return;
      try {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = '🎈';
        b.setAttribute('aria-label', 'Pop the balloon');
        var cols = ['#ff5da2', '#7fd4ff', '#ffd21f', '#7fe3b0', '#b78cff'];
        b.style.cssText = 'position:absolute;width:52px;height:52px;border-radius:50%;border:2px solid rgba(255,255,255,.75);font-size:30px;line-height:1;cursor:pointer;padding:0;background:' + cols[Math.floor(Math.random() * cols.length)];
        b.style.left = (4 + Math.random() * 84) + '%';
        b.style.top = (6 + Math.random() * 78) + '%';
        var rec = { el: b, born: Date.now() };
        b.addEventListener('click', function () {
          if (!round) return;
          round.pops += 1;
          play('poof');
          if (scoreEl) scoreEl.textContent = 'Popped: ' + round.pops;
          try { if (b.parentNode) b.parentNode.removeChild(b); } catch (e) {}
          var i = round.balloons.indexOf(rec);
          if (i >= 0) round.balloons.splice(i, 1);
        });
        fieldEl.appendChild(b);
        round.balloons.push(rec);
      } catch (e) { /* a missed balloon spawn never breaks the round */ }
    }
    function startRound() {
      stopTimers(); clearBalloons();
      round = { pops: 0, left: BALLOON_ROUND_SECONDS, spawnTimer: null, tickTimer: null, balloons: [] };
      if (scoreEl) scoreEl.textContent = 'Popped: 0';
      if (timeEl) timeEl.textContent = '⏰ ' + round.left + 's';
      spawnBalloon(); spawnBalloon();
      round.spawnTimer = setInterval(spawnBalloon, 650);
      round.tickTimer = setInterval(function () {
        if (!round) return;
        round.left -= 1;
        if (timeEl) timeEl.textContent = '⏰ ' + Math.max(0, round.left) + 's';
        /* stale balloons drift away */
        var now = Date.now();
        for (var i = round.balloons.length - 1; i >= 0; i--) {
          if (now - round.balloons[i].born > 1700) {
            try { if (round.balloons[i].el.parentNode) round.balloons[i].el.parentNode.removeChild(round.balloons[i].el); } catch (e) {}
            round.balloons.splice(i, 1);
          }
        }
        if (round.left <= 0) endRound();
      }, 1000);
    }
    function openArcade() {
      if (!overlay) { say('🎈 The Balloon Pop cabinet is warming up — try again in a moment!'); return; }
      overlay.style.display = 'flex';
      if (bestEl) bestEl.textContent = 'Best: ' + save.dreamland.arcadeBest;
      play('ui');
    }
    if (hasDom) {
      try {
        overlay = document.createElement('div');
        overlay.id = 'arcadeOverlay';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(6,8,20,.55)';
        var panel = document.createElement('div');
        panel.style.cssText = 'width:min(92vw,540px);background:#171233;border:2px solid #ffd21f;border-radius:18px;padding:14px 16px;color:#fff;font:600 15px/1.45 system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.5)';
        var title = document.createElement('div');
        title.textContent = '🎈 BALLOON POP — tap balloons before they drift away! 1 coin each.';
        title.style.cssText = 'font-size:17px;margin-bottom:6px';
        var hud = document.createElement('div');
        hud.style.cssText = 'display:flex;gap:14px;align-items:center;margin-bottom:8px';
        scoreEl = document.createElement('span'); scoreEl.textContent = 'Popped: 0';
        timeEl = document.createElement('span'); timeEl.textContent = '⏰ ' + BALLOON_ROUND_SECONDS + 's';
        bestEl = document.createElement('span'); bestEl.textContent = 'Best: ' + save.dreamland.arcadeBest;
        hud.appendChild(scoreEl); hud.appendChild(timeEl); hud.appendChild(bestEl);
        fieldEl = document.createElement('div');
        fieldEl.id = 'arcadeField';
        fieldEl.style.cssText = 'position:relative;height:280px;border-radius:12px;background:linear-gradient(180deg,#2a1a5e,#171233);overflow:hidden';
        var row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:10px;margin-top:10px';
        var startBtn = document.createElement('button');
        startBtn.type = 'button'; startBtn.textContent = '▶ Start round (20s)';
        startBtn.style.cssText = 'flex:1;padding:10px;border-radius:999px;border:0;background:#ff5da2;color:#fff;font:700 15px system-ui,sans-serif;cursor:pointer';
        startBtn.addEventListener('click', startRound);
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button'; closeBtn.textContent = '✕ Close';
        closeBtn.setAttribute('aria-label', 'Close Balloon Pop');
        closeBtn.style.cssText = 'padding:10px 18px;border-radius:999px;border:1px solid #7fd4ff;background:transparent;color:#fff;font:700 15px system-ui,sans-serif;cursor:pointer';
        closeBtn.addEventListener('click', closeArcade);
        row.appendChild(startBtn); row.appendChild(closeBtn);
        panel.appendChild(title); panel.appendChild(hud); panel.appendChild(fieldEl); panel.appendChild(row);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
      } catch (e) { overlay = null; }
    }

    var S = { near: false, age: 0 };
    function step(dt) {
      S.age += dt;
      /* ride animation: transforms only, shared materials, no allocs */
      try {
        if (anim.wheel) {
          anim.wheel.rotation.x += dt * 0.3;
          var a = anim.wheel.rotation.x;
          for (var i = 0; i < anim.cabins.length; i++) anim.cabins[i].rotation.x = -a;
        }
        if (anim.carousel) anim.carousel.rotation.y += dt * 0.55;
        var gfx = ctx.graphics;
        var inten = stringLightIntensity(gfx && typeof gfx.getDayTime === 'function' ? gfx.getDayTime() : NaN);
        for (var j = 0; j < bulbMats.length; j++) bulbMats[j].emissiveIntensity = inten;
      } catch (e) { /* ride animation is decorative */ }

      var pp = G.player;
      var near = !!(pp && dist(pp.x, pp.z, BALLOON_SPOT.x, BALLOON_SPOT.z) <= BALLOON_SPOT.r);
      S.near = near;
      if (promptEl) {
        if (near) { promptEl.textContent = '🎈 Balloon Pop cabinet — press E / tap USE to play!'; promptEl.style.display = 'block'; }
        else promptEl.style.display = 'none';
      }
      var st = (G.input && G.input.state) || null;
      if (near && st && st.interact) { st.interact = false; openArcade(); }
    }
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      update: step,
      get state() {
        return {
          wheel: !!anim.wheel, carousel: !!anim.carousel,
          arcadeBest: save.dreamland ? save.dreamland.arcadeBest : 0,
          arcadeOpen: !!(overlay && overlay.style.display !== 'none')
        };
      },
      dispose: function () {
        try {
          closeArcade();
          if (promptEl && promptEl.parentNode) promptEl.parentNode.removeChild(promptEl);
          if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[district4] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
