/* JERICA TOWER INTERIOR — Jerica's City V18 (JC-P4-04 fix round, play-test #8 FAIL 3).
   The tower is enterable: a real interior with a lobby, an elevator,
   and a top-floor observation deck with the city below.

   V18 — WHY THE BROWSER SAW NO DOOR AT ALL (play-test #8 root cause,
   read off the base, jerica-game.js HEAD 09e59fc2):
     (1) NO DOOR GEOMETRY EXISTED. The tower exterior (buildCity in
         jerica-game.js) is a solid glass box (x -13..13, z -42..-26,
         y 0..58) with a "JERICA TOWER" sign at y 9 and a plaza LED
         screen on the south face — and the screen's frame is a solid
         11.6 x 6.1 m box of trimMat '#3a2a4a' (near-black purple,
         jerica-game.js:1297,1411) centred at (0, 4.5, -25.9), i.e.
         exactly where a door would be. tower.js built ONLY the two
         interior rooms (underground lobby, roof deck) plus a DOM pill.
         The player saw sheer glass + a dark slab and correctly
         reported "no door". The V13 prompt pill was the SOLE door
         affordance, and it fired only within 2.5 m of (0,-24.8) — a
         point 0.9 m in front of that dark frame, visually identical
         to blank wall from every angle. Walking "along the base" at
         any |x| > 2.3 m never showed it.
     (2) THE RING NEVER ADVANCED BECAUSE THE PLAYER NEVER STOOD IN
         IT. The story-1 target is (0,-16) r=3 (story.js:49) — TEN
         metres south of the tower face. The missions engine DOES
         advance a 'goto' on arrival (missions.js step, else-branch:
         dist <= r -> advanceProgress 'reach' -> done -> complete).
         But the ring has NO prompt anywhere in missions.js, its disc
         is flat on the ground (edge-on from standing eye height) and
         its beam is additive at opacity 0.22 — so the tester stood at
         the tower base (z ~ -25, 9 m from the ring centre, outside
         the 3 m trigger) looking at the beam and nothing happened.
         Nothing in the world marks the 3 m circle.
     (3) THE BLACK SLAB is the plaza screen frame (see (1)): when the
         player faces south away from the tower, the orbit camera
         swings north and computeCameraPosition clamps it ~0.4 m in
         front of the frame (clampCameraDist, jerica-game.js:573) —
         the dark slab fills the frame. Camera code is the camera-hud
         worker's; this module's side of it is: the door is built
         CLEAR of the frame (x 7.3..9.7 vs frame x -5.8..5.8) and the
         door meshes are NOT registered in solidMeshes (they sit
         within 0.3 m of a wall the camera already clamps against),
         so they can never become a new clamp surface.
     (4) V13 INTERIOR MACHINERY VERIFIED SOUND (harness, real base
         code): suppressTowerCollider matches buildColliders() exactly
         (tower rect -13..13 / -42..-26, jerica-game.js:389-394), runs
         every frame while inside so a refreshColliders() rebuild
         cannot sneak the AABB back, and syncAvatarAndCamera runs
         after the base step and before render. Two latent V13 bugs
         fixed here: (a) jumping on the deck then exiting cost 10 HP
         — peakY tracked up to 60.1 m while grounded stayed false and
         the exit landing ran T4 fallDamage (jerica-game.js:2699-2715);
         the tower now holds peakY = 0 and grounded = true while
         inside. (b) syncAvatarAndCamera stored _lastGoodCam.y =
         max(1.0, cy) — y = 1.0 for the lobby, NOT in the room; it now
         stores the real in-room camera height.
   V18 FIX: a REAL south-face door east of the screen frame (frame +
   double doors + ENTER sign + pink beam + ground ring, all in
   buildDoor, added to the scene at init), a 4 m prompt radius + an
   8 m first-approach toast, walk-through entry (walk north into the
   doorway rect and you are in — plus E as before), and a bright
   tower-steps ring marker + prompt pill for the active mission's
   tower target (the advance itself stays in missions.js, where it
   already works — this module only makes the target findable).

   HOW IT WORKS (and why it cannot break the outside): the tower
   exterior, crystal, sign and colliders are UNTOUCHED — the exterior
   stays a solid box exactly as WORLD builds it. The interior lives in
   two separate spaces that never overlap the outside world:
     - LOBBY: an enclosed room built at y = -40 (underground, invisible
       from the surface), 20 m wide x 12 m deep.
     - OBSERVATION DECK: a glass room at y = 58.5, sitting on the tower
       roof AROUND the existing crystal (the crystal pokes through the
       deck's glass roof cap and is never moved or hidden).
   Walking into the door trigger on the tower's south face (plaza side)
   teleports Jerica into the lobby; the elevator (stand in it + press
   E / tap USE) rides up to the deck; the elevator back down + the
   lobby exit door return her to the plaza.

   V13 — WHY THE V12 INTERIOR NEVER SHOWED (play-test #7 root cause,
   found by reading the base step() loop in jerica-game.js, not by
   guessing): the V12 state machine was correct in isolation, but the
   base frame fights it in three places, all AFTER the tower's old
   code ran:
     (1) COLLIDER EJECT. The tower's own AABB collider (x -13..13,
         z -42..-26, from buildColliders()) covers the whole lobby
         and deck footprint. Every frame the base step runs
         movePlayer() BEFORE the module updates, and resolveMove()
         shoves a player standing inside an AABB out to its nearest
         face (lobby spawn (0,-29.5) -> x = -13.35, the west face).
         The tower then clamped her back inside — so she vibrated on
         the west wall, pinned at x = -9.4, and could never walk east
         to the elevator. The fix: while she is inside, the tower
         AABB is taken OUT of G.colliders (suppressTowerCollider,
         every frame while inside so a decor rebuild cannot sneak it
         back) and put back on exit (restoreTowerCollider). Nothing
         else in the collider list is touched, and the exterior
         collider is exactly as before whenever she is outside.
     (2) STALE MESH + CAMERA. The base step sets G.jerica.position
         and the camera from the player position BEFORE the module
         updates run, and render() is last — so even the teleported
         position was never drawn: the avatar stayed at ground level
         outside the tower and the camera stayed at ground level
         looking at y = 1.5, forty metres above the lobby. The fix:
         while she is inside, the tower's update syncs the avatar
         mesh AND drives the camera itself (syncAvatarAndCamera, an
         orbit around her clamped inside the current room, same yaw/
         pitch math as cameraDesired) right before render. The base
         step also clamps y to 0 every frame (p.y <= 0 -> 0), which
         is what the lobby's y = -40 fights — but the tower re-sets
         y = room.y and the mesh after that clamp, so the fight is
         invisible. (The V12 header claimed climb.js "proves the
         pattern" for holding y — climb.js only draws course orbs
         and never holds the player, so that claim was wrong; the
         tower is the first module to own the mesh + camera while
         inside, and it does so explicitly now.)
     (3) WHERE LABEL. The base step rewrites #where every frame, so
         the label kept saying "Diamond Downtown" inside the tower.
         The tower now sets it to "Jerica Tower — Lobby" /
         "Observation Deck" while inside and forces a base rewrite
         on exit.

   LIVE-BROWSER NOTE: the harness proves the room math, the trigger
   math, the state machine, the collider suppression AND the mesh/
   camera sync against the REAL base movePlayer/resolveMove code
   (extracted from jerica-game.js at harness time) — but it cannot
   prove the live render loop. Play-test #8 must still walk in, ride
   up, and confirm the lobby and deck are visible on screen.

   ES module, Node-safe: THREE comes from ctx.THREE, every
   document/window touch is guarded, init() never throws. */

