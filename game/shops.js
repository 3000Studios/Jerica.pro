/* SHOPS THAT OPEN — Jerica's City V12 (JC-P4-02 Phase B, LIFE).
   The districts have storefronts; now they OPEN. Walk up to a shop
   counter and press E / tap USE (the dad.js prompt convention) and a
   buy counter opens: that shop's own small inventory, bought with
   in-game coins only through the ONE purchase path (shop.js
   purchase()). No real money, no card, no external purchase, no links
   out, no chat, no stranger matching, no trackers — same child-privacy
   rules as shop.js.

   Placement: each shop resolves against the Phase A district list when
   present (ctx.districts / ctx.modules.districts / ctx.WORLD.districts
   — the hook sets ctx.districts from districts.js DISTRICTS), and
   falls back to the base V6 downtown coordinates from WORLD.buildings
   / WORLD.cafe. Nothing here hard-codes a District-1-only spot where a
   district lookup exists; shops that only exist in the big world
   (Beach Surf Shop) simply stay closed until the world is big enough
   (WORLD.half >= 200).

   Shops (4 in the base world, 5 with Phase A):
     cafe     Crystal Café Counter   — café door, downtown
     boutique Diamond Boutique      — BOUTIQUE storefront, downtown
     arcade   Neon Arcade            — ARCADE storefront, downtown
     market   Crystal Market Stall   — plaza stall, downtown
              (Crystal Shopping district in Phase A)
     beach    Beach Surf Shop        — Phase A only (Starlight Beach)

   Inventories reuse the existing shop CATALOG ids where they fit
   (furniture/decor you already own go to the apartment) plus a few
   NEW small goods per shop (snacks, toys, accessories). New goods are
   plain inventory ids bought through purchase(); the apartment only
   renders ids it knows, so a cupcake stays a cupcake in your bag.
   ES module, Node-safe: THREE comes from ctx.THREE, every
   document/window touch is guarded, init() never throws. */

export var SHOP_RANGE = 3.2;   /* metres from the counter to show the prompt */
export var PROMPT_ID = 'shopsPrompt';

/* New small goods (not in shop.js CATALOG). Same shape as CATALOG rows:
   id / name / kind / price (coins) / emoji / desc. kind 'goods' means
   "carried item, not apartment furniture". */
export var SHOP_GOODS = [
  { id: 'good-bubbletea', name: 'Bubble Tea', kind: 'goods', price: 10, emoji: '🧋', desc: 'Sweet bubble tea from the café.' },
  { id: 'good-cupcake', name: 'Pink Cupcake', kind: 'goods', price: 8, emoji: '🧁', desc: 'A cupcake with way too much frosting.' },
  { id: 'good-coffee', name: 'Crystal Coffee', kind: 'goods', price: 12, emoji: '☕', desc: 'Warm coffee in a sparkly cup.' },
  { id: 'good-scarf', name: 'Rainbow Scarf', kind: 'goods', price: 25, emoji: '🧣', desc: 'A soft rainbow scarf.' },
  { id: 'good-sunhat', name: 'Sun Hat', kind: 'goods', price: 30, emoji: '👒', desc: 'A sunny hat for beach days.' },
  { id: 'good-ribbon', name: 'Star Ribbon', kind: 'goods', price: 15, emoji: '🎀', desc: 'A ribbon that matches everything.' },
  { id: 'good-plushfox', name: 'Plush Fox', kind: 'goods', price: 40, emoji: '🦊', desc: 'A fox plushie won from the claw machine.' },
  { id: 'good-tokens', name: 'Arcade Tokens', kind: 'goods', price: 20, emoji: '🪙', desc: 'A pouch of shiny arcade tokens.' },
  { id: 'good-glowstick', name: 'Glow Stick', kind: 'goods', price: 12, emoji: '✨', desc: 'It glows. That is the whole point.' },
  { id: 'good-crystal', name: 'Pocket Crystal', kind: 'goods', price: 35, emoji: '💎', desc: 'A small crystal that catches the light.' },
  { id: 'good-bouquet', name: 'Flower Bouquet', kind: 'goods', price: 18, emoji: '💐', desc: 'Fresh flowers from the market.' },
  { id: 'good-picnic', name: 'Picnic Basket', kind: 'goods', price: 45, emoji: '🧺', desc: 'A basket full of market snacks.' },
  { id: 'good-surfwax', name: 'Surf Wax', kind: 'goods', price: 15, emoji: '🏄', desc: 'Wax for a very small surfboard.' },
  { id: 'good-shellneck', name: 'Shell Necklace', kind: 'goods', price: 28, emoji: '🐚', desc: 'A necklace made of beach shells.' }
];

