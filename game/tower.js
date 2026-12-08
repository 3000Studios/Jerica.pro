/* JERICA TOWER INTERIOR — Jerica's City V12 (JC-P4-02 Phase B, LIFE).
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
   lobby exit door return her to the plaza. While inside, update()
   clamps her to the current room and holds her feet on its floor
   (same pattern climb.js uses to hold her on the course) — the base
   game's ground clamp only knows y=0, so the tower owns y while she
   is inside and hands it back on exit.

   LIVE-BROWSER NOTE: the y-hold and the teleport both need the live
   browser test after the push (the harness proves the room math, the
   trigger math and the state machine — it cannot prove the base step()
   loop leaves G.player.y alone while we hold it; climb.js proves the
   pattern works, but the tower is the first module to hold y below
   ground). See NOTES.md.

   ES module, Node-safe: THREE comes from ctx.THREE, every
   document/window touch is guarded, init() never throws. */

export var DOOR_RANGE = 2.5;   /* metres from the tower door to show the prompt */
export var LOBBY_Y = -40;      /* lobby floor height (underground room) */
export var DECK_Y = 58.5;      /* observation deck floor height (on the roof) */
export var ELEVATOR_RIDE_S = 2.0; /* seconds the elevator "rides" */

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
  /* elevator ride in progress: hold her still, then arrive */
  if (S.rideT > 0) {
    S.rideT -= dt;
    try { p.vy = 0; } catch (e) { /* ignore */ }
    if (S.rideT <= 0) finishRide(ctx);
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
      enterTower(ctx);
    }
    return;
  }
  /* inside: hold her on the room floor + clamp to the room, then
     handle the elevator / exit triggers. */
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
    }
  }
}

export function init(ctx) {
  if (S) return S.api;
  var tower = findTower(ctx);
  var rooms = roomDefs(tower);
  S = { ctx: ctx, tower: tower, rooms: rooms, where: null, rideT: 0, rideFrom: null, returnPos: null, promptEl: null, api: null };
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
      p.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.85);color:#fff;border:1px solid #ffd21f;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
      document.body.appendChild(p);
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
    ride: function (from) { return rideElevator(ctx, from); }
  };
  S.api = api;
  return api;
}

export default { init: init, findTower: findTower, roomDefs: roomDefs, enterTower: enterTower, exitTower: exitTower, rideElevator: rideElevator, LOBBY_Y: LOBBY_Y, DECK_Y: DECK_Y };