import { missionById, targetFor } from './missions.js';

export var DOOR_X = 8.5;       /* V18: door centre on the south face, EAST of the
                                  plaza screen frame (frame spans x -5.8..5.8,
                                  jerica-game.js:1411) — a door at x = 0 would
                                  sit behind that dark slab. */
export var DOOR_RANGE = 4.0;   /* V18: was 2.5 — a 4.6 m keyhole on a 26 m wall.
                                  4 m shows the prompt from anywhere in front
                                  of the door. */
export var DOOR_APPROACH_R = 8; /* V18: first-approach toast radius (once per visit) */
export var DOOR_WALK = { minX: 7.9, maxX: 9.1, minZ: -25.9, maxZ: -24.8 };
                               /* V18: walk-through doorway rect (world XZ, 1.2 m
                                  wide at the wall face). Enter on contact ONLY
                                  while walking north into it (vz < -0.3) so a
                                  stroll along the base does not teleport her. */
export var WALK_IN_MIN_VZ = -0.3;
export var RING_PROMPT_R = 6;  /* V18: ring prompt radius — wider than the real
                                  3 m mission trigger, so the pill guides her in */
export var RING_MARKER_MAX_D = 20; /* V18: ring marker shows only for tower-plaza
                                  targets (within 20 m of the door) */
export var LOBBY_Y = -40;      /* lobby floor height (underground room) */
export var DECK_Y = 58.5;      /* observation deck floor height (on the roof) */
export var ELEVATOR_RIDE_S = 2.0; /* seconds the elevator "rides" */
export var TOWER_CAM_DIST = 4.2; /* orbit distance inside the rooms (rooms are small) */

export var TOWER_FALLBACK = { x: 0, z: -34, w: 26, d: 16, h: 58 };

/* Rooms: { id, y, minX, maxX, minZ, maxZ } in world XZ. The lobby is
   centred on the tower footprint; the deck is centred on it too but
   smaller (glass room on the roof). Elevator zone + exit zone are
   rects inside the lobby; the deck's elevator zone returns down. */
export function roomDefs(tower) {
  var cx = tower.x, cz = tower.z;
  return {
    lobby: {
      id: 'lobby', y: LOBBY_Y,
      minX: cx - 10, maxX: cx + 10, minZ: cz - 6, maxZ: cz + 6,
      elevator: { minX: cx + 6, maxX: cx + 10, minZ: cz - 2, maxZ: cz + 2 },
      exit: { minX: cx - 2, maxX: cx + 2, minZ: cz + 4.5, maxZ: cz + 6 }
    },
    deck: {
      id: 'deck', y: DECK_Y,
      minX: cx - 9, maxX: cx + 9, minZ: cz - 7, maxZ: cz + 7,
      elevator: { minX: cx + 6, maxX: cx + 9, minZ: cz - 2, maxZ: cz + 2 },
      exit: null /* no direct exit from the deck — elevator down only */
    }
  };
}

var S = null; /* module state, created by init() */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist2(ax, az, bx, bz) {
  var dx = ax - bx, dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}
function inRect(x, z, r) {
  return !!r && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}
