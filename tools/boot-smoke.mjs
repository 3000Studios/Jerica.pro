/* Headless boot smoke test for Jerica's City (release gate — Train 0).
 *
 * Boots the real /game/ page path in Node with DOM / WebGL / WebAudio
 * stubs: runs assets/jerica/site.js (the page's classic script), then
 * imports game/game-page.js with ?play=1 in the location, so start()
 * fires exactly as a deep link does and dynamically imports
 * /game/jerica-game.js?v=6, which boots on import. Pumps 150+ animation
 * frames and fails if:
 *   - any import in the boot path throws, or the dynamic game import
 *     fails (game-page.js then shows #err via showImportError),
 *   - any frame callback throws, or the game loop stops early,
 *   - the game's error screen (#err) is shown,
 *   - any unhandled rejection / uncaught exception fires,
 *   - the game reports frame errors (G.errors > 0), a feature module
 *     fails to init ([p3-06] warning), or a module update fails,
 *   - the live game state, its save, or a core subsystem handle
 *     (audio/radio, graphics, dad, webs, climb, puppy, phone) is dead.
 *
 * Run:  node tools/boot-smoke.mjs        (exit 0 = boot OK)
 * Run it after EVERY merge, before any push to main (docs/operations.md).
 *
 * REAL-DOM RULE (ported from the Jadon gate, hotfix 2026-12-05): the
 * stub's getElementById resolves ONLY the ids actually present in the
 * shipped game/index.html (parsed at startup), plus elements the game
 * itself creates and appends at runtime. Any other id returns null —
 * exactly like a browser. A lenient stub that auto-creates elements
 * once let a dead game pass the gate on Jadon's site; guarded lookups
 * that legitimately probe for optional elements still work — they get
 * null and take their guarded path, as in a browser. */
import { register } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

register('./boot-smoke-hooks.mjs', import.meta.url);

var ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
var failures = [];

/* -------- the real page's element set (see REAL-DOM RULE above) -------- */
var gameHtml = fs.readFileSync(path.join(ROOT, 'game/index.html'), 'utf8');
var REAL_IDS = new Set();
var REAL_HIDDEN = new Set();
for (var tagM of gameHtml.matchAll(/<[a-zA-Z][^>]*>/g)) {
  var idM = /id="([^"]+)"/.exec(tagM[0]);
  if (idM) {
    REAL_IDS.add(idM[1]);
    if (/\bhidden\b/.test(tagM[0])) REAL_HIDDEN.add(idM[1]);
  }
}
var nullLookups = [];

/* ---------------- storage ---------------- */
function memStorage() {
  var m = new Map();
  return {
    getItem: function (k) { return m.has(k) ? m.get(k) : null; },
    setItem: function (k, v) { m.set(k, String(v)); },
    removeItem: function (k) { m.delete(k); },
    clear: function () { m.clear(); },
    key: function (i) { return Array.from(m.keys())[i] || null; },
    get length() { return m.size; }
  };
}

/* ---------------- 2d canvas context ---------------- */
function imageData(w, h) {
  w = Math.max(1, w | 0); h = Math.max(1, h | 0);
  return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
}
var CTX2D = new Proxy({
  canvas: null,
  measureText: function () { return { width: 12 }; },
  getImageData: function (x, y, w, h) { return imageData(w, h); },
  createImageData: function (w, h) { return imageData(w && w.width || w, h); },
  createLinearGradient: function () { return { addColorStop: function () {} }; },
  createRadialGradient: function () { return { addColorStop: function () {} }; },
  createPattern: function () { return {}; }
}, {
  get: function (t, p) { if (p in t) return t[p]; return function () {}; },
  set: function () { return true; }
});

