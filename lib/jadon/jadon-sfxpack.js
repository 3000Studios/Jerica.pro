/* Jadon's City real-sound pack (2026-12-05).
   Real recorded sound effects (CC0, fetched at build time — see
   assets/city/sfx/CREDITS.md) that complement the procedural WebAudio
   synth in jadon-audio.js. The pack ships as plain local audio files:
   no API keys, no network calls at runtime.

   createSfxPack(base) -> pack with:
     pack.play(name, {vol, dist, pitch, loop}) -> true/false
       Same option shape as audio.sfx(). Distance falloff matches the
       synth: vol / (1 + dist^2 / 120), silent past 70 m.
       {loop:true} keeps the sound looping (car alarm, dance beat) and
       returns a handle { stop() }; pack.stop(name) stops loops too.
     pack.names — the sfx() names this pack answers.
     pack.attach(audio) — wraps audio.sfx so the pack's names play the
       real recording instead of falling through to the synth, and sets
       audio.sfxpack = pack. Names answered:
         alarm  (NEW — car alarm; melee calls AUDIO.sfx('alarm') on a slam)
         glass  (NEW — window shatter; melee calls AUDIO.sfx('glass'))
         splat  (real recorded splat replaces the synth splat)
         laugh  (NEW — group of kids laughing)
         turbo  (NEW — real car pass-by whoosh)
         jingle (NEW — success jingle)
         whistle(NEW — cartoon slide whistle)
         horn   (NEW as an sfx() name — real beep-beep; audio.horn() the
                 method is untouched)
       Everything else (whoosh, boing, pop, coin, ...) still goes to the
       synth — no duplicates. The recorded whoosh/boing/pop files ship in
       the pack folder for future use but are NOT hooked into sfx().
   Nothing touches window/document until createSfxPack() is called, and
   every failure is silent (returns false) like the synth sfx. */

export var SFXPACK_FILES = {
  alarm: 'alarm.mp3',
  glass: 'glass.mp3',
  splat: 'splat.mp3',
  laugh: 'laugh.mp3',
  turbo: 'turbo.mp3',
  jingle: 'jingle.mp3',
  beat: 'beat.mp3',
  horn: 'horn.mp3',
  whistle: 'whistle.mp3',
  whoosh: 'whoosh.mp3',
  boing: 'boing.mp3',
  pop: 'pop.mp3'
};
var HOOKED = ['alarm', 'glass', 'splat', 'laugh', 'turbo', 'jingle', 'whistle', 'horn'];

export function createSfxPack(base) {
  base = base || '';
  var W = typeof window !== 'undefined' ? window : {};
  var pools = {};   // name -> [Audio, Audio]
  var loops = {};   // name -> Audio currently looping

  function mkEl(name) {
    if (typeof W.Audio !== 'function') return null;
    var el = new W.Audio();
    el.preload = 'auto';
    el.src = base + 'assets/city/sfx/' + SFXPACK_FILES[name];
    return el;
  }
  function elFor(name) {
    var pool = pools[name] || (pools[name] = [mkEl(name), mkEl(name)]);
    for (var i = 0; i < pool.length; i++) {
      var el = pool[i];
      if (el && (el.paused || el.ended)) return el;
    }
    return pool[0];
  }

  function play(name, opts) {
    if (!SFXPACK_FILES[name]) return false;
    opts = opts || {};
    var vol = opts.vol == null ? 1 : opts.vol, dist = opts.dist || 0;
    if (dist > 70) return false;
    var att = vol / (1 + dist * dist / 120);
    if (att < 0.01) return false;
    var el = elFor(name);
    if (!el) return false;
    try {
      el.loop = !!opts.loop;
      el.volume = Math.max(0, Math.min(1, att));
      el.playbackRate = opts.pitch || 1;
      try { el.currentTime = 0; } catch (e) {}
      var p = el.play();
      if (p && p.catch) p.catch(function () {});
      if (opts.loop) {
        loops[name] = el;
        return { stop: function () { stop(name); } };
      }
      return true;
    } catch (e) { return false; }
  }
  function stop(name) {
    var el = loops[name];
    if (el) { try { el.pause(); el.currentTime = 0; } catch (e) {} delete loops[name]; }
  }
  function stopAll() { Object.keys(loops).forEach(stop); }

  var pack = {
    play: play,
    stop: stop,
    stopAll: stopAll,
    names: HOOKED.slice(),
    files: SFXPACK_FILES,
    attach: function (audio) {
      if (!audio || typeof audio.sfx !== 'function' || audio.__sfxpack) return pack;
      var orig = audio.sfx;
      audio.sfx = function (name, opts) {
        if (HOOKED.indexOf(name) >= 0 && play(name, opts)) return true;
        return orig(name, opts);
      };
      audio.__sfxpack = true;
      audio.sfxpack = pack;
      return pack;
    }
  };
  return pack;
}
