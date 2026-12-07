/* Jerica's City — Phase 3 playable slice (JC-P3-01).
   Diamond Downtown, District 1: Jerica on foot, third-person orbit camera,
   procedural terrain + skyline, ONE enterable interior (the Crystal Cafe).
   Boot pattern follows Jadon's proven entry (city/classic.html + city-page.js):
   this module boots on import (side effect), the page controller
   (game-page.js) dynamically imports it after the player presses PLAY.
   Engine reuse: three r160 via absolute-path import (JC-P3-02: the
   site CSP in _headers blocks inline import maps, so no import map
   is used anywhere on the game page), createInput from
   lib/jadon/jadon-input.js, buildPerson/collectPivots from
   lib/jadon/jadon-characters.js. Everything else is written for Jerica.
   No audio in this slice (JC-P2-09: jazz-loop.mp3 not in repo). No
   dependencies on the game-opener. Save key: jericas-city-save-v1. */
import * as THREE from '/lib/three.module.min.js';
import { createInput } from '/lib/jadon/jadon-input.js';
import { buildPerson } from '/lib/jadon/jadon-characters.js';

/* ---------------- Jerica (rebranded protagonist spec) ---------------- */
export var JERICA_SPEC = {
  id: 'jerica', name: 'Jerica', age: 9, height: 1.32, build: 'kid',
  skin: '#F1C27D', hairColor: '#FF5DA2', hairStyle: 'ponytail', eyeColor: '#2A4A7A',
  accent: '#FF5DA2',
  top: { type: 'hoodie', color: '#FF5DA2', sleeves: 'long' }, under: '#FFFFFF',
  bottom: { type: 'skirt', color: '#7B2FBE' }, shoes: '#FFFFFF',
  voice: { kind: 'kid', pitch: 1.4, rate: 1.05 }
};

export var SAVE_KEY = 'jericas-city-save-v1';
export var VERSION = 3; /* bump with every ?v= change on the game files */

/* ---------------- world layout (pure data, Node-testable) ---------------- */
export var WORLD = {
  half: 100,            /* playable clamp |x|,|z| <= 100 */
  spawn: { x: 0, z: 24, yaw: Math.PI }, /* facing north (-Z), tower ahead */
  cafe: { minX: 12, maxX: 28, minZ: 14, maxZ: 26, doorX: 20, doorZ: 14, doorHalf: 1.1 },
  /* solid exterior-only buildings: x, z, w, d, h, color, sign */
  buildings: [
    { x: 0, z: -34, w: 26, d: 16, h: 58, color: '#ff7fd4', sign: 'JERICA TOWER', tower: true },
    { x: -24, z: -20, w: 16, d: 14, h: 26, color: '#b78cff', sign: 'DIAMOND' },
    { x: -26, z: 14, w: 14, d: 12, h: 12, color: '#ff9ecf', sign: 'BOUTIQUE' },
    { x: 28, z: -18, w: 14, d: 14, h: 18, color: '#7fd4ff', sign: 'CRYSTAL' },
    { x: -28, z: -40, w: 14, d: 12, h: 22, color: '#c9a0ff', sign: 'PLAZA' },
    { x: -28, z: 26, w: 16, d: 12, h: 14, color: '#ff8fb0', sign: 'BAKERY' },
    { x: 36, z: 2, w: 12, d: 16, h: 20, color: '#9fd4ff', sign: 'ARCADE' },
    { x: -38, z: -4, w: 12, d: 14, h: 16, color: '#ffb3d9', sign: 'STUDIO' },
    { x: 30, z: -38, w: 14, d: 12, h: 24, color: '#d4a0ff', sign: 'HOTEL' }
  ]
};

/* AABB colliders for the whole slice. The cafe is built from wall
   segments with a real door gap — the gap has NO collider, so walking
   through the doorway is genuinely walking in, not a trigger. */
