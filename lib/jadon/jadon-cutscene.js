/* Jadon's City: cinematic cutscenes (Piece: CUTSCENES).
   An in-engine cutscene player: letterbox bars slide in, player input locks,
   the camera flies scripted paths around the LIVE 3D scene, actors play their
   procedural poses, dialogue lands as styled captions (speaker name + line,
   read aloud through the game's TTS when voices are on), the radio ducks,
   and a SKIP button is always on screen. When a scene ends, control and the
   camera go back exactly as they were (jadon-city snaps its camera state to
   wherever the film left the lens, then its own third-person step glides
   home — CAM yaw/pitch/dist are never touched).

   Scenes are DATA, not code: a script is { shots: [shot, ...] } and a shot is
     { dur,                      // seconds (real time)
       ease: 'inout'|'out'|'in'|'lin',
       cam:  { mode:'sph',  at:'bad', a:[a0,a1], r:[r0,r1], h:[h0,h1], look:'giver', lookH:1.3, fov:52 }
           | { mode:'pts',  from:[x,y,z], to:[x,y,z], look:'player'|[x,y,z], lookH:1.2 }
           | { mode:'chase', at:'player', r:7.5, h:3.2, back:2.2, until:'trollFlight', maxDur:9 },
       do:   [ ['bad','face','player'], ['bad','pose','wave',true], ['player','pose','celebrate'] ],
       line: { who:'bad', text:'...', name:'Override Name', voice:{kind,pitch,rate} },
       sfx:  'pop' | ['pop', 0.5],
       cues: [ [0.9, 'gasp', 0.5], [2.0, 'whoosh', 0.25, 1.1] ],
             // SOUND piece: timed SFX inside the shot — [atSec, name,
             // vol, pitch?], fired in order as shot time passes them
       duck: 0.15,                        // SOUND piece: radio level for this
                                          // shot (0..1, via radio.setDuckLevel
                                          // when present; else binary duck)
       slow: 0.3, slowDur: 0.6,          // moment slow-motion at shot start
       shake: 0.15 }                      // tiny handheld shake (settings-gated)
   A script may also carry sound design of its own (SOUND piece):
     { bed:  { loop: 'beat', vol: 0.3 }   // a looping pack bed (sfxpack.play
                                          // with {loop:true}) for the scene's
                                          // whole run, stopped at the end —
                                          // or { sting: 'jingle', vol: 0.6 },
                                          // a one-shot as the scene opens
       duck: 0.45,                        // default radio level for its shots
       shots: [ ... ] }
   Roles ('player', 'giver', 'bad', 'dog', ...) are resolved through the cast
   map handed to play(): cast[role] = { pos (live Vector3), h, name, voice,
   face(x,z), pose(name,on) }. The 'player' role is built in.

   Cool-moment one-shots live in MOMENT_DEFS (jadon-cutscene-scenes.js) and
   fire through cine.moment(id, data): each has a cooldown and/or a once-ever
   flag persisted in the auto-save (save.data.cine.seen), so they stay rare.

   Settings: hooks.settings() -> { reduceMotion, screenShake } (jadon-city
   wires the OS preference, the site motion toggle and, when the options
   piece lands them, save.data.settings.reduceMotion / .screenShake).
   Reduce-motion plays scenes as calm cuts (no sweeps, no slow-mo, no shake);
   captions and letterbox still carry the story.

   House rules kept: no per-frame allocation in update() (temps + pools),
   every DOM touch guarded so the module also runs headless (tests). */