function play(ctx, name) {
  try { if (ctx && ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play(name); } catch (e) { /* audio optional */ }
}
function say(ctx, msg, ms) {
  try { if (ctx && typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* toast optional */ }
}

export function findTower(ctx) {
  try {
    var W = ctx && ctx.WORLD ? ctx.WORLD : null;
    if (W && Array.isArray(W.buildings)) {
      for (var i = 0; i < W.buildings.length; i++) {
        if (W.buildings[i] && W.buildings[i].tower) return W.buildings[i];
      }
      if (W.buildings[0]) return W.buildings[0];
    }
  } catch (e) { /* fall through */ }
  return { x: TOWER_FALLBACK.x, z: TOWER_FALLBACK.z, w: TOWER_FALLBACK.w, d: TOWER_FALLBACK.d, h: TOWER_FALLBACK.h };
}

/* Door trigger on the tower's south (plaza) face. V18: x = DOOR_X (8.5),
   east of the plaza screen frame — the V13 door at x = 0 sat behind
   the 11.6 m dark screen frame and was invisible. Pure logic. */
export function doorPos(tower) {
  return { x: DOOR_X, z: tower.z + tower.d / 2 + 1.2 };
}

/* V18: the active mission's tower-steps target, if it has one near
   the tower. Read-only: the missions engine owns the advance — this
   module only finds the target so it can mark it + prompt for it.
   Returns { x, z, r, title, id } or null. */
export function ringTarget(ctx) {
  try {
    var m = ctx && ctx.modules && ctx.modules.missions;
    if (!m || !m.state || !m.state.active) return null;
    var def = missionById(m.state.active);
    if (!def) return null;
    var prog = (m.state.progress && typeof m.state.progress === 'object')
      ? m.state.progress : { stage: 0, count: 0, tLeft: null };
    var tgt = targetFor(def, prog);
    if (!tgt || typeof tgt.x !== 'number' || typeof tgt.z !== 'number') return null;
    return { x: tgt.x, z: tgt.z, r: tgt.r || 3, title: def.title || '', id: def.id };
  } catch (e) { return null; }
}

/* The tower's own AABB collider, exactly as buildColliders() in
   jerica-game.js builds it from WORLD.buildings. Pure logic. */
export function towerColliderRect(tower) {
  return {
    minX: tower.x - tower.w / 2, maxX: tower.x + tower.w / 2,
    minZ: tower.z - tower.d / 2, maxZ: tower.z + tower.d / 2
  };
}
function sameCollider(a, b) {
  if (!a || !b) return false;
  var e = 0.01;
  return Math.abs(a.minX - b.minX) < e && Math.abs(a.maxX - b.maxX) < e &&
    Math.abs(a.minZ - b.minZ) < e && Math.abs(a.maxZ - b.maxZ) < e;
}

export function isInside() { return !!(S && S.where); }
export function currentRoom() { return S ? S.where : null; }

function playerPos(ctx) {
  var G = ctx && ctx.G ? ctx.G : null;
  if (G && G.player) return { x: G.player.x || 0, y: G.player.y || 0, z: G.player.z || 0 };
  return null;
}

function inputState(ctx) {
  var G = ctx && ctx.G ? ctx.G : null;
  if (G && G.input && G.input.state) return G.input.state;
  return null;
}

/* ---- V13: collider suppression (defect #7, cause 1) ---- */

/* While she is inside, the tower's own AABB must NOT be in
   G.colliders — resolveMove() would eject her from it every frame.
   Matched by coordinates (not object identity) so a collider-list
   rebuild while she is inside cannot sneak it back. Returns true
   when a collider was removed. */
export function suppressTowerCollider(ctx) {
  try {
    var G = ctx && ctx.G ? ctx.G : null;
    if (!G || !Array.isArray(G.colliders) || !S) return false;
    var rect = towerColliderRect(S.tower);
    for (var i = 0; i < G.colliders.length; i++) {
      if (sameCollider(G.colliders[i], rect)) {
        G.colliders.splice(i, 1);
        S.colliderRemoved = true;
        return true;
      }
    }
  } catch (e) { /* suppression is best-effort; the room clamp still holds her */ }
  return false;
}

/* Put the tower AABB back, exactly once, on exit — but only if this
   module actually removed it (a fallback tower with no collider must
   never gain one). */
export function restoreTowerCollider(ctx) {
  try {
    var G = ctx && ctx.G ? ctx.G : null;
    if (!G || !Array.isArray(G.colliders) || !S || !S.colliderRemoved) return false;
    var rect = towerColliderRect(S.tower);
    for (var i = 0; i < G.colliders.length; i++) {
      if (sameCollider(G.colliders[i], rect)) { S.colliderRemoved = false; return false; }
    }
    G.colliders.push({ minX: rect.minX, maxX: rect.maxX, minZ: rect.minZ, maxZ: rect.maxZ });
    S.colliderRemoved = false;
    return true;
  } catch (e) { return false; }
}

/* ---- V13: avatar + camera sync (defect #7, cause 2) + where label (cause 3) ---- */

function setWhereLabel(ctx, text) {
  try {
    if (typeof document === 'undefined') return;
    var w = document.getElementById('where');
    if (!w) return;
    if (text) w.textContent = text;
    else w._last = null; /* force the base step to rewrite it next frame */
  } catch (e) { /* label is a bonus */ }
}

/* After the base step has run (mesh + camera set from the pre-tower
   position, y clamped to 0), re-point both at the real interior
   position so the frame actually renders her inside the room.
   Camera: same orbit math as cameraDesired in jerica-game.js, at a
   room-sized distance, clamped inside the room so it never sits in
   a wall or the ceiling. Also refreshes G._lastGoodCam so a base
   NaN snap-back while inside lands in the room, not at ground
   level. Pure DOM/THREE touches are all guarded — safe in Node. */
export function syncAvatarAndCamera(ctx) {
  try {
    var G = ctx && ctx.G ? ctx.G : null;
    if (!G || !G.player || !S || !S.where) return false;
    var p = G.player;
    var room = S.rooms[S.where];
    if (!room) return false;
    try {
      if (G.jerica && G.jerica.position && typeof G.jerica.position.set === 'function') {
        G.jerica.position.set(p.x, p.y, p.z);
      }
      if (G.jerica && G.jerica.rotation) G.jerica.rotation.y = p.heading || 0;
    } catch (e) { /* avatar sync is best-effort */ }
    try {
      var cam = G.cam || {};
      var yaw = isFinite(cam.yaw) ? cam.yaw : Math.PI;
      var pitch = clamp(isFinite(cam.pitch) ? cam.pitch : 0.32, 0.05, 0.55);
      var dist = Math.min(isFinite(cam.dist) ? cam.dist : 6.5, TOWER_CAM_DIST);
      var tx = p.x, ty = p.y + 1.5, tz = p.z;
      var cp = Math.cos(pitch), sp = Math.sin(pitch);
      var cx = clamp(tx - Math.sin(yaw) * cp * dist, room.minX + 0.5, room.maxX - 0.5);
      var cy = clamp(ty + sp * dist, room.y + 0.6, room.y + 3.2);
      var cz = clamp(tz - Math.cos(yaw) * cp * dist, room.minZ + 0.5, room.maxZ - 0.5);
      if (G.camera && G.camera.position && typeof G.camera.position.set === 'function') {
        G.camera.position.set(cx, cy, cz);
      }
      if (G.camera && typeof G.camera.lookAt === 'function') G.camera.lookAt(tx, ty, tz);
      /* V18: store the REAL in-room camera height. V13 stored
         Math.max(1.0, cy) — y = 1.0 for the lobby, which is ground
         level OUTSIDE the room, so a base NaN fallback while inside
         would snap the camera out of the lobby. (The per-frame sync
         above remains the real guarantee; this only fixes the
         fallback value.) */
      G._lastGoodCam = { x: cx, y: cy, z: cz };
    } catch (e) { /* camera sync is best-effort */ }
    setWhereLabel(ctx, S.where === 'deck' ? '🌆 Jerica Tower — Observation Deck' : '🏢 Jerica Tower — Lobby');
    return true;
  } catch (e) { return false; }
}

/* ---- interior geometry (THREE only; skipped when absent) ---- */
function mat(T3, color, rough, opts) {
  try {
    var params = { color: color, roughness: rough == null ? 0.9 : rough };
    if (opts) for (var k in opts) params[k] = opts[k];
    return new T3.MeshStandardMaterial(params);
  } catch (e) { return new T3.MeshBasicMaterial({ color: color }); }
}
function box(T3, w, h, d, material, x, y, z) {
  var m = new T3.Mesh(new T3.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

function buildRoom(T3, room, tower, isDeck) {
  var g = new T3.Group();
  g.name = 'tower-' + room.id;
  var w = room.maxX - room.minX, d = room.maxZ - room.minZ;
  var cx = (room.minX + room.maxX) / 2, cz = (room.minZ + room.maxZ) / 2;
  var y = room.y;
  /* floor */
  var floorMat = isDeck ? mat(T3, '#dfe9ff', 0.5) : mat(T3, '#e8c8e8', 0.6);
  g.add(box(T3, w, 0.3, d, floorMat, cx, y - 0.15, cz));
  /* ceiling (deck: glass roof cap with a hole for the crystal — the
     cap is four beams around the centre, so the crystal passes
     through untouched) */
  if (isDeck) {
    var glass = mat(T3, '#bfe8ff', 0.1, { transparent: true, opacity: 0.35 });
    var beam = mat(T3, '#ff7fd4', 0.5);
    g.add(box(T3, w, 0.25, 1.2, beam, cx, y + 4.1, room.minZ + 0.6));
    g.add(box(T3, w, 0.25, 1.2, beam, cx, y + 4.1, room.maxZ - 0.6));
    g.add(box(T3, 1.2, 0.25, d, beam, room.minX + 0.6, y + 4.1, cz));
    g.add(box(T3, 1.2, 0.25, d, beam, room.maxX - 0.6, y + 4.1, cz));
    g.add(box(T3, w - 2.4, 0.1, d - 2.4, glass, cx, y + 4.0, cz));
  } else {
    g.add(box(T3, w, 0.3, d, mat(T3, '#ffd9f2', 0.7), cx, y + 3.6, cz));
  }
  /* walls: lobby solid pink; deck glass all round so the city shows */
  var wallH = 3.6;
  var wallMat = isDeck
    ? mat(T3, '#bfe8ff', 0.1, { transparent: true, opacity: 0.3 })
    : mat(T3, '#ff9ecf', 0.8);
  var t = 0.3;
  g.add(box(T3, w, wallH, t, wallMat, cx, y + wallH / 2, room.minZ + t / 2));
  g.add(box(T3, w, wallH, t, wallMat, cx, y + wallH / 2, room.maxZ - t / 2));
  g.add(box(T3, t, wallH, d, wallMat, room.minX + t / 2, y + wallH / 2, cz));
  g.add(box(T3, t, wallH, d, wallMat, room.maxX - t / 2, y + wallH / 2, cz));
  /* lobby dressing: reception desk + pink pillars + wall star */
  if (!isDeck) {
    g.add(box(T3, 4, 1.1, 1, mat(T3, '#ffffff', 0.5), cx - 4, y + 0.55, room.minZ + 2));
    g.add(box(T3, 0.6, 3.4, 0.6, mat(T3, '#ffd21f', 0.4), room.minX + 1.5, y + 1.7, room.minZ + 1.5));
    g.add(box(T3, 0.6, 3.4, 0.6, mat(T3, '#ffd21f', 0.4), room.maxX - 1.5, y + 1.7, room.minZ + 1.5));
    g.add(box(T3, 0.6, 3.4, 0.6, mat(T3, '#ffd21f', 0.4), room.minX + 1.5, y + 1.7, room.maxZ - 1.5));
    g.add(box(T3, 0.6, 3.4, 0.6, mat(T3, '#ffd21f', 0.4), room.maxX - 1.5, y + 1.7, room.maxZ - 1.5));
    /* elevator doors (gold frame on the east wall of the lobby) */
    var e = room.elevator;
    var ex = (e.minX + e.maxX) / 2, ez = (e.minZ + e.maxZ) / 2;
    g.add(box(T3, 0.2, 2.6, 3.2, mat(T3, '#ffd21f', 0.3), ex + 1.4, y + 1.3, ez));
    g.add(box(T3, 0.15, 2.4, 1.4, mat(T3, '#c9c9d6', 0.3), ex + 1.3, y + 1.2, ez - 0.7));
    g.add(box(T3, 0.15, 2.4, 1.4, mat(T3, '#c9c9d6', 0.3), ex + 1.3, y + 1.2, ez + 0.7));
  } else {
    /* deck dressing: telescope + benches + floor star */
    g.add(box(T3, 0.3, 1.2, 0.3, mat(T3, '#8a8aa0', 0.4), cx - 4, y + 0.6, room.minZ + 2));
    g.add(box(T3, 1.4, 0.25, 0.25, mat(T3, '#ffd21f', 0.3), cx - 4, y + 1.3, room.minZ + 2));
    g.add(box(T3, 3, 0.5, 1, mat(T3, '#ff9ecf', 0.7), cx + 3, y + 0.25, room.maxZ - 2));
    g.add(box(T3, 3, 0.5, 1, mat(T3, '#ff9ecf', 0.7), cx - 5, y + 0.25, room.maxZ - 2));
  }
  return g;
}

/* ---- V18: exterior door (play-test #8 FAIL 3 — no door existed) ---- */

/* The south-face door, built into the scene at init. Positioned at
   DOOR_X = 8.5, clear of the plaza screen frame (x -5.8..5.8) and of
   the tower sign (y 9). Everything sits ON the face (z -26) or proud
   of it — nothing is cut into the tower box and no collider changes:
   the tower AABB still blocks walking through the wall, and entry is
   the trigger (walk-through rect + E). Deliberately NOT registered in
   solidMeshes: the meshes sit within 0.3 m of a wall face the orbit
   camera already clamps against, so registering them could only add a
   new clamp surface in front of the door. (Camera-hud worker: the
   "black slab" the tester saw is the screen frame at (0, 4.5, -25.9),
   trimMat '#3a2a4a' — this door does not touch it.) */
function buildDoor(T3, tower) {
  var g = new T3.Group();
  g.name = 'tower-door';
  var faceZ = tower.z + tower.d / 2; /* -26: the south face */
  var dx = DOOR_X;
  var gold = mat(T3, '#ffd21f', 0.35, { emissive: '#ff9d00', emissiveIntensity: 1.0 });
  var darkGlass = mat(T3, '#23233d', 0.25, { metalness: 0.6, emissive: '#ff2bd1', emissiveIntensity: 0.15 });
  /* frame posts + header + threshold */
  g.add(box(T3, 0.28, 3.0, 0.28, gold, dx - 1.18, 1.5, faceZ + 0.15));
  g.add(box(T3, 0.28, 3.0, 0.28, gold, dx + 1.18, 1.5, faceZ + 0.15));
  g.add(box(T3, 2.64, 0.32, 0.3, gold, dx, 3.1, faceZ + 0.15));
  g.add(box(T3, 2.64, 0.12, 0.5, gold, dx, 0.06, faceZ + 0.3));
  /* double door panels, slightly recessed behind the posts */
  g.add(box(T3, 0.95, 2.8, 0.1, darkGlass, dx - 0.48, 1.4, faceZ + 0.05));
  g.add(box(T3, 0.95, 2.8, 0.1, darkGlass, dx + 0.48, 1.4, faceZ + 0.05));
  /* handles */
  g.add(box(T3, 0.06, 0.3, 0.06, gold, dx - 0.12, 1.35, faceZ + 0.12));
  g.add(box(T3, 0.06, 0.3, 0.06, gold, dx + 0.12, 1.35, faceZ + 0.12));
  /* ENTER sign above the door (canvas texture, same pattern as the
     giver labels in missions.js — fillRect/fillText only, stub-safe) */
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      var cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
      var c2 = cv.getContext('2d');
      c2.fillStyle = '#101830'; c2.fillRect(0, 0, 512, 128);
      c2.fillStyle = '#ffd21f'; c2.fillRect(0, 0, 512, 10); c2.fillRect(0, 118, 512, 10);
      c2.font = '900 52px system-ui, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.fillStyle = '#ffd21f'; c2.fillText('ENTER', 256, 50);
      c2.fillStyle = '#ffffff'; c2.font = '700 34px system-ui, sans-serif';
      c2.fillText('JERICA TOWER', 256, 96);
      var tex = new T3.CanvasTexture(cv);
      if (T3.SRGBColorSpace) tex.colorSpace = T3.SRGBColorSpace;
      var sign = new T3.Mesh(new T3.PlaneGeometry(3.6, 0.9),
        new T3.MeshBasicMaterial({ map: tex, transparent: false, fog: false }));
      sign.position.set(dx, 3.85, faceZ + 0.22);
      sign.name = 'tower-door-sign';
      g.add(sign);
    }
  } catch (e) { /* the sign is a bonus; the frame still reads as a door */ }
  /* pink light beam above the door + gold ground ring in front of it */
  var beamMat = new T3.MeshBasicMaterial({ color: 0xff2bd1, transparent: true, opacity: 0.3, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide, fog: false });
  var beam = new T3.Mesh(new T3.CylinderGeometry(0.9, 0.9, 9, 12, 1, true), beamMat);
  beam.position.set(dx, 4.5, faceZ + 1.4);
  beam.name = 'tower-door-beam';
  g.add(beam);
  var ringMat = new T3.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.85, side: T3.DoubleSide, fog: false });
  var ring = new T3.Mesh(new T3.RingGeometry(1.3, 1.7, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(dx, 0.06, faceZ + 1.8);
  ring.name = 'tower-door-ring';
  g.add(ring);
  return g;
}

/* V18: bright marker for the active mission's tower-steps target.
   The missions.js ring is a flat 2 m disc + a faint (0.22) beam with
   no prompt — invisible as a target from the tower base. This marker
   draws the REAL trigger circle (radius = the def's r, 3 m for
   story-1) plus a brighter beam at the exact target, and the step()
   below adds the prompt pill. It only ever shows for tower-plaza
   targets (within RING_MARKER_MAX_D of the door); beach/market
   missions get no marker. Positioned per frame, hidden otherwise. */
function buildRingMarker(T3) {
  var g = new T3.Group();
  g.name = 'tower-ring-marker';
  g.visible = false;
  var discMat = new T3.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.85, side: T3.DoubleSide, fog: false });
  var disc = new T3.Mesh(new T3.RingGeometry(2.6, 3.0, 32), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.07;
  disc.name = 'tower-ring-disc';
  g.add(disc);
  var fillMat = new T3.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.22, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide, fog: false });
  var fill = new T3.Mesh(new T3.CircleGeometry(2.6, 32), fillMat);
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.06;
  fill.name = 'tower-ring-fill';
  g.add(fill);
  var beamMat = new T3.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.3, blending: T3.AdditiveBlending, depthWrite: false, side: T3.DoubleSide, fog: false });
  var beam = new T3.Mesh(new T3.CylinderGeometry(1.7, 1.7, 14, 12, 1, true), beamMat);
  beam.position.y = 7;
  beam.name = 'tower-ring-beam';
  g.add(beam);
  g.userData.discMat = discMat;
  g.userData.beamMat = beamMat;
  return g;
}

