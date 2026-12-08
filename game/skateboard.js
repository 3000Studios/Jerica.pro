/* SKATEBOARD — Jerica's rideable board (JC-BUILD T2).
   Equip/unequip with the B key or the on-screen 🛹 button (the webs /
   climb pattern: own key listener + touch button, never touching the
   shared input map). While equipped:
     - ground movement gets a real speed bonus: the board rolls Jerica
       forward along her velocity (collision-checked, so she still
       can't roll through walls) and she visibly stands on the board;
     - jump becomes an OLLIE: extra pop off the ground + the board
       flips under her feet.
   The board mesh rides under her feet (deck + 4 wheels, Dad-summon
   rope-free simple build). Decks: the default pink deck now; when
   save.decks.crystalBoard is true (gifted by Chunk + the Funny Five at
   the Tower Light-Up, lightup.js), the deck turns crystal — pink
   emissive facets — automatically.
   Equipped state persists as save.board.equipped. While driving the
   Jeep the board stays in her backpack (jeep.js wins the frame). */

export var BOARD_BONUS = 3.4;      /* m/s added at full input while riding */
export var BOARD_MIN_SPEED = 1.2;  /* only boosts real movement intent */
export var OLLIE_POP = 3.2;        /* extra vy on a board jump */

/* ---------------- decks (JC-BUILD T3 deck picker) ----------------
   The chosen deck persists as save.board.deck (an id). The Crystal
   Board is not bought — it is the Tower Light-Up gift, owned exactly
   when save.decks.crystalBoard is true. Sunset + Galaxy are shop
   decks bought through the Dress-Up "Ride" tab (shop purchase path,
   ids land in save.inventory). */
export var DECKS = [
  { id: 'deck-default', name: 'Pink Deck', color: '#ff5da2', wheel: '#ffd21f', price: 0, emoji: '🩷' },
  { id: 'deck-crystal', name: 'Crystal Board', color: '#ff8fd0', wheel: '#aee2ff', price: 0, emoji: '💎', crystal: true },
  { id: 'deck-sunset', name: 'Sunset Deck', color: '#ff7a1a', wheel: '#7b2fbe', price: 45, emoji: '🌇' },
  { id: 'deck-galaxy', name: 'Galaxy Deck', color: '#7b2fbe', wheel: '#00f5ff', price: 55, emoji: '🌌' }
];

export function deckById(id) {
  for (var i = 0; i < DECKS.length; i++) if (DECKS[i].id === id) return DECKS[i];
  return null;
}

export function ownsDeck(save, deck) {
  if (!deck) return false;
  if (deck.id === 'deck-default') return true;
  if (deck.crystal) return !!(save && save.decks && save.decks.crystalBoard);
  return !!(save && Array.isArray(save.inventory) && save.inventory.indexOf(deck.id) !== -1);
}

/* The deck the board should wear right now: the saved choice when
   it is owned, the Crystal Board when it is the choice and gifted,
   otherwise the default. Pure — unit-tested. */
export function effectiveDeck(save) {
  var want = deckById(save && save.board ? save.board.deck : null);
  if (want && ownsDeck(save, want)) return want;
  return DECKS[0];
}

export function ensureBoardSave(save) {
  if (!save.board || typeof save.board !== 'object') save.board = { equipped: false };
  if (typeof save.board.equipped !== 'boolean') save.board.equipped = false;
  if (typeof save.board.deck !== 'string' || !deckById(save.board.deck)) save.board.deck = 'deck-default';
  if (!save.decks || typeof save.decks !== 'object') save.decks = {};
  if (typeof save.decks.crystalBoard !== 'boolean') save.decks.crystalBoard = false;
  return save;
}

/* Bonus speed for this frame: full bonus at full input, scaled by the
   player's current ground speed so standing still never drifts.
   Pure — unit-tested. */
export function boardBonus(equipped, grounded, groundSpeed) {
  if (!equipped || !grounded) return 0;
  if (typeof groundSpeed !== 'number' || groundSpeed < BOARD_MIN_SPEED) return 0;
  return BOARD_BONUS * Math.min(1, groundSpeed / 4.2);
}

/* buildBoard(T, deck): deck is a DECKS entry (or, for Train 2
   callers, a boolean — true = crystal, false = default). */
