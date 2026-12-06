/* Jadon's City weather (2026-12-02).
   clear / cloudy / rain / storm / snow / fog, blended smoothly over ~3 s.
   Rain and snow are GPU-animated instanced quads: every drop is one instance
   with a random home inside a box around the camera; the vertex shader moves
   it with time + wind and wraps it with mod() so the box follows the camera
   with zero per-frame CPU work and no popping. Storms add lightning (a
   jagged ribbon bolt + a light flash hook + delayed thunder).
   Never touches scene.background/environment: only fog, a `light` dimmer the
   core multiplies into the sun, a flash boost on ambient/hemi lights, and the
   particles. */
import * as THREE from 'three';
var T = THREE;

export var WEATHER_KINDS = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog'];

/* target parameters per kind */
var PRESET = {
  clear:  { rain: 0,    snow: 0, fog: 0,    light: 1,    wind: 0.08, cloud: 0,    bolts: 0 },
  cloudy: { rain: 0,    snow: 0, fog: 0.12, light: 0.78, wind: 0.25, cloud: 0.7,  bolts: 0 },
  rain:   { rain: 0.75, snow: 0, fog: 0.3,  light: 0.66, wind: 0.35, cloud: 0.85, bolts: 0 },
  storm:  { rain: 1,    snow: 0, fog: 0.42, light: 0.52, wind: 0.9,  cloud: 1,    bolts: 1 },
  snow:   { rain: 0,    snow: 1, fog: 0.35, light: 0.8,  wind: 0.22, cloud: 0.75, bolts: 0 },
  fog:    { rain: 0,    snow: 0, fog: 1,    light: 0.72, wind: 0.05, cloud: 0.55, bolts: 0 }
};
var KEYS = ['rain', 'snow', 'fog', 'light', 'wind', 'cloud', 'bolts'];
var BLEND_S = 3;

var VERT = [
  'attribute vec3 offset;',
  'attribute float rnd;',
  'uniform float uTime;',
  'uniform vec3 uCam;',
  'uniform vec3 uBox;',
  'uniform float uSpeed;',
  'uniform vec2 uWind;',
  'uniform float uLen;',
  'uniform float uWidth;',
  'uniform float uSnow;',
  'varying float vA;',
  'varying vec2 vUv;',
  'void main() {',
  '  float sp = uSpeed * (0.75 + 0.5 * rnd);',
  '  vec3 p = offset;',
  '  p.y -= uTime * sp;',
  '  p.xz += uWind * uTime * (0.8 + 0.4 * rnd);',
  '  if (uSnow > 0.5) {',
  '    p.x += sin(uTime * 1.3 + rnd * 40.0) * 0.7;',
  '    p.z += cos(uTime * 1.07 + rnd * 31.0) * 0.7;',
  '  }',
  '  vec3 rel = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;',
  '  vec3 wp = uCam + rel;',
  '  vec3 vel = normalize(vec3(uWind.x, -sp, uWind.y));',
  '  vec3 toCam = normalize(cameraPosition - wp);',
  '  vec3 side;',
  '  vec3 upv;',
  '  if (uSnow > 0.5) {',
  '    side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));',
  '    upv = cross(toCam, side);',
  '  } else {',
  '    side = normalize(cross(vel, toCam));',
  '    upv = vel;',
  '  }',
  '  vec3 pos = wp + side * position.x * uWidth * (0.7 + 0.6 * rnd) + upv * position.y * uLen;',
  '  float dh = length(rel.xz);',
  '  float d = length(rel);',
  '  vA = (1.0 - smoothstep(uBox.x * 0.32, uBox.x * 0.5, dh)) * smoothstep(0.6, 2.5, d) * (1.0 - smoothstep(uBox.y * 0.36, uBox.y * 0.5, abs(rel.y)));',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);',
  '}'
].join('\n');

