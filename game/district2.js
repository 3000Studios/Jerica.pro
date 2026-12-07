/* DISTRICT 2 — CRYSTAL SHOPPING DISTRICT (JC-BUILD T3).
   Real playable geometry east of District 1, built in the same
   patterns as buildDistrict() in jerica-game.js: procedural canvas
   textures (fillRect / fillText only — harness-stub safe), AABB
   colliders collected at build time, signs at eye level on the face
   the player actually sees, and enterable interiors built like the
   Crystal Café — real walls, a real door gap with NO collider in it,
   furniture colliders inside.

   Layout (world coords, District 1 plaza ends at x = 48):
     - ground slab x 52..100, z -48..48 (pink-crystal tile)
     - Crystal Lane: a north–south shopping street at x = 76,
       joining the District 1 east–west street (z = 0) which already
       runs the full width of the world — that crossing is the road
       connection between the districts.
     - storefront rows face the lane: west row centred x = 63,
       east row centred x = 89.
     - TWO enterable interiors: the Boutique (east row — its fitting
       room opens the Dress-Up / customize UI) and the Toy Shop
       (west row).
     - Crystal Market square at the south end (z 38..48): stalls +
       Marla, the market keeper (missions.js giver).

   buildDistrict2(T, H) is pure geometry + colliders; H carries the
   shared texture/material helpers from jerica-game.js so the two
   districts read as one city. init(ctx) adds the two interior
   prompts (fitting room / toy corner) in the missions.js prompt
   style. Everything guarded — init never throws. */

export var DISTRICT2 = {
  minX: 52, maxX: 100, minZ: -48, maxZ: 48,
  laneX: 76
};

/* The two enterable shops. Door gaps are in the street-facing wall. */
export var BOUTIQUE = { minX: 82, maxX: 95, minZ: -16, maxZ: -4, doorZ: -10, doorHalf: 1.1, face: 'west' };
export var TOYSHOP = { minX: 57, maxX: 69, minZ: -16, maxZ: -4, doorZ: -10, doorHalf: 1.1, face: 'east' };

export function insideBoutique(x, z) {
  var b = BOUTIQUE;
  return x > b.minX + 0.4 && x < b.maxX - 0.4 && z > b.minZ + 0.4 && z < b.maxZ - 0.4;
}
export function insideToyShop(x, z) {
  var b = TOYSHOP;
  return x > b.minX + 0.4 && x < b.maxX - 0.4 && z > b.minZ + 0.4 && z < b.maxZ - 0.4;
}

/* Pure location label for the HUD status line (jerica-game step()). */
export function labelAt(x, z) {
  if (insideBoutique(x, z)) return 'Inside the Boutique';
  if (insideToyShop(x, z)) return 'Inside the Toy Shop';
  if (x >= DISTRICT2.minX && x <= DISTRICT2.maxX && z >= DISTRICT2.minZ && z <= DISTRICT2.maxZ) {
    return 'Crystal Shopping District';
  }
  return null;
}

/* Solid (exterior-only) storefronts: centre, size, facade, sign.
   The two enterable slots (z = -10 on both rows) are NOT here —
   they are built as interiors below. */
export var STOREFRONTS = [
  { x: 63, z: -38, w: 12, d: 12, h: 11, color: '#7fd4ff', style: 'glass', sign: 'CRYSTAL MARKET' },
  { x: 63, z: -24, w: 12, d: 12, h: 9, color: '#ffb3d9', style: 'brick', sign: 'SWEETS & BAKERY' },
  { x: 63, z: 4, w: 12, d: 12, h: 9, color: '#7fe3b0', style: 'stucco', sign: 'PET PALACE' },
  { x: 63, z: 18, w: 12, d: 12, h: 10, color: '#c9a0ff', style: 'stone', sign: 'BOOK NOOK' },
  { x: 63, z: 32, w: 12, d: 12, h: 9, color: '#ff9ecf', style: 'brick', sign: 'FLOWER SHOP' },
  { x: 89, z: -38, w: 12, d: 12, h: 9, color: '#ff8fb0', style: 'stucco', sign: 'SHOE BOX' },
  { x: 89, z: -24, w: 12, d: 12, h: 11, color: '#b78cff', style: 'glass', sign: 'GEM & JEWEL' },
  { x: 89, z: 4, w: 12, d: 12, h: 10, color: '#9fd4ff', style: 'glass', sign: 'MUSIC STORE' },
  { x: 89, z: 18, w: 12, d: 12, h: 9, color: '#ff9ecf', style: 'brick', sign: 'CANDY CORNER' },
  { x: 89, z: 32, w: 12, d: 12, h: 9, color: '#7fe3b0', style: 'stucco', sign: 'HAT HOUSE' }
];

