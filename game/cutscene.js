/* CUTSCENES — the story scene player for Jerica's City (JC-BUILD T4).
   Audit note: no dialogue facility existed in the game modules before
   this train — dad.js / missions.js "talk" is one-shot toasts, and the
   only scripted sequence (lightup.js) is a world event, not dialogue.
   So this module is NEW, built in the family style of the other
   feature modules (self-contained, THREE from ctx, every DOM access
   guarded, init() never throws).

   A scene is plain DATA (story.js owns the scripts):

     { id, title, lines: [ { who, line, voice?, fx? } ... ] }

   - who    — a key into SPEAKERS below (name + figure colours).
   - line   — the text, ALWAYS shown (voice audio is an enhancement,
              never required to follow the story).
   - voice  — optional clip id; the clip plays from
              /assets/jerica/voice/story/<voice>.mp3 when present.
   - fx     — optional simple stage direction: 'pop' (bubble SFX),
              'splat' (a paint splat lands at the speaker's feet),
              'dizzy' (the speaker's figure wobbles for the rest of
              the scene), 'flare' (the Tower crystal flares).

   Presentation: letterbox bars, a speaker-labelled text box with a
   typewriter reveal, tap / click / E / Enter / Space to advance,
   and a labelled SKIP button (data-testid="cutscene-skip") — Esc
   also skips, always. While a scene plays, G.cutsceneLock is set:
   jerica-game's step() zeroes gameplay input from it, so the only
   live inputs are advance + skip. The radio/music ducks to 25%
   through the audio module's own music.setVolume (audio.js exposes
   no dedicated duck hook) and is restored when the scene ends.
   Scene figures are missions.js buildFigure people placed in an arc
   in front of Jerica for the length of the scene. */

import { buildFigure } from './missions.js';

/* The story cast. Colours match the giver table in missions.js where
   the character already exists there (Pippa, Grumble, Chunk, Bibi,
   Zip, Marla, Sandy); Jerica uses her JERICA_SPEC colours (pink
   ponytail/hoodie, purple skirt); Baron + Dad are cutscene-only. */
export var SPEAKERS = {
  jerica: { name: 'Jerica', color: '#ff5da2', hair: '#ff5da2', h: 1.32 },
  baron: { name: 'Baron von Bubbles', color: '#5a3fae', hair: '#cfd8ff', h: 1.5 },
  grumble: { name: 'Grumble', color: '#7fae5a', hair: '#3a5a2a', h: 1.15 },
  dad: { name: 'DAD', color: '#2456a8', hair: '#3a2a1a', h: 1.8 },
  pippa: { name: 'Pippa', color: '#ff9ecf', hair: '#7b2fbe', h: 1.55 },
  bibi: { name: 'Bibi', color: '#7fd4ff', hair: '#2a4a7a', h: 1.25 },
  zip: { name: 'Zip', color: '#b6ff42', hair: '#ff2bd1', h: 1.25 },
  chunk: { name: 'Chunk', color: '#ffd21f', hair: '#ff7a1a', h: 1.3 },
  marla: { name: 'Marla', color: '#ffb347', hair: '#8a4a2a', h: 1.5 },
  sandy: { name: 'Sandy', color: '#7fe3b0', hair: '#f2d06b', h: 1.45 }
};

export var VOICE_BASE = '/assets/jerica/voice/story/';

/* ---------------- pure scene state machine (unit-tested) -------- */
/* createPlayer(scene) walks a scene's lines: current() returns the
   line at the cursor (null when done), advance() moves on and
   returns true while lines remain, skip() ends the scene at once. */
export function createPlayer(scene) {
  var lines = scene && Array.isArray(scene.lines) ? scene.lines : [];
  var idx = 0;
  var skipped = false;
  return {
    get index() { return idx; },
    get total() { return lines.length; },
    get done() { return skipped || idx >= lines.length; },
    get skipped() { return skipped; },
    current: function () { return idx < lines.length ? lines[idx] : null; },
    advance: function () {
      if (idx < lines.length) idx += 1;
      return idx < lines.length;
    },
    skip: function () { skipped = true; idx = lines.length; }
  };
}

