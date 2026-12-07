/* DISTRICT 3 — STARLIGHT BEACH (JC-BUILD T3).
   Real playable geometry south of District 1, in the same patterns
   as jerica-game.js buildDistrict(): procedural canvas textures
   (fillRect / fillText only), AABB colliders collected at build
   time, eye-level signage on the face the player sees.

   Layout (world coords, District 1 plaza ends at z = 48):
     - the District 1 north–south street (x = 0) already runs the
       full length of the world — it is the road connection; it
       crosses the boardwalk at x = 0.
     - boardwalk z 50.5..57.5 (two plank runs, gap at the street)
     - sand z 57.5..88, water from z = 88 out past the world edge
     - a small pier at x = -30 reaching from the boardwalk to
       z = 94, railed with colliders so you can walk it, not swim it
     - ONE enterable interior: the Starlight Snack Shack
       (x 34..46, z 40..48), door on its south face onto the
       boardwalk approach, built with the Crystal Café pattern.
     - beach props: umbrellas, towels, beach balls, a lifeguard
       stand, two boardwalk stalls. Sandy the beach keeper
       (missions.js giver) stands on the sand by the boardwalk.

   The water is a gently animated material (colour swell + foam
   strips that breathe in and out) ticked from init()'s update —
   cheap, no shaders, and it reads beautifully at the low sun the
   day cycle sets in the evening. buildDistrict3(T, H) is pure
   geometry + colliders; H carries jerica-game.js's shared helpers. */

export var DISTRICT3 = { minX: -80, maxX: 80, minZ: 50, maxZ: 100 };
export var BOARDWALK = { minZ: 50.5, maxZ: 57.5 };
export var SAND = { minZ: 57.5, maxZ: 88 };
export var PIER = { minX: -32, maxX: -28, minZ: 57, maxZ: 94 };
export var SHACK = { minX: 34, maxX: 46, minZ: 40, maxZ: 48, doorX: 40, doorHalf: 1.1, face: 'south' };

export function insideShack(x, z) {
  var s = SHACK;
  return x > s.minX + 0.4 && x < s.maxX - 0.4 && z > s.minZ + 0.4 && z < s.maxZ - 0.4;
}

/* Pure location label for the HUD status line (jerica-game step()). */
export function labelAt(x, z) {
  if (insideShack(x, z)) return 'Inside the Starlight Snack Shack';
  if (z >= DISTRICT3.minZ && z <= DISTRICT3.maxZ && x >= DISTRICT3.minX && x <= DISTRICT3.maxX) {
    return 'Starlight Beach';
  }
  return null;
}

export var UMBRELLAS = [
  { x: 10, z: 66, color: '#ff5da2' }, { x: 22, z: 72, color: '#7fd4ff' },
  { x: -8, z: 70, color: '#ffd21f' }, { x: 40, z: 64, color: '#7fe3b0' },
  { x: -48, z: 68, color: '#ff7a1a' }, { x: 58, z: 76, color: '#b78cff' }
];
export var BEACH_STALLS = [{ x: -14, z: 52.5 }, { x: 48, z: 52.5 }];