export function buildColliders() {
  var out = [];
  WORLD.buildings.forEach(function (b) {
    out.push({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2 });
  });
  var c = WORLD.cafe;
  var t = 0.4; /* wall thickness */
  /* north wall (z = minZ face) with door gap around doorX */
  out.push({ minX: c.minX, maxX: c.doorX - c.doorHalf, minZ: c.minZ - t / 2, maxZ: c.minZ + t / 2 });
  out.push({ minX: c.doorX + c.doorHalf, maxX: c.maxX, minZ: c.minZ - t / 2, maxZ: c.minZ + t / 2 });
  /* south + side walls */
  out.push({ minX: c.minX, maxX: c.maxX, minZ: c.maxZ - t / 2, maxZ: c.maxZ + t / 2 });
  out.push({ minX: c.minX - t / 2, maxX: c.minX + t / 2, minZ: c.minZ, maxZ: c.maxZ });
  out.push({ minX: c.maxX - t / 2, maxX: c.maxX + t / 2, minZ: c.minZ, maxZ: c.maxZ });
  /* furniture: counter + 3 tables */
  out.push({ minX: 23.4, maxX: 27.4, minZ: 22.6, maxZ: 24.2 }); /* counter */
  out.push({ minX: 14.6, maxX: 16.4, minZ: 16.6, maxZ: 18.4 });
  out.push({ minX: 19.1, maxX: 20.9, minZ: 18.1, maxZ: 19.9 });
  out.push({ minX: 14.6, maxX: 16.4, minZ: 21.1, maxZ: 22.9 });
  /* lamps + benches + planters (small) */
  [[-9, -12], [9, -12], [-9, 12], [9, 12], [-9, 30], [9, 30]].forEach(function (p) {
    out.push({ minX: p[0] - 0.25, maxX: p[0] + 0.25, minZ: p[1] - 0.25, maxZ: p[1] + 0.25 });
  });
  [[-4, -9], [4, -9], [-4, 9], [4, 9]].forEach(function (p) {
    out.push({ minX: p[0] - 0.9, maxX: p[0] + 0.9, minZ: p[1] - 0.35, maxZ: p[1] + 0.35 });
  });
  return out;
}

/* Circle (player) vs AABB, axis-separated so sliding along walls works.
   Returns the corrected {x, z}. Pure math — Node-testable. */
export function resolveMove(x, z, nx, nz, r, colliders) {
  var px = nx, pz = nz;
  var i, c;
  for (i = 0; i < colliders.length; i++) {
    c = colliders[i];
    if (pz + r > c.minZ && pz - r < c.maxZ && px + r > c.minX && px - r < c.maxX) {
      /* X move caused the hit: push back out on X, keep Z */
      if (nx + r > c.minX && nx - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        px = (nx > (c.minX + c.maxX) / 2) ? c.maxX + r : c.minX - r;
      }
    }
  }
  for (i = 0; i < colliders.length; i++) {
    c = colliders[i];
    if (px + r > c.minX && px - r < c.maxX && pz + r > c.minZ && pz - r < c.maxZ) {
      if (nz + r > c.minZ && nz - r < c.maxZ && x + r > c.minX && x - r < c.maxX) {
        pz = (nz > (c.minZ + c.maxZ) / 2) ? c.maxZ + r : c.minZ - r;
      }
    }
  }
  px = Math.max(-WORLD.half, Math.min(WORLD.half, px));
  pz = Math.max(-WORLD.half, Math.min(WORLD.half, pz));
  return { x: px, z: pz };
}

export function insideCafe(x, z) {
  var c = WORLD.cafe;
  return x > c.minX + 0.4 && x < c.maxX - 0.4 && z > c.minZ + 0.4 && z < c.maxZ - 0.4;
}

/* Substepped movement: a single frame's move is split into <=0.2 m steps
   so a fast frame can never tunnel through a thin (0.4 m) wall. */
export function movePlayer(x, z, vx, vz, dt, r, colliders) {
  var dist = Math.sqrt(vx * vx + vz * vz) * dt;
  var steps = Math.max(1, Math.ceil(dist / 0.2));
  var cx = x, cz = z, i, f;
  for (i = 0; i < steps; i++) {
    f = resolveMove(cx, cz, cx + vx * dt / steps, cz + vz * dt / steps, r, colliders);
    cx = f.x; cz = f.z;
  }
  return { x: cx, z: cz };
}

/* Orbit-camera math: desired camera position for a yaw/pitch/distance,
   and clamping that distance against a ray hit. Pure math — testable. */
export function cameraDesired(target, yaw, pitch, dist) {
  var cp = Math.cos(pitch), sp = Math.sin(pitch);
  return {
    x: target.x - Math.sin(yaw) * cp * dist,
    y: target.y + sp * dist,
    z: target.z - Math.cos(yaw) * cp * dist
  };
}

