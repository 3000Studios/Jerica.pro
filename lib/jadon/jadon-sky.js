/* Jadon's City — Living Sky (Piece: sky).
   A continuous day cycle, a weather-event director and sky life, layered
   OVER the existing pieces instead of replacing them:

   - THE CLOCK replaces the old 3-snap applyTod(): keyframed sky presets
     (the original day / dusk / night values, plus new dawn and golden-hour
     keys) are blended smoothly all day long. Every frame the module writes
     sun / hemi / Sky-shader / fog / exposure and fans the continuous night
     factor out to the world, screens, peds, Dad and the car headlights —
     the exact fan-out applyTod used to do, now smooth. Streetlights and
     lit windows (world.setNight) and headlights therefore fade in at dusk
     instead of snapping. Cycle length is a setting; the sky can also be
     pinned to Day / Golden hour / Night for kids who prefer it.
   - THE DIRECTOR schedules weather as EVENTS on top of jadon-weather.js
     (which still does all the rendering): clear / cloudy / rain / fog, the
     rare THUNDERSTORM (the weather module's lightning + thunder, peds run
     for cover via PEDS.setWeather), snow whenever winter mode is on, and
     city-wide BUBBLE RAIN. Weather nudges driving grip (gripFactor(),
     honoured by stepCar's spec.grip) — slippery, never punishing.
   - SKY LIFE: a twinkling star dome + moon + shooting stars at night,
     a banner plane that flies a slow lap with rotating messages, bird
     flocks at dawn and dusk, and the world's cloud deck drifting on the
     wind, thickening as the weather clouds over.

   Performance: everything is pooled or instanced, update() allocates
   nothing, and the graphics governor sheds in order — shooting stars and
   the banner plane first, then birds, then bubble count — while the day
   cycle itself (the cheap part) always keeps running, on every tier.

   Pure helpers (keyframe blend, phase, director, grip) are exported for
   the headless tests in pieces/sky/test-sky.mjs. */
import * as THREE from 'three';
var T = THREE;

/* ================= the clock: keyframed sky presets =================
   Fields mirror the old TODS entries in jadon-city.js so the frame loop
   can consume frame() exactly like it consumed TODS[TOD_NAME]. Colours
   are hex ints; blendSkyAt lerps them per channel. Azimuth is the sun's
   compass bearing; overnight the same directional light plays the moon
   (dim blue, high elevation), exactly like the old night preset did. */