/* ---------------- WebGL context ---------------- */
var GL_ENUMS = { VERSION: 0x1F02, SCISSOR_BOX: 0x0C10, VIEWPORT: 0x0BA2, SHADING_LANGUAGE_VERSION: 0x8B8C };
var glTarget = {
  drawingBufferWidth: 1024, drawingBufferHeight: 768,
  getParameter: function (p) {
    if (p === 0x1F02) return 'WebGL 2.0';
    if (p === 0x8B8C) return 'WebGL GLSL ES 3.00';
    if (p === 0x0C10 || p === 0x0BA2) return new Int32Array([0, 0, 1024, 768]);
    return 4096;
  },
  getExtension: function () {
    return new Proxy({}, {
      get: function (t, p) { if (p in t) return t[p]; return function () { return {}; }; },
      set: function () { return true; }
    });
  },
  getSupportedExtensions: function () { return []; },
  getShaderPrecisionFormat: function () { return { rangeMin: 127, rangeMax: 127, precision: 23 }; },
  getProgramParameter: function () { return true; },
  getShaderParameter: function () { return true; },
  getError: function () { return 0; },
  checkFramebufferStatus: function () { return 0x8CD5; },
  getUniformLocation: function () { return {}; },
  getAttribLocation: function () { return 0; },
  getProgramInfoLog: function () { return ''; },
  getShaderInfoLog: function () { return ''; },
  getActiveUniform: function () { return { name: 'u', type: 0x1406, size: 1 }; },
  getActiveAttrib: function () { return { name: 'a', type: 0x1406, size: 1 }; }
};
var GL = new Proxy(glTarget, {
  get: function (t, p) {
    if (p in t) return t[p];
    if (typeof p === 'string' && GL_ENUMS[p] !== undefined) return GL_ENUMS[p];
    if (typeof p === 'string' && /^[A-Z][A-Z0-9_]*$/.test(p)) return 0x1000 + p.length * 7 % 0x7000;
    return function () { return {}; };
  },
  set: function () { return true; }
});

/* ---------------- DOM elements ---------------- */
function El(tag) {
  this.tagName = String(tag || 'div').toUpperCase();
  this.children = [];
  this.style = {};
  this.dataset = {};
  this.hidden = false;
  this.textContent = '';
  this.value = '';
  this.checked = false;
  this.disabled = false;
  this.parentNode = null;
  this.width = 0; this.height = 0;
  this.clientWidth = 1024; this.clientHeight = 768;
  this.currentTime = 0; this.duration = 0; this.paused = true; this.muted = true; this.loop = false;
  this.readyState = 4; this.videoWidth = 320; this.videoHeight = 180;
  this._listeners = {};
  var self = this;
  this.classList = {
    _s: new Set(),
    add: function () { for (var i = 0; i < arguments.length; i++) this._s.add(arguments[i]); },
    remove: function () { for (var i = 0; i < arguments.length; i++) this._s.delete(arguments[i]); },
    toggle: function (c, f) { if (f === undefined) f = !this._s.has(c); if (f) this._s.add(c); else this._s.delete(c); return f; },
    contains: function (c) { return this._s.has(c); }
  };
  Object.defineProperty(this, 'innerHTML', {
    get: function () { return self._html || ''; },
    set: function (v) { self._html = String(v); }
  });
  Object.defineProperty(this, 'src', {
    get: function () { return self._src || ''; },
    set: function (v) {
      self._src = v;
      var ls = (self._listeners.load || []).slice();
      queueMicrotask(function () {
        ls.forEach(function (f) { try { f({ type: 'load' }); } catch (e) {} });
        if (typeof self.onload === 'function') { try { self.onload({}); } catch (e) {} }
      });
    }
  });
}
El.prototype.appendChild = function (c) { this.children.push(c); c.parentNode = this; if (c && c.id && !byId.has(c.id)) byId.set(c.id, c); return c; };
El.prototype.append = function () { for (var i = 0; i < arguments.length; i++) this.appendChild(arguments[i]); };
El.prototype.removeChild = function (c) { var i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; };
El.prototype.insertBefore = function (c) { return this.appendChild(c); };
El.prototype.remove = function () {};
El.prototype.addEventListener = function (t, f) { (this._listeners[t] = this._listeners[t] || []).push(f); };
El.prototype.removeEventListener = function () {};
El.prototype.setAttribute = function (n, v) { if (n === 'id') { this.id = String(v); if (!byId.has(this.id)) byId.set(this.id, this); } };
El.prototype.getAttribute = function () { return null; };
El.prototype.hasAttribute = function () { return false; };
El.prototype.removeAttribute = function () {};
El.prototype.querySelector = function () { return new El('div'); };
El.prototype.querySelectorAll = function () { return []; };
El.prototype.getBoundingClientRect = function () { return { x: 0, y: 0, width: 1024, height: 768, top: 0, left: 0, right: 1024, bottom: 768 }; };
El.prototype.getContext = function (kind) { return kind === '2d' ? CTX2D : GL; };
El.prototype.play = function () { this.paused = false; return Promise.resolve(); };
El.prototype.pause = function () { this.paused = true; };
El.prototype.load = function () {};
El.prototype.click = function () {};
El.prototype.focus = function () {};
El.prototype.setPointerCapture = function () {};
El.prototype.releasePointerCapture = function () {};