export var MARKET_STALLS = [
  { x: 60, z: 43 }, { x: 68, z: 43 }, { x: 84, z: 43 }, { x: 92, z: 43 }
];

/* Wall-segment colliders for one enterable shop, café pattern:
   the door face gets two segments leaving a real gap at doorZ. */
function shopColliders(r) {
  var t = 0.4, out = [];
  if (r.face === 'west') {
    out.push({ minX: r.minX - t / 2, maxX: r.minX + t / 2, minZ: r.minZ, maxZ: r.doorZ - r.doorHalf });
    out.push({ minX: r.minX - t / 2, maxX: r.minX + t / 2, minZ: r.doorZ + r.doorHalf, maxZ: r.maxZ });
    out.push({ minX: r.maxX - t / 2, maxX: r.maxX + t / 2, minZ: r.minZ, maxZ: r.maxZ });
  } else {
    out.push({ minX: r.maxX - t / 2, maxX: r.maxX + t / 2, minZ: r.minZ, maxZ: r.doorZ - r.doorHalf });
    out.push({ minX: r.maxX - t / 2, maxX: r.maxX + t / 2, minZ: r.doorZ + r.doorHalf, maxZ: r.maxZ });
    out.push({ minX: r.minX - t / 2, maxX: r.minX + t / 2, minZ: r.minZ, maxZ: r.maxZ });
  }
  out.push({ minX: r.minX, maxX: r.maxX, minZ: r.minZ - t / 2, maxZ: r.minZ + t / 2 });
  out.push({ minX: r.minX, maxX: r.maxX, minZ: r.maxZ - t / 2, maxZ: r.maxZ + t / 2 });
  return out;
}

/* The full District 2 collider set — pure, Node-testable. The build
   uses exactly this list, so what is tested is what collides. */
export function buildDistrict2Colliders() {
  var out = [];
  STOREFRONTS.forEach(function (b) {
    out.push({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2 });
  });
  out = out.concat(shopColliders(BOUTIQUE), shopColliders(TOYSHOP));
  /* boutique furniture: counter + 2 racks */
  out.push({ minX: 92.6, maxX: 94.6, minZ: -8.4, maxZ: -6.8 });   /* counter */
  out.push({ minX: 84.2, maxX: 88.2, minZ: -14.6, maxZ: -13.8 }); /* rack north */
  out.push({ minX: 84.2, maxX: 88.2, minZ: -6.2, maxZ: -5.4 });   /* rack south */
  /* toy shop furniture: counter + 2 shelves */
  out.push({ minX: 57.6, maxX: 59.6, minZ: -8.4, maxZ: -6.8 });   /* counter */
  out.push({ minX: 60.4, maxX: 64.4, minZ: -14.6, maxZ: -13.8 }); /* shelf north */
  out.push({ minX: 60.4, maxX: 64.4, minZ: -6.2, maxZ: -5.4 });   /* shelf south */
  /* market stalls */
  MARKET_STALLS.forEach(function (s) {
    out.push({ minX: s.x - 1.2, maxX: s.x + 1.2, minZ: s.z - 0.5, maxZ: s.z + 0.5 });
  });
  /* lane lamps */
  [[71, -30], [81, -30], [71, 14], [81, 14], [71, 30], [81, 30]].forEach(function (p) {
    out.push({ minX: p[0] - 0.25, maxX: p[0] + 0.25, minZ: p[1] - 0.25, maxZ: p[1] + 0.25 });
  });
  return out;
}

