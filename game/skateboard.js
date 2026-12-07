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

export function ensureBoardSave(save) {
  if (!save.board || typeof save.board !== 'object') save.board = { equipped: false };
  if (typeof save.board.equipped !== 'boolean') save.board.equipped = false;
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

export function buildBoard(T, crystal) {
  function mat(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.6 : rough, metalness: 0.05 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  var g = new T.Group(); g.name = crystal ? 'skateboard-crystal' : 'skateboard';
  var deckMat = crystal
    ? mat('#ff8fd0', 0.18, { emissive: '#ff2bd1', emissiveIntensity: 0.7, metalness: 0.35 })
    : mat('#ff5da2', 0.55);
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
      var w = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.03, 10), mat(crystal ? '#aee2ff' : '#ffd21f', 0.4));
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

    var board = null, boardCrystal = null;
    function rebuildBoard() {
      var wantCrystal = !!save.decks.crystalBoard;
      if (board && boardCrystal === wantCrystal) return;
      try {
        if (board && scene) scene.remove(board);
        board = buildBoard(T, wantCrystal);
        boardCrystal = wantCrystal;
        board.visible = false;
        if (scene) scene.add(board);
      } catch (e) { board = null; }
    }
    rebuildBoard();

    /* equip button (touch + click), webs/climb button pattern */
    var btn = null;
    if (hasDom) {
      try {
        btn = document.createElement('button');
        btn.id = 'boardBtn';
        btn.type = 'button';
        btn.textContent = '🛹';
        btn.setAttribute('aria-label', 'Skateboard on or off');
        btn.style.cssText = 'position:fixed;right:14px;bottom:96px;z-index:21;width:52px;height:52px;border-radius:50%;background:rgba(10,16,34,.82);color:#fff;border:1px solid rgba(255,255,255,.4);font-size:24px;cursor:pointer';
        btn.addEventListener('click', function () { toggle(); });
        document.body.appendChild(btn);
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
        ? (save.decks.crystalBoard ? '🛹 Crystal Board out — roll fast, ollie with jump!' : '🛹 Skateboard out — roll fast, ollie with jump!')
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
      get state() { return { equipped: !!save.board.equipped, crystal: !!save.decks.crystalBoard }; },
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