var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }
function wrapAng(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function lerpAng(a, b, k) { return a + wrapAng(b - a) * k; }
var EASE = {
  lin: function (k) { return k; },
  in: function (k) { return k * k; },
  out: function (k) { return 1 - (1 - k) * (1 - k); },
  inout: function (k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
};

export function createCutscenes(ctx, hooks) {
  hooks = hooks || {};
  var T = ctx.THREE, camera = ctx.camera, P = ctx.player, audio = ctx.audio;
  var hasDOM = typeof document !== 'undefined';
  var doc = hasDOM ? document : null;

  /* ---------------- DOM (built once, reused) ---------------- */
  var elRoot = null, elCap = null, elCapName = null, elCapText = null, elSkip = null;
  if (hasDOM) {
    elRoot = doc.createElement('div'); elRoot.className = 'cine'; elRoot.hidden = true;
    var barT = doc.createElement('div'); barT.className = 'cine-bar cine-bar-t';
    var barB = doc.createElement('div'); barB.className = 'cine-bar cine-bar-b';
    elCap = doc.createElement('div'); elCap.className = 'cine-cap'; elCap.hidden = true;
    elCapName = doc.createElement('span'); elCapName.className = 'cine-cap-name';
    elCapText = doc.createElement('span'); elCapText.className = 'cine-cap-text';
    elCap.appendChild(elCapName); elCap.appendChild(elCapText);
    elSkip = doc.createElement('button'); elSkip.className = 'cine-skip'; elSkip.type = 'button';
    elSkip.textContent = 'SKIP ▸'; elSkip.setAttribute('aria-label', 'Skip cutscene');
    elSkip.addEventListener('click', function (ev) { if (ev) ev.stopPropagation(); skip(); });
    barB.appendChild(elCap); barB.appendChild(elSkip);
    elRoot.appendChild(barT); elRoot.appendChild(barB);
    /* inside the #game shell: body.playing hides body-level siblings, and
       the shell is the game's stacking context (see city/index.html). */
    (doc.getElementById('game') || doc.body).appendChild(elRoot);
  }
  function onKey(ev) {
    if (!cur) return;
    if (ev.key === 'Escape' || ev.key === 'Enter') skip();
  }
  if (hasDOM && typeof window !== 'undefined') window.addEventListener('keydown', onKey);

  /* ---------------- state ---------------- */
  var cur = null;          // the playing scene/moment
  var queue = [];          // scenes asked for while one is playing
  var cineT = 0;           // engine clock (real seconds, only advances in update)
  var cooldowns = {};      // moment id -> cineT when it may fire again
  var camPos = new T.Vector3(), lookV = new T.Vector3(), tgtV = new T.Vector3();
  var chaseInit = false;

  function settings() {
    var s = { reduceMotion: false, screenShake: true };
    if (hooks.settings) { try { var h = hooks.settings(); if (h) { if (h.reduceMotion != null) s.reduceMotion = !!h.reduceMotion; if (h.screenShake != null) s.screenShake = !!h.screenShake; } } catch (e) {} }
    return s;
  }
  function radio() { if (hooks.radio) { try { return hooks.radio(); } catch (e) {} } return null; }
  function duck(on) { var r = radio(); if (r && r.setDucked) { try { r.setDucked(on); } catch (e) {} } }
  /* SOUND piece: continuous duck level (0..1). Uses radio.setDuckLevel
     when the radio offers it (jadon-radio, SOUND piece); otherwise falls
     back to the binary hold so older radios still duck. */
  function duckLevel(f) {
    var r = radio(); if (!r) return;
    if (r.setDuckLevel) { try { r.setDuckLevel(f); } catch (e) {} }
    else if (r.setDucked) { try { r.setDucked(f < 1); } catch (e) {} }
  }
  function applyDuck(shot) {
    if (!cur) return;
    var f = shot && shot.duck != null ? shot.duck : (cur.script.duck != null ? cur.script.duck : null);
    if (f != null) { cur.leveled = true; duckLevel(f); }
    else if (cur.leveled) { cur.leveled = false; duck(true); }
  }
  /* SOUND piece: scene music beds — a looping pack sound (the dance beat)
     or a one-shot sting, declared on the script as script.bed. */
  function startBed() {
    var bed = cur.script.bed;
    if (!bed || !audio) return;
    if (bed.sting && audio.sfx) { try { audio.sfx(bed.sting, { vol: bed.vol == null ? 0.6 : bed.vol }); } catch (e) {} }
    if (bed.loop && audio.sfxpack && audio.sfxpack.play) {
      try {
        var h = audio.sfxpack.play(bed.loop, { loop: true, vol: bed.vol == null ? 0.3 : bed.vol });
        if (h && typeof h === 'object') cur.bedHandle = h;
        cur.bedName = bed.loop;
      } catch (e) {}
    }
  }
  function stopBed() {
    if (!cur) return;
    if (cur.bedHandle && cur.bedHandle.stop) { try { cur.bedHandle.stop(); } catch (e) {} }
    else if (cur.bedName && audio && audio.sfxpack && audio.sfxpack.stop) { try { audio.sfxpack.stop(cur.bedName); } catch (e) {} }
    cur.bedHandle = null; cur.bedName = null;
  }

  /* ---------------- cast ---------------- */
  function playerActor() {
    return {
      pos: P.pos, h: 1.55, name: 'Jadon',
      voice: { kind: 'kid', pitch: 1.3, rate: 1.05 },
      face: function (x, z) { if (hooks.facePlayer) hooks.facePlayer(x, z); else P.heading = Math.atan2(x - P.pos.x, z - P.pos.z); },
      pose: function (name, on) { if (on && name === 'celebrate' && hooks.heroPose) hooks.heroPose(); }
    };
  }
  function actorOf(role) {
    if (!role) return null;
    if (role === 'player') return playerActor();
    if (cur && cur.cast && cur.cast[role]) return cur.cast[role];
    return null;
  }
  function actorPos(role, fallback) {
    if (role === 'player' && hooks.playerPos) {
      try { var hp = hooks.playerPos(); if (hp) return hp; } catch (e) {}
    }
    var a = actorOf(role);
    if (a && a.pos) return a.pos;
    if (fallback) return fallback;
    return P.pos;
  }

  /* ---------------- captions ---------------- */
  function showLine(line, actor) {
    if (!line) { hideLine(); return; }
    var name = line.name || (actor && actor.name) || '';
    if (hasDOM && elCap) {
      elCapName.textContent = name;
      elCapName.style.display = name ? '' : 'none';
      elCapText.textContent = line.text || '';
      elCap.hidden = false;
    }
    if (audio && audio.say && line.text) {
      var v = line.voice || (actor && actor.voice) || null;
      // Real Voices: route fixed lines to their pre-rendered character.
      // 'player' is Jadon; 'giver'/'bad' resolve to whoever the scene is
      // about, so they stay on the TTS fallback unless the actor is known.
      var ch = line.who === 'player' ? 'jadon' : line.who === 'dad' ? 'dad'
        : (actor && actor.id) ? String(actor.id).replace(/^(giver|bad)-/, '') : null;
      try { audio.say(line.text, ch ? Object.assign({}, v || {}, { char: ch }) : (v || undefined)); } catch (e) {}
    }
  }
  function hideLine() { if (hasDOM && elCap) elCap.hidden = true; }

  /* ---------------- shot lifecycle ---------------- */
  function applyDo(list, on) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      var d = list[i], a = actorOf(d[0]);
      if (!a) continue;
      if (d[1] === 'pose' && a.pose) { try { a.pose(d[2], on); } catch (e) {} }
      else if (d[1] === 'face' && on && a.face) {
        var tp = actorPos(d[2], null);
        if (tp) { try { a.face(tp.x, tp.z); } catch ( e) {} }
      }
    }
  }
  function startShot() {
    var shot = cur.script.shots[cur.idx];
    cur.shotT = 0;
    cur.cueIdx = 0;   /* SOUND piece */
    applyDuck(shot);
    chaseInit = false;
    if (shot.slow && !settings().reduceMotion) { cur.slowScale = shot.slow; cur.slowT = shot.slowDur || 0.6; }
    applyDo(shot.do, true);
    if (shot.sfx && audio && audio.sfx) {
      var nm = Array.isArray(shot.sfx) ? shot.sfx[0] : shot.sfx;
      var vol = Array.isArray(shot.sfx) ? shot.sfx[1] : 0.6;
      try { audio.sfx(nm, { vol: vol == null ? 0.6 : vol }); } catch (e) {}
    }
    if (shot.line) showLine(shot.line, actorOf(shot.line.who));
    else hideLine();
  }
  function endShot() {
    var shot = cur.script.shots[cur.idx];
    if (shot) applyDo(shot.do, false);
  }

  function play(script, cast, opts) {
    opts = opts || {};
    if (!script || !script.shots || !script.shots.length) { if (opts.onDone) opts.onDone(false); return false; }
    if (cur) {
      if (opts.queue) { queue.push({ script: script, cast: cast, opts: opts }); return true; }
      if (opts.onDone) opts.onDone(false);
      return false;
    }
    cur = {
      script: script, cast: cast || {}, idx: 0, shotT: 0, cueIdx: 0,
      onDone: opts.onDone || null, id: opts.id || null, kind: opts.kind || 'scene',
      lock: opts.lock !== false,
      slowT: 0, slowScale: 1, calm: settings().reduceMotion,
      leveled: false, bedHandle: null, bedName: null
    };
    if (hasDOM && elRoot) { elRoot.hidden = false; elRoot.classList.add('on'); if (doc.body) doc.body.classList.add('cine-on'); }
    if (script.duck != null) { cur.leveled = true; duckLevel(script.duck); }
    else duck(true);
    startBed();
    startShot();
    return true;
  }

  function finish(skipped) {
    if (!cur) return;
    endShot();
    hideLine();
    stopBed();
    if (cur.leveled) duckLevel(1);
    duck(false);
    if (hasDOM && elRoot) { elRoot.classList.remove('on'); elRoot.hidden = true; if (doc.body) doc.body.classList.remove('cine-on'); }
    var done = cur.onDone;
    cur = null;
    if (done) { try { done(!skipped); } catch (e) {} }
    if (!cur && queue.length) {
      var n = queue.shift();
      play(n.script, n.cast, n.opts);
    }
  }
  function skip() { if (cur) finish(true); }

  /* ---------------- camera ---------------- */
  function shotDone(shot) {
    if (shot.until && hooks.predicates && hooks.predicates[shot.until]) {
      var on = false;
      try { on = !!hooks.predicates[shot.until](); } catch (e) {}
      if (on) cur.untilSeen = true;
      if (cur.untilSeen && !on) return true;
      return cur.shotT >= (shot.maxDur || 9);
    }
    return cur.shotT >= shot.dur;
  }

  function camStep(rawDt) {
    var shot = cur.script.shots[cur.idx];
    var cam = shot.cam || { mode: 'sph', at: 'player', a: [0.8, 0.2], r: [7, 7], h: [2.4, 2.4], look: 'player' };
    var set = settings();
    var k = EASE[shot.ease || 'inout'] ? EASE[shot.ease || 'inout'](clamp(cur.shotT / Math.max(0.01, shot.dur || 3), 0, 1)) : clamp(cur.shotT / Math.max(0.01, shot.dur || 3), 0, 1);
    var lookP = actorPos(cam.look || cam.at || 'player', null);
    var lookH = cam.lookH != null ? cam.lookH : 1.3;
    if (Array.isArray(cam.look)) lookV.set(cam.look[0], cam.look[1], cam.look[2]);
    else lookV.set(lookP.x, (lookP.y || 0) + lookH, lookP.z);

    if (cam.mode === 'pts') {
      var f = cam.from, t = cam.to || cam.from;
      if (cur.calm) { camPos.set(t[0], t[1], t[2]); }
      else camPos.set(lerp(f[0], t[0], k), lerp(f[1], t[1], k), lerp(f[2], t[2], k));
      camera.position.copy(camPos);
    } else if (cam.mode === 'chase') {
      var tp = actorPos(cam.at || 'player', null);
      var vx = 0, vz = 0;
      if (hooks.velocityOf) { try { var vv = hooks.velocityOf(cam.at || 'player'); if (vv) { vx = vv.x || 0; vz = vv.z || 0; } } catch (e) {} }
      var sp = Math.hypot(vx, vz);
      var fx, fz;
      if (sp > 0.6) { fx = vx / sp; fz = vz / sp; cur.chaseFx = fx; cur.chaseFz = fz; }
      else if (cur.chaseFx != null) { fx = cur.chaseFx; fz = cur.chaseFz; }
      else { var pa = actorOf(cam.at || 'player'); var hd = pa && pa.heading != null ? pa.heading : P.heading; fx = Math.sin(hd); fz = Math.cos(hd); }
      var r = cam.r || 7.5, h = cam.h || 3.2, back = cam.back != null ? cam.back : r * 0.32;
      // sit up-and-behind the line of flight, offset to one side for depth
      tgtV.set(tp.x - fx * back + (-fz) * r * 0.55, (tp.y || 0) + h, tp.z - fz * back + fx * r * 0.55);
      if (cur.calm || !chaseInit) { camPos.copy(tgtV); chaseInit = true; }
      else camPos.lerp(tgtV, Math.min(1, rawDt * 3.2));
      camera.position.copy(camPos);
      lookV.set(tp.x + fx * 5, (tp.y || 0) + 1.2, tp.z + fz * 5);
    } else { /* sph: orbit / dolly / crane around a live target */
      var ap = actorPos(cam.at || 'player', null);
      var a0 = cam.a ? cam.a[0] : 0.8, a1 = cam.a && cam.a[1] != null ? cam.a[1] : a0;
      var r0 = cam.r ? cam.r[0] : 7, r1 = cam.r && cam.r[1] != null ? cam.r[1] : r0;
      var h0 = cam.h ? cam.h[0] : 2.2, h1 = cam.h && cam.h[1] != null ? cam.h[1] : h0;
      var ang, rr, hh;
      if (cur.calm) { ang = a1; rr = r1; hh = h1; }
      else { ang = lerpAng(a0, a1, k); rr = lerp(r0, r1, k); hh = lerp(h0, h1, k); }
      camPos.set(ap.x + Math.sin(ang) * rr, (ap.y || 0) + hh, ap.z + Math.cos(ang) * rr);
      camera.position.copy(camPos);
    }
    if (shot.shake && set.screenShake && !set.reduceMotion) {
      var sk = shot.shake * 0.12;
      camera.position.x += (Math.random() - 0.5) * sk;
      camera.position.y += (Math.random() - 0.5) * sk * 0.7;
    }
    camera.lookAt(lookV);
    if (cam.fov) {
      if (Math.abs(camera.fov - cam.fov) > 0.1) { camera.fov = lerp(camera.fov, cam.fov, Math.min(1, rawDt * 4)); camera.updateProjectionMatrix(); }
    }
  }

  /* ---------------- update ---------------- */
  function update(rawDt) {
    cineT += rawDt;
    if (!cur) return;
    if (cur.slowT > 0) cur.slowT = Math.max(0, cur.slowT - rawDt);
    cur.shotT += rawDt;
    /* SOUND piece: fire this shot's timed cues as their moment passes */
    var cshot = cur.script.shots[cur.idx];
    if (cshot && cshot.cues && audio && audio.sfx) {
      while (cur.cueIdx < cshot.cues.length && cshot.cues[cur.cueIdx][0] <= cur.shotT) {
        var cue = cshot.cues[cur.cueIdx++];
        try { audio.sfx(cue[1], { vol: cue[2] == null ? 0.6 : cue[2], pitch: cue[3] || 1 }); } catch (e) {}
      }
    }
    camStep(rawDt);
    var shot = cur.script.shots[cur.idx];
    if (shotDone(shot)) {
      endShot();
      cur.idx++;
      if (cur.idx >= cur.script.shots.length) finish(false);
      else startShot();
    }
  }

  function timeScale() {
    if (cur && cur.slowT > 0 && !settings().reduceMotion) return cur.slowScale || 1;
    return 1;
  }

  /* ---------------- moments ---------------- */
  var MOMENTS = hooks.moments || {};
  function moment(id, data) {
    var def = MOMENTS[id];
    if (!def || cur) return false;
    if (def.once && hooks.seen && hooks.seen(id)) return false;
    if (def.cooldown && cooldowns[id] && cineT < cooldowns[id]) return false;
    var built = null;
    try { built = def.build ? def.build(data || {}, api) : null; } catch (e) { built = null; }
    if (!built || !built.script) return false;
    if (def.cooldown) cooldowns[id] = cineT + def.cooldown;
    if (def.once && hooks.markSeen) { try { hooks.markSeen(id); } catch (e) {} }
    return play(built.script, built.cast || {}, { kind: 'moment', id: id, lock: def.lock });
  }

  /* ---------------- mission glue ---------------- */
  var missionHooks = {
    intro: function (def, mapi, done) {
      if (!hooks.missionCast || !hooks.missionScene) return false;
      var sc = null, cast = null;
      try { cast = hooks.missionCast(def, mapi); sc = hooks.missionScene(def, 'intro'); } catch (e) { return false; }
      if (!sc) return false;
      return play(sc, cast, { id: def.id + ':intro', queue: false, onDone: function () { done(); } });
    },
    outro: function (def, mapi) {
      if (!hooks.missionCast || !hooks.missionScene) return false;
      var sc = null, cast = null;
      try { cast = hooks.missionCast(def, mapi); sc = hooks.missionScene(def, 'outro'); } catch (e) { return false; }
      if (!sc) return false;
      return play(sc, cast, { id: def.id + ':outro', queue: true });
    }
  };

  var api = {
    play: play,
    moment: moment,
    skip: skip,
    update: update,
    timeScale: timeScale,
    missionHooks: missionHooks,
    get active() { return !!cur; },
    get locksInput() { return !!cur && cur.lock; },
    get playingId() { return cur ? cur.id : null; }
  };
  return api;
}