export function findGood(id) {
  for (var i = 0; i < SHOP_GOODS.length; i++) if (SHOP_GOODS[i].id === id) return SHOP_GOODS[i];
  return null;
}

/* Shop defs. counter = where Jerica stands to open it (in front of the
   storefront, clear of its collider). district: { id, dx, dz } resolves
   against the Phase A district list; base: { x, z } is the V6 fallback.
   items: CATALOG ids (furniture/decor) and/or SHOP_GOODS ids. */
export var SHOPS = [
  {
    id: 'cafe', name: 'Crystal Café Counter', emoji: '☕', color: '#ff7fd4',
    blurb: 'Bubble tea, cupcakes and coffee. No real money — game coins only!',
    base: { x: 20, z: 11.5 },
    items: ['good-bubbletea', 'good-cupcake', 'good-coffee', 'decor-poster', 'furn-lamp']
  },
  {
    id: 'boutique', name: 'Diamond Boutique', emoji: '👗', color: '#ff9ecf',
    blurb: 'Scarves, hats and ribbons — plus a few apartment pretties.',
    district: { id: 'shopping', dx: 0, dz: -40 },
    base: { x: -26, z: 21.5 },
    items: ['good-scarf', 'good-sunhat', 'good-ribbon', 'decor-mirror', 'decor-curtains']
  },
  {
    id: 'arcade', name: 'Neon Arcade', emoji: '🕹️', color: '#9fd4ff',
    blurb: 'Prizes, tokens and glow sticks. Win something shiny!',
    district: { id: 'neon', dx: 0, dz: -40 },
    base: { x: 29, z: 2 },
    items: ['good-plushfox', 'good-tokens', 'good-glowstick', 'decor-starlamp', 'furn-beanbag']
  },
  {
    id: 'market', name: 'Crystal Market Stall', emoji: '🧺', color: '#ffd21f',
    blurb: 'Crystals, flowers and picnic baskets from the market row.',
    district: { id: 'shopping', dx: -40, dz: 40 },
    base: { x: -8, z: 30 },
    items: ['good-crystal', 'good-bouquet', 'good-picnic', 'decor-crystal', 'furn-plant']
  },
  {
    id: 'beach', name: 'Beach Surf Shop', emoji: '🏄', color: '#7fd4ff',
    blurb: 'Surf wax and shell necklaces. Phase A beach only!',
    district: { id: 'beach', dx: -60, dz: -40 },
    base: null, /* no beach in the V6 world — stays closed until half >= 200 */
    minHalf: 200,
    items: ['good-surfwax', 'good-shellneck', 'good-sunhat', 'decor-poster']
  }
];

var S = null; /* module state, created by init() */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist2(ax, az, bx, bz) {
  var dx = ax - bx, dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}