export function buildBoard(T, deckOrCrystal) {
  var deck = (deckOrCrystal && typeof deckOrCrystal === 'object')
    ? deckOrCrystal
    : (deckOrCrystal === true ? DECKS[1] : DECKS[0]);
  var crystal = !!deck.crystal;
  function mat(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.6 : rough, metalness: 0.05 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  var g = new T.Group(); g.name = crystal ? 'skateboard-crystal' : 'skateboard';
  var deckMat = crystal
    ? mat(deck.color, 0.18, { emissive: '#ff2bd1', emissiveIntensity: 0.7, metalness: 0.35 })
    : mat(deck.color, 0.55);
  var deck = new T.Mesh(new T.BoxGeometry(0.26, 0.035, 0.82), deckMat);
  deck.position.y = 0.09; deck.castShadow = true; g.add(deck);
  var nose = new T.Mesh(new T.BoxGeometry(0.26, 0.03, 0.14), deckMat);
  nose.position.set(0, 0.115, 0.46); nose.rotation.x = -0.38; g.add(nose);
  var tail = nose.clone(); tail.position.z = -0.46; tail.rotation.x = 0.38; g.add(tail);
  var truckMat = mat('#C0C6CE', 0.35, { metalness: 0.7 });
  [-0.26, 0.26].forEach(function (z) {
    var truck = new T.Mesh(new T.BoxGeometry(0.2, 0.04, 0.08), truckMat);
    truck.position.set(0, 0.055, z); g.add(truck);
    [-0.11, 0.11].forEach(function (x) {
      var w = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.03, 10), mat(deck.wheel || '#ffd21f', 0.4));
      w.rotation.z = Math.PI / 2;
      w.position.set(x, 0.045, z);
      w.name = 'board-wheel';
      g.add(w);
    });
  });
  g.userData.deckMat = deckMat;
  return g;
}

