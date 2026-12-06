/* Jadon's City audio (2026-12-02). Fork of lib/city/city-audio.js:
   - car radio ("Jadon FM"), synthesized engine, horn, chime (same API)
   - procedural cartoon sound effects: sfx(name, {vol, dist, pitch})
   - looping wind / rain beds and thunder
   - speech bubbles read aloud through speechSynthesis: say(text, voice)
   Everything is WebAudio, no sound files besides the radio playlist.
   Nothing touches window/document until createAudio() is called. */

export var SFX_NAMES = [
  'slap', 'punch', 'whoosh', 'thud', 'bounce', 'jump', 'doublejump', 'flip', 'land',
  'coin', 'gem', 'eat', 'drink', 'heal', 'hurt', 'ko', 'splat', 'pew', 'reload', 'empty',
  'bark', 'woof', 'wingflap', 'pickup', 'door', 'ding', 'angry', 'crash', 'skid', 'step',
  'thunder', 'ui', 'win', 'lose', 'squawk', 'boom', 'pop',
  'dance', 'laugh', 'raspberry', 'taunt',
  'thwip', 'shieldpop', 'ooh',   // gear piece
  /* SOUND piece: 'sob' (troll tears), 'page' (panels), 'denied' (locked),
     plus synth fallbacks for the pack-2 recordings 'cheer' / 'gasp'
     (jadon-sfx2.js overrides them with the real crowd / gasp). */
  'sob', 'page', 'denied', 'cheer', 'gasp',
  'bubblepop',   // living sky
  /* Super Builder wave 1: feel + photo + onboarding sounds */
  'dust', 'landhard', 'boingdown', 'boingup', 'shutter', 'sparkle', 'fanfare',
  /* SUPER wave 2 toys */
  'splash', 'vend', 'giggle', 'squeak', 'jingle1', 'jingle2', 'jingle3'
];

var VOICE_DEFAULTS = {
  kid: { pitch: 1.7, rate: 1.1 },
  woman: { pitch: 1.15, rate: 1.0 },
  man: { pitch: 0.9, rate: 1.0 },
  grandpa: { pitch: 0.6, rate: 0.82 },
  robot: { pitch: 0.25, rate: 0.9 }
};
var FEMALE_RE = /female|samantha|zira|susan|karen|moira|tessa|victoria|fiona|serena|aria|jenny|libby|sonia|hazel|catherine|allison|ava|joanna|salli|kimberly|ivy/i;
var MALE_RE = /\bmale|daniel|david|alex\b|fred|mark|george|guy|ryan|rishi|aaron|tom\b|james|matthew|justin|joey|brian/i;
var ROBOT_RE = /fred|zarvox|trinoids|robot|ralph|albert/i;

