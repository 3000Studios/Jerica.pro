/* JERICA TOWER INTERIOR — Jerica's City V13 (JC-P4-03 fix round, defects #7).
   The tower is enterable: a real interior with a lobby, an elevator,
   and a top-floor observation deck with the city below.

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

export var DOOR_RANGE = 2.5;   /* metres from the tower door to show the prompt */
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

/* Door trigger on the tower's south (plaza) face. Pure logic. */
export function doorPos(tower) {
  return { x: tower.x, z: tower.z + tower.d / 2 + 1.2 };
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
      G._lastGoodCam = { x: cx, y: Math.max(1.0, cy), z: cz };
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

/* ---- enter / ride / exit (pure state machine; Node-testable) ---- */
export function enterTower(ctx) {
  if (!S || S.where) return false;
  var G = ctx && ctx.G ? ctx.G : null;
  if (!G || !G.player) return false;
  S.returnPos = { x: G.player.x, y: G.player.y || 0, z: G.player.z };
  var room = S.rooms.lobby;
  G.player.x = (room.minX + room.maxX) / 2;
  G.player.z = room.maxZ - 1.5;
  G.player.y = room.y;
  try { G.player.vy = 0; } catch (e) { /* vy is optional */ }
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
  try { G.player.vy = 0; } catch (e) { /* vy is optional */ }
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
  try { G.player.vy = 0; } catch (e) { /* vy is optional */ }
  S.rideT = 0;
  play(ctx, 'ding');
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
     renders her inside, not at the base step's stale position. */
  if (S.rideT > 0) {
    S.rideT -= dt;
    try { p.vy = 0; } catch (e) { /* ignore */ }
    if (S.rideT <= 0) finishRide(ctx);
    if (S.where) {
      suppressTowerCollider(ctx);
      try { p.y = S.rooms[S.where].y; } catch (e) { /* room is optional */ }
      syncAvatarAndCamera(ctx);
    }
    return;
  }
  if (!S.where) {
    /* outside: door trigger */
    var door = doorPos(S.tower);
    var near = dist2(p.x, p.z, door.x, door.z) <= DOOR_RANGE;
    try {
      if (S.promptEl) {
        if (near) {
          S.promptEl.textContent = '🏢 Enter Jerica Tower — press E / tap USE';
          S.promptEl.style.display = 'block';
        } else {
          S.promptEl.style.display = 'none';
        }
      }
    } catch (e) { /* prompt is a bonus */ }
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
     interior — never the base step's stale ground-level position. */
  suppressTowerCollider(ctx);
  var room = S.rooms[S.where];
  if (!room) { exitTower(ctx); return; }
  p.x = clamp(p.x, room.minX + 0.6, room.maxX - 0.6);
  p.z = clamp(p.z, room.minZ + 0.6, room.maxZ - 0.6);
  p.y = room.y;
  try { p.vy = 0; } catch (e) { /* ignore */ }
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
  S = { ctx: ctx, tower: tower, rooms: rooms, where: null, rideT: 0, rideFrom: null, returnPos: null, promptEl: null, api: null, colliderRemoved: false };
  /* build the two rooms into the scene (they are far from the outside
     world: lobby underground, deck on the roof) */
  try {
    var T3 = ctx && ctx.THREE ? ctx.THREE : null;
    var scene = ctx && ctx.G ? ctx.G.scene : null;
    if (T3 && scene && typeof scene.add === 'function') {
      scene.add(buildRoom(T3, rooms.lobby, tower, false));
      scene.add(buildRoom(T3, rooms.deck, tower, true));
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
    restoreCollider: function () { return restoreTowerCollider(ctx); }
  };
  S.api = api;
  return api;
}

export default { init: init, findTower: findTower, roomDefs: roomDefs, enterTower: enterTower, exitTower: exitTower, rideElevator: rideElevator, LOBBY_Y: LOBBY_Y, DECK_Y: DECK_Y };