function noopApi() {
  return { update: function () {}, get state() { return { equipped: false, crystal: false }; }, toggle: function () { return false; }, dispose: function () {} };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.THREE || !ctx.G) return noopApi();
    var T = ctx.THREE, G = ctx.G, save = ctx.save || {};
    ensureBoardSave(save);
    var scene = G.scene || null;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;

    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }
    function say(msg, ms) { try { if (ctx.toast) ctx.toast(msg, ms); } catch (e) {} }
    function persist() { try { if (ctx.persist) ctx.persist(); } catch (e) {} }
    function driving() {
      try {
        var j = ctx.modules && ctx.modules.jeep;
        return !!(j && j.state && j.state.driving);
      } catch (e) { return false; }
    }

    var board = null, boardDeckId = null;
    function rebuildBoard() {
      /* T3: rebuild when the EFFECTIVE deck changes — a picker
         choice in Dress-Up, or the Crystal Board the moment the
         Tower Light-Up gifts it. */
      var deck = effectiveDeck(save);
      if (board && boardDeckId === deck.id) return;
      try {
        if (board && scene) scene.remove(board);
        board = buildBoard(T, deck);
        boardDeckId = deck.id;
        board.visible = false;
        if (scene) scene.add(board);
      } catch (e) { board = null; }
    }
    rebuildBoard();

    /* equip button (touch + click), webs/climb button pattern.
       JC-P4-03 (HUD fix, play-test #7 defect #1): this button was
       body-level `position:fixed; z-index:21` — below the z-40 .game
       shell, so it was invisible and unclickable. It now lives inside
       #app (`position:absolute`, same screen spot, z-index 30: above
       the canvas + touch layer, below the .panel dialogs at z-40 and
       the body-level z-60 dialogs). Fine pointer keeps the V12 spot
       (right:14px, bottom:96px). Coarse pointer moves to the left
       column at top:270px: the V12 spot is covered on touch by the
       native tFire wheel button (right:8px, bottom:66px, 96px, inside
       #touch), and the bottom-right corner is owned by the 🏠 Decorate
       toggle (body-level, z-60, bottom 12..64px). The touch left
       column is free at top 270..322px: above the 🕸 WEB button (top
       340..404px, JC-P4-04) and, at every harness height, above the
       stick and the opt-in tFireL (bottom-anchored). The touch test mirrors the
       input lib (ontouchstart OR coarse pointer), not pointer:coarse
       alone, so a touch-capable laptop gets the same placement — and
       on touch the desktop-only 🎨 FIRE button is never created, so
       the top:270px slot it mirrors is free. */
    var btn = null;
    if (hasDom) {
      try {
        var touch = false;
        try {
          touch = typeof window !== 'undefined' &&
            ((('ontouchstart' in window)) ||
              (typeof window.matchMedia === 'function' &&
                window.matchMedia('(pointer: coarse)').matches));
        } catch (e) { touch = false; }
        var place = touch ? 'left:14px;top:270px;' : 'right:14px;bottom:96px;';
        btn = document.createElement('button');
        btn.id = 'boardBtn';
        btn.type = 'button';
        btn.textContent = '🛹';
        btn.setAttribute('aria-label', 'Skateboard on or off');
        btn.style.cssText = 'position:absolute;' + place + 'z-index:30;width:52px;height:52px;border-radius:50%;background:rgba(10,16,34,.82);color:#fff;border:1px solid rgba(255,255,255,.4);font-size:24px;cursor:pointer';
        btn.addEventListener('click', function () { toggle(); });
        var host = document.getElementById('app') || document.body;
        if (host) host.appendChild(btn);
      } catch (e) { btn = null; }
    }
    function markBtn() {
      if (!btn) return;
      btn.style.borderColor = save.board.equipped ? '#b6ff42' : 'rgba(255,255,255,.4)';
      btn.style.background = save.board.equipped ? 'rgba(30,60,20,.88)' : 'rgba(10,16,34,.82)';
    }
    function toggle() {
      if (driving()) { say('The board stays in your backpack while you drive!'); return save.board.equipped; }
      save.board.equipped = !save.board.equipped;
      play('ui');
      say(save.board.equipped
        ? '🛹 ' + effectiveDeck(save).name + ' out — roll fast, ollie with jump!'
        : '🛹 Board away.');
      markBtn();
      persist();
      return save.board.equipped;
    }
    markBtn();

    /* B key: own listener (webs.js pattern — the shared KEYMAP's B is
       'emote', which the base game never reads) */
    var keyHandler = null;
    try {
      if (typeof window !== 'undefined' && window.addEventListener) {
        keyHandler = function (e) {
          if (!e || e.repeat) return;
          var code = e.code || '', key = (e.key || '').toLowerCase();
          if (code === 'KeyB' || key === 'b') toggle();
        };
        window.addEventListener('keydown', keyHandler);
      }
    } catch (e) { keyHandler = null; }

    var S = { ollieArmed: true, wasGrounded: true, age: 0 };
    function step(dt) {
      S.age += dt;
      rebuildBoard(); /* picks up the Crystal Board the moment it is gifted */
      var pp = G.player;
      if (!pp || !board) return;
      var equipped = !!save.board.equipped && !driving();
      board.visible = equipped;
      if (!equipped) return;

      var vx = pp.vx || 0, vz = pp.vz || 0;
      var spd = Math.sqrt(vx * vx + vz * vz);
      var bonus = boardBonus(true, !!pp.grounded, spd);
      if (bonus > 0 && spd > 0.01) {
        /* roll forward along her velocity, collision-checked with a
           point-in-AABB test so the bonus can never push her into a
           building (the base move already resolved this frame) */
        var nx = pp.x + (vx / spd) * bonus * dt;
        var nz = pp.z + (vz / spd) * bonus * dt;
        var blocked = false;
        var cols = G.colliders || [];
        for (var i = 0; i < cols.length; i++) {
          var c = cols[i];
          if (nx + 0.3 > c.minX && nx - 0.3 < c.maxX && nz + 0.3 > c.minZ && nz - 0.3 < c.maxZ) { blocked = true; break; }
        }
        if (!blocked) { pp.x = nx; pp.z = nz; }
      }

      /* ollie: a jump that starts on the board gets extra pop, once
         per airborne phase */
      if (pp.grounded) { S.ollieArmed = true; S.wasGrounded = true; }
      else if (S.wasGrounded) {
        S.wasGrounded = false;
        if (S.ollieArmed && (pp.vy || 0) > 1) {
          pp.vy += OLLIE_POP;
          S.ollieArmed = false;
          play('jump');
        }
      }

      /* the board rides under her feet, aligned to her heading, and
         flips during the ollie */
      board.position.set(pp.x, (pp.y || 0) + 0.02, pp.z);
      board.rotation.y = pp.heading || 0;
      board.rotation.x = (!pp.grounded && !S.ollieArmed) ? Math.sin(Math.min(1, (pp.vy || 0) / 9) * Math.PI) * 0.9 : 0;
      if (G.jerica) {
        /* keep Jerica standing ON the deck (base step already placed
           her at pp.y; module updates run after, before render) */
        G.jerica.position.y = (pp.y || 0) + 0.1;
      }
    }

    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      update: step,
      toggle: toggle,
      get state() { return { equipped: !!save.board.equipped, crystal: !!save.decks.crystalBoard, deck: effectiveDeck(save).id }; },
      dispose: function () {
        try {
          if (board && scene) scene.remove(board);
          if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
          if (keyHandler && typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('keydown', keyHandler);
        } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[skateboard] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