/* ---------------- procedural textures (canvas, no files) ---------------- */
function windowTexture(base, lit) {
  var cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  var g = cv.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 128, 256);
  var rows = 12, cols = 6, i, j;
  for (i = 0; i < rows; i++) {
    for (j = 0; j < cols; j++) {
      var on = ((i * 7 + j * 13) % 10) < 4;
      g.fillStyle = on ? lit : 'rgba(20,16,40,0.85)';
      g.fillRect(8 + j * 20, 10 + i * 20, 13, 12);
    }
  }
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function signTexture(text, color) {
  var cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  var g = cv.getContext('2d');
  g.clearRect(0, 0, 512, 96);
  g.font = '900 56px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 22;
  g.fillStyle = color;
  g.fillText(text, 256, 50);
  g.shadowBlur = 0; g.fillStyle = '#ffffff';
  g.fillText(text, 256, 50);
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function skyTexture() {
  var cv = document.createElement('canvas'); cv.width = 4; cv.height = 256;
  var g = cv.getContext('2d');
  var grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#274b8f');
  grad.addColorStop(0.45, '#7fa8e0');
  grad.addColorStop(0.72, '#ffb3d9');
  grad.addColorStop(0.85, '#ffd9f2');
  grad.addColorStop(1, '#2a1a3a');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- district construction ---------------- */
function mat(color, rough) {
  return new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.9 : rough, metalness: 0.05 });
}

export function buildDistrict() {
  var group = new THREE.Group(); group.name = 'district1';
  var solidMeshes = []; /* raycast targets for the camera */
  var colliders = buildColliders();

  /* sky dome + fog */
  var sky = new THREE.Mesh(
    new THREE.SphereGeometry(380, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false })
  );
  sky.name = 'sky'; group.add(sky);

  /* ground: grass, plaza slab, streets, sidewalks */
  var ground = new THREE.Mesh(new THREE.PlaneGeometry(480, 480), mat('#5da85f', 1));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; group.add(ground);
  var plaza = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), mat('#c9b8d6', 1));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.01; plaza.receiveShadow = true; group.add(plaza);
  function strip(w, d, x, z, color, y) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color, 1));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y == null ? 0.02 : y, z); m.receiveShadow = true; group.add(m);
  }
  strip(16, 220, 0, 0, '#b9a8cc', 0.015); /* sidewalks (lighter cross) */
  strip(12, 220, 0, 0, '#2a2a38', 0.025); /* N-S street */
  strip(220, 12, 0, 0, '#2a2a38', 0.026); /* E-W street */
  /* pink dashed centre lines */
  var dashMat = mat('#ff5da2', 0.8);
  var i;
  for (i = -100; i < 100; i += 8) {
    if (Math.abs(i) < 9) continue;
    var d1 = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 3), dashMat);
    d1.rotation.x = -Math.PI / 2; d1.position.set(0, 0.03, i); group.add(d1);
    var d2 = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.4), dashMat);
    d2.rotation.x = -Math.PI / 2; d2.position.set(i, 0.03, 0); group.add(d2);
  }

  /* solid buildings */
  var winCache = {};
  function winTex(base) {
    if (!winCache[base]) winCache[base] = windowTexture(base, '#ffd9a0');
    return winCache[base];
  }
  WORLD.buildings.forEach(function (b) {
    var geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    var m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: winTex(b.color), roughness: 0.85, metalness: 0.05
    }));
    m.position.set(b.x, b.h / 2, b.z);
    m.castShadow = true; m.receiveShadow = true;
    m.name = 'building-' + b.sign.toLowerCase().replace(/[^a-z]+/g, '-');
    group.add(m); solidMeshes.push(m);
    /* roof cap */
    var cap = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, 0.5, b.d + 0.6), mat('#3a2a4a', 0.9));
    cap.position.set(b.x, b.h + 0.25, b.z); group.add(cap);
    /* neon sign on the plaza-facing side */
    var sign = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(b.w * 0.9, 14), 2.6),
      new THREE.MeshBasicMaterial({ map: signTexture(b.sign, '#ff5da2'), transparent: true, fog: false })
    );
    var faceZ = b.z + b.d / 2 + 0.15;
    if (b.z < 0) faceZ = b.z + b.d / 2 + 0.15; else faceZ = b.z - b.d / 2 - 0.15;
    sign.position.set(b.x, Math.min(b.h - 2.5, 9), faceZ);
    if (b.z > 0) sign.rotation.y = Math.PI;
    group.add(sign);
    if (b.tower) {
      /* crystal topper on Jerica Tower */
      var cry = new THREE.Mesh(
        new THREE.OctahedronGeometry(4.5),
        new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff2bd1', emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.4 })
      );
      cry.position.set(b.x, b.h + 5.5, b.z); cry.castShadow = true;
      cry.name = 'tower-crystal'; group.add(cry);
    }
  });

  buildCafe(group, solidMeshes);

  /* lamps */
  [[-9, -12], [9, -12], [-9, 12], [9, 12], [-9, 30], [9, 30]].forEach(function (p) {
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5, 8), mat('#3a2a4a', 0.6));
    pole.position.set(p[0], 2.5, p[1]); pole.castShadow = true; group.add(pole);
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#ffd9f2', emissive: '#ff9ecf', emissiveIntensity: 1.4 }));
    bulb.position.set(p[0], 5.15, p[1]); group.add(bulb);
  });
  /* benches */
  [[-4, -9], [4, -9], [-4, 9], [4, 9]].forEach(function (p) {
    var bench = new THREE.Group();
    var seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.7), mat('#8a5a3a', 0.8));
    seat.position.y = 0.45; seat.castShadow = true; bench.add(seat);
    var back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 0.1), mat('#8a5a3a', 0.8));
    back.position.set(0, 0.85, -0.3); bench.add(back);
    bench.position.set(p[0], 0, p[1]); group.add(bench);
  });
  /* crystal shards: decor + visible boundary ring */
  var shardMat = new THREE.MeshStandardMaterial({ color: '#ff8fd0', emissive: '#ff2bd1', emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.3 });
  for (i = 0; i < 24; i++) {
    var a = (i / 24) * Math.PI * 2;
    var s = new THREE.Mesh(new THREE.OctahedronGeometry(1.1 + (i % 3) * 0.5), shardMat);
    s.position.set(Math.sin(a) * 100, 0.9, Math.cos(a) * 100);
    s.rotation.y = a; s.castShadow = true; group.add(s);
  }
  [[-14, -30], [14, -30], [-14, 34], [14, 34], [-34, 18], [34, 18]].forEach(function (p) {
    var s2 = new THREE.Mesh(new THREE.OctahedronGeometry(1.4), shardMat);
    s2.position.set(p[0], 1.1, p[1]); s2.castShadow = true; group.add(s2);
  });

  return { group: group, solidMeshes: solidMeshes, colliders: colliders };
}