/* The full District 3 collider set — pure, Node-testable. */
export function buildDistrict3Colliders() {
  var out = [];
  var s = SHACK, t = 0.4;
  /* shack: south wall (z = maxZ) with the door gap at doorX */
  out.push({ minX: s.minX, maxX: s.doorX - s.doorHalf, minZ: s.maxZ - t / 2, maxZ: s.maxZ + t / 2 });
  out.push({ minX: s.doorX + s.doorHalf, maxX: s.maxX, minZ: s.maxZ - t / 2, maxZ: s.maxZ + t / 2 });
  out.push({ minX: s.minX, maxX: s.maxX, minZ: s.minZ - t / 2, maxZ: s.minZ + t / 2 });
  out.push({ minX: s.minX - t / 2, maxX: s.minX + t / 2, minZ: s.minZ, maxZ: s.maxZ });
  out.push({ minX: s.maxX - t / 2, maxX: s.maxX + t / 2, minZ: s.minZ, maxZ: s.maxZ });
  /* shack furniture: counter + 2 tables */
  out.push({ minX: 35.2, maxX: 38.8, minZ: 41.0, maxZ: 42.4 });
  out.push({ minX: 41.6, maxX: 43.4, minZ: 42.1, maxZ: 43.9 });
  out.push({ minX: 36.6, maxX: 38.4, minZ: 44.6, maxZ: 46.4 });
  /* shoreline: the water is look-don't-swim — a collider line at
     z = 88 with a gap only where the pier passes through */
  out.push({ minX: -80, maxX: PIER.minX - 0.2, minZ: 87.8, maxZ: 88.4 });
  out.push({ minX: PIER.maxX + 0.2, maxX: 80, minZ: 87.8, maxZ: 88.4 });
  /* pier rails + end stop */
  out.push({ minX: PIER.minX - 0.2, maxX: PIER.minX + 0.2, minZ: PIER.minZ, maxZ: PIER.maxZ });
  out.push({ minX: PIER.maxX - 0.2, maxX: PIER.maxX + 0.2, minZ: PIER.minZ, maxZ: PIER.maxZ });
  out.push({ minX: PIER.minX, maxX: PIER.maxX, minZ: PIER.maxZ - 0.2, maxZ: PIER.maxZ + 0.2 });
  /* umbrellas + lifeguard stand + stalls */
  UMBRELLAS.forEach(function (u) {
    out.push({ minX: u.x - 0.22, maxX: u.x + 0.22, minZ: u.z - 0.22, maxZ: u.z + 0.22 });
  });
  out.push({ minX: 15.2, maxX: 16.8, minZ: 59.2, maxZ: 60.8 }); /* lifeguard stand */
  BEACH_STALLS.forEach(function (st) {
    out.push({ minX: st.x - 1.2, maxX: st.x + 1.2, minZ: st.z - 0.5, maxZ: st.z + 0.5 });
  });
  return out;
}

/* Animation state filled by the build, ticked by init's update. */
var waterMats = [];
var foamStrips = [];

