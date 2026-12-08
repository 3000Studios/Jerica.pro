/* Jerica's City — JC-P3-06 SHOP (tap-to-buy, in-game coins only).
   Child-privacy rules (V12): NO real money, NO card, NO external
   purchase, NO links out of the shop, NO chat, NO stranger matching,
   NO trackers. Coins are earned in-game only (DAD talks, missions,
   exploring) and spent here. If she cannot afford an item the shop
   says "Need more coins!" and never offers real money.
   HOSTING (phone addendum 2026-12-07): the PHONE is the primary home.
   phone.js calls openShop(containerEl) and the shop renders INTO that
   container div inside the phone screen. openShop() with no argument
   (or a category string 'furniture' | 'decor' | 'all') still opens the
   standalone floating panel — the HUD button and the apartment's
   decorate mode use that path. closeShop() unmounts from whichever
   host is active. ES module, Node-safe: every document/window touch
   is guarded. init() never throws. The customize module buys through
   purchase() — one purchase path. */
export var DEFAULT_COINS = 50;

/* Catalog: furniture + decor for the apartment. Clothing lives in
   customize.js and buys through the same purchase() below.
   id / name / kind / price (coins) / emoji / desc. The apartment
   module renders owned furniture/decor ids from save.inventory. */
export var CATALOG = [
  /* ---- furniture (12) ---- */
  { id: 'furn-bed', name: 'Cozy Bed', kind: 'furniture', price: 120, emoji: '🛏️', desc: 'A soft pink bed for Jerica.' },
  { id: 'furn-sofa', name: 'Purple Sofa', kind: 'furniture', price: 150, emoji: '🛋️', desc: 'A big comfy sofa for the apartment.' },
  { id: 'furn-armchair', name: 'Star Armchair', kind: 'furniture', price: 80, emoji: '🪑', desc: 'A little reading chair.' },
  { id: 'furn-table', name: 'Round Table', kind: 'furniture', price: 90, emoji: '🍽️', desc: 'A table for snacks and crafts.' },
  { id: 'furn-chair', name: 'Pink Chair', kind: 'furniture', price: 40, emoji: '💺', desc: 'A chair to match the table.' },
  { id: 'furn-desk', name: 'Homework Desk', kind: 'furniture', price: 110, emoji: '📚', desc: 'A desk for drawing and homework.' },
  { id: 'furn-bookshelf', name: 'Bookshelf', kind: 'furniture', price: 130, emoji: '📖', desc: 'Shelves for books and treasures.' },
  { id: 'furn-lamp', name: 'Glow Lamp', kind: 'furniture', price: 35, emoji: '💡', desc: 'A warm lamp for cozy nights.' },
  { id: 'furn-rug', name: 'Rainbow Rug', kind: 'furniture', price: 45, emoji: '🌈', desc: 'A soft rainbow rug.' },
  { id: 'furn-plant', name: 'Happy Plant', kind: 'furniture', price: 30, emoji: '🪴', desc: 'A plant that never needs watering.' },
  { id: 'furn-tv', name: 'Tiny TV', kind: 'furniture', price: 200, emoji: '📺', desc: 'A little TV for movie nights.' },
  { id: 'furn-beanbag', name: 'Beanbag', kind: 'furniture', price: 60, emoji: '🫘', desc: 'The squishiest seat in the city.' },
  /* ---- decor (8) ---- */
  { id: 'decor-poster', name: 'Diamond Poster', kind: 'decor', price: 15, emoji: '🖼️', desc: 'A sparkly Diamond Downtown poster.' },
  { id: 'decor-lights', name: 'Fairy Lights', kind: 'decor', price: 20, emoji: '✨', desc: 'Twinkly lights for the wall.' },
  { id: 'decor-clock', name: 'Star Clock', kind: 'decor', price: 30, emoji: '⏰', desc: 'A clock shaped like a star.' },
  { id: 'decor-mirror', name: 'Crystal Mirror', kind: 'decor', price: 40, emoji: '🪞', desc: 'A shiny mirror for dress-up.' },
  { id: 'decor-curtains', name: 'Pink Curtains', kind: 'decor', price: 35, emoji: '🎀', desc: 'Pretty curtains for the window.' },
  { id: 'decor-starlamp', name: 'Star Lamp', kind: 'decor', price: 50, emoji: '🌟', desc: 'A lamp that glows like a star.' },
  { id: 'decor-crystal', name: 'Crystal Gem', kind: 'decor', price: 60, emoji: '💎', desc: 'A big sparkly crystal for the shelf.' },
  { id: 'decor-bear', name: 'Plush Bear', kind: 'decor', price: 25, emoji: '🧸', desc: 'A cuddly bear for the bed.' }
];