/* The Crystal Cafe: real walls with a real door gap, real floor, ceiling,
   furniture, lights. NOT a solid box — you walk in through the doorway. */
function buildCafe(group, solidMeshes) {
  var c = WORLD.cafe, t = 0.4, h = 5, roofH = 7;
  var wallMat = mat('#ff9ecf', 0.85);
  var trimMat = mat('#7b2fbe', 0.8);
  function wall(w, d, x, z, y) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, (y == null ? h / 2 : y), z);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m); solidMeshes.push(m);
    return m;
  }
  var cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
  /* north wall, two segments leaving the door gap */
  wall(c.doorX - c.doorHalf - c.minX, t, (c.minX + c.doorX - c.doorHalf) / 2, c.minZ);
  wall(c.maxX - (c.doorX + c.doorHalf), t, (c.doorX + c.doorHalf + c.maxX) / 2, c.minZ);
  /* door lintel over the gap */
  var lintel = new THREE.Mesh(new THREE.BoxGeometry(c.doorHalf * 2, h - 2.6, t), wallMat);
  lintel.position.set(c.doorX, 2.6 + (h - 2.6) / 2, c.minZ); group.add(lintel); solidMeshes.push(lintel);
  /* south + side walls */
  wall(c.maxX - c.minX, t, cx, c.maxZ);
  wall(t, c.maxZ - c.minZ, c.minX, cz);
  wall(t, c.maxZ - c.minZ, c.maxX, cz);
  /* roof slab + parapet (building reads 7 m tall from outside) */
  var roof = new THREE.Mesh(new THREE.BoxGeometry(c.maxX - c.minX + 0.8, 0.5, c.maxZ - c.minZ + 0.8), trimMat);
  roof.position.set(cx, roofH + 0.25, cz); roof.castShadow = true; group.add(roof);
  var filler = new THREE.Mesh(new THREE.BoxGeometry(c.maxX - c.minX + 0.8, roofH - h, c.maxZ - c.minZ + 0.8), wallMat);
  filler.position.set(cx, h + (roofH - h) / 2, cz); group.add(filler); solidMeshes.push(filler);
  /* interior floor (pink tile) + ceiling */
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(c.maxX - c.minX, c.maxZ - c.minZ), mat('#ffd9f2', 0.95));
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0.02, cz); floor.receiveShadow = true; group.add(floor);
  var ceil = new THREE.Mesh(new THREE.PlaneGeometry(c.maxX - c.minX, c.maxZ - c.minZ), mat('#fff0fa', 1));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, h - 0.05, cz); group.add(ceil);
  /* glowing sign over the door */
  var sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7),
    new THREE.MeshBasicMaterial({ map: signTexture('CRYSTAL CAFE', '#ff5da2'), transparent: true, fog: false }));
  sign.position.set(c.doorX, 6.1, c.minZ - 0.3);
  sign.rotation.y = Math.PI; /* face north, toward the plaza */
  group.add(sign);
  /* JC-P3-03: the door is on the north face, but the spawn approach meets
     the blank west face and the plaza approach meets the blank south face —
     put the name on those faces too, so the building reads as the café
     from every approach. (South sign sits 0.5 out to clear the filler
     slab, whose face is at maxZ + 0.4; west sign 0.3 out, filler at
     minX - 0.4.) */
  var signS = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7),
    new THREE.MeshBasicMaterial({ map: signTexture('CRYSTAL CAFE', '#ff5da2'), transparent: true, fog: false }));
  signS.position.set(cx, 6.1, c.maxZ + 0.5);
  group.add(signS); /* default plane normal faces south (+Z) */
  var signW = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7),
    new THREE.MeshBasicMaterial({ map: signTexture('CRYSTAL CAFE', '#ff5da2'), transparent: true, fog: false }));
  signW.position.set(c.minX - 0.3, 6.1, cz);
  signW.rotation.y = -Math.PI / 2; /* face west, toward the spawn approach */
  group.add(signW);
  /* JC-P3-03: glowing door frame so the doorway itself reads at street
     level from the north side. Visual only — not a collider, not in the
     gap, so the walk-in path is unchanged. */
  var glowMat = new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff5da2', emissiveIntensity: 1.4, roughness: 0.4 });
  [-1, 1].forEach(function (s) {
    var trim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 0.18), glowMat);
    trim.position.set(c.doorX + s * (c.doorHalf + 0.15), 1.3, c.minZ - 0.25);
    group.add(trim);
  });
  /* counter */
  var counter = new THREE.Mesh(new THREE.BoxGeometry(4, 1.1, 1.6), mat('#7b2fbe', 0.7));
  counter.position.set(25.4, 0.55, 23.4); counter.castShadow = true; group.add(counter);
  var counterTop = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 1.8), mat('#ffffff', 0.4));
  counterTop.position.set(25.4, 1.14, 23.4); group.add(counterTop);
  /* tables + chairs */
  [[15.5, 17.5], [20, 19], [15.5, 22]].forEach(function (p) {
    var top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.08, 16), mat('#ffffff', 0.5));
    top.position.set(p[0], 0.75, p[1]); top.castShadow = true; group.add(top);
    var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.75, 8), mat('#3a2a4a', 0.6));
    leg.position.set(p[0], 0.37, p[1]); group.add(leg);
    var chair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat('#ff5da2', 0.8));
    chair.position.set(p[0] + 1.3, 0.25, p[1]); chair.castShadow = true; group.add(chair);
  });
  /* chandelier crystal + warm lights */
  var chand = new THREE.Mesh(new THREE.OctahedronGeometry(0.55),
    new THREE.MeshStandardMaterial({ color: '#ffd9f2', emissive: '#ff5da2', emissiveIntensity: 1.6, roughness: 0.1 }));
  chand.position.set(cx, 4.1, cz); group.add(chand);
  var l1 = new THREE.PointLight('#ffd9f2', 30, 18, 1.6); l1.position.set(cx, 3.9, cz); group.add(l1);
  var l2 = new THREE.PointLight('#fff0d0', 18, 14, 1.6); l2.position.set(25.4, 3.5, 23.4); group.add(l2);
  /* menu board on the south wall */
  var menu = new THREE.Mesh(new THREE.PlaneGeometry(5, 2),
    new THREE.MeshBasicMaterial({ map: signTexture('MENU · BUBBLE TEA · CAKE', '#ffffff'), transparent: true }));
  menu.position.set(cx, 3, c.maxZ - 0.25); menu.rotation.y = Math.PI; group.add(menu);
}

