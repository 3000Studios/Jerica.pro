/* Jadon's City auto-save (Piece 11, RADIO-OUTFITS-SAVE.md §3).
   One save object in localStorage, two rotating integrity slots, FNV-1a
   checksum, debounced writes + heartbeat + flush when the tab hides.
   No save button, no save menu: progress just saves itself.
   Nothing touches window/document until createSave() is called. */

export var SAVE_KEY = 'jadons-city-save-v1';
export var SAVE_BAK_KEY = 'jadons-city-save-v1-bak';
export var SAVE_VERSION = 1;

/* FNV-1a, same hash the city layout uses (jadon-layout hashStr). */
export function fnv1a(str) {
  var h = 2166136261 >>> 0;
  str = String(str);
  for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function defaultSave() {
  return {
    version: SAVE_VERSION,
    savedAt: 0,
    player: {
      coins: 0, gems: 0, bonkBest: 0,
      paint: 0, clip: 30, grenades: 0, hasBlaster: false,
      webs: false, jetpack: false, /* TRAVERSAL PIECE: gadget unlocks */
      outfit: 'classic', unlockedOutfits: ['classic', 'hero'],
      cape: 0, nick: null,
      pos: null /* {x, z, h} walk-mode resume point */
    },
    world: {
      tod: null, wx: null, skyHour: null, /* skyHour: Living Sky clock restore */
      painted: {}, lighthouseBeam: false, carTunes: {}, rocketBoost: false,
      reactedOutfits: [],
      favCar: null /* {x, z, h, skin} where the player's car is parked */
    },
    quests: {},   /* id -> { state: 'available'|'active'|'done', step } (Piece 8) */
    missions: { stopped: {}, sillyStars: 0 }, /* Piece 10 */
    settings: {
      radioVolume: 0.6, musicVol: 1, sens: 1, invert: false, voices: true,   /* FINAL-TOUCHES: music bus volume */
      /* Options menu (controls/options piece): every field below is read by
         jadon-city.js applySettings() and written back on every save. Old
         saves gain the defaults automatically via deepMerge in parseSlot. */
      quality: 'auto',        // 'auto' | 'low' | 'medium' | 'high' | 'ultra'
      viewDist: 620,          // camera far plane, metres (250..1200)
      hudMode: 'show',        // 'show' | 'auto' (fade when idle) | 'hide' | 'clean' (100% hidden)
      fov: 64,                // base camera field of view, degrees (55..80)
      sfxVol: 0.8,            // sound-effects bus volume 0..1 (music = radioVolume)
      shake: true,            // screen shake on/off
      reduceMotion: false,    // calms camera kicks, chevrons and shake
      aimAssist: true,        // gentle kid-friendly paint magnetism
      leftFire: false,        // controls2: optional left-side FIRE button
      tapSprint: true,        // controls2: double-tap + hold to sprint
      dogOut: true,           // world2: Rocket starts out WAITING (staying) until called; controls2's dismiss key
      /* Living Sky (Piece: sky): read live by jadon-sky.js through SET. */
      skyMode: 'cycle',       // 'cycle' | 'day' | 'golden' | 'night' (pinned)
      dayLength: 12,          // minutes per full day cycle (5 | 12 | 25)
      winter: false           // winter mode: precipitation falls as snow
    },
    radio: { station: 'boss', track: 0 },   /* FINAL-TOUCHES: radio on from the very first game (Boss Beats); a player's saved station always wins on restore */
    troll: { cooldownUntil: 0, lastBranch: null }, /* TROLL-EVENT.md */
    cine: { seen: {} }, /* CUTSCENES: once-ever cool-moment flags, by moment id */
    /* Super Builder (waves 1-3): onboarding progress, photo count,
       golden-lunchbox collection, challenge bests. deepMerge defaults
       these in for old saves; nothing here ever wipes existing data. */
    super: {
      onboard: { done: false, step: 0 },
      photos: 0,
      found: {},
      challenges: { deliveryBest: {}, stuntBest: 0 }
    }
  };
}

/* Field-by-field upgrades: new systems default in, old saves never wipe. */
var MIGRATIONS = {
  /* 0 -> 1 would live here if a v0 ever shipped. v1 is the first release. */
};

function deepMerge(dst, src) {
  if (!src || typeof src !== 'object') return dst;
  for (var k in src) {
    if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
    var v = src[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && dst[k] && typeof dst[k] === 'object' && !Array.isArray(dst[k])) deepMerge(dst[k], v);
    else dst[k] = v;
  }
  return dst;
}

function serialize(data) {
  var body = {};
  for (var k in data) if (k !== 'checksum') body[k] = data[k];
  var json = JSON.stringify(body);
  return JSON.stringify({ body: json, checksum: fnv1a(json) });
}

function parseSlot(raw) {
  if (!raw) return null;
  try {
    var wrap = JSON.parse(raw);
    if (!wrap || typeof wrap.body !== 'string' || wrap.checksum !== fnv1a(wrap.body)) return null;
    var data = JSON.parse(wrap.body);
    if (!data || typeof data !== 'object' || typeof data.version !== 'number') return null;
    var out = deepMerge(defaultSave(), data);
    out.version = data.version;
    while (out.version < SAVE_VERSION && MIGRATIONS[out.version]) { MIGRATIONS[out.version](out); out.version++; }
    out.version = SAVE_VERSION;
    return out;
  } catch (e) { return null; }
}

/* createSave({ collect(data), onSaved(), onFailed(), seedLegacy(data) })
   - collect fills `data` from live game state right before every write.
   - seedLegacy runs only when NO save slot has ever existed, so the old
     scattered jcity.* keys (coins, gems, cape, nick, best bonk) carry over. */
export function createSave(opts) {
  opts = opts || {};
  var W = typeof window !== 'undefined' ? window : {};
  var LS = null;
  try { LS = W.localStorage || null; if (LS) { var probe = '__jcity_probe__'; LS.setItem(probe, '1'); LS.removeItem(probe); } } catch (e) { LS = null; }

  var data = defaultSave();
  var existed = false, freshStart = false;
  if (LS) {
    var rawP = null, rawB = null;
    try { rawP = LS.getItem(SAVE_KEY); rawB = LS.getItem(SAVE_BAK_KEY); } catch (e) {}
    existed = !!(rawP || rawB);
    data = parseSlot(rawP) || parseSlot(rawB) || null;
    if (!data) {
      data = defaultSave();
      if (existed) freshStart = true;           // slots existed but neither verified
      else if (opts.seedLegacy) { try { opts.seedLegacy(data); } catch (e) {} }
    }
  }

  var available = !!LS;
  var dirty = false, timer = 0, lastJson = '';
  var api = {
    data: data,
    freshStart: freshStart,
    get available() { return available; },
    markDirty: markDirty,
    flush: flush,
    reset: reset,
    dispose: dispose
  };

  function writeSlot(key, payload) {
    try {
      LS.setItem(key, payload);
      return LS.getItem(key) === payload;       // verify by reading it back
    } catch (e) { return false; }
  }

  function write() {
    if (!LS) { available = false; return false; }
    if (opts.collect) { try { opts.collect(data); } catch (e) {} }
    data.version = SAVE_VERSION;
    data.savedAt = Date.now();
    var payload = serialize(data);
    if (payload === lastJson && !dirty) return true;
    // older slot first, verify, then the other one: a tab closed mid-write
    // can never corrupt both slots.
    var a = 0, b = 0;
    try { var pa = parseSlot(LS.getItem(SAVE_KEY)); a = pa ? pa.savedAt || 0 : 0; } catch (e) {}
    try { var pb = parseSlot(LS.getItem(SAVE_BAK_KEY)); b = pb ? pb.savedAt || 0 : 0; } catch (e) {}
    var first = a <= b ? SAVE_KEY : SAVE_BAK_KEY;
    var second = first === SAVE_KEY ? SAVE_BAK_KEY : SAVE_KEY;
    var ok = writeSlot(first, payload);
    if (ok) ok = writeSlot(second, payload);
    if (ok) {
      dirty = false; lastJson = payload;
      if (opts.onSaved) { try { opts.onSaved(); } catch (e) {} }
    } else {
      available = false;
      if (opts.onFailed) { try { opts.onFailed(); } catch (e) {} }
    }
    return ok;
  }

  function markDirty() {
    dirty = true;
    if (timer) return;
    timer = setTimeout(function () { timer = 0; write(); }, 500);   // 500 ms debounce
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = 0; }
    if (dirty || heartbeatDue()) write();
  }

  var lastPosKey = '';
  function heartbeatDue() {
    // heartbeat writes when the collected state actually changed (walking
    // around moves the resume point, so this fires on real movement only)
    if (!opts.collect) return dirty;
    var probe = defaultSave();
    try { opts.collect(probe); } catch (e) { return dirty; }
    var key = JSON.stringify([probe.player && probe.player.pos, probe.player && probe.player.coins, probe.world && probe.world.favCar]);
    if (key !== lastPosKey) { lastPosKey = key; return true; }
    return dirty;
  }

  function reset() {
    if (!LS) return;
    try { LS.removeItem(SAVE_KEY); LS.removeItem(SAVE_BAK_KEY); } catch (e) {}
    lastJson = ''; dirty = false;
  }

  var heartbeat = setInterval(function () { if (heartbeatDue()) write(); }, 10000);
  function onVis() { try { if (W.document && W.document.hidden) flush(); } catch (e) {} }
  function onHide() { flush(); }
  if (W.addEventListener) {
    if (W.document) W.document.addEventListener('visibilitychange', onVis);
    W.addEventListener('pagehide', onHide);
    W.addEventListener('beforeunload', onHide);
  }
  function dispose() {
    clearInterval(heartbeat);
    if (timer) { clearTimeout(timer); timer = 0; }
    if (W.removeEventListener) {
      if (W.document) W.document.removeEventListener('visibilitychange', onVis);
      W.removeEventListener('pagehide', onHide);
      W.removeEventListener('beforeunload', onHide);
    }
  }

  return api;
}