/* ---------------- geometry ---------------- */
export function buildDistrict2(T, H) {
  var group = new T.Group(); group.name = 'district2';
  var solidMeshes = [];
  var colliders = buildDistrict2Colliders();

  function std(color, rough) {
    return new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.9 : rough, metalness: 0.05 });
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

  /* ground slab: pink-crystal tile (plaza family) */
  var slabTex = H.canvasTex(256, 256, function (g) {
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? '#d9c6e8' : '#c9b2dd';
        g.fillRect(j * 64 + 2, i * 64 + 2, 60, 60);
        g.fillStyle = (i + j) % 2 ? '#7fd4ff' : '#ff9ecf';
        g.fillRect(j * 64 + 28, i * 64 + 28, 8, 8);
      }
    }
    g.fillStyle = 'rgba(60,40,80,0.5)';
    for (i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, 256); g.fillRect(0, i * 64 - 1, 256, 2); }
  }, 12, 24);
  var slab = new T.Mesh(new T.PlaneGeometry(48, 96), new T.MeshStandardMaterial({ map: slabTex, roughness: 1 }));
  slab.rotation.x = -Math.PI / 2; slab.position.set(76, 0.012, 0); slab.receiveShadow = true; group.add(slab);

  /* Crystal Lane: asphalt + sidewalks + pink dashes */
  function strip(w, d, x, z, material, y) {
    var m = new T.Mesh(new T.PlaneGeometry(w, d), material);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; group.add(m);
  }
  strip(16, 96, 76, 0, std('#b9a8cc', 1), 0.018);            /* sidewalk bed */
  strip(10, 96, 76, 0, std('#2a2a38', 1), 0.024);            /* asphalt */
  var dashMat = std('#ff5da2', 0.8);
  for (var dz = -46; dz <= 46; dz += 8) {
    if (Math.abs(dz) < 5) continue; /* keep the z=0 crossing clear */
    var dash = new T.Mesh(new T.PlaneGeometry(0.4, 3), dashMat);
    dash.rotation.x = -Math.PI / 2; dash.position.set(76, 0.03, dz); group.add(dash);
  }

  /* district entrance sign over the lane crossing (faces west,
     toward District 1 — the face the arriving player sees) */
  var poleMat = std('#2a2438', 0.5);
  [-3.4, 3.4].forEach(function (off) {
    var pole = new T.Mesh(new T.CylinderGeometry(0.09, 0.12, 5.4, 8), poleMat);
    pole.position.set(76 + off, 2.7, -7.5); pole.castShadow = true; group.add(pole);
  });
  signPlane('CRYSTAL SHOPPING DISTRICT', '#7fd4ff', 13, 1.9, 76, 4.6, -7.5, 0, 'district2-sign');

  /* solid storefronts */
  var awnPink = H.awningTexture('#ff5da2', '#ffffff');
  var awnBlue = H.awningTexture('#7fd4ff', '#ffffff');
  STOREFRONTS.forEach(function (b) {
    var face = b.x < DISTRICT2.laneX ? 1 : -1; /* +1: faces east (+X) */
    var tex = H.facadeTexture(b.style, b.color);
    tex.wrapS = T.RepeatWrapping; tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(Math.max(1, Math.round(b.w / 8)), Math.max(1, Math.round(b.h / 8)));
    var m = box(b.w, b.h, b.d, new T.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.05 }),
      b.x, b.h / 2, b.z, 'shop-' + b.sign.toLowerCase().replace(/[^a-z]+/g, '-'), true);
    /* roof setback, inside the footprint (District 1 pattern) */
    box(b.w * 0.62, 1.8, b.d * 0.62, m.material, b.x, b.h + 0.9, b.z, null, true);
    /* sign + awning on the lane face, at eye level */
    var fx = b.x + face * (b.w / 2);
    signPlane(b.sign, '#ff5da2', Math.min(b.w * 0.9, 11), 2.0, fx + face * 0.15, 5.6, b.z, face > 0 ? Math.PI / 2 : -Math.PI / 2);
    var awn = new T.Mesh(new T.BoxGeometry(1.4, 0.1, Math.min(b.d * 0.55, 8)),
      new T.MeshStandardMaterial({ map: b.color === '#7fd4ff' || b.color === '#9fd4ff' ? awnBlue : awnPink, roughness: 0.85 }));
    awn.position.set(fx + face * 0.65, 3.3, b.z); awn.rotation.z = -face * 0.45; awn.castShadow = true; group.add(awn);
  });

  /* ---- enterable shop builder (Crystal Café pattern) ---- */
  function buildShop(r, opt) {
    var t = 0.4, h = 4.5, cx = (r.minX + r.maxX) / 2, cz = (r.minZ + r.maxZ) / 2;
    var wallMat = new T.MeshStandardMaterial({ map: H.plasterTexture(opt.wall), roughness: 0.9 });
    var trimMat = std('#7b2fbe', 0.8);
    function wall(w, d, x, z) {
      var m = new T.Mesh(new T.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, h / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      group.add(m); solidMeshes.push(m);
      return m;
    }
    var doorFaceX = r.face === 'west' ? r.minX : r.maxX;
    var otherX = r.face === 'west' ? r.maxX : r.minX;
    /* door wall: two segments + lintel over the gap */
    wall(t, r.doorZ - r.doorHalf - r.minZ, doorFaceX, (r.minZ + r.doorZ - r.doorHalf) / 2);
    wall(t, r.maxZ - (r.doorZ + r.doorHalf), doorFaceX, (r.doorZ + r.doorHalf + r.maxZ) / 2);
    var lintel = new T.Mesh(new T.BoxGeometry(t, h - 2.6, r.doorHalf * 2), wallMat);
    lintel.position.set(doorFaceX, 2.6 + (h - 2.6) / 2, r.doorZ); group.add(lintel); solidMeshes.push(lintel);
    wall(t, r.maxZ - r.minZ, otherX, cz);
    wall(r.maxX - r.minX, t, cx, r.minZ);
    wall(r.maxX - r.minX, t, cx, r.maxZ);
    /* upper mass + roof slab so the shop reads as a building */
    var filler = new T.Mesh(new T.BoxGeometry(r.maxX - r.minX + 0.6, 3, r.maxZ - r.minZ + 0.6),
      new T.MeshStandardMaterial({ map: H.facadeTexture(opt.style, opt.wall), roughness: 0.85 }));
    filler.position.set(cx, h + 1.5, cz); group.add(filler); solidMeshes.push(filler);
    var roof = new T.Mesh(new T.BoxGeometry(r.maxX - r.minX + 1.0, 0.4, r.maxZ - r.minZ + 1.0), trimMat);
    roof.position.set(cx, h + 3.2, cz); roof.castShadow = true; group.add(roof);
    /* floor + ceiling */
    var floor = new T.Mesh(new T.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ), std(opt.floor, 0.95));
    floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0.03, cz); floor.receiveShadow = true; group.add(floor);
    var ceil = new T.Mesh(new T.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ), std('#fff0fa', 1));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, h - 0.05, cz); group.add(ceil);
    /* sign over the door on the lane face + glowing door trim */
    var sRy = r.face === 'west' ? -Math.PI / 2 : Math.PI / 2;
    var sOff = r.face === 'west' ? -0.55 : 0.55;
    signPlane(opt.sign, '#ff5da2', 7.5, 1.4, doorFaceX + sOff, 3.2, r.doorZ, sRy, 'sign-' + opt.id);
    var glowMat = new T.MeshStandardMaterial({ color: new T.Color('#ff5da2'), emissive: new T.Color('#ff5da2'), emissiveIntensity: 1.3, roughness: 0.4 });
    [-1, 1].forEach(function (s) {
      var trim = new T.Mesh(new T.BoxGeometry(0.16, 2.6, 0.16), glowMat);
      trim.position.set(doorFaceX + sOff * 0.5, 1.3, r.doorZ + s * (r.doorHalf + 0.15));
      group.add(trim);
    });
    /* warm interior light */
    var li = new T.PointLight(0xffd9f2, 22, 15, 1.6);
    li.position.set(cx, 3.8, cz); group.add(li);
    return { cx: cx, cz: cz };
  }

  /* ---- the Boutique (fitting room → Dress-Up) ---- */
  var bt = buildShop(BOUTIQUE, { id: 'boutique', sign: 'BOUTIQUE', wall: '#ff9ecf', style: 'brick', floor: '#ffd9f2' });
  (function boutiqueProps() {
    var rackMat = std('#3a2a4a', 0.6);
    var clothCols = ['#ff5da2', '#7fd4ff', '#ffd21f', '#7fe3b0', '#b78cff'];
    [[86.2, -14.2], [86.2, -5.8]].forEach(function (p) {
      var bar = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 4, 8), rackMat);
      bar.rotation.z = Math.PI / 2; bar.position.set(p[0], 1.5, p[1]); group.add(bar);
      [-1.9, 1.9].forEach(function (off) {
        var leg = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 1.5, 8), rackMat);
        leg.position.set(p[0] + off, 0.75, p[1]); group.add(leg);
      });
      for (var i = 0; i < 5; i++) {
        var cloth = new T.Mesh(new T.BoxGeometry(0.55, 0.95, 0.3), std(clothCols[i % clothCols.length], 0.85));
        cloth.position.set(p[0] - 1.5 + i * 0.75, 1.0, p[1]); cloth.castShadow = true; group.add(cloth);
      }
    });
    var counter = box(2, 1.05, 1.6, std('#7b2fbe', 0.7), 93.6, 0.53, -7.6, 'boutique-counter', false);
    counter.castShadow = true;
    /* fitting-room mirror on the east wall */
    var mirror = new T.Mesh(new T.PlaneGeometry(1.6, 2.4),
      new T.MeshStandardMaterial({ color: new T.Color('#cfe8ff'), roughness: 0.08, metalness: 0.7 }));
    mirror.position.set(BOUTIQUE.maxX - 0.25, 1.5, -13.2); mirror.rotation.y = -Math.PI / 2;
    mirror.name = 'boutique-mirror'; group.add(mirror);
    signPlane('FITTING ROOM', '#7fd4ff', 3.4, 0.7, BOUTIQUE.maxX - 0.25, 3.0, -13.2, -Math.PI / 2, 'boutique-fitting-sign');
  })();

  /* ---- the Toy Shop ---- */
  buildShop(TOYSHOP, { id: 'toy-shop', sign: 'TOY SHOP', wall: '#aee2ff', style: 'stucco', floor: '#fff3c8' });
  (function toyProps() {
    var shelfMat = std('#8a5a3a', 0.8);
    var toyCols = ['#ff5da2', '#ffd21f', '#7fd4ff', '#b6ff42', '#ff7a1a', '#b78cff'];
    [[62.4, -14.2], [62.4, -5.8]].forEach(function (p) {
      var shelf = new T.Mesh(new T.BoxGeometry(4, 2.0, 0.7), shelfMat);
      shelf.position.set(p[0], 1.0, p[1]); shelf.castShadow = true; group.add(shelf);
      for (var i = 0; i < 6; i++) {
        var toy = new T.Mesh(new T.BoxGeometry(0.42, 0.42, 0.42), std(toyCols[i % toyCols.length], 0.6));
        toy.position.set(p[0] - 1.6 + (i % 3) * 1.6, 0.55 + Math.floor(i / 3) * 0.95, p[1]);
        toy.castShadow = true; group.add(toy);
      }
    });
    box(2, 1.05, 1.6, std('#ff7a1a', 0.7), 58.6, 0.53, -7.6, 'toy-counter', false);
    /* big teddy by the play table */
    var tedMat = std('#c98a5a', 0.95);
    var ted = new T.Group(); ted.name = 'toy-teddy';
    var body = new T.Mesh(new T.SphereGeometry(0.55, 12, 10), tedMat); body.position.y = 0.55; body.castShadow = true; ted.add(body);
    var head = new T.Mesh(new T.SphereGeometry(0.38, 12, 10), tedMat); head.position.y = 1.25; head.castShadow = true; ted.add(head);
    [-1, 1].forEach(function (s) {
      var ear = new T.Mesh(new T.SphereGeometry(0.14, 8, 6), tedMat);
      ear.position.set(s * 0.28, 1.55, 0); ted.add(ear);
    });
    ted.position.set(65.5, 0, -10); group.add(ted);
    var table = new T.Mesh(new T.CylinderGeometry(0.85, 0.85, 0.07, 14), std('#ffffff', 0.5));
    table.position.set(63.5, 0.72, -10); table.castShadow = true; group.add(table);
    var tleg = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 0.72, 8), std('#3a2a4a', 0.6));
    tleg.position.set(63.5, 0.36, -10); group.add(tleg);
  })();

  /* ---- Crystal Market square: stalls + lamps + crystals ---- */
  var stallWood = std('#8a5a3a', 0.85);
  MARKET_STALLS.forEach(function (s, i) {
    box(2.4, 1.0, 1.0, stallWood, s.x, 0.5, s.z, 'market-stall-' + i, false);
    [-1.1, 1.1].forEach(function (off) {
      var post = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 2.3, 8), stallWood);
      post.position.set(s.x + off, 1.15, s.z); group.add(post);
    });
    var canopy = new T.Mesh(new T.BoxGeometry(2.9, 0.1, 2.0),
      new T.MeshStandardMaterial({ map: i % 2 ? awnBlue : awnPink, roughness: 0.85 }));
    canopy.position.set(s.x, 2.35, s.z); canopy.castShadow = true; group.add(canopy);
    var goods = new T.Mesh(new T.BoxGeometry(2.0, 0.3, 0.7), std(['#ffd21f', '#ff5da2', '#7fe3b0', '#7fd4ff'][i % 4], 0.6));
    goods.position.set(s.x, 1.15, s.z); group.add(goods);
  });
  signPlane('CRYSTAL MARKET SQUARE', '#ffd21f', 10, 1.5, 76, 3.4, 48.6, Math.PI, 'market-square-sign');
  var lampMetal = std('#2a2438', 0.5);
  var lampGlass = new T.MeshStandardMaterial({ color: new T.Color('#ffd9f2'), emissive: new T.Color('#ff9ecf'), emissiveIntensity: 1.3 });
  [[71, -30], [81, -30], [71, 14], [81, 14], [71, 30], [81, 30]].forEach(function (p) {
    var pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.12, 4.6, 8), lampMetal);
    pole.position.set(p[0], 2.3, p[1]); pole.castShadow = true; group.add(pole);
    var bulb = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), lampGlass);
    bulb.position.set(p[0], 4.7, p[1]); group.add(bulb);
  });
  var shardMat = new T.MeshStandardMaterial({ color: new T.Color('#ff8fd0'), emissive: new T.Color('#ff2bd1'), emissiveIntensity: 0.5, roughness: 0.2, metalness: 0.3 });
  [[54, -46], [98, -46], [54, 36], [98, 36]].forEach(function (p) {
    var s = new T.Mesh(new T.OctahedronGeometry(1.2), shardMat);
    s.position.set(p[0], 1.0, p[1]); s.castShadow = true; group.add(s);
  });

  return { group: group, solidMeshes: solidMeshes, colliders: colliders };
}