/* ---------------- character pose (procedural walk/run/jump) ----------------
   Drives ONLY pivot rotations. Never touches userData (round-1 opener
   lesson: wholesale userData overwrites kill the loop's refs). */
export function poseAvatar(pivots, o) {
  /* o: { phase, speedNorm, airborne, sprint, t } */
  var swing = Math.sin(o.phase) * 0.65 * o.speedNorm;
  var swing2 = Math.sin(o.phase) * 0.5 * o.speedNorm;
  if (o.airborne) {
    if (pivots.thighL) pivots.thighL.rotation.x = -0.55;
    if (pivots.thighR) pivots.thighR.rotation.x = 0.25;
    if (pivots.kneeL) pivots.kneeL.rotation.x = 0.9;
    if (pivots.kneeR) pivots.kneeR.rotation.x = 0.5;
    if (pivots.shoulderL) pivots.shoulderL.rotation.x = -2.4;
    if (pivots.shoulderR) pivots.shoulderR.rotation.x = -2.4;
    if (pivots.spine) pivots.spine.rotation.x = 0.08;
    return;
  }
  if (pivots.thighL) pivots.thighL.rotation.x = swing;
  if (pivots.thighR) pivots.thighR.rotation.x = -swing;
  if (pivots.kneeL) pivots.kneeL.rotation.x = Math.max(0, -Math.sin(o.phase)) * 0.9 * o.speedNorm;
  if (pivots.kneeR) pivots.kneeR.rotation.x = Math.max(0, Math.sin(o.phase)) * 0.9 * o.speedNorm;
  if (pivots.shoulderL) pivots.shoulderL.rotation.x = -swing2;
  if (pivots.shoulderR) pivots.shoulderR.rotation.x = swing2;
  if (pivots.spine) {
    pivots.spine.rotation.x = 0.06 + o.speedNorm * (o.sprint ? 0.16 : 0.06);
    pivots.spine.rotation.y = Math.sin(o.phase) * 0.06 * o.speedNorm;
  }
  if (pivots.head) pivots.head.rotation.x = -0.04 * o.speedNorm;
  /* idle breathing when still */
  if (o.speedNorm < 0.05) {
    var b = Math.sin(o.t * 2) * 0.02;
    if (pivots.spine) pivots.spine.rotation.x = b;
    if (pivots.shoulderL) pivots.shoulderL.rotation.x = b;
    if (pivots.shoulderR) pivots.shoulderR.rotation.x = b;
  }
}