function play(ctx, name) {
  try { if (ctx && ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play(name); } catch (e) { /* audio optional */ }
}
function say(ctx, msg, ms) {
  try { if (ctx && typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* toast optional */ }
}
function persist(ctx) {
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* persist optional */ }
}

/* District lookup: Phase A districts.js DISTRICTS is an array of
   { id, cx, cz, ... }. The hook sets ctx.districts; also accept
   ctx.modules.districts and ctx.WORLD.districts. Returns the district
   record or null. */
export function findDistrict(ctx, id) {
  var list = null;
  try {
    if (ctx) {
      if (Array.isArray(ctx.districts)) list = ctx.districts;
      else if (ctx.modules && Array.isArray(ctx.modules.districts)) list = ctx.modules.districts;
      else if (ctx.WORLD && Array.isArray(ctx.WORLD.districts)) list = ctx.WORLD.districts;
      else if (ctx.modules && ctx.modules.districts && Array.isArray(ctx.modules.districts.DISTRICTS)) list = ctx.modules.districts.DISTRICTS;
    }
  } catch (e) { /* lookup is a bonus */ }
  if (!list) return null;
  for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
  return null;
}

/* Resolve a shop's counter position for this world. Pure logic,
   Node-testable: returns { x, z } or null when the shop is closed
   in this world (e.g. the beach shop in the V6 half=100 world). */
export function resolveShopPos(ctx, shop) {
  var half = 100;
  try { if (ctx && ctx.WORLD && typeof ctx.WORLD.half === 'number') half = ctx.WORLD.half; } catch (e) { /* default */ }
  if (shop.minHalf && half < shop.minHalf) return null;
  if (shop.district) {
    var d = findDistrict(ctx, shop.district.id);
    if (d && typeof d.cx === 'number' && typeof d.cz === 'number') {
      return { x: d.cx + (shop.district.dx || 0), z: d.cz + (shop.district.dz || 0) };
    }
  }
  if (shop.base) return { x: shop.base.x, z: shop.base.z };
  return null;
}

/* Look an item id up in the existing shop CATALOG first, then in the
   new SHOP_GOODS. Returns the catalog row or null. */
export function findShopItem(ctx, id) {
  try {
    var shop = ctx && ctx.modules ? ctx.modules.shop : null;
    if (shop && Array.isArray(shop.CATALOG)) {
      for (var i = 0; i < shop.CATALOG.length; i++) if (shop.CATALOG[i].id === id) return shop.CATALOG[i];
    }
  } catch (e) { /* fall through to goods */ }
  return findGood(id);
}

/* JC-P4-04 (play-test #8, café quest): a purchase AT the café counter
   means the player found the café — the counter stands outside the
   doorway, so the entry trigger (jerica-game.js cafeDoorNear) never
   fires for a counter-only visit and life-cafe never completed. Mark
   found on G: saveGame() persists s.foundCafe FROM G.foundCafe, so
   the save object alone would be overwritten on the next save. The
   missions-life poll completes 'First Stop: Crystal Café' (+20) on
   its next frame with its usual toast; its pay-once guard prevents
   double pay on saves that already found the café. */
function markCafeFound(ctx) {
  try {
    var G = ctx && ctx.G ? ctx.G : null;
    if (G) G.foundCafe = true;
    var s = ctx && ctx.save ? ctx.save : null;
    if (s) s.foundCafe = true;
    persist(ctx);
  } catch (e) { /* finding the café is a bonus */ }
}

/* THE purchase path — always through shop.js purchase() when it is
   loaded, so coins, inventory, persistence and the HUD stay in one
   place. Inline fallback only if the shop module never loaded. */
export function buyItem(ctx, item, shopId) {
  if (!item || !item.id || typeof item.price !== 'number') return { ok: false, reason: 'bad-item' };
  var r = null;
  try {
    var shop = ctx && ctx.modules ? ctx.modules.shop : null;
    if (shop && typeof shop.purchase === 'function') r = shop.purchase(ctx, item);
  } catch (e) { /* fall through to the inline path */ }
  if (!r) {
    var s = ctx && ctx.save ? ctx.save : null;
    if (!s) r = { ok: false, reason: 'no-save' };
    else {
      if (typeof s.coins !== 'number' || isNaN(s.coins) || s.coins < 0) s.coins = 50;
      if (!Array.isArray(s.inventory)) s.inventory = [];
      if (s.inventory.indexOf(item.id) !== -1) r = { ok: false, reason: 'owned' };
      else if (s.coins < item.price) {
        say(ctx, 'Need more coins! You have 🪙 ' + s.coins + ' — play more to earn coins.');
        r = { ok: false, reason: 'need-coins' };
      } else {
        s.coins -= item.price;
        s.inventory.push(item.id);
        persist(ctx);
        play(ctx, 'coin');
        say(ctx, 'Bought ' + (item.name || item.id) + '! 🪙 ' + s.coins + ' left.');
        r = { ok: true, reason: 'bought' };
      }
    }
  }
  /* JC-P4-04: a successful café-counter purchase completes the café
     quest (see markCafeFound). Failed buys (owned / need-coins /
     no-save) never mark it — the player can still walk in the door. */
  if (r && r.ok && shopId === 'cafe') markCafeFound(ctx);
  return r;
}

export function getCoins(ctx) {
  try {
    var shop = ctx && ctx.modules ? ctx.modules.shop : null;
    if (shop && typeof shop.getCoins === 'function') return shop.getCoins(ctx);
  } catch (e) { /* fall through */ }
  var s = ctx && ctx.save ? ctx.save : null;
  return s && typeof s.coins === 'number' ? s.coins : 0;
}

export function owns(ctx, id) {
  var s = ctx && ctx.save ? ctx.save : null;
  return !!(s && Array.isArray(s.inventory) && s.inventory.indexOf(id) !== -1);
}

/* Nearest open shop to (x, z), or null. Pure logic, Node-testable. */
export function nearestShop(shops, x, z, range) {
  var best = null, bestD = range == null ? SHOP_RANGE : range;
  for (var i = 0; i < shops.length; i++) {
    var sh = shops[i];
    if (!sh.pos) continue;
    var d = dist2(x, z, sh.pos.x, sh.pos.z);
    if (d <= bestD) { best = sh; bestD = d; }
  }
  return best;
}

/* JC-P4-03: nearest-prompt arbitration (play-test #7 defect #4).
   The café counter (20, 11.5) sits 3.16 m from Pippa (17, 10.5), so
   the SHOP_RANGE (3.2 m) and TALK_RANGE (2.8 m) discs overlap in a
   lens the pink ribbon route walks the player straight into — and
   missions.js registered before shops.js, so it ate every E press
   there while talkTo() answered with a "finish your mission first"
   toast instead of opening the counter. The fix is nearest-wins:
   the shop takes E only when no mission giver is nearer than the
   counter AND within talk range; otherwise the edge is left untouched
   for missions.js. Giver positions come from the live missions
   module (ctx.modules.missions.givers); the talk range is published
   on ctx by the hook (ctx.missionTalkRange, see jerica-game.js) with
   a fallback mirroring missions.js TALK_RANGE. Pure logic,
   Node-testable. */
export function missionTalkRange(ctx) {
  try {
    if (ctx && typeof ctx.missionTalkRange === 'number') return ctx.missionTalkRange;
  } catch (e) { /* fall through to the mirror value */ }
  return 2.8; /* mirrors missions.js TALK_RANGE */
}
export function nearestGiverDist(ctx, x, z) {
  try {
    var missions = ctx && ctx.modules ? ctx.modules.missions : null;
    var givers = missions && missions.givers ? missions.givers : null;
    if (!givers) return Infinity;
    var best = Infinity;
    Object.keys(givers).forEach(function (k) {
      var g = givers[k];
      if (g && typeof g.x === 'number' && typeof g.z === 'number') {
        var d = dist2(x, z, g.x, g.z);
        if (d < best) best = d;
      }
    });
    return best;
  } catch (e) { return Infinity; }
}
/* Does the shop at shopPos win the E press from (x, z)? True when no
   mission giver is both within talk range and nearer than the shop
   counter. Ties go to the shop (strict <). */
export function shopWinsE(ctx, shopPos, x, z) {
  if (!shopPos) return false;
  var sd = dist2(x, z, shopPos.x, shopPos.z);
  var gd = nearestGiverDist(ctx, x, z);
  return !(gd <= missionTalkRange(ctx) && gd < sd);
}

function playerPos(ctx) {
  var G = ctx && ctx.G ? ctx.G : null;
  if (G && G.player) return { x: G.player.x || 0, z: G.player.z || 0 };
  return { x: 0, z: 0 };
}

function inputState(ctx) {
  var G = ctx && ctx.G ? ctx.G : null;
  if (G && G.input && G.input.state) return G.input.state;
  return null;
}

/* ---- procedural counter + sign (THREE only; skipped when absent) ---- */
function buildCounter(T3, shop) {
  var g = new T3.Group();
  g.name = 'shop-' + shop.id;
  function mat(color, rough) {
    try { return new T3.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.85 : rough }); }
    catch (e) { return new T3.MeshBasicMaterial({ color: color }); }
  }
  /* counter: a low box the player walks up to (no collider — the
     storefront behind it already blocks; the counter is a visual) */
  var counter = new T3.Mesh(new T3.BoxGeometry(2.4, 1.0, 0.8), mat(shop.color, 0.7));
  counter.position.set(0, 0.5, 0);
  counter.castShadow = true;
  g.add(counter);
  var top = new T3.Mesh(new T3.BoxGeometry(2.6, 0.12, 1.0), mat('#ffffff', 0.4));
  top.position.set(0, 1.06, 0);
  top.castShadow = true;
  g.add(top);
  /* striped awning above */
  var awn = new T3.Mesh(new T3.BoxGeometry(2.8, 0.08, 1.4), mat(shop.color, 0.8));
  awn.position.set(0, 2.4, 0);
  awn.rotation.x = 0.25;
  awn.castShadow = true;
  g.add(awn);
  /* sign board with the shop name — canvas texture when a document
     exists, plain coloured board otherwise (Node-safe). */
  var signMat = mat('#ffffff', 0.6);
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      var cv = document.createElement('canvas');
      cv.width = 256; cv.height = 64;
      var c2 = cv.getContext('2d');
      if (c2) {
        c2.fillStyle = '#ffffff'; c2.fillRect(0, 0, 256, 64);
        c2.fillStyle = '#140410'; c2.font = 'bold 26px system-ui, sans-serif';
        c2.textAlign = 'center'; c2.textBaseline = 'middle';
        c2.fillText(shop.emoji + ' ' + shop.name, 128, 34);
        var tex = new T3.CanvasTexture(cv);
        signMat = new T3.MeshBasicMaterial({ map: tex });
      }
    }
  } catch (e) { /* plain board */ }
  var sign = new T3.Mesh(new T3.PlaneGeometry(2.6, 0.65), signMat);
  sign.position.set(0, 2.0, 0.45);
  g.add(sign);
  return g;
}