/* ---- enter / ride / exit (pure state machine; Node-testable) ---- */
export function enterTower(ctx) {
  if (!S || S.where) return false;
  var G = ctx && ctx.G ? ctx.G : null;
  if (!G || !G.player) return false;
  S.returnPos = { x: G.player.x, y: G.player.y || 0, z: G.player.z };
  var room = S.rooms.lobby;
  G.player.x = (room.minX + room.maxX) / 2;
  /* V18: spawn 2.5 m off the south wall, NOT on the exit-zone edge.
     V13 spawned at maxZ - 1.5 = -29.5, exactly the exit zone's north
     edge (minZ = cz + 4.5 = -29.5, inclusive) — so entering and
     pressing E at once bounced her straight back out, and any small
     northward drift left the zone and made E do nothing. */
  G.player.z = room.maxZ - 2.5;
  G.player.y = room.y;
  try { G.player.vy = 0; G.player.peakY = 0; G.player.grounded = true; } catch (e) { /* vy is optional */ }
  S.where = 'lobby';
  S.rideT = 0;
  /* V13: the tower's own AABB must leave the collider list before
     the next frame's movePlayer() runs, or she is ejected instantly. */
  suppressTowerCollider(ctx);
  play(ctx, 'door');
  say(ctx, '🏢 Welcome to Jerica Tower! The elevator is on the east wall. ⭐', 5000);
  return true;
}