/* ---------------- boot + game loop ---------------- */
var G = null; /* live game state, for debugging from the console */

function el(id) { return document.getElementById(id); }

function showErr(msg) {
  var e = el('err');
  if (!e) return;
  e.hidden = false;
  e.textContent = 'Jerica\'s City could not start: ' + msg +
    ' — try reloading. The city hub is still open at /city/.';
}

function setLoader(text) {
  var l = el('loaderTxt');
  if (l) l.textContent = text;
}

function loadSave() {
  try {
    var raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    var s = JSON.parse(raw);
    if (typeof s.x !== 'number' || typeof s.z !== 'number') return null;
    return s;
  } catch (e) { return null; }
}

function saveGame() {
  if (!G) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      x: G.player.x, z: G.player.z, foundCafe: G.foundCafe, t: Date.now()
    }));
  } catch (e) { /* private mode — play on without saving */ }
}

function toast(msg, ms) {
  var t = el('toast');
  if (!t) return;
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._h);
  t._h = setTimeout(function () { t.hidden = true; }, ms || 4000);
}

function setObjective(text, done) {
  var o = el('objective');
  if (!o) return;
  o.textContent = (done ? '✅ ' : '⭐ ') + text;
  o.classList.toggle('done', !!done);
}

function setHudVisible(v) {
  var hud = el('hud');
  if (hud) hud.classList.toggle('hud--hidden', !v);
  var btn = el('hudBtn');
  if (btn) { btn.setAttribute('aria-pressed', String(!v)); btn.textContent = v ? '👁' : '👁‍🗨'; }
  var hint = el('hint');
  if (hint) hint.style.display = v ? '' : 'none';
  if (G) G.hudVisible = v;
}