export var KINDS = ['all', 'furniture', 'decor'];

/* ---------------- save helpers (pure logic, Node-safe) ---------------- */
export function ensureSave(ctx) {
  if (!ctx || !ctx.save) return null;
  var s = ctx.save;
  if (typeof s.coins !== 'number' || isNaN(s.coins) || s.coins < 0) s.coins = DEFAULT_COINS;
  if (!Array.isArray(s.inventory)) s.inventory = [];
  return s;
}

export function getCoins(ctx) {
  var s = ensureSave(ctx);
  return s ? s.coins : 0;
}

export function owns(ctx, id) {
  var s = ensureSave(ctx);
  return s ? s.inventory.indexOf(id) !== -1 : false;
}

export function findItem(id) {
  for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i];
  return null;
}

function playSfx(ctx, name) {
  try { if (ctx && ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play(name); } catch (e) { /* audio is optional */ }
}

function say(ctx, msg, ms) {
  try { if (ctx && typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* toast is optional */ }
}

/* THE purchase path — every module buys through this. Never duplicates.
   item: { id, price, name }. Returns { ok, reason } where reason is
   'owned' | 'need-coins' | 'bad-item' | 'no-save'. */
export function purchase(ctx, item) {
  if (!item || !item.id || typeof item.price !== 'number') return { ok: false, reason: 'bad-item' };
  var s = ensureSave(ctx);
  if (!s) return { ok: false, reason: 'no-save' };
  if (s.inventory.indexOf(item.id) !== -1) return { ok: false, reason: 'owned' };
  if (s.coins < item.price) {
    say(ctx, 'Need more coins! You have 🪙 ' + s.coins + ' — play more to earn coins.');
    return { ok: false, reason: 'need-coins' };
  }
  s.coins -= item.price;
  s.inventory.push(item.id);
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* keep playing */ }
  playSfx(ctx, 'coin');
  say(ctx, 'Bought ' + (item.name || item.id) + '! 🪙 ' + s.coins + ' left.');
  refreshHud();
  return { ok: true, reason: 'bought' };
}

/* Grant coins from play (DAD talks, missions, exploring). Other
   modules call this — the shop never grants coins by itself. */
export function addCoins(ctx, n, reason) {
  var s = ensureSave(ctx);
  if (!s || typeof n !== 'number' || n <= 0) return 0;
  s.coins += Math.floor(n);
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* keep playing */ }
  playSfx(ctx, 'coin');
  if (reason) say(ctx, '+' + Math.floor(n) + ' coins! ' + reason);
  refreshHud();
  return s.coins;
}

/* ---------------- DOM UI (browser only, all guarded) ----------------
   One shop root renders into ANY host element: the standalone fixed
   panel (#jerica-shop) or a container div handed in by phone.js.
   All styling is class-based (.jshop-root ...) so the same markup
   works in both hosts, including a narrow phone screen. */
var _ctx = null;
var _host = null;        /* current host element (panel or phone container) */
var _embedded = false;   /* true when hosted inside the phone */
var _root = null;        /* .jshop-root element inside _host */
var _grid = null;
var _coinLabel = null;
var _hudCoin = null;
var _kind = 'all';
var _open = false;

function hasDom() {
  return (typeof document !== 'undefined') && document && typeof document.createElement === 'function';
}

function isEl(x) {
  return !!x && typeof x === 'object' && (x.nodeType === 1 || typeof x.appendChild === 'function');
}

function el(id) {
  try { return document.getElementById(id); } catch (e) { return null; }
}

/* JC-P4-02 Job 1a: the shop's styles used to live here in a <style>
   element injected by styleTag(). The live CSP (style-src 'self', no
   'unsafe-inline') refuses injected <style> blocks, so the shop landed
   in the DOM unstyled — invisible under the #game shell, every button
   "covered". The rules moved VERBATIM into /game/game.css (a linked
   stylesheet, allowed by the CSP) and the injection is deleted.
   Do NOT move them back into JS. */

/* Build the shop root inside `host` (clears any previous shop root
   there first). Returns the root element or null. */