export function exitTower(ctx) {
  if (!S || !S.where) return false;
  var G = ctx && ctx.G ? ctx.G : null;
  if (!G || !G.player) return false;
  var door = doorPos(S.tower);
  G.player.x = door.x;
  G.player.z = door.z + 1.5;
  G.player.y = 0;
  /* V18: clear the T4 fall tracker on exit — a jump on the deck left
     peakY up at ~60 m with grounded false, and the base landing check
     (jerica-game.js:2699-2715) then charged 10 HP for "falling" out
     of the tower. The inside branch below also holds peakY at 0. */
  try { G.player.vy = 0; G.player.peakY = 0; G.player.grounded = true; } catch (e) { /* vy is optional */ }
  S.where = null;
  S.rideT = 0;
  /* V13: exterior collider back in place before the next frame, and
     the base step owns the label again. */
  restoreTowerCollider(ctx);
  setWhereLabel(ctx, null);
  play(ctx, 'door');
  say(ctx, '👋 Back outside — Diamond Downtown!', 3000);
  return true;
}

/* Start an elevator ride. from: 'lobby' | 'deck'. */
export function rideElevator(ctx, from) {
  if (!S || S.rideT > 0) return false;
  if (from !== 'lobby' && from !== 'deck') return false;
  if (S.where !== from) return false;
  S.rideFrom = from;
  S.rideT = ELEVATOR_RIDE_S;
  play(ctx, 'elevator');
  say(ctx, from === 'lobby' ? '🛗 Going up…' : '🛗 Going down…', 2000);
  return true;
}