export function buildDistrict3(T, H) {
  waterMats = []; foamStrips = [];
  var group = new T.Group(); group.name = 'district3';
  var solidMeshes = [];
  var colliders = buildDistrict3Colliders();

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

  /* boardwalk: warm planks, two runs with a gap where the street
     crosses (the road connection stays visibly a road) */
  var plankTex = H.canvasTex(256, 256, function (g) {
    var rngSeed = 13, i;
    function rnd() { rngSeed = (rngSeed * 16807) % 2147483647; return rngSeed / 2147483647; }
    g.fillStyle = '#a4713e'; g.fillRect(0, 0, 256, 256);
    for (i = 0; i < 8; i++) {
      g.fillStyle = rnd() < 0.5 ? '#b57f47' : '#96682f';
      g.fillRect(0, i * 32 + 1, 256, 30);
      g.fillStyle = 'rgba(60,35,15,0.6)'; g.fillRect(0, i * 32, 256, 2);
      g.fillStyle = 'rgba(60,35,15,0.35)';
      g.fillRect(40 + rnd() * 160, i * 32 + 6, 20 + rnd() * 30, 2);
    }
  }, 16, 2);
  var plankMat = new T.MeshStandardMaterial({ map: plankTex, roughness: 0.95 });
  flat(63, 7, plankMat, -38.5, 0.03, 54, 'boardwalk-west');
  flat(63, 7, plankMat, 38.5, 0.03, 54, 'boardwalk-east');

  /* sand */
  var sandTex = H.canvasTex(256, 256, function (g) {
    var seed = 29, i;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    g.fillStyle = '#f2dfa8'; g.fillRect(0, 0, 256, 256);
    for (i = 0; i < 1500; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(210,180,110,0.5)' : 'rgba(255,250,225,0.6)';
      g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
    }
    for (i = 0; i < 12; i++) { g.fillStyle = '#ffb3d9'; g.fillRect(rnd() * 256, rnd() * 256, 3, 2); }
  }, 20, 5);
  flat(160, 30.5, new T.MeshStandardMaterial({ map: sandTex, roughness: 1 }), 0, 0.02, 72.75, 'beach-sand');

  /* water: big plane past the world edge; colour swells gently and
     the foam strips breathe (init update). Low roughness so the
     day-cycle sun glints on it at sunset. */
  var waterMat = new T.MeshStandardMaterial({
    color: new T.Color('#2a7fd4'), roughness: 0.22, metalness: 0.1,
    transparent: true, opacity: 0.92
  });
  waterMats.push(waterMat);
  flat(340, 84, waterMat, 0, 0.04, 129, 'beach-water');
  [86.8, 89.6, 92.8].forEach(function (z, i) {
    var foamMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, fog: false });
    var foam = flat(160, 0.9, foamMat, 0, 0.05 + i * 0.004, z, 'beach-foam-' + i);
    foamStrips.push({ mesh: foam, mat: foamMat, baseZ: z, phase: i * 1.7 });
  });

  /* pier: deck (walkable top just above the sand/water line) +
     posts + side rails matching the rail colliders */
  var pierWood = std('#8a5a30', 0.9);
  var deck = box(4, 0.1, 37, pierWood, -30, 0.0, 75.5, 'pier-deck', false);
  deck.position.y = 0.02;
  for (var pz = 60; pz <= 92; pz += 8) {
    [-31.6, -28.4].forEach(function (px) {
      var post = new T.Mesh(new T.CylinderGeometry(0.14, 0.14, 1.4, 8), pierWood);
      post.position.set(px, -0.4, pz); group.add(post);
    });
  }
  [-31.9, -28.1].forEach(function (px) {
    var rail = new T.Mesh(new T.BoxGeometry(0.12, 0.09, 37), pierWood);
    rail.position.set(px, 0.95, 75.5); group.add(rail);
    for (var rz = 59; rz <= 93; rz += 6.8) {
      var bal = new T.Mesh(new T.BoxGeometry(0.09, 0.95, 0.09), pierWood);
      bal.position.set(px, 0.48, rz); group.add(bal);
    }
  });
  signPlane('STARLIGHT PIER', '#ffffff', 4.4, 0.8, -30, 2.2, 57.6, Math.PI, 'pier-sign');

  /* beach entrance sign on the boardwalk (faces north — the face
     the arriving player sees coming down the street) */
  var poleMat = std('#2a2438', 0.5);
  [-3.2, 3.2].forEach(function (off) {
    var pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.11, 4.6, 8), poleMat);
    pole.position.set(12 + off, 2.3, 51); pole.castShadow = true; group.add(pole);
  });
  signPlane('STARLIGHT BEACH', '#ffd21f', 11, 1.7, 12, 4.0, 51, Math.PI, 'district3-sign');

  /* umbrellas + towels + beach balls */
  var towelCols = ['#ff5da2', '#7fd4ff', '#ffd21f', '#b6ff42'];
  UMBRELLAS.forEach(function (u, i) {
    var pole = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 2.1, 8), std('#ffffff', 0.5));
    pole.position.set(u.x, 1.05, u.z); pole.castShadow = true; group.add(pole);
    var canopy = new T.Mesh(new T.ConeGeometry(1.6, 0.6, 10), std(u.color, 0.8));
    canopy.position.set(u.x, 2.2, u.z); canopy.castShadow = true; group.add(canopy);
    var towel = flat(1.1, 1.9, std(towelCols[i % towelCols.length], 0.95), u.x + 1.6, 0.035, u.z + 0.6, null);
    towel.rotation.z = i * 0.4;
    var ball = new T.Mesh(new T.SphereGeometry(0.34, 12, 10), std(towelCols[(i + 1) % towelCols.length], 0.4));
    ball.position.set(u.x - 1.3, 0.34, u.z + 1.1); ball.castShadow = true; group.add(ball);
  });

  /* lifeguard stand */
  (function () {
    var wood = std('#f4f0fa', 0.85);
    [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]].forEach(function (o) {
      var leg = new T.Mesh(new T.BoxGeometry(0.12, 1.7, 0.12), wood);
      leg.position.set(16 + o[0], 0.85, 60 + o[1]); group.add(leg);
    });
    box(1.7, 0.14, 1.7, wood, 16, 1.75, 60, 'lifeguard-seat', false);
    box(1.7, 0.7, 0.12, std('#e83a3a', 0.7), 16, 2.15, 59.2, null, false);
    var roof = new T.Mesh(new T.ConeGeometry(1.5, 0.6, 4), std('#e83a3a', 0.8));
    roof.position.set(16, 2.9, 60); roof.rotation.y = Math.PI / 4; roof.castShadow = true; group.add(roof);
    signPlane('LIFEGUARD', '#e83a3a', 1.8, 0.45, 16, 2.15, 59.1, Math.PI, 'lifeguard-sign');
  })();

  /* boardwalk stalls (same family as the market stalls) */
  var stallWood = std('#8a5a3a', 0.85);
  var awnPink = H.awningTexture('#ff5da2', '#ffffff');
  var awnBlue = H.awningTexture('#7fd4ff', '#ffffff');
  BEACH_STALLS.forEach(function (st, i) {
    box(2.4, 1.0, 1.0, stallWood, st.x, 0.5, st.z, 'beach-stall-' + i, false);
    [-1.1, 1.1].forEach(function (off) {
      var post = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 2.3, 8), stallWood);
      post.position.set(st.x + off, 1.15, st.z); group.add(post);
    });
    var canopy = new T.Mesh(new T.BoxGeometry(2.9, 0.1, 2.0),
      new T.MeshStandardMaterial({ map: i % 2 ? awnPink : awnBlue, roughness: 0.85 }));
    canopy.position.set(st.x, 2.35, st.z); canopy.castShadow = true; group.add(canopy);
  });
  signPlane('ICE CREAM · LEMONADE', '#ff5da2', 5.5, 0.9, -14, 3.1, 52.5, Math.PI, 'beach-stall-sign');

  /* ---- the Starlight Snack Shack (Crystal Café pattern) ---- */
  (function buildShack() {
    var s = SHACK, t = 0.4, h = 4.2, cx = (s.minX + s.maxX) / 2, cz = (s.minZ + s.maxZ) / 2;
    var wallMat = new T.MeshStandardMaterial({ map: H.plasterTexture('#ffc98a'), roughness: 0.9 });
    var trimMat = std('#b3541e', 0.8);
    function wall(w, d, x, z) {
      var m = new T.Mesh(new T.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, h / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      group.add(m); solidMeshes.push(m);
      return m;
    }
    /* south wall with the door gap + lintel */
    wall(s.doorX - s.doorHalf - s.minX, t, (s.minX + s.doorX - s.doorHalf) / 2, s.maxZ);
    wall(s.maxX - (s.doorX + s.doorHalf), t, (s.doorX + s.doorHalf + s.maxX) / 2, s.maxZ);
    var lintel = new T.Mesh(new T.BoxGeometry(s.doorHalf * 2, h - 2.6, t), wallMat);
    lintel.position.set(s.doorX, 2.6 + (h - 2.6) / 2, s.maxZ); group.add(lintel); solidMeshes.push(lintel);
    wall(s.maxX - s.minX, t, cx, s.minZ);
    wall(t, s.maxZ - s.minZ, s.minX, cz);
    wall(t, s.maxZ - s.minZ, s.maxX, cz);
    var filler = new T.Mesh(new T.BoxGeometry(s.maxX - s.minX + 0.6, 2.2, s.maxZ - s.minZ + 0.6),
      new T.MeshStandardMaterial({ map: H.facadeTexture('wood', '#c98a5a'), roughness: 0.85 }));
    filler.position.set(cx, h + 1.1, cz); group.add(filler); solidMeshes.push(filler);
    var roof = new T.Mesh(new T.BoxGeometry(s.maxX - s.minX + 1.2, 0.35, s.maxZ - s.minZ + 1.2), trimMat);
    roof.position.set(cx, h + 2.35, cz); roof.castShadow = true; group.add(roof);
    var floor = flat(s.maxX - s.minX, s.maxZ - s.minZ,
      new T.MeshStandardMaterial({ map: plankTex, roughness: 0.95 }), cx, 0.03, cz, 'shack-floor');
    floor.receiveShadow = true;
    var ceil = new T.Mesh(new T.PlaneGeometry(s.maxX - s.minX, s.maxZ - s.minZ), std('#fff6e8', 1));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, h - 0.05, cz); group.add(ceil);
    /* sign over the door (south face — the boardwalk approach) */
    signPlane('STARLIGHT SNACKS', '#ff5da2', 8, 1.5, cx, 3.2, s.maxZ + 0.55, 0, 'shack-sign');
    var glowMat = new T.MeshStandardMaterial({ color: new T.Color('#ffd21f'), emissive: new T.Color('#ffd21f'), emissiveIntensity: 1.2, roughness: 0.4 });
    [-1, 1].forEach(function (sgn) {
      var trim = new T.Mesh(new T.BoxGeometry(0.16, 2.6, 0.16), glowMat);
      trim.position.set(s.doorX + sgn * (s.doorHalf + 0.15), 1.3, s.maxZ + 0.25);
      group.add(trim);
    });
    /* interior: counter, tables, menu */
    box(3.6, 1.05, 1.4, std('#b3541e', 0.7), 36.8, 0.53, 41.7, 'shack-counter', false);
    [[42.5, 43], [37.5, 45.5]].forEach(function (p) {
      var top = new T.Mesh(new T.CylinderGeometry(0.9, 0.9, 0.07, 14), std('#ffffff', 0.5));
      top.position.set(p[0], 0.74, p[1]); top.castShadow = true; group.add(top);
      var leg = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 0.74, 8), std('#3a2a4a', 0.6));
      leg.position.set(p[0], 0.37, p[1]); group.add(leg);
    });
    signPlane('MENU · ICE CREAM · LEMONADE · FRIES', '#ffffff', 5.5, 0.9, cx, 2.9, s.minZ + 0.3, Math.PI, 'shack-menu');
    var li = new T.PointLight(0xffe0b8, 20, 14, 1.6);
    li.position.set(cx, 3.6, cz); group.add(li);
  })();

  return { group: group, solidMeshes: solidMeshes, colliders: colliders };
}