/* ---------------- interactive prompts (init) ----------------
   Fitting room (Boutique): walk to the mirror + press E / tap USE →
   the phone Dress-Up opens (ctx.openCustomize). Toy corner (Toy
   Shop): the play table gives a cheerful toast + jingle. Prompt
   styling follows missions.js. */
export var FITTING_SPOT = { x: 92.6, z: -13.2, r: 2.4 };
export var TOY_SPOT = { x: 63.5, z: -10, r: 2.4 };

function noopApi() {
  return { update: function () {}, get state() { return { near: null }; }, dispose: function () {} };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.G) return noopApi();
    var G = ctx.G;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;
    function say(msg, ms) { try { if (ctx.toast) ctx.toast(msg, ms); } catch (e) {} }
    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }
    function dist(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }

    var promptEl = null;
    if (hasDom) {
      try {
        promptEl = document.createElement('div');
        promptEl.id = 'district2Prompt';
        promptEl.style.cssText = 'position:fixed;left:50%;bottom:172px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.88);color:#fff;border:1px solid #7fd4ff;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
        document.body.appendChild(promptEl);
      } catch (e) { promptEl = null; }
    }

    var S = { near: null };
    function step() {
      var pp = G.player;
      if (!pp) { S.near = null; if (promptEl) promptEl.style.display = 'none'; return; }
      var near = null;
      if (dist(pp.x, pp.z, FITTING_SPOT.x, FITTING_SPOT.z) <= FITTING_SPOT.r) near = 'fitting';
      else if (dist(pp.x, pp.z, TOY_SPOT.x, TOY_SPOT.z) <= TOY_SPOT.r) near = 'toy';
      S.near = near;
      if (promptEl) {
        if (near === 'fitting') { promptEl.textContent = '🪞 Fitting room — press E / tap USE to Dress Up!'; promptEl.style.display = 'block'; }
        else if (near === 'toy') { promptEl.textContent = '🧸 Play corner — press E / tap USE to play!'; promptEl.style.display = 'block'; }
        else promptEl.style.display = 'none';
      }
      var st = (G.input && G.input.state) || null;
      if (near && st && st.interact) {
        st.interact = false;
        if (near === 'fitting') {
          var opened = false;
          try { opened = !!(ctx.openCustomize && ctx.openCustomize()); } catch (e) { opened = false; }
          if (opened) play('ui');
          else say('👗 Dress Up lives on your phone — tap Dress Up!');
        } else {
          play('jingle');
          say('🧸 The teddy says hi! Best toy shop in the city.');
        }
      }
    }
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      update: step,
      get state() { return { near: S.near }; },
      dispose: function () {
        try { if (promptEl && promptEl.parentNode) promptEl.parentNode.removeChild(promptEl); } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[district2] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