function finishRide(ctx) {
  var G = ctx && ctx.G ? ctx.G : null;
  if (!G || !G.player) { S.rideT = 0; return; }
  if (S.rideFrom === 'lobby') {
    var deck = S.rooms.deck;
    S.where = 'deck';
    G.player.x = (deck.elevator.minX + deck.elevator.maxX) / 2;
    G.player.z = (deck.elevator.minZ + deck.elevator.maxZ) / 2;
    G.player.y = deck.y;
    say(ctx, '🌆 Observation deck! The whole city is below you. ⭐', 5000);
  } else {
    var lobby = S.rooms.lobby;
    S.where = 'lobby';
    G.player.x = (lobby.elevator.minX + lobby.elevator.maxX) / 2;
    G.player.z = (lobby.elevator.minZ + lobby.elevator.maxZ) / 2;
    G.player.y = lobby.y;
    say(ctx, '🏢 Lobby. The exit door is on the south wall.', 4000);
  }
  try { G.player.vy = 0; G.player.peakY = 0; G.player.grounded = true; } catch (e) { /* vy is optional */ }
  S.rideT = 0;
  play(ctx, 'ding');
}

/* V18: doorway walk-through rect, derived from the tower so a
   fallback tower still gets a working rect. x is the 1.2 m doorway
   at DOOR_X; z runs from the wall face out to the trigger point. */