function mountShop(host) {
  if (!hasDom() || !isEl(host)) return null;
  try { host.innerHTML = ''; } catch (e) { /* keep going */ }
  var root = document.createElement('div');
  root.className = 'jshop-root';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Shop — buy with game coins');
  root.innerHTML =
    '<div class="shop-head"><h2>🛍️ Shop</h2>' +
    '<span class="shop-coins">🪙 <span class="jshop-coins">0</span></span>' +
    '<button type="button" class="shop-close" aria-label="Close shop">✕</button></div>' +
    '<p class="shop-sub">Buy things for your apartment with game coins. No real money — ever.</p>' +
    '<div class="shop-tabs" role="group" aria-label="Shop categories">' +
    '<button type="button" class="shop-tab" data-kind="all" aria-pressed="true">All</button>' +
    '<button type="button" class="shop-tab" data-kind="furniture" aria-pressed="false">🛋️ Furniture</button>' +
    '<button type="button" class="shop-tab" data-kind="decor" aria-pressed="false">✨ Decor</button>' +
    '<button type="button" class="shop-tab" data-kind="clothes" aria-pressed="false">👗 Clothes</button>' +
    '</div>' +
    '<div class="shop-msg" aria-live="polite"></div>' +
    '<div class="shop-grid"></div>' +
    '<p class="shop-foot">🪙 Earn coins by playing, talking to DAD, and finishing missions.<br>Clothes are tried on in Dress Up — tap 👗 Clothes to go there.</p>';
  host.appendChild(root);
  _host = host;
  _root = root;
  _grid = root.querySelector('.shop-grid');
  _coinLabel = root.querySelector('.jshop-coins');
  var close = root.querySelector('.shop-close');
  if (close) close.addEventListener('click', function () { closeShop(); });
  var tabs = root.querySelectorAll('.shop-tab');
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener('click', function (ev) {
      var k = ev.currentTarget.getAttribute('data-kind');
      if (k === 'clothes') { openCustomize(); return; }
      setKind(k);
    });
  }
  return root;
}

function setKind(k) {
  _kind = (k === 'furniture' || k === 'decor') ? k : 'all';
  if (_root) {
    var tabs = _root.querySelectorAll('.shop-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute('aria-pressed', String(tabs[i].getAttribute('data-kind') === _kind));
    }
  }
  renderGrid();
}

function renderGrid() {
  if (!_grid || !_ctx) return;
  var s = ensureSave(_ctx);
  var html = '';
  for (var i = 0; i < CATALOG.length; i++) {
    var it = CATALOG[i];
    if (_kind !== 'all' && it.kind !== _kind) continue;
    var owned = s && s.inventory.indexOf(it.id) !== -1;
    var afford = s && s.coins >= it.price;
    html += '<div class="shop-card"><div class="em" aria-hidden="true">' + it.emoji + '</div>' +
      '<div class="nm">' + it.name + '</div><div class="ds">' + it.desc + '</div>' +
      '<div class="pr">🪙 ' + it.price + '</div>' +
      (owned
        ? '<button type="button" class="shop-btn owned" disabled>✅ Owned</button>'
        : '<button type="button" class="shop-btn" data-buy="' + it.id + '"' + (afford ? '' : ' disabled') + '>' +
          (afford ? 'Buy' : 'Need more coins!') + '</button>') +
      '</div>';
  }
  _grid.innerHTML = html;
  var btns = _grid.querySelectorAll('[data-buy]');
  for (var j = 0; j < btns.length; j++) {
    btns[j].addEventListener('click', function (ev) {
      var id = ev.currentTarget.getAttribute('data-buy');
      var item = findItem(id);
      if (!item) return;
      var r = purchase(_ctx, item);
      var msg = _root ? _root.querySelector('.shop-msg') : null;
      if (msg) msg.textContent = r.ok ? ('You bought ' + item.name + '! 🎉') : (r.reason === 'need-coins' ? 'Need more coins! Play more to earn coins. 🪙' : 'Already owned!');
      renderGrid();
    });
  }
  if (_coinLabel && s) _coinLabel.textContent = String(s.coins);
}

export function refreshHud() {
  if (!hasDom()) return;
  try {
    var s = _ctx ? ensureSave(_ctx) : null;
    if (_coinLabel && s) _coinLabel.textContent = String(s.coins);
    if (_hudCoin && s) _hudCoin.textContent = '🪙 ' + s.coins;
    if (_open) renderGrid();
  } catch (e) { /* HUD refresh must never break play */ }
}

