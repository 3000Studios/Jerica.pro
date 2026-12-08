/* LIFE MISSIONS — Jerica's City V12 (JC-P4-02 Phase B, LIFE).
   A REAL mission list for the life update: 8 missions with objectives
   and coin rewards, tracked LIVE and paid ONCE on completion
   (toast + coins + persist).

   WHY THIS FILE IS missions-life.js AND NOT missions.js: the task was
   written against base 1b784d4c, but main has since landed JC-BUILD
   T2/T3 game/missions.js (giver-based goto/collect/deliver/escort/
   timed missions, 7 defs). Dropping a new missions.js over it would
   DELETE those. So this module is additive: its own file, its own save
   key (save.missionsLife), its own UI. It never touches the T2/T3
   missions module; the coordinator can merge the two lists later if
   the owner wants one list.

   Tracking is POLL-BASED on purpose: every frame the update() diffs
   the live save + player position against the last snapshot, so NO
   other module needs an edit to report an event (no shop.js /
   puppy.js / dad.js / climb.js hooks). recordEvent(kind, data) also
   exists for any module that wants to report directly.

   Progress lives in save.missionsLife = { progress: { id: { count } },
   completed: [id...] }. Rewards go through shop.js addCoins() when
   loaded (one coin path), else direct coins + persist. Coins only —
   never real money.

   UI: a HUD mission list panel (toggle with M — the key phone.js
   notes was left free) AND renderInto(container) so a later phone
   worker can host the same list as a phone tab without touching this
   file. The current mission also drives the shared #objective line
   via ctx.setObjective (never while a race/mission from another
   module owns it — we only set it when it still shows our text or
   the default café line; see the guard in step()).

   ES module, Node-safe: every document/window touch is guarded,
   init() never throws. */

export var PANEL_ID = 'missionsLifePanel';

/* The 8 life missions. goal.kind is the polled event kind:
     cafe-found     — save.foundCafe becomes true
     purchase       — save.inventory gains an entry (count = buys)
     climb-stage    — save.course.checkpoint rises (count = stages)
     pet-won        — save.puppy becomes true (the puppy; pets.js
                      wins count too via recordEvent('pet-won'))
     dad-talk       — save.dadTalkedVisit rises (set ONLY by dad.js
                      talk() on a real E/USE talk, once per visit —
                      JC-P4-03: the old poll watched save.dadVisits,
                      which dad.js arrive() bumps the moment the truck
                      parks, so the mission auto-paid on arrival with
                      no talk at all — play-test #7 defect #10)
     paintball-shot — save.paintballs falls (count = shots fired)
     district-visit — player stands in a new district/landmark zone
     decorate       — save.apartment.items grows */
export var LIFE_MISSIONS = [
  {
    id: 'life-cafe', title: 'First Stop: Crystal Café', emoji: '☕',
    text: 'Find the Crystal Café — the pink building south-east of the plaza.',
    goal: { kind: 'cafe-found', count: 1 }, reward: 20
  },
  {
    id: 'life-first-buy', title: 'Shopper!', emoji: '🛍️',
    text: 'Buy any item from a shop counter or the shop. Game coins only!',
    goal: { kind: 'purchase', count: 1 }, reward: 25
  },
  {
    id: 'life-climb-5', title: 'Sky Climber', emoji: '🧗',
    text: 'Climb 5 stages of the Sky Climb Course.',
    goal: { kind: 'climb-stage', count: 5 }, reward: 40
  },
  {
    id: 'life-puppy-pal', title: 'Puppy Pal', emoji: '🐶',
    text: 'Win the puppy at the top of the Sky Climb Course.',
    goal: { kind: 'pet-won', count: 1 }, reward: 50
  },
  {
    id: 'life-pet-friends', title: 'Pet Friends', emoji: '🐱',
    text: 'Win BOTH the kitten (Dreamland Park, south lawn by the pond — orange beacon) and the parrot (Animal Paradise, in front of BIRD HOUSE — green beacon).',
    goal: { kind: 'pets-won', count: 2 }, reward: 60
  },
  {
    id: 'life-dad-chat', title: 'Say Hi to DAD', emoji: '🚚',
    text: 'Talk to DAD when his truck visits (walk close, press E).',
    goal: { kind: 'dad-talk', count: 1 }, reward: 25
  },
  {
    id: 'life-paint-10', title: 'Paintball Pro', emoji: '🎨',
    text: 'Shoot 10 paintballs. (DAD refills your paintballs!)',
    goal: { kind: 'paintball-shot', count: 10 }, reward: 30
  },
  {
    id: 'life-three-districts', title: 'City Explorer', emoji: '🗺️',
    text: 'Visit 3 different districts (or landmarks, in the small world).',
    goal: { kind: 'district-visit', count: 3 }, reward: 60
  },
  {
    id: 'life-decorate', title: 'Home Sweet Home', emoji: '🏠',
    text: 'Decorate the apartment — place any furniture or decor item.',
    goal: { kind: 'decorate', count: 1 }, reward: 35
  }
];