/* ---- counter panel (DOM; mirrors the shop.js panel styling) ---- */
/* JC-P4-02 integration: styles moved verbatim into game.css (linked stylesheet).
   The live CSP (style-src 'self', no 'unsafe-inline') refuses injected <style>
   elements, so ensureCss is now a no-op — the classes still work via game.css. */
function ensureCss() { return; }

function renderPanel() {
  if (!S || !S.panel || !S.openShop) return;
  var shop = S.openShop;
  var coins = getCoins(S.ctx);
  var coinEl = S.panel.querySelector('.sc-coins');
  if (coinEl) coinEl.textContent = '🪙 ' + coins + ' coins';
  var list = S.panel.querySelector('.sc-list');
  if (!list) return;
  list.innerHTML = '';
  shop.items.forEach(function (id) {
    var item = findShopItem(S.ctx, id);
    if (!item) return;
    var row = document.createElement('div');
    row.className = 'sc-item';
    var owned = owns(S.ctx, id);
    var afford = coins >= item.price;
    row.innerHTML =
      '<span class="sc-emoji">' + item.emoji + '</span>' +
      '<span><span class="sc-name">' + item.name + '</span><br>' +
      '<span class="sc-desc">' + item.desc + ' — 🪙 ' + item.price + '</span></span>';
    var btn = document.createElement('button');
    btn.className = 'sc-buy';
    btn.textContent = owned ? 'Owned ✓' : (afford ? 'Buy' : 'Need coins');
    btn.disabled = owned || !afford;
    btn.addEventListener('click', function () {
      var r = buyItem(S.ctx, item, shop.id);
      var msg = S.panel.querySelector('.sc-msg');
      if (msg) msg.textContent = r.ok ? ('You bought ' + item.name + '! 🎉') : (r.reason === 'need-coins' ? 'Need more coins! Play more to earn coins. 🪙' : (r.reason === 'owned' ? 'Already owned!' : 'Could not buy that.'));
      renderPanel();
    });
    row.appendChild(btn);
    list.appendChild(row);
  });
}