/* openShop(arg):
   - arg is a DOM element  → PHONE mode: render into that container.
   - arg is 'furniture' | 'decor' | 'all' (or nothing) → standalone
     floating panel, filtered to that category.
   Returns true when the shop is showing, false when there is no DOM
   (Node harness) or mounting failed. */
export function openShop(arg) {
  if (!hasDom()) return false;
  try {
    if (isEl(arg)) {
      _embedded = true;
      mountShop(arg);
      _kind = 'all';
      _open = true;
      renderGrid();
      return true;
    }
    _embedded = false;
    var category = (arg === 'furniture' || arg === 'decor' || arg === 'all') ? arg : 'all';
    var panel = el('jerica-shop');
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'jerica-shop';
      document.body.appendChild(panel);
    }
    panel.hidden = false;
    mountShop(panel);
    _kind = category;
    _open = true;
    renderGrid();
    setKind(category);
    return true;
  } catch (e) {
    try { console.warn('[shop] open failed:', e); } catch (e2) { /* ignore */ }
    return false;
  }
}

export function closeShop() {
  _open = false;
  try {
    if (_embedded && _host) {
      /* Phone owns the container: leave it empty so the phone can
         show its own menu again. */
      _host.innerHTML = '';
    } else {
      var panel = el('jerica-shop');
      if (panel) panel.hidden = true;
    }
  } catch (e) { /* ignore */ }
  _host = null; _root = null; _grid = null; _coinLabel = null; _embedded = false;
  return true;
}

export function isShopOpen() { return _open; }

/* Ask the customize module (if loaded) to open Dress Up. The
   coordinator may set ctx.openCustomize; otherwise the DOM event is
   the fallback (phone.js can listen for it too) so shop.js never
   imports customize.js. */
export function openCustomize() {
  try {
    if (_ctx && typeof _ctx.openCustomize === 'function') { _ctx.openCustomize(); return true; }
  } catch (e) { /* fall through to the event */ }
  if (!hasDom()) return false;
  try {
    closeShop();
    document.dispatchEvent(new CustomEvent('jerica:open-customize'));
    return true;
  } catch (e) { return false; }
}

function addHudButtons() {
  if (!hasDom()) return;
  try {
    var tr = document.querySelector('#hud .hud--tr');
    if (tr && !el('jerica-shopbtn')) {
      var b = document.createElement('button');
      b.id = 'jerica-shopbtn';
      b.className = 'hbtn';
      b.type = 'button';
      b.textContent = '🛍️ Shop';
      b.title = 'Open the shop (game coins only)';
      b.addEventListener('click', function () {
        /* Toggle: an open standalone panel closes; a shop embedded in
           the phone is owned by the phone, so open the panel instead. */
        if (_open && !_embedded) closeShop();
        else openShop('all');
      });
      tr.insertBefore(b, tr.firstChild);
    }
    var tl = document.querySelector('#hud .hud--tl');
    if (tl && !el('jerica-coins')) {
      var pill = document.createElement('div');
      pill.id = 'jerica-coins';
      pill.className = 'where';
      pill.textContent = '🪙 0';
      tl.appendChild(pill);
      _hudCoin = pill;
    }
    refreshHud();
  } catch (e) { /* HUD buttons are a bonus — never break the HUD */ }
}

/* JC-P4-02 Job 1a: Escape closes the standalone shop panel. When the
   shop is embedded in the phone, the phone owns Escape (it closes the
   whole phone, which unhosts the shop) — so this handler ignores the
   embedded case. */
var _keyDone = false;
function onKeyDown(e) {
  try {
    if (!e || e.code !== 'Escape' || !_open || _embedded) return;
    e.preventDefault();
    e.stopPropagation();
    closeShop();
  } catch (err) { /* keyboard must never throw */ }
}

export function init(ctx) {
  try {
    _ctx = ctx || null;
    ensureSave(ctx);
    addHudButtons();
    if (hasDom() && !_keyDone && typeof window !== 'undefined' && window && window.addEventListener) {
      window.addEventListener('keydown', onKeyDown, true);
      _keyDone = true;
    }
    return true;
  } catch (e) {
    try { console.warn('[shop] init failed (game still playable):', e); } catch (e2) { /* ignore */ }
    return false;
  }
}

export default { init: init, openShop: openShop, closeShop: closeShop, purchase: purchase, addCoins: addCoins, owns: owns, getCoins: getCoins, CATALOG: CATALOG };