/* Structural check for scene data — returns a list of problems
   (empty = valid). Pure; story.test.mjs runs it over every scene. */
export function validateScene(scene) {
  var problems = [];
  if (!scene || typeof scene !== 'object') return ['scene is not an object'];
  if (!scene.id) problems.push('scene has no id');
  if (!Array.isArray(scene.lines) || !scene.lines.length) {
    problems.push('scene ' + (scene.id || '?') + ' has no lines');
    return problems;
  }
  scene.lines.forEach(function (ln, i) {
    if (!ln || typeof ln.line !== 'string' || !ln.line) problems.push('line ' + i + ' has no text');
    if (!ln || !SPEAKERS[ln.who]) problems.push('line ' + i + ' has unknown speaker "' + (ln && ln.who) + '"');
  });
  return problems;
}

function noopApi() {
  return {
    play: function () { return false; },
    stop: function () {},
    get state() { return { playing: false, sceneId: null, index: 0 }; },
    dispose: function () {}
  };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.THREE || !ctx.G) return noopApi();
    var T = ctx.THREE, G = ctx.G;
    var scene3 = G.scene || null;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;

    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }

    /* --- overlay DOM (created once, shown on demand) --- */
    var root = null, nameEl = null, textEl = null, hintEl = null;
    if (hasDom) {
      try {
        root = document.createElement('div');
        root.id = 'cutscene';
        root.style.cssText = 'position:fixed;inset:0;z-index:40;display:none';
        var barCss = 'position:absolute;left:0;right:0;height:11vh;background:#05070f;pointer-events:none';
        var top = document.createElement('div'); top.style.cssText = barCss + ';top:0';
        var bot = document.createElement('div'); bot.style.cssText = barCss + ';bottom:0';
        root.appendChild(top); root.appendChild(bot);
        var box = document.createElement('div');
        box.style.cssText = 'position:absolute;left:50%;bottom:12.5vh;transform:translateX(-50%);width:min(680px,92vw);background:rgba(10,16,34,.94);border:2px solid #ff5da2;border-radius:16px;padding:14px 18px 10px;color:#fff;font:500 17px/1.45 system-ui,sans-serif;cursor:pointer;box-sizing:border-box';
        nameEl = document.createElement('div');
        nameEl.style.cssText = 'font:800 13px/1.2 system-ui,sans-serif;letter-spacing:.08em;color:#ff8fd0;text-transform:uppercase;margin-bottom:4px';
        textEl = document.createElement('div');
        textEl.style.cssText = 'min-height:50px';
        hintEl = document.createElement('div');
        hintEl.style.cssText = 'text-align:right;font:600 12px/1.2 system-ui,sans-serif;color:#9fb4ff;margin-top:6px';
        hintEl.textContent = 'tap / E ▸ next';
        box.appendChild(nameEl); box.appendChild(textEl); box.appendChild(hintEl);
        box.addEventListener('click', function () { advance(); });
        root.appendChild(box);
        var skip = document.createElement('button');
        skip.type = 'button';
        skip.id = 'cutsceneSkip';
        skip.setAttribute('data-testid', 'cutscene-skip');
        skip.setAttribute('aria-label', 'Skip cutscene');
        skip.textContent = 'SKIP ▶▶';
        skip.style.cssText = 'position:absolute;right:14px;bottom:12.5vh;transform:translateY(-110%);background:rgba(10,16,34,.9);color:#fff;border:1px solid #9fb4ff;border-radius:999px;padding:8px 16px;font:700 14px/1.2 system-ui,sans-serif;cursor:pointer';
        skip.addEventListener('click', function (ev) { try { ev.stopPropagation(); } catch (e) {} skipScene(); });
        root.appendChild(skip);
        document.body.appendChild(root);
      } catch (e) { root = null; }
    }

    /* --- voice clip playback (enhancement only) --- */
    var clipEl = null;
    function playClip(voice) {
      if (!voice) return;
      try {
        if (typeof Audio === 'undefined') return;
        if (!clipEl) clipEl = new Audio();
        clipEl.src = VOICE_BASE + voice + '.mp3';
        var pr = clipEl.play();
        if (pr && pr.catch) pr.catch(function () { /* missing clip: text carries the scene */ });
      } catch (e) { /* audio is never required */ }
    }
    function stopClip() { try { if (clipEl) { clipEl.pause(); clipEl.src = ''; } } catch (e) {} }

    /* --- music ducking via the audio module's own volume API --- */
    var duckedFrom = null;
    function duck() {
      try {
        var m = ctx.audio && ctx.audio.music;
        if (m && typeof m.setVolume === 'function' && typeof m.volume === 'number') {
          duckedFrom = m.volume;
          m.setVolume(Math.max(0, duckedFrom * 0.25));
        }
      } catch (e) { duckedFrom = null; }
    }
    function unduck() {
      try {
        var m = ctx.audio && ctx.audio.music;
        if (m && duckedFrom != null) m.setVolume(duckedFrom);
      } catch (e) {}
      duckedFrom = null;
    }

    /* --- scene figures + fx state --- */
    var figures = {}; /* who -> group */
    var splats = [];
    var dizzyWho = null;
    var flareT = 0;
    var crystalBase = null;

    function spawnFigures(sceneData) {
      clearFigures();
      if (!scene3) return;
      var seen = [];
      sceneData.lines.forEach(function (ln) { if (seen.indexOf(ln.who) < 0) seen.push(ln.who); });
      var pp = G.player ? { x: G.player.x, z: G.player.z, h: G.player.heading || 0 } : { x: 0, z: 24, h: 0 };
      var fx = Math.sin(pp.h), fz = Math.cos(pp.h);
      var rx = fz, rz = -fx; /* right vector on the ground plane */
      seen.forEach(function (who, i) {
        try {
          var spec = SPEAKERS[who];
          var f = buildFigure(T, spec);
          var off = (i - (seen.length - 1) / 2) * 1.5;
          f.position.set(pp.x + fx * 2.6 + rx * off, 0, pp.z + fz * 2.6 + rz * off);
          f.rotation.y = Math.atan2(pp.x - f.position.x, pp.z - f.position.z);
          f.name = 'cutscene-' + who;
          scene3.add(f);
          figures[who] = f;
        } catch (e) { /* a missing figure never kills the scene */ }
      });
    }
    function clearFigures() {
      Object.keys(figures).forEach(function (k) { try { if (scene3) scene3.remove(figures[k]); } catch (e) {} });
      figures = {};
      splats.forEach(function (s) { try { if (scene3) scene3.remove(s); } catch (e) {} });
      splats = [];
      dizzyWho = null;
    }
    function addSplatAt(fig) {
      if (!scene3 || !fig) return;
      try {
        var colors = ['#ff2d78', '#2d9bff', '#ffd21f', '#39d353', '#9d4dff', '#ff7a1a'];
        var m = new T.Mesh(new T.CircleGeometry(0.34, 12),
          new T.MeshBasicMaterial({ color: new T.Color(colors[splats.length % colors.length]), transparent: true, opacity: 0.95 }));
        m.rotation.x = -Math.PI / 2;
        m.position.set(fig.position.x, 0.03, fig.position.z);
        scene3.add(m);
        splats.push(m);
      } catch (e) { /* splats are garnish */ }
    }
    function towerCrystal() {
      try { return scene3 && scene3.getObjectByName ? scene3.getObjectByName('tower-crystal') : null; } catch (e) { return null; }
    }
    function applyFx(line) {
      if (!line || !line.fx) return;
      if (line.fx === 'pop') play('poof');
      else if (line.fx === 'shoot') play('shoot');
      else if (line.fx === 'splat') { play('splat'); addSplatAt(figures[line.who]); }
      else if (line.fx === 'dizzy') { dizzyWho = line.who; play('poof'); }
      else if (line.fx === 'flare') {
        flareT = 2.5;
        var c = towerCrystal();
        if (c && c.material) {
          if (crystalBase == null && typeof c.material.emissiveIntensity === 'number') crystalBase = c.material.emissiveIntensity;
          try { c.material.emissiveIntensity = 3.2; } catch (e) {}
        }
      }
    }

    /* --- playback state --- */
    var S = { player: null, scene: null, onDone: null, shown: 0, typing: false };
    var typeTimer = 0;

    function showLine() {
      var line = S.player ? S.player.current() : null;
      if (!line) { endScene(false); return; }
      S.shown = 0; S.typing = true; typeTimer = 0;
      if (nameEl) nameEl.textContent = (SPEAKERS[line.who] || {}).name || line.who;
      if (textEl) textEl.textContent = '';
      playClip(line.voice);
      applyFx(line);
    }
    function advance() {
      if (!S.player) return;
      if (S.typing) { /* first tap completes the line */
        S.typing = false;
        var line = S.player.current();
        if (textEl && line) textEl.textContent = line.line;
        return;
      }
      play('ui');
      if (!S.player.advance()) endScene(false);
      else showLine();
    }
    function skipScene() { if (S.player) { S.player.skip(); endScene(true); } }
    function endScene(skipped) {
      var cb = S.onDone;
      S.player = null; S.scene = null; S.onDone = null;
      stopClip(); unduck();
      try { G.cutsceneLock = false; } catch (e) {}
      if (root) root.style.display = 'none';
      clearFigures();
      if (cb) { try { cb({ skipped: !!skipped }); } catch (e) {} }
    }

    function playScene(sceneData, onDone) {
      if (!sceneData || !Array.isArray(sceneData.lines) || !sceneData.lines.length) return false;
      if (S.player) endScene(true); /* never stack scenes */
      S.scene = sceneData;
      S.player = createPlayer(sceneData);
      S.onDone = typeof onDone === 'function' ? onDone : null;
      try { G.cutsceneLock = true; } catch (e) {}
      duck();
      spawnFigures(sceneData);
      if (root) root.style.display = 'block';
      showLine();
      return true;
    }

    /* advance / skip keys — capture phase so the scene hears them
       even though the game input lock zeroes the gameplay edges. */
    function onKey(ev) {
      if (!S.player || !ev) return;
      var k = ev.key || '';
      if (k === 'Escape') { try { ev.preventDefault(); } catch (e) {} skipScene(); }
      else if (k === 'Enter' || k === ' ' || k === 'e' || k === 'E') {
        try { ev.preventDefault(); } catch (e) {}
        advance();
      }
    }
    try { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', onKey, true); } catch (e) {}

    function step(dt) {
      if (!S.player) {
        if (flareT > 0) { /* let a flare decay even between scenes */
          flareT -= dt;
          if (flareT <= 0) { var c0 = towerCrystal(); if (c0 && c0.material && crystalBase != null) { try { c0.material.emissiveIntensity = crystalBase; } catch (e) {} } }
        }
        return;
      }
      /* typewriter */
      if (S.typing) {
        typeTimer += dt;
        var line = S.player.current();
        if (line) {
          var n = Math.min(line.line.length, Math.floor(typeTimer * 55));
          if (n !== S.shown) { S.shown = n; if (textEl) textEl.textContent = line.line.slice(0, n); }
          if (n >= line.line.length) S.typing = false;
        }
      }
      /* dizzy wobble */
      if (dizzyWho && figures[dizzyWho]) {
        figures[dizzyWho].rotation.z = Math.sin(performance.now() / 130) * 0.16;
        figures[dizzyWho].rotation.y += dt * 1.4;
      }
      /* face the speaker labels to camera */
      Object.keys(figures).forEach(function (k) {
        var f = figures[k];
        if (f && f.userData.label && G.camera) { try { f.userData.label.quaternion.copy(G.camera.quaternion); } catch (e) {} }
      });
      if (flareT > 0) {
        flareT -= dt;
        if (flareT <= 0) { var c = towerCrystal(); if (c && c.material && crystalBase != null) { try { c.material.emissiveIntensity = crystalBase; } catch (e) {} } }
      }
    }
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      play: playScene,
      stop: function () { if (S.player) endScene(true); },
      get state() {
        return {
          playing: !!S.player,
          sceneId: S.scene ? S.scene.id : null,
          index: S.player ? S.player.index : 0
        };
      },
      dispose: function () {
        if (S.player) endScene(true);
        try { if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('keydown', onKey, true); } catch (e) {}
        try { if (root && root.parentNode) root.parentNode.removeChild(root); } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[cutscene] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