export function openShopCounter(ctx, shopId) {
  var shop = null;
  if (!S) return false;
  for (var i = 0; i < S.shops.length; i++) if (S.shops[i].id === shopId) shop = S.shops[i];
  if (!shop) return false;
  try {
    if (typeof document === 'undefined') return false;
    ensureCss();
    closeShopCounter();
    S.openShop = shop;
    var root = document.createElement('div');
    root.className = 'jshopcounter';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', shop.name + ' — buy with game coins');
    root.innerHTML =
      '<h2>' + shop.emoji + ' ' + shop.name + '</h2>' +
      '<p class="sc-sub">' + shop.blurb + '</p>' +
      '<span class="sc-coins">🪙 0 coins</span>' +
      '<div class="sc-list"></div>' +
      '<p class="sc-msg"></p>' +
      '<button class="sc-close">Close ✕</button>';
    var closeBtn = root.querySelector('.sc-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { closeShopCounter(); });
    document.body.appendChild(root);
    S.panel = root;
    play(ctx, 'click');
    renderPanel();
    return true;
  } catch (e) { return false; }
}

export function closeShopCounter() {
  if (!S) return;
  try {
    if (S.panel && S.panel.parentNode) S.panel.parentNode.removeChild(S.panel);
  } catch (e) { /* already gone */ }
  S.panel = null;
  S.openShop = null;
}

export function isShopCounterOpen() { return !!(S && S.panel); }

function step(dt, t) {
  if (!S) return;
  var ctx = S.ctx;
  var pp = playerPos(ctx);
  var near = nearestShop(S.shops, pp.x, pp.z, SHOP_RANGE);
  S.near = near;
  /* JC-P4-03: nearest-prompt arbitration — the shop only shows its
     prompt and takes E when it wins the press (see shopWinsE). When
     a mission giver is nearer, the shop prompt stays hidden and the
     edge is left for missions.js, so only one prompt is ever live and
     E always reaches the nearest one. */
  var wins = near ? shopWinsE(ctx, near.pos, pp.x, pp.z) : false;
  S.wins = wins;
  /* prompt pill (dad.js convention) */
  try {
    if (S.promptEl) {
      if (near && !S.openShop && wins) {
        S.promptEl.textContent = '🛍️ ' + near.name + ' — press E / tap USE';
        S.promptEl.style.display = 'block';
      } else {
        S.promptEl.style.display = 'none';
      }
    }
  } catch (e) { /* prompt is a bonus */ }
  /* E / USE edge — consumed so it cannot double-fire. DAD's update is
     registered before ours, so DAD wins the edge when near DAD.
     JC-P4-03: shops now registers before missions (see jerica-game.js
     initP306Modules), so this is the first consumer after DAD — and
     it yields to a nearer mission giver instead of eating the press. */
  var st = inputState(ctx);
  if (near && !S.openShop && wins && st && st.interact) {
    st.interact = false;
    openShopCounter(ctx, near.id);
  }
}

export function init(ctx) {
  if (S) return S.api;
  var shops = [];
  for (var i = 0; i < SHOPS.length; i++) {
    var def = SHOPS[i];
    var pos = null;
    try { pos = resolveShopPos(ctx, def); } catch (e) { pos = null; }
    if (!pos) continue; /* closed in this world (e.g. beach in V6) */
    shops.push({
      id: def.id, name: def.name, emoji: def.emoji, color: def.color,
      blurb: def.blurb, items: def.items.slice(), pos: pos
    });
  }
  S = { ctx: ctx, shops: shops, near: null, wins: false, openShop: null, panel: null, promptEl: null, api: null };
  /* build the counters into the scene */
  try {
    var T3 = ctx && ctx.THREE ? ctx.THREE : null;
    var scene = ctx && ctx.G ? ctx.G.scene : null;
    if (T3 && scene && typeof scene.add === 'function') {
      shops.forEach(function (sh) {
        try {
          var g = buildCounter(T3, sh);
          g.position.set(sh.pos.x, 0, sh.pos.z);
          scene.add(g);
        } catch (e) { /* one counter failing must not kill the rest */ }
      });
    }
  } catch (e) { /* counters are visual only */ }
  /* prompt pill */
  try {
    if (typeof document !== 'undefined') {
      var p = document.createElement('div');
      p.id = PROMPT_ID;
      p.style.cssText = 'position:absolute;left:50%;bottom:96px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.85);color:#fff;border:1px solid #ffd21f;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
      /* JC-P4-03: prompt lives inside #app — body-level z-20 sat UNDER
         the opaque z-40 #game shell and never painted (same bug class
         as the HUD buttons). Inside #app it is above the canvas and
         below the z-40 help panel. */
      (document.getElementById('app') || document.body).appendChild(p);
      S.promptEl = p;
    }
  } catch (e) { S.promptEl = null; }
  /* Escape closes the counter (same key that closes help/phone) */
  try {
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('keydown', function (ev) {
        if (ev && ev.key === 'Escape' && S && S.openShop) closeShopCounter();
      });
    }
  } catch (e) { /* Escape is a bonus */ }
  if (ctx && typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);
  var api = {
    update: step,
    shops: shops,
    open: function (id) { return openShopCounter(ctx, id); },
    close: closeShopCounter,
    isOpen: isShopCounterOpen,
    nearest: function (x, z) { return nearestShop(shops, x, z, SHOP_RANGE); },
    get nearShop() { return S.near; },
    /* JC-P4-03: exposes the per-frame E arbitration so missions.js can
       hide its prompt when the shop wins (otherwise both pills show). */
    get winsE() { return S.wins; }
  };
  S.api = api;
  return api;
}

export default { init: init, openShopCounter: openShopCounter, closeShopCounter: closeShopCounter, SHOPS: SHOPS, SHOP_GOODS: SHOP_GOODS, findShopItem: findShopItem, buyItem: buyItem, resolveShopPos: resolveShopPos };