/* ---------------- water animation (init) ---------------- */
function noopApi() {
  return { update: function () {}, get state() { return { water: false }; }, dispose: function () {} };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.G) return noopApi();
    var S = { age: 0 };
    var cA = null, cB = null;
    try {
      var T = ctx.THREE;
      if (T) { cA = new T.Color('#2a7fd4'); cB = new T.Color('#46b8e8'); }
    } catch (e) { cA = null; }
    function step(dt, t) {
      S.age += dt;
      try {
        if (cA && cB) {
          var k = 0.5 + 0.5 * Math.sin(S.age * 0.45);
          waterMats.forEach(function (m) { if (m && m.color) m.color.copy(cA).lerp(cB, k); });
        }
        foamStrips.forEach(function (f) {
          var sway = Math.sin(S.age * 0.8 + f.phase);
          f.mesh.position.z = f.baseZ + sway * 0.55;
          if (f.mat) f.mat.opacity = 0.3 + 0.22 * (0.5 + 0.5 * Math.sin(S.age * 0.8 + f.phase + 1.2));
        });
      } catch (e) { /* water animation is decorative */ }
    }
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);
    var api = {
      update: step,
      get state() { return { water: waterMats.length > 0, foams: foamStrips.length }; },
      dispose: function () { if (active === api) active = null; }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[district3] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