var byId = new Map();
/* Prefill ONLY the elements the real page actually has. */
REAL_IDS.forEach(function (id) {
  var e = new El('div'); e.id = id;
  e.hidden = REAL_HIDDEN.has(id);
  e.parentNode = new El('div'); e.parentNode.parentNode = new El('div');
  byId.set(id, e);
});
var documentStub = {
  _isStub: true,
  hidden: false,
  readyState: 'complete',
  documentElement: new El('html'),
  body: new El('body'),
  head: new El('head'),
  fonts: { load: function () { return Promise.resolve([]); }, ready: Promise.resolve(), add: function () {} },
  getElementById: function (id) {
    /* Browser semantics: an id that is not in the real page (and was not
       created + appended by the game itself) returns null. */
    var hit = byId.get(id);
    if (!hit && nullLookups.indexOf(id) < 0) nullLookups.push(id);
    return hit || null;
  },
  createElement: function (tag) { return new El(tag); },
  createElementNS: function (ns, tag) { return new El(tag); },
  createTextNode: function (text) { return { nodeType: 3, textContent: String(text), parentNode: null }; },
  querySelector: function (sel) {
    /* '#id' selectors resolve against the real element set too. */
    var qm = /^#([A-Za-z0-9_-]+)$/.exec(String(sel));
    if (qm) return byId.get(qm[1]) || null;
    return new El('div');
  },
  querySelectorAll: function () { return []; },
  addEventListener: function () {},
  removeEventListener: function () {}
};
documentStub.documentElement.dataset = {};

/* ---------------- WebAudio ---------------- */
function audioParam() {
  return { value: 0, setValueAtTime: function () {}, linearRampToValueAtTime: function () {}, exponentialRampToValueAtTime: function () {}, setTargetAtTime: function () {}, cancelScheduledValues: function () {} };
}
function audioNode() {
  return {
    gain: audioParam(), frequency: audioParam(), Q: audioParam(), playbackRate: audioParam(), detune: audioParam(),
    connect: function () {}, disconnect: function () {}, start: function () {}, stop: function () {},
    buffer: null, loop: false, type: 'sine'
  };
}
function AudioContextStub() {
  this.state = 'running'; this.currentTime = 0; this.sampleRate = 44100;
  this.destination = audioNode(); this.listener = { setPosition: function () {}, setOrientation: function () {} };
}
AudioContextStub.prototype.createGain = audioNode;
AudioContextStub.prototype.createBufferSource = audioNode;
AudioContextStub.prototype.createOscillator = audioNode;
AudioContextStub.prototype.createBiquadFilter = audioNode;
AudioContextStub.prototype.createDynamicsCompressor = audioNode;
AudioContextStub.prototype.createPanner = audioNode;
AudioContextStub.prototype.createDelay = audioNode;
AudioContextStub.prototype.createConvolver = audioNode;
AudioContextStub.prototype.createAnalyser = function () { var n = audioNode(); n.getByteFrequencyData = function () {}; n.getFloatTimeDomainData = function () {}; n.fftSize = 2048; return n; };
AudioContextStub.prototype.createBuffer = function (ch, len) { return { numberOfChannels: ch, length: len, sampleRate: 44100, getChannelData: function () { return new Float32Array(len); } }; };
AudioContextStub.prototype.decodeAudioData = function () { return Promise.resolve({}); };
AudioContextStub.prototype.resume = function () { return Promise.resolve(); };
AudioContextStub.prototype.suspend = function () { return Promise.resolve(); };
AudioContextStub.prototype.close = function () { return Promise.resolve(); };

function AudioStub() { El.call(this, 'audio'); }
AudioStub.prototype = Object.create(El.prototype);

/* ---------------- window / globals ---------------- */
var rafQueue = [];
var nowMs = 0;
var G = globalThis;
G.window = G;
G.self = G;
G.document = documentStub;
G.localStorage = memStorage();
G.sessionStorage = memStorage();
G.innerWidth = 1024; G.innerHeight = 768; G.devicePixelRatio = 1;
G.addEventListener = function () {};
G.removeEventListener = function () {};
G.matchMedia = function () { return { matches: false, media: '', addEventListener: function () {}, removeEventListener: function () {}, addListener: function () {} }; };
/* ?play=1 is the deep link game-page.js auto-starts on — the smoke boots
   through that exact path. */