export function createAudio(playlist, onChange, onSpeak) {
  var W = typeof window !== 'undefined' ? window : {};
  var NAV = typeof navigator !== 'undefined' ? navigator : {};
  var SS = W.sessionStorage || null;
  playlist = playlist || [];
  var ctx = null, el = null, filt, gain, engO, engO2, engF, engG, master, sfxBus, ambBus;
  var noiseBuf = null;
  var windSrc = null, windG, windF, rainSrc = null, rainG, windLevel = 0, rainLevel = 0;
  var idx = 0, playing = false, muted = false, wantPlay = false, far = false;
  var sfxVol = 0.8;   // options menu: SFX bus level 0..1 (bus gain follows it)
  var voicesOn = true, active = 0, lastAt = {};
  var sfxVol = 0.8;   // Settings: SFX bus level 0..1 (the bus gain follows it)
  try { idx = Math.max(0, Math.min(playlist.length - 1, parseInt(SS.getItem('jcity.radio.idx') || '0', 10) || 0)); } catch (e) {}
  try { muted = SS.getItem('jcity.radio.muted') === '1'; } catch (e) {}
  try { voicesOn = SS.getItem('jcity.voices') !== '0'; } catch (e) {}

  function ensure() {
    if (ctx) return true;
    var AC = W.AudioContext || W.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = sfxVol; sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 1; ambBus.connect(master);
    // 2 s of white noise shared by every noisy effect and the beds
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    var nd = noiseBuf.getChannelData(0);
    for (var i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    try { if (typeof W.Audio === 'function') {
      el = new W.Audio(); el.preload = 'none';
      el.addEventListener('ended', function () { load(idx + 1); play(); });
      el.addEventListener('error', function () { if (playing) { load(idx + 1); play(); } });
      var src = ctx.createMediaElementSource(el);
      filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 18000; filt.Q.value = 0.7;
      gain = ctx.createGain(); gain.gain.value = 0.85;
      src.connect(filt); filt.connect(gain); gain.connect(master);
    } } catch (e) { /* train #3 hardening: the radio element is optional — if the
       media-element graph cannot be built, engine + sfx must still come up
       (a half-built ensure() used to poison every frame's update()). */ }
    // engine: two detuned oscillators through a low-pass, gain follows throttle
    engO = ctx.createOscillator(); engO.type = 'sawtooth'; engO2 = ctx.createOscillator(); engO2.type = 'square';
    engF = ctx.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 380; engF.Q.value = 2.5;
    engG = ctx.createGain(); engG.gain.value = 0;
    engO.connect(engF); engO2.connect(engF); engF.connect(engG); engG.connect(master);
    engO.frequency.value = 42; engO2.frequency.value = 21; engO.start(); engO2.start();
    if (playlist.length) load(idx);
    if (windLevel > 0) setWind(windLevel);
    if (rainLevel > 0) setRain(rainLevel);
    return true;
  }
  function resume() { if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} } }
  function meta() {
    var t = playlist[idx];
    if (!t) return;
    try { SS.setItem('jcity.radio.idx', String(idx)); } catch (e) {}
    if (NAV.mediaSession && W.MediaMetadata) {
      try { NAV.mediaSession.metadata = new W.MediaMetadata({ title: t.title, artist: t.artist, album: 'Jadon FM' }); } catch (e) {}
    }
    onChange && onChange(state());
  }
  function load(i) {
    if (!playlist.length) return;
    idx = ((i % playlist.length) + playlist.length) % playlist.length;
    if (el) el.src = playlist[idx].file;
    meta();
  }
  function play() {
    if (!ensure() || !el || !playlist.length) return;
    resume();
    wantPlay = true;
    var p = el.play();
    if (p && p.then) p.then(function () { playing = true; onChange && onChange(state()); }, function () { playing = false; onChange && onChange(state()); });
    else playing = true;
  }
  function pause() { wantPlay = false; if (el) el.pause(); playing = false; onChange && onChange(state()); }
  function toggle() { if (playing) pause(); else play(); }
  function next() { var was = playing || wantPlay; load(idx + 1); if (was) play(); }
  function prev() { var was = playing || wantPlay; load(idx - 1); if (was) play(); }
  /* Options menu: live SFX volume. Stored even before the context exists so
     a level picked in the menu is honoured the moment audio starts. */
  function setSfxVolume(v) {
    sfxVol = Math.max(0, Math.min(1, +v || 0));
    if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(sfxVol, ctx.currentTime, 0.05);
  }
  function setMuted(m) {
    muted = !!m;
    try { SS.setItem('jcity.radio.muted', muted ? '1' : '0'); } catch (e) {}
    if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.05);
    if (muted) { try { W.speechSynthesis && W.speechSynthesis.cancel(); } catch (e) {} stopClip(); pending = 0; }
    onChange && onChange(state());
  }
  /* Settings: live SFX volume. Stored even before the context exists so
     a level set at boot is the level the bus is born with. */
  function setSfxVolume(v) {
    sfxVol = Math.max(0, Math.min(1, +v || 0));
    if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(sfxVol, ctx.currentTime, 0.05);
  }
  /* per frame: where the listener is relative to the car */
  function update(inCar, distToCar, speed, throttle) {
    if (!ctx || !engO) return;   // train #3 hardening: never run on a half-built graph
    var now = ctx.currentTime;
    if (gain) {
      var g = inCar ? 0.85 : 0.5 * Math.max(0, 1 - distToCar / 38);
      gain.gain.setTargetAtTime(g, now, 0.25);
      filt.frequency.setTargetAtTime(inCar ? 18000 : 650, now, 0.2);
      if (!inCar && distToCar > 48 && playing) { el.pause(); playing = false; far = true; onChange && onChange(state()); }
      if (inCar && far && wantPlay) { far = false; play(); }
    }
    var s = Math.abs(speed || 0);
    var rpm = 1 + (s % 9.5) / 9.5 * 1.6 + Math.min(1, s / 30) * 0.8; // fake gear steps
    engO.frequency.setTargetAtTime(38 * rpm, now, 0.08); engO2.frequency.setTargetAtTime(19 * rpm, now, 0.08);
    engF.frequency.setTargetAtTime(260 + 260 * rpm + (throttle > 0 ? 220 : 0), now, 0.1);
    engG.gain.setTargetAtTime(inCar ? 0.035 + Math.min(0.05, s * 0.0015) + (throttle > 0 ? 0.025 : 0) : 0, now, 0.12);
  }
  function horn() {
    if (!ensure()) return;
    resume();
    var t = ctx.currentTime, g = ctx.createGain(); g.gain.value = 0; g.connect(master);
    [349, 440].forEach(function (f) { var o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; o.connect(lp); lp.connect(g); o.start(t); o.stop(t + 0.5); });
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.02); g.gain.setValueAtTime(0.12, t + 0.42); g.gain.linearRampToValueAtTime(0, t + 0.5);
  }
  function chime() { // GPS turn / alert chime
    if (!ctx) return;
    var t = ctx.currentTime, g = ctx.createGain(); g.connect(master); g.gain.value = 0;
    [880, 1318].forEach(function (f, i) { var o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t + i * 0.14); o.stop(t + i * 0.14 + 0.3); });
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.03); g.gain.linearRampToValueAtTime(0, t + 0.5);
  }
  function state() { return { idx: idx, track: playlist[idx], playing: playing, muted: muted, voices: voicesOn, wind: windLevel, rain: rainLevel }; }

  /* ---------- procedural sfx building blocks ---------- */
  var P = 1; // pitch multiplier of the sound being built
  function track(node, end) {
    active++;
    node.onended = function () { active = Math.max(0, active - 1); };
    node.stop(end);
  }
  // envelope on a fresh gain: quick attack, exponential decay
  function env(dest, t, peak, att, dur) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.003, att));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(att + 0.01, dur));
    g.connect(dest);
    return g;
  }
  /* o: {f, f2, dur, type, vol, att, lin, vib, vibD, lp, bp, q, mid} */
  function tone(dest, t, o) {
    var dur = o.dur || 0.15, f = (o.f || 440) * P;
    var osc = ctx.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, t);
    if (o.mid) osc.frequency.linearRampToValueAtTime(o.mid * P, t + dur * 0.4);
    if (o.f2) {
      if (o.lin) osc.frequency.linearRampToValueAtTime(o.f2 * P, t + dur);
      else osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2 * P), t + dur);
    }
    var node = osc;
    if (o.vib) {
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = o.vib; lg.gain.value = (o.vibD || 20) * P;
      lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t); track(lfo, t + dur + 0.05);
    }
    if (o.lp || o.bp) {
      var fl = ctx.createBiquadFilter(); fl.type = o.bp ? 'bandpass' : 'lowpass';
      fl.frequency.value = (o.bp || o.lp) * P; fl.Q.value = o.q || 1;
      node.connect(fl); node = fl;
    }
    node.connect(env(dest, t, o.vol == null ? 0.3 : o.vol, o.att || 0.005, dur));
    osc.start(t); track(osc, t + dur + 0.05);
  }
  /* o: {dur, vol, type:'lowpass'|'highpass'|'bandpass', f, f2, q, att, rate} */
  function noise(dest, t, o) {
    var dur = o.dur || 0.1;
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    src.playbackRate.value = o.rate || 1;
    var fl = ctx.createBiquadFilter(); fl.type = o.type || 'lowpass';
    fl.frequency.setValueAtTime((o.f || 1000) * P, t);
    if (o.f2) fl.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2 * P), t + dur);
    fl.Q.value = o.q || 0.8;
    src.connect(fl); fl.connect(env(dest, t, o.vol == null ? 0.3 : o.vol, o.att || 0.003, dur));
    src.start(t, Math.random() * 1.5); track(src, t + dur + 0.05);
  }
  function notes(dest, t, list, step, o) {
    for (var i = 0; i < list.length; i++) {
      tone(dest, t + i * step, { f: list[i], dur: o.dur || step * 1.6, type: o.type || 'square', vol: o.vol || 0.12, lp: o.lp });
    }
  }

  var BUILD = {
    slap: function (d, t) { noise(d, t, { type: 'bandpass', f: 2600, q: 1.2, dur: 0.09, vol: 0.9 }); tone(d, t, { f: 900, f2: 380, dur: 0.07, type: 'triangle', vol: 0.25 }); },
    punch: function (d, t) { tone(d, t, { f: 190, f2: 55, dur: 0.18, type: 'sine', vol: 0.6 }); noise(d, t, { f: 900, dur: 0.07, vol: 0.5 }); tone(d, t + 0.01, { f: 600, f2: 300, dur: 0.06, type: 'square', vol: 0.06, lp: 1500 }); },
    whoosh: function (d, t) { noise(d, t, { type: 'bandpass', f: 350, f2: 2200, q: 1.5, dur: 0.28, vol: 0.45, att: 0.08 }); },
    thud: function (d, t) { tone(d, t, { f: 130, f2: 42, dur: 0.28, vol: 0.6 }); noise(d, t, { f: 420, dur: 0.12, vol: 0.5 }); },
    bounce: function (d, t) { tone(d, t, { f: 160, f2: 620, dur: 0.42, type: 'triangle', vol: 0.32, vib: 16, vibD: 45, lin: true }); },
    jump: function (d, t) { tone(d, t, { f: 280, f2: 720, dur: 0.16, type: 'square', vol: 0.09, lp: 2600 }); },
    doublejump: function (d, t) { tone(d, t, { f: 420, f2: 1050, dur: 0.14, type: 'square', vol: 0.08, lp: 3200 }); tone(d, t + 0.07, { f: 840, f2: 1680, dur: 0.12, type: 'triangle', vol: 0.12 }); },
    flip: function (d, t) { noise(d, t, { type: 'bandpass', f: 700, f2: 3200, q: 2, dur: 0.32, vol: 0.4, att: 0.06 }); notes(d, t + 0.1, [1319, 1760, 2093], 0.05, { type: 'sine', vol: 0.08 }); },
    land: function (d, t) { tone(d, t, { f: 110, f2: 50, dur: 0.14, vol: 0.35 }); noise(d, t, { f: 350, dur: 0.08, vol: 0.3 }); },
    coin: function (d, t) { tone(d, t, { f: 988, dur: 0.07, type: 'square', vol: 0.08, lp: 5000 }); tone(d, t + 0.07, { f: 1319, dur: 0.3, type: 'square', vol: 0.08, lp: 5000 }); },
    gem: function (d, t) { notes(d, t, [1047, 1319, 1568, 2093, 2637], 0.05, { type: 'sine', vol: 0.14, dur: 0.25 }); },
    eat: function (d, t) { for (var i = 0; i < 3; i++) noise(d, t + i * 0.09 + Math.random() * 0.02, { type: 'bandpass', f: 1500 + Math.random() * 900, q: 1.5, dur: 0.06, vol: 0.6 }); },
    drink: function (d, t) { tone(d, t, { f: 260, f2: 900, dur: 0.45, type: 'sine', vol: 0.18, vib: 22, vibD: 60 }); noise(d, t, { type: 'bandpass', f: 600, f2: 2400, q: 4, dur: 0.45, vol: 0.25, att: 0.05 }); },
    heal: function (d, t) { notes(d, t, [784, 988, 1175, 1568, 1976, 2349], 0.06, { type: 'triangle', vol: 0.09, dur: 0.3 }); noise(d, t, { type: 'highpass', f: 6000, dur: 0.5, vol: 0.08, att: 0.1 }); },
    hurt: function (d, t) { tone(d, t, { f: 360, f2: 170, dur: 0.24, type: 'sawtooth', vol: 0.18, bp: 800, q: 2.5 }); tone(d, t, { f: 180, f2: 90, dur: 0.24, type: 'triangle', vol: 0.15 }); },
    ko: function (d, t) {
      tone(d, t, { f: 760, f2: 380, dur: 0.1, type: 'square', vol: 0.12, lp: 2500 }); noise(d, t, { f: 1200, dur: 0.05, vol: 0.3 });
      tone(d, t + 0.12, { f: 1500, f2: 260, dur: 0.85, type: 'sine', vol: 0.22, vib: 7, vibD: 30 });
    },
    splat: function (d, t) { noise(d, t, { f: 1600, f2: 300, dur: 0.2, vol: 0.7 }); tone(d, t, { f: 220, f2: 70, dur: 0.12, vol: 0.3 }); },
    pew: function (d, t) { tone(d, t, { f: 1500, f2: 320, dur: 0.12, type: 'square', vol: 0.07, lp: 4000 }); },
    reload: function (d, t) { noise(d, t, { type: 'highpass', f: 2500, dur: 0.03, vol: 0.5 }); tone(d, t + 0.01, { f: 900, dur: 0.03, type: 'square', vol: 0.04 }); noise(d, t + 0.14, { type: 'highpass', f: 1800, dur: 0.04, vol: 0.55 }); tone(d, t + 0.15, { f: 600, dur: 0.04, type: 'square', vol: 0.05 }); },
    empty: function (d, t) { noise(d, t, { type: 'highpass', f: 3200, dur: 0.025, vol: 0.35 }); },
    bark: function (d, t) { tone(d, t, { f: 430, mid: 680, f2: 400, dur: 0.13, type: 'sawtooth', vol: 0.25, bp: 1100, q: 2.5, lin: true }); noise(d, t, { type: 'bandpass', f: 1400, q: 1, dur: 0.08, vol: 0.2 }); },
    woof: function (d, t) { tone(d, t, { f: 200, mid: 320, f2: 170, dur: 0.28, type: 'sawtooth', vol: 0.32, bp: 600, q: 2, lin: true }); noise(d, t, { f: 700, dur: 0.15, vol: 0.25 }); },
    wingflap: function (d, t) { noise(d, t, { f: 700, f2: 250, dur: 0.11, vol: 0.4, att: 0.02 }); noise(d, t + 0.13, { f: 600, f2: 220, dur: 0.1, vol: 0.3, att: 0.02 }); },
    pickup: function (d, t) { tone(d, t, { f: 660, f2: 1320, dur: 0.12, type: 'triangle', vol: 0.2 }); tone(d, t + 0.09, { f: 1320, dur: 0.12, type: 'sine', vol: 0.12 }); },
    door: function (d, t) { tone(d, t, { f: 160, f2: 240, dur: 0.38, type: 'sawtooth', vol: 0.06, bp: 900, q: 6, vib: 28, vibD: 25, lin: true }); noise(d, t + 0.38, { f: 400, dur: 0.08, vol: 0.4 }); },
    ding: function (d, t) { tone(d, t, { f: 1568, dur: 0.9, type: 'sine', vol: 0.18 }); tone(d, t, { f: 3136, dur: 0.5, type: 'sine', vol: 0.05 }); },
    angry: function (d, t) { tone(d, t, { f: 115, f2: 95, dur: 0.5, type: 'sawtooth', vol: 0.12, lp: 750, vib: 11, vibD: 12, att: 0.04 }); },
    crash: function (d, t) { noise(d, t, { f: 2400, f2: 400, dur: 0.35, vol: 0.6 }); tone(d, t, { f: 95, f2: 40, dur: 0.3, vol: 0.45 }); tone(d, t, { f: 330, dur: 0.25, type: 'square', vol: 0.04, lp: 2000 }); tone(d, t, { f: 473, dur: 0.2, type: 'square', vol: 0.03, lp: 2000 }); },
    skid: function (d, t) { noise(d, t, { type: 'bandpass', f: 2300, f2: 1600, q: 9, dur: 0.55, vol: 0.5, att: 0.03 }); tone(d, t, { f: 950, f2: 760, dur: 0.55, type: 'sawtooth', vol: 0.02, bp: 1900, q: 6, vib: 30, vibD: 40 }); },
    step: function (d, t) { noise(d, t, { f: 520, dur: 0.05, vol: 0.12 }); },
    thunder: function (d, t) {
      noise(d, t, { f: 3000, f2: 500, dur: 0.25, vol: 0.35, rate: 0.7 });
      noise(d, t + 0.05, { f: 900, f2: 70, dur: 2.8, vol: 0.55, att: 0.12, rate: 0.35 });
      noise(d, t + 0.5, { f: 240, f2: 60, dur: 2.2, vol: 0.45, att: 0.3, rate: 0.25 });
    },
    // rubber chicken squeak: two wobbly squeezes
    squawk: function (d, t) {
      tone(d, t, { f: 820, mid: 1500, f2: 900, dur: 0.16, type: 'square', vol: 0.09, bp: 1700, q: 3, vib: 32, vibD: 120, lin: true });
      tone(d, t + 0.17, { f: 1100, mid: 1800, f2: 700, dur: 0.22, type: 'square', vol: 0.08, bp: 1900, q: 3, vib: 38, vibD: 140, lin: true });
      noise(d, t, { type: 'bandpass', f: 2600, q: 4, dur: 0.12, vol: 0.12 });
    },
    // cartoon ground pound
    boom: function (d, t) { tone(d, t, { f: 90, f2: 32, dur: 0.55, vol: 0.7 }); noise(d, t, { f: 700, f2: 120, dur: 0.45, vol: 0.55 }); tone(d, t + 0.05, { f: 300, f2: 900, dur: 0.3, type: 'triangle', vol: 0.12, vib: 18, vibD: 60, lin: true }); },
    pop: function (d, t) { tone(d, t, { f: 600, f2: 1400, dur: 0.07, type: 'triangle', vol: 0.18 }); noise(d, t, { type: 'highpass', f: 3000, dur: 0.04, vol: 0.25 }); },
    // gear piece: foam dart gun — a snappy little air *thwip*
    thwip: function (d, t) { noise(d, t, { type: 'bandpass', f: 2100, f2: 750, q: 1.6, dur: 0.055, vol: 0.5 }); tone(d, t, { f: 320, f2: 140, dur: 0.045, type: 'triangle', vol: 0.22 }); },
    // gear piece: shield bubble pop — a glass bell shattering politely
    shieldpop: function (d, t) { tone(d, t, { f: 1568, dur: 0.55, type: 'sine', vol: 0.16 }); tone(d, t, { f: 2093, dur: 0.75, type: 'sine', vol: 0.13 }); tone(d, t + 0.02, { f: 2637, dur: 0.6, type: 'sine', vol: 0.09 }); tone(d, t + 0.03, { f: 3136, dur: 0.45, type: 'sine', vol: 0.06 }); noise(d, t, { type: 'highpass', f: 5200, dur: 0.12, vol: 0.14 }); },
    // gear piece: the crowd goes "ooooh" (home runs, near misses)
    ooh: function (d, t) { tone(d, t, { f: 470, mid: 690, f2: 640, dur: 0.5, type: 'triangle', vol: 0.14, lin: true }); tone(d, t + 0.03, { f: 495, mid: 715, f2: 660, dur: 0.48, type: 'triangle', vol: 0.1, lin: true }); noise(d, t, { type: 'bandpass', f: 900, q: 1.2, dur: 0.4, vol: 0.06, att: 0.08 }); },
    // living sky: a bubble popping (bubble-rain event), pitch jittered by the caller
    bubblepop: function (d, t) { tone(d, t, { f: 500, f2: 1250, dur: 0.06, type: 'sine', vol: 0.2 }); noise(d, t, { type: 'highpass', f: 3800, dur: 0.03, vol: 0.1 }); },
    /* ---- Super Builder wave 1: feel + photo + onboarding ---- */
    // soft dust puff for medium landings: all breath, no thump
    dust: function (d, t) { noise(d, t, { f: 480, f2: 160, dur: 0.28, vol: 0.32, att: 0.03 }); tone(d, t, { f: 95, f2: 55, dur: 0.16, vol: 0.16 }); },
    // hard landing: a floor thump with a springy cartoon tail
    landhard: function (d, t) { tone(d, t, { f: 105, f2: 38, dur: 0.24, vol: 0.55 }); noise(d, t, { f: 700, f2: 200, dur: 0.16, vol: 0.4 }); tone(d, t + 0.05, { f: 300, f2: 130, dur: 0.2, type: 'triangle', vol: 0.14, vib: 20, vibD: 40, lin: true }); },
    // squash down / stretch up springs (paired with the feel module)
    boingdown: function (d, t) { tone(d, t, { f: 520, f2: 130, dur: 0.22, type: 'triangle', vol: 0.2, vib: 24, vibD: 60, lin: true }); },
    boingup: function (d, t) { tone(d, t, { f: 160, f2: 640, dur: 0.24, type: 'triangle', vol: 0.18, vib: 20, vibD: 50, lin: true }); },
    // camera shutter: two mechanical clicks
    shutter: function (d, t) { noise(d, t, { type: 'highpass', f: 2800, dur: 0.03, vol: 0.5 }); noise(d, t + 0.08, { type: 'highpass', f: 2200, dur: 0.04, vol: 0.42 }); tone(d, t + 0.01, { f: 1900, dur: 0.03, type: 'square', vol: 0.05, lp: 4200 }); },
    // collectible sparkle: tiny ascending chime run
    sparkle: function (d, t) { notes(d, t, [1568, 2093, 2637, 3136], 0.045, { type: 'sine', vol: 0.1, dur: 0.22 }); },
    // onboarding complete: a proper little trumpet moment
    fanfare: function (d, t) {
      notes(d, t, [523, 659, 784], 0.11, { type: 'square', vol: 0.07, lp: 3200, dur: 0.16 });
      tone(d, t + 0.33, { f: 1047, dur: 0.55, type: 'square', vol: 0.09, lp: 3200, vib: 5, vibD: 7 });
      tone(d, t + 0.33, { f: 784, dur: 0.55, type: 'triangle', vol: 0.1 });
      tone(d, t + 0.33, { f: 1319, dur: 0.4, type: 'sine', vol: 0.06 });
    },
    // fountain splash: a scooping water sweep plus three droplet plinks
    splash: function (d, t) {
      noise(d, t, { f: 2600, f2: 500, dur: 0.4, vol: 0.5, att: 0.02 });
      noise(d, t + 0.05, { type: 'bandpass', f: 900, f2: 2400, q: 1.5, dur: 0.3, vol: 0.3, att: 0.04 });
      tone(d, t + 0.12, { f: 1250, f2: 1900, dur: 0.09, type: 'sine', vol: 0.1 });
      tone(d, t + 0.22, { f: 1550, f2: 2300, dur: 0.08, type: 'sine', vol: 0.08 });
      tone(d, t + 0.33, { f: 1050, f2: 1600, dur: 0.1, type: 'sine', vol: 0.07 });
    },
    // vending machine: motor grumble, a clunk, the snack thumping into the tray
    vend: function (d, t) {
      tone(d, t, { f: 110, dur: 0.5, type: 'sawtooth', vol: 0.1, lp: 500, vib: 24, vibD: 8 });
      noise(d, t + 0.08, { type: 'bandpass', f: 700, q: 2, dur: 0.3, vol: 0.15 });
      tone(d, t + 0.52, { f: 190, f2: 60, dur: 0.16, vol: 0.5 });
      noise(d, t + 0.52, { f: 800, dur: 0.08, vol: 0.4 });
      tone(d, t + 0.66, { f: 1568, dur: 0.35, type: 'sine', vol: 0.1 });
    },
    // short high giggle (the single-grape dud, merry-go-round wheee layer)
    giggle: function (d, t) { for (var i = 0; i < 5; i++) tone(d, t + i * 0.09, { f: 1180 - i * 40, f2: 920 - i * 30, dur: 0.08, type: 'triangle', vol: 0.13, vib: 34, vibD: 30 }); },
    // swing-chain squeak: two rusty wobbles, up then down
    squeak: function (d, t) {
      tone(d, t, { f: 620, mid: 940, f2: 700, dur: 0.16, type: 'sawtooth', vol: 0.05, bp: 1500, q: 7, lin: true });
      tone(d, t + 0.17, { f: 880, mid: 560, f2: 640, dur: 0.15, type: 'sawtooth', vol: 0.045, bp: 1300, q: 7, lin: true });
    },
    // boombox jingle 1: short funky — bouncy bass, square lead, hat ticks (~1.3 s)
    jingle1: function (d, t) {
      notes(d, t, [131, 131, 165, 196, 165, 147], 0.17, { type: 'triangle', vol: 0.24, dur: 0.15, lp: 800 });
      notes(d, t + 0.02, [523, 659, 784, 659], 0.26, { type: 'square', vol: 0.06, lp: 2600, dur: 0.18 });
      for (var i = 0; i < 6; i++) noise(d, t + i * 0.17 + 0.085, { type: 'highpass', f: 6500, dur: 0.03, vol: 0.06 });
    },
    // boombox jingle 2: chiptune — fast square arpeggio with a square-wave tail
    jingle2: function (d, t) {
      notes(d, t, [523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.09, { type: 'square', vol: 0.07, lp: 4200, dur: 0.09 });
      tone(d, t + 0.74, { f: 1568, dur: 0.4, type: 'square', vol: 0.06, lp: 4200, vib: 8, vibD: 12 });
      notes(d, t, [262, 330, 392], 0.18, { type: 'triangle', vol: 0.14, dur: 0.14, lp: 1200 });
    },
    // boombox jingle 3: sleepy tuba — slow low oompahs that trail off yawning
    jingle3: function (d, t) {
      tone(d, t, { f: 98, dur: 0.42, type: 'triangle', vol: 0.3, lp: 600, vib: 4, vibD: 5 });
      tone(d, t + 0.46, { f: 98, dur: 0.42, type: 'triangle', vol: 0.28, lp: 600, vib: 4, vibD: 5 });
      tone(d, t + 0.92, { f: 147, dur: 0.5, type: 'triangle', vol: 0.26, lp: 600, vib: 4, vibD: 6 });
      tone(d, t + 1.46, { f: 131, f2: 92, dur: 0.9, type: 'triangle', vol: 0.22, lp: 550, vib: 3, vibD: 8, lin: true });
      noise(d, t + 1.5, { f: 500, f2: 200, dur: 0.7, vol: 0.06, att: 0.2 });
    },
    ui: function (d, t) { tone(d, t, { f: 1250, dur: 0.04, type: 'sine', vol: 0.12 }); },
    win: function (d, t) {
      notes(d, t, [523, 659, 784], 0.12, { type: 'square', vol: 0.08, lp: 3500 });
      tone(d, t + 0.36, { f: 1047, dur: 0.7, type: 'square', vol: 0.09, lp: 3500, vib: 6, vibD: 8 });
      tone(d, t + 0.36, { f: 784, dur: 0.7, type: 'triangle', vol: 0.08 });
    },
    // short funky stinger for dances: bouncy bass line, square lead, hat ticks (~1.5 s)
    dance: function (d, t) {
      notes(d, t, [98, 98, 147, 98, 196, 175, 147, 131], 0.19, { type: 'triangle', vol: 0.22, dur: 0.16, lp: 900 });
      notes(d, t + 0.02, [392, 392, 587, 784], 0.38, { type: 'square', vol: 0.05, lp: 2600, dur: 0.2 });
      for (var i = 0; i < 8; i++) noise(d, t + i * 0.19 + 0.095, { type: 'highpass', f: 6000, dur: 0.03, vol: 0.06 });
    },
    // kid giggle for the point-and-laugh taunt
    laugh: function (d, t) { for (var i = 0; i < 4; i++) tone(d, t + i * 0.11, { f: 880 - i * 60, f2: 640 - i * 40, dur: 0.09, type: 'triangle', vol: 0.16, vib: 30, vibD: 25 }); },
    // cartoon raspberry: low buzzing saw with a fast wobble
    raspberry: function (d, t) { tone(d, t, { f: 85, dur: 0.5, type: 'sawtooth', vol: 0.3, lp: 700, vib: 26, vibD: 38 }); noise(d, t, { type: 'bandpass', f: 500, q: 1, dur: 0.45, vol: 0.12 }); },
    // playground "na-na" chant for the can't-catch-me taunt
    taunt: function (d, t) { notes(d, t, [392, 330, 440, 392, 330], 0.14, { type: 'square', vol: 0.09, lp: 2800, dur: 0.13 }); },
    lose: function (d, t) {
      var n = [392, 370, 349];
      for (var i = 0; i < n.length; i++) tone(d, t + i * 0.32, { f: n[i], dur: 0.3, type: 'sawtooth', vol: 0.1, lp: 1100 });
      tone(d, t + 0.96, { f: 330, f2: 300, dur: 0.9, type: 'sawtooth', vol: 0.1, lp: 1100, vib: 5, vibD: 10 });
    },
    /* ---- SOUND piece additions ---- */
    // cartoon sob: two shaky descending whimpers (Grumble's tears)
    sob: function (d, t) {
      tone(d, t, { f: 620, f2: 370, dur: 0.4, type: 'triangle', vol: 0.22, vib: 11, vibD: 26 });
      tone(d, t + 0.46, { f: 540, f2: 320, dur: 0.5, type: 'triangle', vol: 0.19, vib: 12, vibD: 30 });
      noise(d, t + 0.2, { type: 'bandpass', f: 900, q: 2, dur: 0.08, vol: 0.06 });
    },
    // soft panel swish for menus / map / outfit picker opening
    page: function (d, t) { noise(d, t, { type: 'bandpass', f: 800, f2: 2600, q: 1.4, dur: 0.13, vol: 0.22, att: 0.02 }); tone(d, t + 0.02, { f: 1250, dur: 0.05, type: 'sine', vol: 0.05 }); },
    // short low buzz for "can't do that" (locked outfit, denied action)
    denied: function (d, t) { tone(d, t, { f: 140, dur: 0.09, type: 'square', vol: 0.14, lp: 700 }); tone(d, t + 0.12, { f: 130, dur: 0.13, type: 'square', vol: 0.14, lp: 700 }); },
    // synth fallback for the recorded crowd (jadon-sfx2 'cheer' wins when loaded)
    cheer: function (d, t) {
      noise(d, t, { type: 'bandpass', f: 700, f2: 1500, q: 0.7, dur: 1.1, vol: 0.3, att: 0.25 });
      notes(d, t + 0.05, [523, 659, 784, 1047], 0.09, { type: 'triangle', vol: 0.1, dur: 0.3 });
    },
    // synth fallback for the recorded gasp (jadon-sfx2 'gasp' wins when loaded):
    // a fast inhale — rising filtered noise with a little voice on top
    gasp: function (d, t) {
      noise(d, t, { type: 'bandpass', f: 500, f2: 2600, q: 2.5, dur: 0.22, vol: 0.4, att: 0.01 });
      tone(d, t + 0.03, { f: 660, f2: 1180, dur: 0.18, type: 'sine', vol: 0.1 });
    }
  };

  /* sfx(name, {vol=1, dist=0, pitch=1}) */
  function sfx(name, opts) {
    var b = BUILD[name];
    if (!b || muted) return false;
    if (!ensure()) return false;
    if (ctx.state === 'suspended') { resume(); }
    opts = opts || {};
    var vol = opts.vol == null ? 1 : opts.vol, dist = opts.dist || 0;
    if (dist > 70) return false;
    var att = vol / (1 + dist * dist / 120);
    if (att < 0.01) return false;
    var now = ctx.currentTime;
    // keep rapid repeats (footsteps, pew spam) from piling up
    var minGap = name === 'step' ? 0.09 : 0.03;
    if (lastAt[name] && now - lastAt[name] < minGap) return false;
    if (active > 48 && name !== 'win' && name !== 'lose' && name !== 'ko') return false;
    lastAt[name] = now;
    var out = ctx.createGain(); out.gain.value = att; out.connect(sfxBus);
    P = (opts.pitch || 1) * (name === 'step' ? 0.9 + Math.random() * 0.2 : 1);
    try { b(out, now + 0.005); } catch (e) { P = 1; return false; }
    P = 1;
    var life = name === 'thunder' ? 3.5 : 2.2;
    setTimeout(function () { try { out.disconnect(); } catch (e) {} }, life * 1000);
    return true;
  }
  function thunder() { return sfx('thunder', { vol: 1 }); }

  /* ---------- weather beds ---------- */
  function loopNoise() {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s;
  }
  function setWind(k) {
    windLevel = Math.max(0, Math.min(1, +k || 0));
    if (!ctx) return;
    if (!windSrc && windLevel > 0) {
      windSrc = loopNoise(); windSrc.playbackRate.value = 0.5;
      windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 420; windF.Q.value = 1.1;
      windG = ctx.createGain(); windG.gain.value = 0;
      var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 220;
      lfo.connect(lg); lg.connect(windF.frequency); lfo.start();
      var lfo2 = ctx.createOscillator(), lg2 = ctx.createGain(); lfo2.frequency.value = 0.31; lg2.gain.value = 0.35;
      var wm = ctx.createGain(); wm.gain.value = 0.65; lfo2.connect(lg2); lg2.connect(wm.gain); lfo2.start();
      windSrc.connect(windF); windF.connect(wm); wm.connect(windG); windG.connect(ambBus); windSrc.start();
    }
    if (windG) windG.gain.setTargetAtTime(windLevel * 0.28, ctx.currentTime, 0.6);
  }
  function setRain(k) {
    rainLevel = Math.max(0, Math.min(1, +k || 0));
    if (!ctx) return;
    if (!rainSrc && rainLevel > 0) {
      rainSrc = loopNoise();
      var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
      var pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 3200; pk.Q.value = 1; pk.gain.value = 5;
      rainG = ctx.createGain(); rainG.gain.value = 0;
      rainSrc.connect(hp); hp.connect(lp); lp.connect(pk); pk.connect(rainG); rainG.connect(ambBus); rainSrc.start();
    }
    if (rainG) rainG.gain.setTargetAtTime(rainLevel * 0.18, ctx.currentTime, 0.8);
  }

  /* ---------- pre-rendered voice clips (Real Voices piece) ----------
     Fixed character lines are pre-rendered with free Piper neural voices
     into assets/city/voice/<char>/*.mp3 with a manifest.json index.
     say() plays the matching clip when one exists and falls back to live
     speechSynthesis ONLY for dynamic text (names, spelled words, anything
     not in a fixed line bank). A real-human recording listed in the
     manifest under chars[char].human (<char>/human/<lineId>.mp3) always
     wins over the neural render. Bolt the robot has NO clips on purpose:
     kind 'robot' (or char 'bolt') stays on the synthetic voice. */
  var VOICE_BASE = (function () {
    try { var s = W.document && W.document.querySelector('script[data-base]'); return (s ? s.getAttribute('data-base') : '') + 'assets/city/voice/'; }
    catch (e) { return 'assets/city/voice/'; }
  })();
  var KIND_CHAR = { man: 'crowd-m', woman: 'crowd-f', kid: 'crowd-kid', grandpa: 'crowd-grandpa', robot: null };
  var vManifest = null, vLoading = false, vIndex = null, vEl = null;
  function vHash(t) { // FNV-1a over the normalized line text
    var s = String(t).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').toLowerCase(), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function loadVoiceManifest() {
    if (vManifest || vLoading || typeof W.fetch !== 'function') return;
    vLoading = true;
    W.fetch(VOICE_BASE + 'manifest.json').then(function (r) { return r.json(); }).then(function (m) {
      vManifest = m; vIndex = {};
      var chars = (m && m.chars) || {};
      Object.keys(chars).forEach(function (ck) {
        var clips = chars[ck].clips || {}, human = chars[ck].human || {};
        Object.keys(clips).forEach(function (id) {
          var c = clips[id], h = vHash(c.text);
          (vIndex[h] = vIndex[h] || {})[ck] = { file: c.file, human: human[id] || null };
        });
      });
    }).catch(function () { vManifest = null; }).then(function () { vLoading = false; });
  }
  function playClip(hit) {
    if (typeof W.Audio !== 'function') return false;
    try {
      if (!vEl) { vEl = new W.Audio(); vEl.preload = 'auto'; }
      pending++;
      var settled = false;
      function done() { if (!settled) { settled = true; pending = Math.max(0, pending - 1); } }
      vEl.onended = done;
      vEl.onerror = function () {
        // a listed human recording that isn't on the server yet falls
        // back to the neural render of the same line
        if (hit.human && vEl.src.indexOf(hit.human) >= 0) { vEl.src = VOICE_BASE + hit.file; var p2 = vEl.play(); if (p2 && p2.catch) p2.catch(done); }
        else done();
      };
      vEl.src = VOICE_BASE + (hit.human || hit.file);
      var p = vEl.play();
      if (p && p.catch) p.catch(function () {});
      return true;
    } catch (e) { return false; }
  }
  function stopClip() { if (vEl) { try { vEl.pause(); } catch (e) {} pending = Math.max(0, pending - 1); } }
  /* Prefetch every clip of one character (call when a mission is accepted
     or a character walks in) so their lines play with zero load delay. */
  function preloadVoice(charKey) {
    loadVoiceManifest();
    if (!vManifest || typeof W.Audio !== 'function') return;
    var ch = (vManifest.chars || {})[charKey]; if (!ch) return;
    Object.keys(ch.clips || {}).forEach(function (id) { var a = new W.Audio(); a.preload = 'auto'; a.src = VOICE_BASE + ch.clips[id].file; });
  }

  /* ---------- speech ---------- */
  var SYN = W.speechSynthesis || null, Utt = W.SpeechSynthesisUtterance || null;
  var voiceList = [], pickCache = {}, lastSay = -1e9, pending = 0;
  function refreshVoices() {
    try { voiceList = SYN.getVoices() || []; } catch (e) { voiceList = []; }
    pickCache = {};
  }
  if (SYN) {
    refreshVoices();
    try { SYN.addEventListener ? SYN.addEventListener('voiceschanged', refreshVoices) : (SYN.onvoiceschanged = refreshVoices); } catch (e) {}
  }
  function pickVoice(kind, seed) {
    if (!voiceList.length) refreshVoices();
    if (!voiceList.length) return null;
    var key = kind + ':' + seed;
    if (pickCache[key] !== undefined) return pickCache[key];
    var en = voiceList.filter(function (v) { return /^en/i.test(v.lang || ''); });
    if (!en.length) en = voiceList;
    var fem = en.filter(function (v) { return FEMALE_RE.test(v.name); });
    var mal = en.filter(function (v) { return !FEMALE_RE.test(v.name) && MALE_RE.test(v.name); });
    var pool;
    if (kind === 'robot') { pool = en.filter(function (v) { return ROBOT_RE.test(v.name); }); if (!pool.length) pool = mal; }
    else if (kind === 'woman' || kind === 'kid') pool = fem;
    else pool = mal;
    if (!pool.length) pool = en;
    var v = pool[seed % pool.length] || null;
    pickCache[key] = v;
    return v;
  }
  /* say(text, {pitch, rate, kind, char}) — char names a pre-rendered
     character (see manifest); without one, the voice kind maps to the
     matching crowd character. A clip hit plays INSTEAD of TTS. */
  function say(text, voice) {
    if (!voicesOn || muted || !text) return false;
    var now = Date.now();
    if (now - lastSay < 1200) return false;
    voice = voice || {};
    var kind = VOICE_DEFAULTS[voice.kind] ? voice.kind : 'man';
    loadVoiceManifest();
    if (vIndex) {
      var charKey = voice.char || KIND_CHAR[kind];
      var hit = charKey ? (vIndex[vHash(text)] || {})[charKey] : null;
      if (hit && playClip(hit)) {
        lastSay = now;
        if (onSpeak) { try { onSpeak(text); } catch (e) {} }
        return true;
      }
    }
    if (!SYN || !Utt) return false;
    lastSay = now;
    var def = VOICE_DEFAULTS[kind];
    var pitch = voice.pitch == null ? def.pitch : voice.pitch;
    var rate = voice.rate == null ? def.rate : voice.rate;
    if (pending > 2) { try { SYN.cancel(); } catch (e) {} stopClip(); pending = 0; }
    var u;
    try { u = new Utt(String(text).slice(0, 160)); } catch (e) { return false; }
    var seed = Math.floor(Math.abs(pitch * 997 + rate * 31));
    var v = pickVoice(kind, seed);
    if (v) { u.voice = v; u.lang = v.lang; }
    u.pitch = Math.max(0, Math.min(2, pitch));
    u.rate = Math.max(0.5, Math.min(2, rate));
    u.volume = 0.9;
    pending++;
    u.onend = u.onerror = function () { pending = Math.max(0, pending - 1); };
    try { SYN.speak(u); } catch (e) { pending = Math.max(0, pending - 1); return false; }
    if (onSpeak) { try { onSpeak(text); } catch (e) {} }   // radio auto-duck hook (Piece 7)
    return true;
  }
  function setVoices(on) {
    voicesOn = !!on;
    try { SS.setItem('jcity.voices', voicesOn ? '1' : '0'); } catch (e) {}
    if (!voicesOn) { if (SYN) { try { SYN.cancel(); } catch (e) {} } stopClip(); pending = 0; }
    onChange && onChange(state());
  }

  loadVoiceManifest();   // warm the clip index so the first line can already be a real voice
  if (NAV.mediaSession) {
    try {
      NAV.mediaSession.setActionHandler('nexttrack', next);
      NAV.mediaSession.setActionHandler('previoustrack', prev);
      NAV.mediaSession.setActionHandler('play', play);
      NAV.mediaSession.setActionHandler('pause', pause);
    } catch (e) {}
  }
  return {
    ensure: ensure, play: play, pause: pause, toggle: toggle, next: next, prev: prev,
    setMuted: setMuted, isMuted: function () { return muted; }, update: update, horn: horn, chime: chime, state: state,
    sfx: sfx, setSfxVolume: setSfxVolume, sfxVolume: function () { return sfxVol; }, setWind: setWind, setRain: setRain, thunder: thunder,
    say: say, setVoices: setVoices, voicesOn: function () { return voicesOn; }, preloadVoice: preloadVoice,
    names: SFX_NAMES
  };
}