export var SKY_KEYS = [
  { h: 0.0,  elev: 38, azim: 140, sun: 0xa9c0ff, sunI: 0.8,  sky: 0x5a70b0, gnd: 0x22252f, hemiI: 0.9,  exp: 1.2,  fog: 0x0e1528, fogD: 0.0020, turb: 2, ray: 0.5, night: 1,    bloom: 0.8 },
  { h: 4.8,  elev: 38, azim: 150, sun: 0xa9c0ff, sunI: 0.8,  sky: 0x5a70b0, gnd: 0x22252f, hemiI: 0.9,  exp: 1.2,  fog: 0x0e1528, fogD: 0.0020, turb: 2, ray: 0.5, night: 1,    bloom: 0.8 },
  { h: 6.2,  elev: 1,  azim: 100, sun: 0xff9a7a, sunI: 0.7,  sky: 0x8fa3d8, gnd: 0x2c2c38, hemiI: 0.75, exp: 1.05, fog: 0x39466a, fogD: 0.0019, turb: 3, ray: 1.2, night: 0.85, bloom: 0.6 },
  { h: 7.2,  elev: 10, azim: 125, sun: 0xffc38a, sunI: 1.8,  sky: 0xbfd0f0, gnd: 0x4a4038, hemiI: 0.6,  exp: 0.95, fog: 0xd8c2b0, fogD: 0.0016, turb: 6, ray: 2.2, night: 0.25, bloom: 0.35 },
  { h: 9.5,  elev: 48, azim: 175, sun: 0xfff1dc, sunI: 2.8,  sky: 0xcfe0ff, gnd: 0x6a5a40, hemiI: 0.7,  exp: 0.92, fog: 0xc8d6e6, fogD: 0.0014, turb: 4, ray: 1.3, night: 0,    bloom: 0.12 },
  { h: 15.5, elev: 48, azim: 222, sun: 0xfff1dc, sunI: 2.8,  sky: 0xcfe0ff, gnd: 0x6a5a40, hemiI: 0.7,  exp: 0.92, fog: 0xc8d6e6, fogD: 0.0014, turb: 4, ray: 1.3, night: 0,    bloom: 0.12 },
  { h: 17.8, elev: 11, azim: 240, sun: 0xffb36b, sunI: 2.2,  sky: 0xc9a8cc, gnd: 0x453227, hemiI: 0.55, exp: 0.9,  fog: 0xe0b490, fogD: 0.0017, turb: 8, ray: 2.4, night: 0.3,  bloom: 0.45 },
  { h: 19.3, elev: 3,  azim: 250, sun: 0xffa66a, sunI: 1.9,  sky: 0xb09ad0, gnd: 0x3a2c32, hemiI: 0.5,  exp: 0.86, fog: 0xd0a890, fogD: 0.0018, turb: 9, ray: 2.6, night: 0.6,  bloom: 0.4 },
  { h: 20.4, elev: 20, azim: 275, sun: 0x93aee8, sunI: 0.85, sky: 0x66779f, gnd: 0x23242e, hemiI: 0.85, exp: 1.15, fog: 0x131c33, fogD: 0.0020, turb: 2, ray: 0.6, night: 0.95, bloom: 0.75 },
  { h: 21.5, elev: 38, azim: 320, sun: 0xa9c0ff, sunI: 0.8,  sky: 0x5a70b0, gnd: 0x22252f, hemiI: 0.9,  exp: 1.2,  fog: 0x0e1528, fogD: 0.0020, turb: 2, ray: 0.5, night: 1,    bloom: 0.8 },
  { h: 24.0, elev: 38, azim: 140, sun: 0xa9c0ff, sunI: 0.8,  sky: 0x5a70b0, gnd: 0x22252f, hemiI: 0.9,  exp: 1.2,  fog: 0x0e1528, fogD: 0.0020, turb: 2, ray: 0.5, night: 1,    bloom: 0.8 }
];
var NUM_FIELDS = ['elev', 'azim', 'sunI', 'hemiI', 'exp', 'fogD', 'turb', 'ray', 'night', 'bloom'];
var COL_FIELDS = ['sun', 'sky', 'gnd', 'fog'];

function smooth(x) { return x * x * (3 - 2 * x); }
function lerp(a, b, t) { return a + (b - a) * t; }
function lerpHex(a, b, t) {
  var r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  var g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  var bl = Math.round(lerp(a & 255, b & 255, t));
  return (r << 16) | (g << 8) | bl;
}
export function newSkyFrame() {
  var f = {};
  NUM_FIELDS.forEach(function (k) { f[k] = 0; });
  COL_FIELDS.forEach(function (k) { f[k] = 0; });
  return f;
}
/* Blend the keyframes at `hours` (0..24) into `out` (see newSkyFrame).
   Pure: no THREE, no allocation when `out` is supplied. */
export function blendSkyAt(hours, out) {
  out = out || newSkyFrame();
  var h = ((hours % 24) + 24) % 24;
  var i = 0;
  while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1].h <= h) i++;
  var a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
  var t = smooth((h - a.h) / Math.max(0.0001, b.h - a.h));
  for (var n = 0; n < NUM_FIELDS.length; n++) { var k = NUM_FIELDS[n]; out[k] = lerp(a[k], b[k], t); }
  for (var c = 0; c < COL_FIELDS.length; c++) { var ck = COL_FIELDS[c]; out[ck] = lerpHex(a[ck], b[ck], t); }
  out.hours = h;
  return out;
}
export function phaseAt(hours) {
  var h = ((hours % 24) + 24) % 24;
  if (h < 5) return 'Night';
  if (h < 6.2) return 'Night';
  if (h < 7.2) return 'Dawn';
  if (h < 11) return 'Morning';
  if (h < 14.5) return 'Midday';
  if (h < 17.8) return 'Afternoon';
  if (h < 19.3) return 'Golden hour';
  if (h < 20.4) return 'Sunset';
  return 'Night';
}
/* Legacy 3-name time-of-day for the consumers that still ask (missions,
   the troll's isNight, traffic headlight mats). */
export function todNameFor(frame) {
  if (frame.night > 0.7) return 'night';
  if (frame.night > 0.28 || frame.elev < 9) return 'dusk';
  return 'day';
}
/* Anchor hours for the pinned sky modes + the T / time-button cycle. */
export var SKY_ANCHORS = { day: 10.2, dusk: 19.0, golden: 18.3, night: 22.2 };