G.location = { href: 'https://jerica.pro/game/?play=1', origin: 'https://jerica.pro', pathname: '/game/', search: '?play=1', hash: '', reload: function () {} };
G.history = { pushState: function () {}, replaceState: function () {}, back: function () {} };
G.screen = { width: 1024, height: 768, orientation: { type: 'landscape-primary', angle: 0, addEventListener: function () {} } };
Object.defineProperty(G, 'navigator', { value: { userAgent: 'boot-smoke', maxTouchPoints: 0, getGamepads: function () { return []; }, language: 'en-US', onLine: true }, configurable: true });
G.requestAnimationFrame = function (cb) { rafQueue.push(cb); return rafQueue.length; };
G.cancelAnimationFrame = function () {};
G.Audio = AudioStub;
G.AudioContext = AudioContextStub;
G.webkitAudioContext = AudioContextStub;
G.Image = function () { return new El('img'); };
G.Worker = function () { return { postMessage: function () {}, addEventListener: function () {}, terminate: function () {} }; };
G.ProgressEvent = function (type, init) { this.type = type; init = init || {}; this.loaded = init.loaded || 0; this.total = init.total || 0; this.lengthComputable = !!init.lengthComputable; };
G.Event = function (type) { this.type = type; };
G.CustomEvent = function (type, init) { this.type = type; this.detail = init && init.detail; };
G.URL.createObjectURL = function () { return 'blob:stub'; };
G.URL.revokeObjectURL = function () {};
var RealRequest = G.Request;
G.Request = class extends RealRequest {
  constructor(input, init) {
    if (typeof input === 'string' && !/^[a-z][a-z0-9+.-]*:/i.test(input)) {
      input = new URL(input, 'https://jerica.pro/').href;
    }
    super(input, init);
  }
};
G.fetch = async function (url) {
  var p = typeof url === 'string' ? url : (url && url.url) || '';
  try { p = new URL(p, 'https://jerica.pro').pathname; } catch (e) {}
  var file = path.join(ROOT, decodeURIComponent(String(p).split('?')[0]));
  try {
    var buf = await fs.promises.readFile(file);
    return new Response(buf, { status: 200 });
  } catch (e) {
    return new Response('not found', { status: 404 });
  }
};

var asyncErrors = [];
process.on('unhandledRejection', function (e) { asyncErrors.push('unhandledRejection: ' + (e && e.message || e)); });
process.on('uncaughtException', function (e) { asyncErrors.push('uncaughtException: ' + (e && e.message || e)); });

var consoleErrors = [];
var realError = console.error;
console.error = function () {
  consoleErrors.push(Array.from(arguments).map(function (a) { return a && a.stack ? a.stack : String(a); }).join(' '));
  realError.apply(console, arguments);
};
var consoleWarns = [];
var realWarn = console.warn;
console.warn = function () {
  consoleWarns.push(Array.from(arguments).map(function (a) { return String(a); }).join(' '));
  realWarn.apply(console, arguments);
};

/* ---------------- boot through the real page path ---------------- */
var gameMod = null;
try {
  /* The page loads /assets/jerica/site.js as a classic deferred script
     before the game-page module; mirror that order here. */
  var vm = await import('node:vm');
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'assets/jerica/site.js'), 'utf8'), { filename: 'site.js' });
  /* game-page.js sees ?play=1 and start()s: reveals the shell and
     dynamically imports /game/jerica-game.js?v=6 (boots on import).
     Give that dynamic import time to land before inspecting. */
  await import(pathToFileURL(path.join(ROOT, 'game/game-page.js')).href + '?v=6');
  await new Promise(function (r) { setTimeout(r, 50); });
  /* Same module instance game-page.js loaded (same resolved URL): its
     exported boot() returns the live game state G. */
  gameMod = await import(pathToFileURL(path.join(ROOT, 'game/jerica-game.js')).href + '?v=6');
} catch (e) {
  failures.push('page boot path threw: ' + (e && e.stack || e));
}

/* ---------------- pump frames ---------------- */
var frameErrors = [];
var framesPumped = 0;
var deadline = Date.now() + 4000;
while (Date.now() < deadline) {
  await new Promise(function (r) { setTimeout(r, 10); });
  nowMs += 16.7;
  var batch = rafQueue.splice(0, rafQueue.length);
  for (var i = 0; i < batch.length; i++) {
    try { batch[i](nowMs); framesPumped++; } catch (e) { frameErrors.push(e && e.stack || String(e)); }
  }
}