export function doorWalkRect(tower) {
  var faceZ = tower.z + tower.d / 2;
  return { minX: DOOR_X - 0.6, maxX: DOOR_X + 0.6, minZ: faceZ, maxZ: faceZ + 1.2 };
}

/* V18: position the tower-steps ring marker for the active mission's
   tower target (or hide it). Returns the target or null. */
function updateRingMarker(ctx, t) {
  var tgt = ringTarget(ctx);
  var show = false;
  try {
    if (tgt && S.ringMarker) {
      var dDoor = dist2(tgt.x, tgt.z, DOOR_X, S.tower.z + S.tower.d / 2);
      if (dDoor <= RING_MARKER_MAX_D) {
        show = true;
        S.ringMarker.visible = true;
        S.ringMarker.position.set(tgt.x, 0, tgt.z);
        var s = (tgt.r || 3) / 3;
        S.ringMarker.scale.set(s, 1, s);
        var pulse = 0.65 + Math.sin((t || 0) * 4) * 0.25;
        if (S.ringMarker.userData.discMat) S.ringMarker.userData.discMat.opacity = pulse;
        if (S.ringMarker.userData.beamMat) S.ringMarker.userData.beamMat.opacity = 0.22 + Math.sin((t || 0) * 4) * 0.1;
      }
    }
  } catch (e) { /* the marker is a bonus; the prompt below still works */ }
  if (!show && S.ringMarker) { try { S.ringMarker.visible = false; } catch (e) { /* ignore */ } }
  return show ? tgt : null;
}

function step(dt, t) {
  if (!S) return;
  var ctx = S.ctx;
  var G = ctx && ctx.G ? ctx.G : null;
  if (!G || !G.player) return;
  var p = G.player;
  var st = inputState(ctx);
  /* elevator ride in progress: hold her still, then arrive. The
     mesh + camera still sync every frame of the ride so the frame
     renders her inside, not at the base step's stale position.
     V18: hold the fall tracker at zero for the whole ride — the deck
     is 58.5 m up and the base landing check must never see it. */
  if (S.rideT > 0) {
    S.rideT -= dt;
    try { p.vy = 0; p.peakY = 0; p.grounded = true; } catch (e) { /* ignore */ }
    if (S.rideT <= 0) finishRide(ctx);
    if (S.where) {
      suppressTowerCollider(ctx);
      try { p.y = S.rooms[S.where].y; } catch (e) { /* room is optional */ }
      syncAvatarAndCamera(ctx);
    }
    return;
  }
  if (!S.where) {
    /* outside: door trigger + ring marker */
    var door = doorPos(S.tower);
    var dDoor = dist2(p.x, p.z, door.x, door.z);
    var near = dDoor <= DOOR_RANGE;
    /* V18: first-approach toast (re-arms after she walks away) so
       the door is announced before she is close enough to read it. */
    if (dDoor <= DOOR_APPROACH_R && !S._doorToasted) {
      S._doorToasted = true;
      say(ctx, '🏢 Jerica Tower — the south door is open! Walk in or press E.', 5000);
    } else if (dDoor > DOOR_APPROACH_R + 4) {
      S._doorToasted = false;
    }
    /* V18: ring marker + ring prompt. The missions engine advances
       the mission on arrival (missions.js, already verified) — this
       module's job is to make the 3 m circle findable: a bright
       marker on the exact target and a pill from 6 m out. The
       prompt fires even though the advance needs no key press. */
    var rt = updateRingMarker(ctx, t);
    var ringNear = !!(rt && dist2(p.x, p.z, rt.x, rt.z) <= RING_PROMPT_R);
    if (ringNear && rt && S._ringToastId !== rt.id) {
      S._ringToastId = rt.id;
      say(ctx, '⭐ The glowing ring — step into the centre!', 4000);
    } else if (!ringNear) {
      S._ringToastId = null; /* re-arm: leaving the ring re-enables the toast */
    }
    try {
      if (S.promptEl) {
        if (near) {
          S.promptEl.textContent = '🏢 Jerica Tower — walk in or press E / tap USE';
          S.promptEl.style.display = 'block';
        } else if (ringNear) {
          S.promptEl.textContent = '⭐ Step into the glowing ring! — ' + (rt.title || 'mission');
          S.promptEl.style.display = 'block';
        } else {
          S.promptEl.style.display = 'none';
        }
      }
    } catch (e) { /* prompt is a bonus */ }
    /* V18: walk-through entry — walking north into the doorway rect
       enters, no key needed (the café door works the same way). The
       northward-motion check keeps a stroll along the base from
       teleporting her: east-west walking has vz ≈ 0. E still works. */
    var wr = doorWalkRect(S.tower);
    var walkingIn = false;
    try { walkingIn = typeof p.vz === 'number' && p.vz < WALK_IN_MIN_VZ; } catch (e) { walkingIn = false; }
    if (walkingIn && p.x >= wr.minX && p.x <= wr.maxX && p.z >= wr.minZ && p.z <= wr.maxZ) {
      if (enterTower(ctx)) syncAvatarAndCamera(ctx);
      return;
    }
    if (near && st && st.interact) {
      st.interact = false;
      if (enterTower(ctx)) syncAvatarAndCamera(ctx);
    }
    return;
  }
  /* inside: the tower AABB stays out of the collider list (a decor
     rebuild could have put it back), then hold her on the room floor
     + clamp to the room, then handle the elevator / exit triggers.
     The mesh + camera sync last, so the rendered frame is the
     interior — never the base step's stale ground-level position.
     V18: hold peakY at 0 and grounded true while inside — a jump on
     the deck used to leave peakY at ~60 m with grounded false, and
     the exit landing then charged 10 HP of T4 fall damage. */
  suppressTowerCollider(ctx);
  var room = S.rooms[S.where];
  if (!room) { exitTower(ctx); return; }
  p.x = clamp(p.x, room.minX + 0.6, room.maxX - 0.6);
  p.z = clamp(p.z, room.minZ + 0.6, room.maxZ - 0.6);
  p.y = room.y;
  try { p.vy = 0; p.peakY = 0; p.grounded = true; } catch (e) { /* ignore */ }
  var inElev = inRect(p.x, p.z, room.elevator);
  var inExit = room.exit ? inRect(p.x, p.z, room.exit) : false;
  try {
    if (S.promptEl) {
      if (inElev) {
        S.promptEl.textContent = S.where === 'lobby'
          ? '🛗 Elevator — press E / tap USE to go up'
          : '🛗 Elevator — press E / tap USE to go down';
        S.promptEl.style.display = 'block';
      } else if (inExit) {
        S.promptEl.textContent = '🚪 Exit the tower — press E / tap USE';
        S.promptEl.style.display = 'block';
      } else {
        S.promptEl.style.display = 'none';
      }
    }
  } catch (e) { /* prompt is a bonus */ }
  if (st && st.interact) {
    if (inElev) {
      st.interact = false;
      rideElevator(ctx, S.where);
    } else if (inExit) {
      st.interact = false;
      exitTower(ctx);
      return;
    }
  }
  syncAvatarAndCamera(ctx);
}