var FRAG = [
  'uniform vec3 uColor;',
  'uniform float uAlpha;',
  'uniform float uSnow;',
  'varying float vA;',
  'varying vec2 vUv;',
  'void main() {',
  '  float a;',
  '  if (uSnow > 0.5) {',
  '    float r = length(vUv - 0.5) * 2.0;',
  '    a = smoothstep(1.0, 0.35, r);',
  '  } else {',
  '    float x = abs(vUv.x - 0.5) * 2.0;',
  '    a = (1.0 - x * x) * smoothstep(0.0, 0.35, vUv.y) * (0.45 + 0.55 * vUv.y);',
  '  }',
  '  a *= vA * uAlpha;',
  '  if (a < 0.01) discard;',
  '  gl_FragColor = vec4(uColor, a);',
  '}'
].join('\n');

function rand(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function makeField(count, box, seed, o) {
  var quad = new T.PlaneGeometry(1, 1);
  quad.translate(0, o.snow ? 0 : 0.5, 0);
  var g = new T.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('uv', quad.getAttribute('uv'));
  var off = new Float32Array(count * 3), rn = new Float32Array(count), r = rand(seed);
  for (var i = 0; i < count; i++) {
    off[i * 3] = (r() - 0.5) * box.x; off[i * 3 + 1] = (r() - 0.5) * box.y; off[i * 3 + 2] = (r() - 0.5) * box.z;
    rn[i] = r();
  }
  g.setAttribute('offset', new T.InstancedBufferAttribute(off, 3));
  g.setAttribute('rnd', new T.InstancedBufferAttribute(rn, 1));
  g.instanceCount = 0;
  var mat = new T.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: false,
    side: T.DoubleSide,
    uniforms: {
      uTime: { value: 0 }, uCam: { value: new T.Vector3() }, uBox: { value: box.clone() },
      uSpeed: { value: o.speed }, uWind: { value: new T.Vector2() }, uLen: { value: o.len }, uWidth: { value: o.width },
      uSnow: { value: o.snow ? 1 : 0 }, uColor: { value: new T.Color(o.color) }, uAlpha: { value: 0 }
    }
  });
  var mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false;
  mesh.userData.max = count;
  return mesh;
}

/* lightning bolt ribbon: fixed vertex budget, rewritten in place per strike */
var BOLT_PTS = 14, BOLT_BR = 6;   // main channel points + one branch
function makeBolt() {
  var segs = (BOLT_PTS - 1) + (BOLT_BR - 1);
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(segs * 6 * 3), 3));
  var m = new T.Mesh(g, new T.MeshBasicMaterial({ color: 0xdfe9ff, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false, toneMapped: false }));
  m.frustumCulled = false; m.visible = false; m.renderOrder = 6;
  return m;
}