export function missionById(id) {
  for (var i = 0; i < LIFE_MISSIONS.length; i++) if (LIFE_MISSIONS[i].id === id) return LIFE_MISSIONS[i];
  return null;
}

var S = null; /* module state, created by init() */

function say(ctx, msg, ms) {
  try { if (ctx && typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* toast optional */ }
}
function persist(ctx) {
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* persist optional */ }
}
function play(ctx, name) {
  try { if (ctx && ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play(name); } catch (e) { /* audio optional */ }
}

export function ensureMissionSave(ctx) {
  var s = ctx && ctx.save ? ctx.save : null;
  if (!s) return null;
  if (!s.missionsLife || typeof s.missionsLife !== 'object') {
    s.missionsLife = { progress: {}, completed: [] };
  }
  if (!s.missionsLife.progress || typeof s.missionsLife.progress !== 'object') s.missionsLife.progress = {};
  if (!Array.isArray(s.missionsLife.completed)) s.missionsLife.completed = [];
  return s.missionsLife;
}

export function getProgress(ctx, id) {
  var ml = ensureMissionSave(ctx);
  if (!ml) return { count: 0 };
  if (!ml.progress[id] || typeof ml.progress[id] !== 'object') ml.progress[id] = { count: 0 };
  return ml.progress[id];
}

export function isCompleted(ctx, id) {
  var ml = ensureMissionSave(ctx);
  return !!ml && ml.completed.indexOf(id) !== -1;
}

export function completedCount(ctx) {
  var ml = ensureMissionSave(ctx);
  return ml ? ml.completed.length : 0;
}

/* Grant the reward ONCE. Returns true when it paid out. */
export function completeMission(ctx, id) {
  var def = missionById(id);
  var ml = ensureMissionSave(ctx);
  if (!def || !ml) return false;
  if (ml.completed.indexOf(id) !== -1) return false; /* already paid */
  ml.completed.push(id);
  var p = getProgress(ctx, id);
  p.count = def.goal.count;
  var paid = false;
  try {
    var shop = ctx && ctx.modules ? ctx.modules.shop : null;
    if (shop && typeof shop.addCoins === 'function') {
      shop.addCoins(ctx, def.reward, 'Mission complete: ' + def.title);
      paid = true;
    }
  } catch (e) { paid = false; }
  if (!paid) {
    var s = ctx.save;
    if (typeof s.coins !== 'number' || isNaN(s.coins)) s.coins = 50;
    s.coins += def.reward;
    say(ctx, '+' + def.reward + ' coins! Mission complete: ' + def.title);
  }
  play(ctx, 'coin');
  say(ctx, '✅ Mission complete: ' + def.title + ' (+🪙' + def.reward + ')', 5000);
  persist(ctx);
  refreshPanel();
  return true;
}

/* Advance a mission's counter by n (clamped at the goal). Completes
   and pays when the goal is reached. Returns the new count. */
export function advance(ctx, kind, n, extra) {
  var ml = ensureMissionSave(ctx);
  if (!ml) return 0;
  var total = 0;
  LIFE_MISSIONS.forEach(function (def) {
    if (def.goal.kind !== kind) return;
    if (ml.completed.indexOf(def.id) !== -1) return;
    /* district-visit counts DISTINCT zones, not repeats */
    if (kind === 'district-visit') {
      var zone = extra && extra.zone ? extra.zone : null;
      if (!zone) return;
      if (!ml.progress[def.id]) ml.progress[def.id] = { count: 0, zones: [] };
      var p = ml.progress[def.id];
      if (!Array.isArray(p.zones)) p.zones = [];
      if (p.zones.indexOf(zone) === -1) {
        p.zones.push(zone);
        p.count = p.zones.length;
      }
      total = p.count;
    } else {
      var p2 = getProgress(ctx, def.id);
      p2.count = Math.min(def.goal.count, (p2.count || 0) + (n || 1));
      total = p2.count;
    }
    if (getProgress(ctx, def.id).count >= def.goal.count) completeMission(ctx, def.id);
  });
  if (total > 0) { persist(ctx); refreshPanel(); }
  return total;
}

/* Direct event reporting (optional — polling below covers everything
   these kinds need, but a module may call this to report instantly). */
export function recordEvent(ctx, kind, data) {
  if (!S) return 0;
  if (kind === 'district-visit') return advance(ctx, kind, 1, data);
  if (kind === 'pet-won') return advance(ctx, 'pet-won', 1);
  return advance(ctx, kind, (data && data.n) || 1, data);
}

/* District / landmark zones for the explorer mission. Phase A: the
   real 12 districts (rect = centre ±90, the district cell). Base V6:
   named landmark zones inside the half=100 world. Pure logic,
   Node-testable. */
export function zoneAt(ctx, x, z) {
  var districts = null;
  try {
    if (ctx) {
      if (Array.isArray(ctx.districts)) districts = ctx.districts;
      else if (ctx.modules && Array.isArray(ctx.modules.districts)) districts = ctx.modules.districts;
      else if (ctx.WORLD && Array.isArray(ctx.WORLD.districts)) districts = ctx.WORLD.districts;
      else if (ctx.modules && ctx.modules.districts && Array.isArray(ctx.modules.districts.DISTRICTS)) districts = ctx.modules.districts.DISTRICTS;
    }
  } catch (e) { /* fall through to landmarks */ }
  if (districts && districts.length > 1) {
    for (var i = 0; i < districts.length; i++) {
      var d = districts[i];
      if (!d || typeof d.cx !== 'number') continue;
      if (Math.abs(x - d.cx) <= 90 && Math.abs(z - d.cz) <= 90) return 'district:' + d.id;
    }
    return null;
  }
  /* V6 landmark zones (all inside half=100, clear of each other) */
  var c = null;
  try { c = ctx && ctx.WORLD ? ctx.WORLD.cafe : null; } catch (e) { c = null; }
  if (c && x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) return 'landmark:cafe';
  if (x >= -13 && x <= 13 && z >= -42 && z <= -26) return 'landmark:tower';
  if (x >= 30 && x <= 44 && z >= 14 && z <= 28) return 'landmark:apartment';
  if (x >= -10 && x <= 10 && z >= 18 && z <= 34) return 'landmark:plaza';
  return null;
}

function snapshot(ctx) {
  var s = ctx && ctx.save ? ctx.save : {};
  var G = ctx && ctx.G ? ctx.G : null;
  var inv = Array.isArray(s.inventory) ? s.inventory.length : 0;
  var aptItems = 0;
  try { if (s.apartment && Array.isArray(s.apartment.items)) aptItems = s.apartment.items.length; } catch (e) { aptItems = 0; }
  var checkpoint = 0;
  try { if (s.course && typeof s.course.checkpoint === 'number') checkpoint = s.course.checkpoint; } catch (e) { checkpoint = 0; }
  return {
    foundCafe: !!(s.foundCafe || (G && G.foundCafe)),
    inventory: inv,
    checkpoint: checkpoint,
    puppy: !!s.puppy,
    petsOwned: (s.pets && Array.isArray(s.pets.owned)) ? s.pets.owned.length : 0,
    /* JC-P4-03: track the TALK, not the visit. save.dadTalkedVisit is
       -1 until the first real talk and is set to the visit id by
       dad.js talk() only; save.dadVisits rises on arrival instead. */
    dadTalked: typeof s.dadTalkedVisit === 'number' ? s.dadTalkedVisit : -1,
    paintballs: typeof s.paintballs === 'number' ? s.paintballs : 10,
    aptItems: aptItems,
    x: G && G.player ? (G.player.x || 0) : 0,
    z: G && G.player ? (G.player.z || 0) : 0
  };
}

/* Poll diffs: compare the live save against the last snapshot and
   advance whichever missions moved. This is what makes the list
   "track live" with zero edits to shop/puppy/dad/climb/apartment. */
function poll(ctx) {
  if (!S) return;
  var now = snapshot(ctx);
  var prev = S.snap;
  if (!prev) { S.snap = now; return; }
  if (now.foundCafe && !prev.foundCafe) advance(ctx, 'cafe-found', 1);
  if (now.inventory > prev.inventory) advance(ctx, 'purchase', now.inventory - prev.inventory);
  if (now.checkpoint > prev.checkpoint) advance(ctx, 'climb-stage', now.checkpoint - prev.checkpoint);
  if (now.puppy && !prev.puppy) advance(ctx, 'pet-won', 1);
  if (now.petsOwned > prev.petsOwned) advance(ctx, 'pets-won', now.petsOwned - prev.petsOwned);
  /* JC-P4-03: pay ONLY on a real talk (dadTalkedVisit rises in
     dad.js talk()). The old line watched dadVisits, which rises on
     arrival — the mission paid before the player ever pressed E. */
  if (now.dadTalked > prev.dadTalked) advance(ctx, 'dad-talk', now.dadTalked - prev.dadTalked);
  if (now.paintballs < prev.paintballs) advance(ctx, 'paintball-shot', prev.paintballs - now.paintballs);
  if (now.aptItems > prev.aptItems) advance(ctx, 'decorate', now.aptItems - prev.aptItems);
  var zone = zoneAt(ctx, now.x, now.z);
  if (zone) advance(ctx, 'district-visit', 1, { zone: zone });
  S.snap = now;
}

function nextMission(ctx) {
  for (var i = 0; i < LIFE_MISSIONS.length; i++) {
    if (!isCompleted(ctx, LIFE_MISSIONS[i].id)) return LIFE_MISSIONS[i];
  }
  return null;
}

function step(dt, t) {
  if (!S) return;
  var ctx = S.ctx;
  poll(ctx);
  /* objective line: only drive it when it shows our text or the
     default café line, so we never steal it from a race or a T2/T3
     mission mid-run. */
  try {
    var next = nextMission(ctx);
    if (next && ctx && typeof ctx.setObjective === 'function') {
      var o = (typeof document !== 'undefined') ? document.getElementById('objective') : null;
      var cur = o ? o.textContent : '';
      var ours = cur.indexOf(next.title) !== -1 || cur.indexOf('Find the Crystal Café') !== -1 || cur.indexOf('You found the Crystal Café') !== -1;
      if (ours) {
        var p = getProgress(ctx, next.id);
        ctx.setObjective('Mission: ' + next.title + ' (' + Math.min(p.count || 0, next.goal.count) + '/' + next.goal.count + ') — 🪙' + next.reward, false);
      }
    } else if (!next && ctx && typeof ctx.setObjective === 'function') {
      var o2 = (typeof document !== 'undefined') ? document.getElementById('objective') : null;
      var cur2 = o2 ? o2.textContent : '';
      if (cur2.indexOf('Mission:') !== -1) ctx.setObjective('All life missions complete! 🎉', true);
    }
  } catch (e) { /* objective is a bonus */ }
}

/* ---- mission list UI (DOM; same list the phone tab will host) ---- */
/* JC-P4-02 integration: styles moved verbatim into game.css (linked stylesheet).
   The live CSP (style-src 'self', no 'unsafe-inline') refuses injected <style>
   elements, so ensureCss is now a no-op — the classes still work via game.css. */
function ensureCss() { return; }

function listHtml(ctx) {
  var rows = '';
  LIFE_MISSIONS.forEach(function (def) {
    var done = isCompleted(ctx, def.id);
    var p = getProgress(ctx, def.id);
    var count = Math.min(p.count || 0, def.goal.count);
    var pct = Math.round((count / def.goal.count) * 100);
    rows += '<div class="jm-row' + (done ? ' done' : '') + '">' +
      '<div class="jm-title">' + def.emoji + ' ' + def.title + (done ? ' ✅' : '') + '</div>' +
      '<div class="jm-text">' + def.text + '</div>' +
      '<div class="jm-meta">' + count + '/' + def.goal.count + ' — 🪙 ' + def.reward + (done ? ' — PAID!' : '') + '</div>' +
      '<div class="jm-bar"><div class="jm-fill" style="width:' + pct + '%"></div></div>' +
      '</div>';
  });
  return '<div class="jmissions">' + rows + '</div>';
}

/* Render the list INTO any container (phone tab host, HUD, etc.).
   Returns true when it rendered. */
export function renderInto(ctx, container) {
  if (!container) return false;
  try {
    ensureCss();
    container.innerHTML = listHtml(ctx);
    return true;
  } catch (e) { return false; }
}

function refreshPanel() {
  if (!S || !S.panel) return;
  try {
    var body = S.panel.querySelector('.jm-body');
    if (body) body.innerHTML = listHtml(S.ctx);
    var head = S.panel.querySelector('.jm-head');
    if (head) head.textContent = '⭐ Missions (' + completedCount(S.ctx) + '/' + LIFE_MISSIONS.length + ')';
  } catch (e) { /* panel refresh is a bonus */ }
}

export function openMissions() {
  if (!S) return false;
  try {
    if (typeof document === 'undefined') return false;
    ensureCss();
    closeMissions();
    var root = document.createElement('div');
    root.id = PANEL_ID;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Missions — earn coins by playing');
    root.innerHTML = '<h2 class="jm-head">⭐ Missions (0/' + LIFE_MISSIONS.length + ')</h2><div class="jm-body"></div><button class="jm-close">Close ✕</button>';
    var closeBtn = root.querySelector('.jm-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { closeMissions(); });
    document.body.appendChild(root);
    S.panel = root;
    refreshPanel();
    play(S.ctx, 'click');
    return true;
  } catch (e) { return false; }
}

export function closeMissions() {
  if (!S) return;
  try { if (S.panel && S.panel.parentNode) S.panel.parentNode.removeChild(S.panel); } catch (e) { /* already gone */ }
  S.panel = null;
}

export function isMissionsOpen() { return !!(S && S.panel); }

export function init(ctx) {
  if (S) return S.api;
  ensureMissionSave(ctx);
  S = { ctx: ctx, snap: null, panel: null, api: null };
  S.snap = snapshot(ctx);
  /* JC-P4-04 V18 (Pet Friends): seed progress from pets already
     owned. The poll below only fires on an INCREASE after init, so
     a save that already owned a pet (returning save, or a pet won
     before this module's first poll) showed 0/2 forever — and a
     save that already owned BOTH could never complete at all.
     Seeding through advance() pays once, exactly like a live win,
     and advance() skips the mission if it already paid. */
  try {
    var ownedNow = (ctx && ctx.save && ctx.save.pets && Array.isArray(ctx.save.pets.owned)) ? ctx.save.pets.owned.length : 0;
    if (ownedNow > 0) advance(ctx, 'pets-won', ownedNow);
  } catch (e) { /* seeding is a bonus */ }
  /* M toggles the list; Escape closes it. */
  try {
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('keydown', function (ev) {
        if (!ev || !S) return;
        if (ev.code === 'KeyM' && !ev.repeat) {
          if (isMissionsOpen()) closeMissions(); else openMissions();
        } else if (ev.key === 'Escape' && isMissionsOpen()) {
          closeMissions();
        }
      });
    }
  } catch (e) { /* keys are a bonus */ }
  if (ctx && typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);
  var api = {
    update: step,
    list: function () { return LIFE_MISSIONS.slice(); },
    progress: function (id) { return getProgress(ctx, id); },
    completed: function (id) { return isCompleted(ctx, id); },
    completedCount: function () { return completedCount(ctx); },
    recordEvent: function (kind, data) { return recordEvent(ctx, kind, data); },
    renderInto: function (el) { return renderInto(ctx, el); },
    open: openMissions, close: closeMissions, isOpen: isMissionsOpen
  };
  S.api = api;
  return api;
}

export default { init: init, LIFE_MISSIONS: LIFE_MISSIONS, recordEvent: recordEvent, renderInto: renderInto, openMissions: openMissions, closeMissions: closeMissions, ensureMissionSave: ensureMissionSave };