export function init(ctx) {
  if (S) return S.api;
  var tower = findTower(ctx);
  var rooms = roomDefs(tower);
  S = { ctx: ctx, tower: tower, rooms: rooms, where: null, rideT: 0, rideFrom: null, returnPos: null, promptEl: null, api: null, colliderRemoved: false, ringMarker: null, _doorToasted: false, _ringToastId: null };
  /* build the two rooms into the scene (they are far from the outside
     world: lobby underground, deck on the roof) + the V18 exterior
     door on the south face + the ring marker (hidden until a
     tower-steps mission is active) */
  try {
    var T3 = ctx && ctx.THREE ? ctx.THREE : null;
    var scene = ctx && ctx.G ? ctx.G.scene : null;
    if (T3 && scene && typeof scene.add === 'function') {
      scene.add(buildRoom(T3, rooms.lobby, tower, false));
      scene.add(buildRoom(T3, rooms.deck, tower, true));
      scene.add(buildDoor(T3, tower));
      S.ringMarker = buildRingMarker(T3);
      scene.add(S.ringMarker);
    }
  } catch (e) { /* rooms are visual; the state machine still works */ }
  /* prompt pill (dad.js convention) */
  try {
    if (typeof document !== 'undefined') {
      var p = document.createElement('div');
      p.id = 'towerPrompt';
      p.style.cssText = 'position:absolute;left:50%;bottom:96px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.85);color:#fff;border:1px solid #ffd21f;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
      /* JC-P4-03: prompt lives inside #app — body-level z-20 sat UNDER
         the opaque z-40 #game shell and never painted (same bug class
         as the HUD buttons). Inside #app it is above the canvas and
         below the z-40 help panel. */
      (document.getElementById('app') || document.body).appendChild(p);
      S.promptEl = p;
    }
  } catch (e) { S.promptEl = null; }
  if (ctx && typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);
  var api = {
    update: step,
    tower: tower,
    rooms: rooms,
    isInside: isInside,
    currentRoom: currentRoom,
    enter: function () { return enterTower(ctx); },
    exit: function () { return exitTower(ctx); },
    ride: function (from) { return rideElevator(ctx, from); },
    sync: function () { return syncAvatarAndCamera(ctx); },
    suppressCollider: function () { return suppressTowerCollider(ctx); },
    restoreCollider: function () { return restoreTowerCollider(ctx); },
    doorPos: function () { return doorPos(tower); },
    doorWalkRect: function () { return doorWalkRect(tower); },
    ringTarget: function () { return ringTarget(ctx); }
  };
  S.api = api;
  return api;
}

export default { init: init, findTower: findTower, roomDefs: roomDefs, doorPos: doorPos, doorWalkRect: doorWalkRect, ringTarget: ringTarget, enterTower: enterTower, exitTower: exitTower, rideElevator: rideElevator, LOBBY_Y: LOBBY_Y, DECK_Y: DECK_Y, DOOR_X: DOOR_X };