/* ---------------- verdict ---------------- */
var errEl = byId.get('err');
if (errEl && errEl.hidden === false) {
  var errText = (errEl.textContent || '') + ' ' + errEl.children.map(function (c) { return c.textContent || ''; }).join(' ');
  failures.push('game error screen shown: ' + errText.replace(/\s+/g, ' ').slice(0, 200));
}
var loaderEl = byId.get('loader');
if (!loaderEl || !loaderEl.classList.contains('done')) {
  failures.push('loader never finished (boot did not reach "Ready!")');
}
var appEl = byId.get('app');
if (!appEl || appEl.hidden !== false) {
  failures.push('#app never revealed (boot did not complete)');
}
if (framesPumped < 150) failures.push('only ' + framesPumped + ' frames pumped (< 150 — game loop stalled or never started)');
if (frameErrors.length) failures.push('frame callback threw (' + frameErrors.length + 'x): ' + frameErrors[0]);
if (asyncErrors.length) failures.push('async errors (' + asyncErrors.length + 'x): ' + asyncErrors[0]);

var gameErrors = consoleErrors.filter(function (s) { return s.indexOf('[jerica-game]') >= 0 || s.indexOf('module update failed') >= 0; });
if (gameErrors.length) failures.push('game console errors (' + gameErrors.length + 'x): ' + gameErrors[0].slice(0, 300));
var p3Fails = consoleWarns.filter(function (s) { return s.indexOf('[p3-06]') >= 0; });
if (p3Fails.length) failures.push('feature module init failed (' + p3Fails.length + 'x): ' + p3Fails[0].slice(0, 300));

var live = null;
var subsystems = [];
if (gameMod && typeof gameMod.boot === 'function') {
  try { live = gameMod.boot(); } catch (e) { failures.push('boot() re-entry threw: ' + (e && e.message || e)); }
}
if (!live) failures.push('no live game state (jerica-game boot() returned nothing)');
else {
  if (!live.scene) failures.push('game state has no scene');
  if (!live.renderer) failures.push('game state has no renderer');
  if (!live.camera) failures.push('game state has no camera');
  if (live.errors > 0) failures.push('game loop recorded ' + live.errors + ' consecutive frame errors');
  if (!live.save) failures.push('game state has no save object');
  else {
    subsystems.push('save (v' + live.save.v + ', coins ' + live.save.coins + ')');
    /* Save subsystem must actually persist. */
    try {
      if (live.p3 && live.p3.ctx && typeof live.p3.ctx.persist === 'function') {
        live.p3.ctx.persist();
        var raw = G.localStorage.getItem(gameMod.SAVE_KEY);
        var parsed = raw ? JSON.parse(raw) : null;
        if (!parsed || typeof parsed.x !== 'number' || typeof parsed.z !== 'number') {
          failures.push('save persist did not write a valid save to localStorage');
        }
      } else {
        failures.push('save persist handle (ctx.persist) missing');
      }
    } catch (e) { failures.push('save persist threw: ' + (e && e.message || e)); }
  }
  var ctx = live.p3 && live.p3.ctx;
  if (!ctx) failures.push('feature-module ctx missing (initP306Modules never ran)');
  else {
    if (ctx.audio) subsystems.push('audio (SFX + 3000 Studios radio)');
    else failures.push('audio subsystem dead (ctx.audio is null)');
    if (ctx.graphics) subsystems.push('graphics/quality');
    else failures.push('graphics subsystem dead (ctx.graphics is null)');
    if (ctx.dad) subsystems.push('dad visits');
    else failures.push('dad subsystem dead (ctx.dad is null)');
    if (ctx.webs) subsystems.push('webs');
    else failures.push('webs subsystem dead (ctx.webs is null)');
    if (ctx.climb) subsystems.push('sky climb');
    else failures.push('climb subsystem dead (ctx.climb is null)');
    if (ctx.puppy) subsystems.push('puppy');
    else failures.push('puppy subsystem dead (ctx.puppy is null)');
    var mods = ctx.modules || {};
    ['apartment', 'shop', 'customize', 'phone'].forEach(function (name) {
      if (mods[name]) subsystems.push(name);
      else failures.push(name + ' module missing from ctx.modules');
    });
    if (Array.isArray(live.moduleUpdates) && live.moduleUpdates.length) {
      subsystems.push(live.moduleUpdates.length + ' per-frame module updates registered');
    } else {
      failures.push('no per-frame module updates registered');
    }
  }
}
if (G.__jericaMedia) subsystems.push('media status (__jericaMedia)');
else failures.push('window.__jericaMedia missing (media subsystem never initialised)');

if (nullLookups.length) {
  console.log('  note: getElementById returned null (browser-true) for: ' + nullLookups.join(', ') + ' — fine only where the caller guards the result');
}
if (failures.length) {
  console.log('BOOT SMOKE: FAIL');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
console.log('BOOT SMOKE: PASS — booted via game-page.js ?play=1 path, ' + framesPumped + ' frames pumped, no error screen');
console.log('  subsystems live: ' + subsystems.join(' · '));
process.exit(0);