export function createWeather(ctx, opts) {
  opts = opts || {};
  var scene = ctx.scene, low = ctx.quality === 'low', med = ctx.quality === 'medium';
  var BOX = new T.Vector3(60, 40, 60);
  var rainMesh = makeField(low ? 2600 : med ? 5500 : 9000, BOX, 11, { speed: 22, len: 0.75, width: 0.022, color: 0xbcd0e6 });
  var snowMesh = makeField(low ? 1400 : med ? 3000 : 5000, BOX, 23, { speed: 1.6, len: 0.09, width: 0.09, color: 0xffffff, snow: true });
  var bolt = makeBolt();
  scene.add(rainMesh); scene.add(snowMesh); scene.add(bolt);

  var cur = {}, from = {}, to = {};
  var kind = opts.initial && PRESET[opts.initial] ? opts.initial : 'clear';
  KEYS.forEach(function (k) { cur[k] = from[k] = to[k] = PRESET[kind][k]; });
  var blendT = 1;
  var wet = 0, snowCover = 0, time = 0, flash = 0, flashT = -1, nextStrike = 6, thunderAt = -1, thunderVol = 1;
  var windAng = Math.random() * Math.PI * 2;
  var flashCbs = [];
  var lastRainA = -1, lastWindA = -1;
  var tmpCam = new T.Vector3();
  var boltDir = new T.Vector3(), boltBase = new T.Vector3();

  /* fog bookkeeping: remember the core's base value; if the core changes it
     (time of day) we notice because it no longer equals what we wrote */
  var fogBase = null, fogWritten = null;
  function applyFog(k) {
    var f = scene.fog;
    if (opts.manageFog === false) return;
    if (!f) {
      if (k < 0.01) return;
      f = scene.fog = new T.FogExp2(0xb7c2cf, 0.0016);
      fogBase = null;
    }
    if (f.isFogExp2) {
      if (fogBase === null || Math.abs(f.density - fogWritten) > 1e-7) fogBase = f.density;
      var d = fogBase * (1 + k * 9) + k * 0.004;
      f.density = d; fogWritten = d;
    } else if (f.isFog) {
      if (fogBase === null || !fogWritten || Math.abs(f.far - fogWritten.far) > 1e-4 || Math.abs(f.near - fogWritten.near) > 1e-4) fogBase = { near: f.near, far: f.far };
      var nf = Math.max(1, fogBase.near * (1 - 0.92 * k)), ff = Math.max(nf + 20, fogBase.far * (1 - 0.82 * k));
      f.near = nf; f.far = ff; fogWritten = { near: nf, far: ff };
    }
  }

  /* flash boost on ambient / hemisphere lights; same "did the core reset it" trick */
  var flashLights = null;
  function findLights() {
    flashLights = [];
    var list = opts.flashLights;
    if (list && list.length) { list.forEach(function (l) { flashLights.push({ l: l, w: null, b: 0 }); }); return; }
    scene.traverse(function (o) { if (o.isHemisphereLight || o.isAmbientLight) flashLights.push({ l: o, w: null, b: 0 }); });
  }
  function applyFlash(k) {
    if (!flashLights) findLights();
    for (var i = 0; i < flashLights.length; i++) {
      var e = flashLights[i], L = e.l;
      var base = (e.w !== null && Math.abs(L.intensity - e.w) < 1e-6) ? L.intensity - e.b : L.intensity;
      var boost = k * (1.6 + base * 2.5);
      L.intensity = base + boost; e.w = L.intensity; e.b = boost;
    }
  }

  function smooth(x) { return x * x * (3 - 2 * x); }

  function set(k, instant) {
    if (!PRESET[k]) return kind;
    kind = k;
    KEYS.forEach(function (key) { from[key] = cur[key]; to[key] = PRESET[k][key]; });
    blendT = instant ? 1 : 0;
    if (instant) KEYS.forEach(function (key) { cur[key] = to[key]; });
    if (k === 'storm') nextStrike = Math.min(nextStrike, 2.5 + Math.random() * 2);
    return kind;
  }
  function cycle() {
    var i = WEATHER_KINDS.indexOf(kind);
    return set(WEATHER_KINDS[(i + 1) % WEATHER_KINDS.length]);
  }

  function strike(camPos) {
    // bolt 120..260 m away in a random direction, top in the clouds
    var a = Math.random() * Math.PI * 2, dist = 120 + Math.random() * 140;
    boltBase.set(camPos.x + Math.sin(a) * dist, 0, camPos.z + Math.cos(a) * dist);
    var top = 150 + Math.random() * 60;
    boltDir.set(Math.cos(a), 0, -Math.sin(a));        // ribbon width axis, perpendicular to view line
    var pos = bolt.geometry.getAttribute('position'), arr = pos.array, w = 1.1 + Math.random() * 0.8;
    var px = 0, pz = 0, py = top, vi = 0;
    var main = [];
    for (var i = 0; i < BOLT_PTS; i++) {
      main.push([boltBase.x + px, i === BOLT_PTS - 1 ? 0 : Math.max(0, py), boltBase.z + pz]);
      py -= top / (BOLT_PTS - 1) * (0.7 + Math.random() * 0.6);
      px += (Math.random() - 0.5) * 18; pz += (Math.random() - 0.5) * 18;
    }
    var bi = 3 + Math.floor(Math.random() * 4), br = [main[bi].slice()];
    var bx = br[0][0], by = br[0][1], bz = br[0][2], sgn = Math.random() < 0.5 ? -1 : 1;
    for (var j = 1; j < BOLT_BR; j++) { bx += sgn * (5 + Math.random() * 10); by -= 8 + Math.random() * 12; bz += (Math.random() - 0.5) * 10; br.push([bx, by, bz]); }
    function ribbon(pts, width) {
      for (var s = 0; s < pts.length - 1; s++) {
        var p0 = pts[s], p1 = pts[s + 1], w0 = width * (1 - s / pts.length * 0.5), w1 = width * (1 - (s + 1) / pts.length * 0.5);
        var q = [
          p0[0] - boltDir.x * w0, p0[1], p0[2] - boltDir.z * w0, p0[0] + boltDir.x * w0, p0[1], p0[2] + boltDir.z * w0, p1[0] + boltDir.x * w1, p1[1], p1[2] + boltDir.z * w1,
          p0[0] - boltDir.x * w0, p0[1], p0[2] - boltDir.z * w0, p1[0] + boltDir.x * w1, p1[1], p1[2] + boltDir.z * w1, p1[0] - boltDir.x * w1, p1[1], p1[2] - boltDir.z * w1
        ];
        for (var t = 0; t < 18; t++) arr[vi++] = q[t];
      }
    }
    ribbon(main, w); ribbon(br, w * 0.55);
    pos.needsUpdate = true;
    bolt.visible = true;
    flashT = 0;
    thunderAt = time + 0.3 + Math.random() * 1.7;
    thunderVol = 1 - (dist - 120) / 200;
    for (var c = 0; c < flashCbs.length; c++) { try { flashCbs[c]({ dir: a, dist: dist, x: boltBase.x, z: boltBase.z }); } catch (e) { /* listener error */ } }
  }

  var api = {
    set: set,
    cycle: cycle,
    update: function (dt, camPos) {
      dt = Math.min(dt || 0, 0.1);
      time += dt;
      camPos = camPos || (ctx.camera ? ctx.camera.getWorldPosition(tmpCam) : tmpCam);
      // blend
      if (blendT < 1) {
        blendT = Math.min(1, blendT + dt / BLEND_S);
        var s = smooth(blendT);
        for (var i = 0; i < KEYS.length; i++) { var k = KEYS[i]; cur[k] = from[k] + (to[k] - from[k]) * s; }
      }
      // wetness / snow cover build up and dry slowly
      var wetT = Math.max(cur.rain, cur.snow * 0.35, cur.fog * 0.15);
      wet += (wetT - wet) * Math.min(1, dt * (wetT > wet ? 0.08 : 0.035));
      snowCover += (cur.snow - snowCover) * Math.min(1, dt * (cur.snow > snowCover ? 0.05 : 0.03));
      // wind direction drifts slowly
      windAng += Math.sin(time * 0.05) * dt * 0.08;
      var wx = Math.sin(windAng), wz = Math.cos(windAng);
      // particles
      var tt = time % 900;
      var ru = rainMesh.material.uniforms, su = snowMesh.material.uniforms;
      var rainN = Math.floor(rainMesh.userData.max * Math.min(1, cur.rain));
      rainMesh.geometry.instanceCount = rainN; rainMesh.visible = rainN > 0;
      ru.uTime.value = tt; ru.uCam.value.copy(camPos); ru.uWind.value.set(wx * cur.wind * 7, wz * cur.wind * 7);
      ru.uAlpha.value = Math.min(1, cur.rain * 1.6) * (low ? 0.8 : 0.62);
      ru.uLen.value = 0.6 + cur.wind * 0.5;
      var snowN = Math.floor(snowMesh.userData.max * Math.min(1, cur.snow));
      snowMesh.geometry.instanceCount = snowN; snowMesh.visible = snowN > 0;
      su.uTime.value = tt; su.uCam.value.copy(camPos); su.uWind.value.set(wx * cur.wind * 3, wz * cur.wind * 3);
      su.uAlpha.value = Math.min(1, cur.snow * 1.5) * 0.95;
      // lightning
      if (cur.bolts > 0.5) {
        nextStrike -= dt;
        if (nextStrike <= 0) { strike(camPos); nextStrike = 4 + Math.random() * 9; }
      }
      if (flashT >= 0) {
        flashT += dt;
        // double flicker: two spikes then a decay
        var f = flashT < 0.07 ? 1 : flashT < 0.13 ? 0.25 : flashT < 0.2 ? 0.85 : Math.max(0, 0.85 - (flashT - 0.2) * 2.6);
        flash = f;
        bolt.material.opacity = flashT < 0.45 ? f : 0;
        if (flashT > 0.6) { flashT = -1; flash = 0; bolt.visible = false; }
      } else flash = 0;
      if (thunderAt > 0 && time >= thunderAt) {
        thunderAt = -1;
        if (ctx.audio) {
          try { if (ctx.audio.thunder) ctx.audio.thunder(); else if (ctx.audio.sfx) ctx.audio.sfx('thunder', { vol: Math.max(0.4, thunderVol) }); } catch (e) { /* audio optional */ }
        }
      }
      applyFlash(flash * 0.9);
      applyFog(cur.fog);
      // audio beds (only when changed enough)
      if (ctx.audio) {
        var ra = Math.min(1, cur.rain), wa = Math.min(1, cur.wind);
        if (Math.abs(ra - lastRainA) > 0.01 && ctx.audio.setRain) { ctx.audio.setRain(ra); lastRainA = ra; }
        if (Math.abs(wa - lastWindA) > 0.01 && ctx.audio.setWind) { ctx.audio.setWind(wa); lastWindA = wa; }
      }
    },
    onFlash: function (cb) { if (typeof cb === 'function') flashCbs.push(cb); return function () { var i = flashCbs.indexOf(cb); if (i >= 0) flashCbs.splice(i, 1); }; },
    strike: function () { strike(ctx.camera ? ctx.camera.getWorldPosition(tmpCam) : tmpCam); },
    dispose: function () {
      [rainMesh, snowMesh, bolt].forEach(function (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); });
      if (flashLights) applyFlash(0);
      if (ctx.audio) { try { if (ctx.audio.setRain) ctx.audio.setRain(0); if (ctx.audio.setWind) ctx.audio.setWind(0); } catch (e) { /* ignore */ } }
      if (scene.fog && fogBase !== null && opts.manageFog !== false) {
        if (scene.fog.isFogExp2) scene.fog.density = fogBase; else if (scene.fog.isFog) { scene.fog.near = fogBase.near; scene.fog.far = fogBase.far; }
      }
      flashCbs.length = 0;
    }
  };
  Object.defineProperties(api, {
    kind: { get: function () { return kind; }, enumerable: true },
    fogFactor: { get: function () { return cur.fog; }, enumerable: true },
    wetness: { get: function () { return wet; }, enumerable: true },
    light: { get: function () { return Math.max(0.5, Math.min(1, cur.light)); }, enumerable: true },
    cloudiness: { get: function () { return cur.cloud; }, enumerable: true },
    snowCover: { get: function () { return snowCover; }, enumerable: true },
    rain: { get: function () { return cur.rain; }, enumerable: true },
    wind: { get: function () { return cur.wind; }, enumerable: true },
    flash: { get: function () { return flash; }, enumerable: true }
  });
  if (opts.initial) set(opts.initial, true);
  return api;
}