/* ================= the weather director =================
   A small state machine that schedules weather as events. It never
   renders: it calls the weather module's set() for the classic kinds
   and runs bubble rain itself. Pure + injectable rng for the tests. */
export var WX_DUR = { clear: [90, 180], cloudy: [60, 120], rain: [60, 120], storm: [40, 80], snow: [90, 150], fog: [60, 110], bubbles: [45, 90] };
export var WX_NEXT = {
  clear:   [['cloudy', 0.48], ['clear', 0.20], ['rain', 0.14], ['fog', 0.10], ['bubbles', 0.08]],
  cloudy:  [['clear', 0.38], ['rain', 0.32], ['cloudy', 0.16], ['storm', 0.07], ['fog', 0.07]],
  rain:    [['cloudy', 0.42], ['clear', 0.28], ['storm', 0.22], ['rain', 0.08]],
  storm:   [['rain', 0.55], ['cloudy', 0.45]],
  snow:    [['cloudy', 0.45], ['clear', 0.30], ['snow', 0.25]],
  fog:     [['clear', 0.55], ['cloudy', 0.45]],
  bubbles: [['clear', 0.60], ['cloudy', 0.40]]
};
export var WX_ORDER = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog', 'bubbles'];
export function wxDuration(kind, rng) {
  var d = WX_DUR[kind] || WX_DUR.clear;
  return d[0] + rng() * (d[1] - d[0]);
}
export function wxPickNext(kind, rng, winter, bubbleReady) {
  var row = WX_NEXT[kind] || WX_NEXT.clear;
  var r = rng(), acc = 0, pick = row[row.length - 1][0];
  for (var i = 0; i < row.length; i++) { acc += row[i][1]; if (r <= acc) { pick = row[i][0]; break; } }
  if (pick === 'bubbles' && !bubbleReady) pick = 'cloudy';
  if (winter) { if (pick === 'rain' || pick === 'storm') pick = 'snow'; }
  return pick;
}
export function createWxDirector(rng) {
  rng = rng || Math.random;
  var ev = { kind: 'clear', dur: 0 };
  var d = {
    kind: 'clear', t: 0, dur: wxDuration('clear', rng), bubbleCd: 0,
    /* advance; returns the shared event object on a transition, else null */
    update: function (dt, winter) {
      d.t += dt;
      if (d.bubbleCd > 0) d.bubbleCd -= dt;
      if (d.t < d.dur) return null;
      var next = wxPickNext(d.kind, rng, winter, d.bubbleCd <= 0);
      if (next === 'bubbles') d.bubbleCd = 600;
      d.kind = next; d.t = 0; d.dur = wxDuration(next, rng);
      ev.kind = next; ev.dur = d.dur;
      return ev;
    },
    /* manual cycle (the G key): jump straight to the next kind in order */
    forceNext: function (winter) {
      var i = WX_ORDER.indexOf(d.kind);
      var next = WX_ORDER[(i + 1) % WX_ORDER.length];
      if (next === 'snow' && !winter) next = 'fog';
      if (next === 'bubbles') d.bubbleCd = 600;
      d.kind = next; d.t = 0; d.dur = wxDuration(next, rng);
      ev.kind = next; ev.dur = d.dur;
      return ev;
    },
    set: function (kind) {
      if (!WX_DUR[kind]) return null;
      d.kind = kind; d.t = 0; d.dur = wxDuration(kind, rng);
      if (kind === 'bubbles') d.bubbleCd = 600;
      ev.kind = kind; ev.dur = d.dur;
      return ev;
    }
  };
  return d;
}
/* Driving grip: wet streets and snow cover shave steering/accel a
   little. Floored at 0.62 — slippery is funny, uncontrollable is not. */
export function gripFor(wetness, snowCover) {
  var g = 1 - 0.22 * (wetness || 0) - 0.30 * (snowCover || 0);
  return g < 0.62 ? 0.62 : g > 1 ? 1 : g;
}