export function boot() {
  if (G) return G;
  var stage = el('stage');
  if (!stage) throw new Error('game stage missing');
  setLoader('Building Diamond Downtown…');

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    throw new Error('WebGL is not available in this browser (' + (e && e.message ? e.message : 'unknown') + ')');
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(stage.clientWidth || window.innerWidth, stage.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  stage.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe8a0c8, 60, 260);

  var camera = new THREE.PerspectiveCamera(64, 1, 0.1, 900);
  camera.position.set(0, 4, 34);

  /* lights */
  var hemi = new THREE.HemisphereLight(0xffd9f2, 0x4a6a4a, 0.9);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
  sun.position.set(60, 90, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -90; sun.shadow.camera.right = 90;
  sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
  sun.shadow.camera.far = 260;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  setLoader('Placing Jerica…');
  var built = buildDistrict();
  scene.add(built.group);

  /* Jerica — procedural, from the proven character system */
  var jerica = buildPerson(JERICA_SPEC);
  /* crystal hair star: a Jerica touch, added as a child of the head pivot.
     (Adds a mesh — never overwrites userData.) */
  var pivots = jerica.userData.pivots;
  if (pivots && pivots.head) {
    var star = new THREE.Mesh(new THREE.OctahedronGeometry(0.035),
      new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff2bd1', emissiveIntensity: 1.2, roughness: 0.2 }));
    star.position.set(0.075, 0.055, 0.055);
    pivots.head.add(star);
  }
  jerica.traverse(function (o) { if (o.isMesh) { o.castShadow = true; } });
  scene.add(jerica);

  /* player state */
  var save = loadSave();
  var player = {
    x: save ? save.x : WORLD.spawn.x,
    z: save ? save.z : WORLD.spawn.z,
    y: 0, vy: 0, grounded: true,
    vx: 0, vz: 0, heading: WORLD.spawn.yaw, walkPhase: 0
  };
  var cam = { yaw: WORLD.spawn.yaw, pitch: 0.32, dist: 6.5 };
  jerica.position.set(player.x, 0, player.z);
  jerica.rotation.y = player.heading;

  /* input: Jadon's proven unified input (keyboard + mouse + touch + pad) */
  var input = createInput(stage, { autoLock: true });
  stage.addEventListener('click', function () {
    if (!input.isTouch && !input.locked) { try { input.lockPointer(); } catch (e) { /* ignore */ } }
  });

  G = {
    renderer: renderer, scene: scene, camera: camera, jerica: jerica, pivots: pivots,
    player: player, cam: cam, input: input, colliders: built.colliders,
    solidMeshes: built.solidMeshes, foundCafe: !!(save && save.foundCafe),
    hudVisible: true, errors: 0, lastSave: 0, clock: new THREE.Clock(),
    raycaster: new THREE.Raycaster(), tmpV: new THREE.Vector3()
  };

  /* HUD wiring */
  el('hudBtn').addEventListener('click', function () { setHudVisible(!G.hudVisible); });
  el('helpBtn').addEventListener('click', function () { el('helpPanel').hidden = false; });
  el('helpClose').addEventListener('click', function () { el('helpPanel').hidden = true; });
  el('startOver').addEventListener('click', function () {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    player.x = WORLD.spawn.x; player.z = WORLD.spawn.z; player.y = 0; player.vy = 0;
    G.foundCafe = false;
    setObjective('Find the Crystal Café — pink building, south-east of the plaza.', false);
    el('helpPanel').hidden = true;
    toast('Fresh start — back at the plaza.');
  });
  if (G.foundCafe) {
    setObjective('You found the Crystal Café! Explore Diamond Downtown.', true);
  } else {
    setObjective('Find the Crystal Café — pink building, south-east of the plaza.', false);
  }
  setLoader('Ready!');
  el('loader').classList.add('done');
  el('app').hidden = false;
  setTimeout(function () { el('loader').hidden = true; }, 350);
  setInterval(saveGame, 5000);

  window.addEventListener('resize', function () {
    var w = stage.clientWidth || window.innerWidth, h = stage.clientHeight || window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  renderer.setAnimationLoop(tick);
  return G;
}

var _target = { x: 0, y: 0, z: 0 };

function tick() {
  if (!G) return;
  try {
    step();
    G.errors = 0;
  } catch (err) {
    G.errors++;
    /* Guarded loop (opener lesson): one bad frame must never kill
       rendering. Log it, keep going; only surface a banner after a
       sustained failure streak. */
    if (G.errors === 1) console.error('[jerica-game] frame error:', err);
    if (G.errors === 30) showErr('the 3D scene keeps failing (' + (err && err.message ? err.message : 'unknown') + ')');
    if (G.errors > 120) { G.renderer.setAnimationLoop(null); return; }
  }
}

function step() {
  var dt = Math.min(G.clock.getDelta(), 0.05);
  var t = G.clock.elapsedTime;
  var st = G.input.poll();
  var p = G.player;

  /* look: orbit camera */
  G.cam.yaw -= st.lookX;
  G.cam.pitch += st.lookY;
  if (G.cam.pitch < 0.05) G.cam.pitch = 0.05;
  if (G.cam.pitch > 1.0) G.cam.pitch = 1.0;

  /* HUD toggle (U) + help (H) — edges from the input state */
  if (st.hud) setHudVisible(!G.hudVisible);
  if (st.menu) el('helpPanel').hidden = false;

  /* movement, camera-relative */
  var sprint = st.sprint || st.sprintTap;
  var speed = sprint ? 8.6 : 4.2;
  var mx = st.moveX, my = st.moveY;
  var mlen = Math.sqrt(mx * mx + my * my);
  if (mlen > 1) { mx /= mlen; my /= mlen; }
  var sy = Math.sin(G.cam.yaw), cy = Math.cos(G.cam.yaw);
  /* Camera faces (sin yaw, cos yaw) on the ground plane; right is
     (-cos yaw, sin yaw). Forward input (my) walks away from the camera,
     strafe (mx) walks sideways. */
  var wx = sy * my - cy * mx;
  var wz = cy * my + sy * mx;
  var tx = wx * speed, tz = wz * speed;
  var accel = p.grounded ? 26 : 12;
  p.vx += (tx - p.vx) * Math.min(1, accel * dt);
  p.vz += (tz - p.vz) * Math.min(1, accel * dt);

  /* jump + gravity */
  if (st.jump && p.grounded) { p.vy = 8.8; p.grounded = false; }
  p.vy -= 24 * dt;
  var fixed = movePlayer(p.x, p.z, p.vx, p.vz, dt, 0.35, G.colliders);
  p.x = fixed.x; p.z = fixed.z;
  p.y += p.vy * dt;
  if (p.y <= 0) { p.y = 0; p.vy = 0; p.grounded = true; }

  /* character: face movement, pose */
  var moving = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
  var speedNorm = Math.min(1, moving / 8.6);
  if (moving > 0.4) {
    var want = Math.atan2(p.vx, p.vz);
    var diff = want - p.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.heading += diff * Math.min(1, 12 * dt);
  }
  p.walkPhase += moving * dt * 1.9;
  G.jerica.position.set(p.x, p.y, p.z);
  G.jerica.rotation.y = p.heading;
  poseAvatar(G.pivots, { phase: p.walkPhase, speedNorm: speedNorm, airborne: !p.grounded, sprint: sprint, t: t });

  /* camera: orbit behind Jerica, raycast-clamped out of buildings */
  _target.x = p.x; _target.y = p.y + 1.5; _target.z = p.z;
  var desired = cameraDesired(_target, G.cam.yaw, G.cam.pitch, G.cam.dist);
  var dir = G.tmpV.set(desired.x - _target.x, desired.y - _target.y, desired.z - _target.z);
  var len = dir.length();
  var dist = G.cam.dist;
  if (len > 0.01) {
    dir.normalize();
    G.raycaster.set(_target, dir);
    G.raycaster.far = len;
    var hits = G.raycaster.intersectObjects(G.solidMeshes, false);
    if (hits.length) dist = Math.max(1.6, hits[0].distance - 0.4);
  }
  var finalPos = cameraDesired(_target, G.cam.yaw, G.cam.pitch, dist);
  var k = 1 - Math.exp(-14 * dt);
  G.camera.position.x += (finalPos.x - G.camera.position.x) * k;
  G.camera.position.y += (Math.max(0.6, finalPos.y) - G.camera.position.y) * k;
  G.camera.position.z += (finalPos.z - G.camera.position.z) * k;
  G.camera.lookAt(_target.x, _target.y, _target.z);

  /* objective: entering the cafe completes it */
  if (!G.foundCafe && insideCafe(p.x, p.z)) {
    G.foundCafe = true;
    setObjective('You found the Crystal Café! Explore Diamond Downtown.', true);
    toast('☕ You found the Crystal Café — welcome in!');
    saveGame();
  }

  /* status line: where you are */
  var where = el('where');
  if (where) {
    var inCafe = insideCafe(p.x, p.z);
    var label = inCafe ? 'Inside the Crystal Café' : 'Diamond Downtown';
    var txt = label + ' · ' + (!p.grounded ? 'Jumping' : sprint && moving > 0.5 ? 'Sprinting' : moving > 0.5 ? 'Walking' : 'Standing');
    if (where._last !== txt) { where._last = txt; where.textContent = txt; }
  }

  G.renderer.render(G.scene, G.camera);
}

/* Auto-boot on import in a real page (Jadon pattern: import = boot).
   In Node (no document) the module only exports — the harness can test
   the pure functions without a WebGL context. */
if (typeof document !== 'undefined' && document.getElementById && document.getElementById('stage')) {
  try {
    boot();
  } catch (err) {
    console.error('[jerica-game] boot failed:', err);
    showErr(err && err.message ? err.message : String(err));
    var l = el('loader');
    if (l) l.classList.add('done');
  }
}