/* ================= sky life geometry ================= */
var STAR_VERT = [
  'attribute float phase;',
  'uniform float uTime;',
  'uniform float uOpacity;',
  'varying float vA;',
  'varying float vP;',
  'void main() {',
  '  vP = phase;',
  '  vA = uOpacity * (0.55 + 0.45 * sin(uTime * (0.7 + phase * 1.9) + phase * 43.7));',
  '  gl_PointSize = 1.1 + phase * 2.0;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}'
].join('\n');
var STAR_FRAG = [
  'varying float vA;',
  'varying float vP;',
  'void main() {',
  '  vec2 c = gl_PointCoord - 0.5;',
  '  float a = smoothstep(0.5, 0.05, length(c)) * vA;',
  '  if (a < 0.01) discard;',
  '  gl_FragColor = vec4(mix(vec3(0.82, 0.88, 1.0), vec3(1.0, 0.97, 0.88), vP), a);',
  '}'
].join('\n');

function rand(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function makeStars(count, seed) {
  var pos = new Float32Array(count * 3), ph = new Float32Array(count), r = rand(seed);
  for (var i = 0; i < count; i++) {
    var az = r() * Math.PI * 2, y = 0.06 + r() * 0.94, rxz = Math.sqrt(Math.max(0, 1 - y * y));
    pos[i * 3] = Math.cos(az) * rxz * 1020; pos[i * 3 + 1] = y * 1020; pos[i * 3 + 2] = Math.sin(az) * rxz * 1020;
    ph[i] = r();
  }
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('phase', new T.BufferAttribute(ph, 1));
  var m = new T.ShaderMaterial({
    vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false, fog: false,
    blending: T.AdditiveBlending, uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } }
  });
  var p = new T.Points(g, m);
  p.frustumCulled = false; p.renderOrder = 1;
  return p;
}
function makeMoonTexture() {
  var c = document.createElement('canvas'); c.width = c.height = 128;
  var g = c.getContext('2d');
  var gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,250,224,0.95)'); gr.addColorStop(0.32, 'rgba(255,246,208,0.9)');
  gr.addColorStop(0.42, 'rgba(214,226,255,0.28)'); gr.addColorStop(1, 'rgba(190,205,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(226,222,198,0.5)';
  g.beginPath(); g.arc(52, 52, 5, 0, 6.3); g.fill();
  g.beginPath(); g.arc(76, 70, 3.6, 0, 6.3); g.fill();
  g.beginPath(); g.arc(60, 82, 2.6, 0, 6.3); g.fill();
  var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
var BANNER_MSGS = ["JADON'S CITY!", 'BURGER BARN — NOW WITH SOAP!', 'WAY TO GO, JADON!', 'EAT YOUR VEGGIES (LATER)', 'HONK IF YOU LOVE PAINTBALL'];
function makeBannerTexture(msg) {
  var c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  var g = c.getContext('2d');
  g.fillStyle = '#fdfdff'; g.fillRect(0, 0, 1024, 128);
  g.strokeStyle = '#e33f7e'; g.lineWidth = 10; g.strokeRect(5, 5, 1014, 118);
  g.fillStyle = '#20306e'; g.font = '900 64px "Baloo 2", "Trebuchet MS", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(msg, 512, 68, 980);
  var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
function makeBirdGeo() {
  var g = new T.BufferGeometry();
  var v = new Float32Array([
    0, 0, 0.55, -1.15, 0.32, -0.35, 0, 0, -0.3,
    0, 0, 0.55, 0, 0, -0.3, 1.15, 0.32, -0.35
  ]);
  g.setAttribute('position', new T.BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

/* ================= the module ================= */
export function createSky(ctx, hooks) {
  hooks = hooks || {};
  var scene = ctx.scene, quality = ctx.quality || 'high';
  var low = quality === 'low', med = quality === 'medium';
  var settings = ctx.settings || {};
  var time = 0;

  /* ---- clock state ---- */
  var hours = ctx.initialHours != null ? ((ctx.initialHours % 24) + 24) % 24 : 10.2;
  var frame = blendSkyAt(hours, newSkyFrame());
  var lastNight = -1, lastPhase = '', lastMode = null;
  var anim = null;   // {from, to, t, dur} — a T-button fast-forward in flight
  var sunDir = ctx.sunDir || new T.Vector3(0, 1, 0);
  var bgColor = new T.Color(0x0a1024);
  var envApplied = undefined;   // last environment texture actually set (the HDR loads async)

  /* ---- sky-life objects (all pooled, built once) ---- */
  var group = new T.Group(); group.frustumCulled = false; scene.add(group);
  var stars = makeStars(low ? 500 : med ? 900 : 1400, 77);
  group.add(stars);
  var moon = new T.Mesh(new T.PlaneGeometry(110, 110), new T.MeshBasicMaterial({ map: makeMoonTexture(), transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: 0 }));
  moon.frustumCulled = false; moon.renderOrder = 1; group.add(moon);

  /* shooting stars: 3 pooled streaks */
  var meteors = [];
  for (var mi = 0; mi < 3; mi++) {
    var mg = new T.BufferGeometry();
    mg.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3));
    var mm = new T.LineBasicMaterial({ color: 0xd8e6ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    var ml = new T.Line(mg, mm); ml.frustumCulled = false; ml.visible = false; ml.renderOrder = 2;
    group.add(ml);
    meteors.push({ line: ml, t: -1, dur: 0.8, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
  }
  var meteorAt = 5 + Math.random() * 8;

  /* banner plane */
  var plane = new T.Group();
  {
    var pBody = new T.MeshStandardMaterial({ color: 0xff5a3c, roughness: 0.5, metalness: 0.15 });
    var pWhite = new T.MeshStandardMaterial({ color: 0xf4f6ff, roughness: 0.5, metalness: 0.1 });
    var fus = new T.Mesh(new T.CapsuleGeometry(0.42, 2.0, 3, 10), pBody); fus.rotation.x = Math.PI / 2; plane.add(fus);
    var wing = new T.Mesh(new T.BoxGeometry(4.6, 0.09, 0.9), pWhite); wing.position.set(0, 0.1, 0.25); plane.add(wing);
    var tail = new T.Mesh(new T.BoxGeometry(1.7, 0.08, 0.6), pWhite); tail.position.set(0, 0.18, -1.45); plane.add(tail);
    var fin = new T.Mesh(new T.BoxGeometry(0.08, 0.75, 0.6), pBody); fin.position.set(0, 0.45, -1.45); plane.add(fin);
    var bTex = makeBannerTexture(BANNER_MSGS[0]);
    var banner = new T.Mesh(new T.PlaneGeometry(15, 1.9), new T.MeshBasicMaterial({ map: bTex, side: T.DoubleSide, fog: false }));
    banner.position.set(0, 0, -8.6); plane.add(banner);
    plane.userData = { banner: banner, msg: 0 };
    plane.visible = false; scene.add(plane);
  }
  var flight = { active: false, a: 0, next: 45 + Math.random() * 60, R: 250, y: 92 };

  /* birds (instanced, one matrix pass when active) */
  var birdCount = low ? 0 : med ? 10 : 16;
  var birds = null, birdDummy = new T.Object3D();
  if (birdCount > 0) {
    birds = new T.InstancedMesh(makeBirdGeo(), new T.MeshBasicMaterial({ color: 0x272c38, side: T.DoubleSide }), birdCount);
    birds.frustumCulled = false; birds.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(birds);
  }

  /* bubble rain: instanced spheres in a box around the camera */
  var bubCount = low ? 70 : med ? 160 : 260;
  var bub = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8),
    new T.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0, envMapIntensity: 1.6 }), bubCount);
  bub.frustumCulled = false; bub.visible = false; bub.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(bub);
  var bubPos = new Float32Array(bubCount * 3), bubDat = new Float32Array(bubCount * 2);
  {
    var br = rand(99);
    for (var bi = 0; bi < bubCount; bi++) {
      bubPos[bi * 3] = (br() - 0.5) * 76; bubPos[bi * 3 + 1] = br() * 34; bubPos[bi * 3 + 2] = (br() - 0.5) * 76;
      bubDat[bi * 2] = 0.1 + br() * 0.24; bubDat[bi * 2 + 1] = br() * 6.28;
    }
  }
  var bubDummy = new T.Object3D();
  var bubbling = false, popAt = 1;

  /* ---- weather director state ---- */
  var director = createWxDirector(Math.random);
  var wxKind = 'clear';
  var pedWxAt = -1;
  var pedInfo = { rain: 0, storm: false };

  function gov() { return hooks.govLevel ? hooks.govLevel() : 0; }
  function toast(msg) { if (hooks.toast) hooks.toast(msg); }
  function sfx(name, o) { if (hooks.sfx) { try { hooks.sfx(name, o); } catch (e) { /* audio optional */ } } }

  function applyWeather(kind) {
    wxKind = kind;
    if (kind === 'bubbles') {
      if (ctx.weather) ctx.weather.set('cloudy');
      bubbling = true; bub.visible = true;
      toast('BUBBLE RAIN! The sky is blowing bubbles!');
      if (hooks.townEvent) hooks.townEvent('bubbles');
    } else {
      bubbling = false; bub.visible = false;
      if (ctx.weather) ctx.weather.set(kind);
      if (kind === 'storm') { toast('THUNDERSTORM! Everybody take cover!'); if (hooks.townEvent) hooks.townEvent('storm'); }
      if (kind === 'snow') toast('Snow day! Winter mode magic.');
    }
    pedWxAt = -1;   // push the new state to the peds on the next update
  }

  function anchorFor(name) { return SKY_ANCHORS[name] != null ? SKY_ANCHORS[name] : null; }
  function jumpTo(name) {
    var a = anchorFor(name);
    if (a == null) return;
    var from = hours, to = a;
    var dist = ((to - from) % 24 + 24) % 24;
    if (dist > 12) dist -= 24;               // shortest way around the clock
    anim = { from: from, to: from + dist, t: 0, dur: 1.1 };
  }

  var api = {
    update: function (dt, camPos) {
      dt = Math.min(dt || 0, 0.1);
      time += dt;
      var mode = settings.skyMode || 'cycle';
      /* ---- clock ---- */
      if (anim) {
        anim.t += dt;
        var k = anim.t >= anim.dur ? 1 : smooth(anim.t / anim.dur);
        hours = ((anim.from + (anim.to - anim.from) * k) % 24 + 24) % 24;
        if (k >= 1) anim = null;
      } else if (mode === 'cycle') {
        var len = (settings.dayLength || 12) * 60;
        hours = (hours + dt * 24 / len) % 24;
      } else if (mode !== lastMode) {
        var a = anchorFor(mode);
        if (a != null) hours = a;
      }
      lastMode = mode;
      blendSkyAt(hours, frame);
      /* ---- apply the frame ---- */
      var phi = T.MathUtils.degToRad(90 - frame.elev), th = T.MathUtils.degToRad(frame.azim);
      sunDir.setFromSphericalCoords(1, phi, th);
      if (ctx.sun) { ctx.sun.color.setHex(frame.sun); }
      if (ctx.hemi) { ctx.hemi.color.setHex(frame.sky); ctx.hemi.groundColor.setHex(frame.gnd); }
      if (ctx.renderer) ctx.renderer.toneMappingExposure = frame.exp;
      if (scene.fog) scene.fog.color.setHex(frame.fog);
      if (ctx.sky) {
        ctx.sky.visible = frame.night < 0.9;
        if (ctx.sky.visible) {
          var u = ctx.sky.material.uniforms;
          u.turbidity.value = frame.turb; u.rayleigh.value = frame.ray; u.sunPosition.value.copy(sunDir);
        }
      }
      var wantEnv = frame.night < 0.85 ? (ctx.envTex ? ctx.envTex() : null) : null;
      if (wantEnv !== envApplied) { envApplied = wantEnv; scene.environment = wantEnv; }
      scene.background = frame.night >= 0.9 ? bgColor : null;
      if (ctx.bloom) ctx.bloom.strength = frame.bloom * (ctx.bloomScale || 1);
      if (Math.abs(frame.night - lastNight) > 0.0015) {
        lastNight = frame.night;
        if (hooks.setNight) hooks.setNight(frame.night);
      }
      var ph = phaseAt(hours);
      if (ph !== lastPhase) { lastPhase = ph; if (hooks.label) hooks.label(ph); }
      /* ---- director ---- */
      var ev = director.update(dt, !!settings.winter);
      if (ev) applyWeather(ev.kind);
      if (ctx.weather && time - pedWxAt > 0.25) {
        pedWxAt = time;
        pedInfo.rain = ctx.weather.rain || 0;
        pedInfo.storm = wxKind === 'storm';
        if (hooks.setPedWeather) hooks.setPedWeather(pedInfo);
      }
      /* ---- sky life ---- */
      group.position.copy(camPos);
      stars.material.uniforms.uTime.value = time;
      var cloud = ctx.weather ? ctx.weather.cloudiness : 0;
      stars.material.uniforms.uOpacity.value = frame.night * (1 - cloud * 0.75);
      stars.visible = frame.night > 0.03;
      moon.material.opacity = frame.night * (1 - cloud * 0.6);
      moon.visible = moon.material.opacity > 0.02;
      if (moon.visible) { moon.position.copy(sunDir).multiplyScalar(1000); moon.lookAt(0, 0, 0); }
      /* shooting stars */
      var gl = gov();
      if (frame.night > 0.6 && gl < 3) {
        meteorAt -= dt;
        if (meteorAt <= 0) {
          meteorAt = 5 + Math.random() * 11;
          for (var m = 0; m < meteors.length; m++) if (meteors[m].t < 0) {
            var mt = meteors[m];
            mt.t = 0; mt.dur = 0.6 + Math.random() * 0.5;
            var az = Math.random() * Math.PI * 2;
            mt.x = Math.cos(az) * 700; mt.z = Math.sin(az) * 700; mt.y = 380 + Math.random() * 320;
            mt.vx = (Math.random() - 0.5) * 520; mt.vz = (Math.random() - 0.5) * 520; mt.vy = -190 - Math.random() * 90;
            mt.line.visible = true;
            break;
          }
        }
      }
      for (var m2 = 0; m2 < meteors.length; m2++) {
        var mm2 = meteors[m2];
        if (mm2.t < 0) continue;
        mm2.t += dt;
        if (mm2.t >= mm2.dur) { mm2.t = -1; mm2.line.visible = false; continue; }
        var hx = mm2.x + mm2.vx * mm2.t, hy = mm2.y + mm2.vy * mm2.t, hz = mm2.z + mm2.vz * mm2.t;
        var pa = mm2.line.geometry.getAttribute('position'), arr = pa.array;
        arr[0] = hx; arr[1] = hy; arr[2] = hz;
        arr[3] = hx - mm2.vx * 0.09; arr[4] = hy - mm2.vy * 0.09; arr[5] = hz - mm2.vz * 0.09;
        pa.needsUpdate = true;
        mm2.line.material.opacity = Math.sin(Math.PI * mm2.t / mm2.dur) * 0.9;
      }
      /* clouds drift + thicken with the weather (world owns their colour) */
      if (ctx.clouds) {
        var wind = ctx.weather ? ctx.weather.wind : 0.1;
        ctx.clouds.position.x = ((time * (1.2 + wind * 5)) % 80) - 40;
        ctx.clouds.position.z = Math.sin(time * 0.011) * 14;
        if (ctx.clouds.material) ctx.clouds.material.opacity = 0.45 + cloud * 0.5;
      }
      /* banner plane: daylight laps only, never in a storm */
      if (!flight.active) {
        flight.next -= dt;
        if (flight.next <= 0 && frame.night < 0.35 && wxKind !== 'storm' && gl < 2) {
          flight.active = true; flight.a = Math.random() * Math.PI * 2;
          var ud = plane.userData;
          ud.msg = (ud.msg + 1) % BANNER_MSGS.length;
          var old = ud.banner.material.map;
          ud.banner.material.map = makeBannerTexture(BANNER_MSGS[ud.msg]);
          if (old) old.dispose();
          plane.visible = true;
        }
      } else {
        flight.a += dt * 26 / flight.R;
        if (flight.a > Math.PI * 2 + 1.2) { flight.active = false; plane.visible = false; flight.next = 120 + Math.random() * 120; }
        else {
          plane.position.set(Math.cos(flight.a) * flight.R, flight.y + Math.sin(time * 0.7) * 2.5, Math.sin(flight.a) * flight.R);
          plane.rotation.y = -flight.a;
          plane.rotation.z = 0.06;
          plane.userData.banner.rotation.x = Math.sin(time * 2.2) * 0.05;
        }
      }
      /* birds at dawn + dusk */
      if (birds) {
        var bw = 0;
        if (hours > 5.8 && hours < 9.5) bw = Math.min(1, (hours - 5.8) / 0.7, (9.5 - hours) / 0.7);
        else if (hours > 16.5 && hours < 20.2) bw = Math.min(1, (hours - 16.5) / 0.7, (20.2 - hours) / 0.7);
        if (gl >= 3) bw = 0;
        birds.visible = bw > 0.02;
        if (birds.visible) {
          var cx = Math.sin(time * 0.021) * 180, cz = Math.cos(time * 0.017) * 180, cy = 46 + Math.sin(time * 0.11) * 6;
          var hd = Math.atan2(Math.cos(time * 0.021) * 0.021 * 180, -Math.sin(time * 0.017) * 0.017 * 180);
          for (var b = 0; b < birdCount; b++) {
            var back = (b >> 1) + 1, side = b === 0 ? 0 : (b % 2 ? -1 : 1);
            var lx = side * back * 2.3, lz = -back * 2.7;
            birdDummy.position.set(cx + Math.cos(hd) * lx + Math.sin(hd) * lz, cy + Math.sin(time * 2.1 + b * 1.3) * 0.6, cz - Math.sin(hd) * lx + Math.cos(hd) * lz);
            birdDummy.rotation.set(0, hd, Math.sin(time * 9 + b * 1.3) * 0.45);
            birdDummy.scale.setScalar(bw);
            birdDummy.updateMatrix();
            birds.setMatrixAt(b, birdDummy.matrix);
          }
          birds.instanceMatrix.needsUpdate = true;
        }
      }
      /* bubble rain */
      if (bubbling) {
        var n = gl >= 3 ? (bubCount >> 1) : bubCount;
        for (var q = 0; q < n; q++) {
          var y = bubPos[q * 3 + 1] - (0.55 + bubDat[q * 2]) * dt * 1.6;
          if (y < 0) y += 34;
          bubPos[q * 3 + 1] = y;
          var wx2 = bubPos[q * 3] - camPos.x, wz2 = bubPos[q * 3 + 2] - camPos.z;
          if (wx2 > 38) bubPos[q * 3] -= 76; else if (wx2 < -38) bubPos[q * 3] += 76;
          if (wz2 > 38) bubPos[q * 3 + 2] -= 76; else if (wz2 < -38) bubPos[q * 3 + 2] += 76;
          bubDummy.position.set(bubPos[q * 3] + Math.sin(time * 0.9 + bubDat[q * 2 + 1]) * 0.5, camPos.y + y - 4, bubPos[q * 3 + 2]);
          bubDummy.scale.setScalar(bubDat[q * 2]);
          bubDummy.rotation.set(0, 0, 0);
          bubDummy.updateMatrix();
          bub.setMatrixAt(q, bubDummy.matrix);
        }
        bub.count = n;
        bub.instanceMatrix.needsUpdate = true;
        popAt -= dt;
        if (popAt <= 0) { popAt = 0.4 + Math.random() * 1.1; sfx('bubblepop', { vol: 0.22 }); }
      }
    },
    frame: function () { return frame; },
    hours: function () { return hours; },
    setHours: function (h) { hours = ((h % 24) + 24) % 24; blendSkyAt(hours, frame); },
    jumpTo: jumpTo,
    cyclePhase: function () {
      var anchors = [SKY_ANCHORS.day, SKY_ANCHORS.golden, SKY_ANCHORS.night];
      for (var i = 0; i < anchors.length; i++) if (hours < anchors[i] - 0.3) { jumpTo(i === 0 ? 'day' : i === 1 ? 'golden' : 'night'); return; }
      jumpTo('day');
    },
    todName: function () { return todNameFor(frame); },
    phase: function () { return phaseAt(hours); },
    nightK: function () { return frame.night; },
    weatherKind: function () { return wxKind; },
    setWeather: function (kind) { var ev = director.set(kind); if (ev) applyWeather(ev.kind); },
    cycleWeather: function () { var ev = director.forceNext(!!settings.winter); if (ev) applyWeather(ev.kind); },
    /* content2's living-town scheduler (or any other system) can ask the
       sky for a bubble-rain event; the director's cooldown still applies
       through forceNext-free direct set — callers should treat this as a
       special occasion, not a loop. */
    requestBubbles: function () { var ev = director.set('bubbles'); if (ev) applyWeather('bubbles'); },
    gripFactor: function () { return gripFor(ctx.weather ? ctx.weather.wetness : 0, ctx.weather ? ctx.weather.snowCover : 0); },
    dispose: function () {
      scene.remove(group); scene.remove(plane); scene.remove(bub);
      if (birds) scene.remove(birds);
      group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      plane.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      bub.geometry.dispose(); bub.material.dispose();
      if (birds) { birds.geometry.dispose(); birds.material.dispose(); }
    }
  };
  /* start from the saved weather kind if the core had one */
  if (ctx.initialWeather && WX_DUR[ctx.initialWeather]) { director.set(ctx.initialWeather); wxKind = ctx.initialWeather; if (ctx.weather) ctx.weather.set(ctx.initialWeather === 'bubbles' ? 'cloudy' : ctx.initialWeather); if (ctx.initialWeather === 'bubbles') { bubbling = true; bub.visible = true; } }
  return api;
}
