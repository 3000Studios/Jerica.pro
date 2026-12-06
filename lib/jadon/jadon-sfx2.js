/* Jadon's City real-sound pack 2 (Piece: SOUND, 2026-12-05).
   Two more real recorded effects (CC0 — see assets/city/sfx2/CREDITS.md)
   that the procedural synth in jadon-audio.js cannot do convincingly:
   a real crowd and a real gasp. Follows jadon-sfxpack.js's attach pattern
   exactly, so the two packs chain:

     createSfxPack(BASE).attach(AUDIO);   // pack 1 (existing boot line)
     createSfx2(BASE).attach(AUDIO);      // pack 2 (this piece)

   attach() wraps audio.sfx: names this pack answers play the recording;
   everything else falls through to whatever sfx was there before (pack 1,
   then the synth). The synth also carries simple 'cheer' / 'gasp'
   fallbacks, so the names still make a sound if a file ever fails.

   Names answered:
     cheer (NEW — crowd cheering + applause; cutscene outros, big wins)
     gasp  (NEW — one big surprised gasp; scheme reveals, troll GROW)

   Same rules as pack 1: plain local files, no API keys, no network at
   runtime, distance falloff identical to the synth (vol / (1 + d^2/120),
   silent past 70 m), every failure silent (returns false). */

export var SFX2_FILES = {
  cheer: 'cheer.mp3',
  gasp: 'gasp.mp3'
};
var HOOKED2 = ['cheer', 'gasp'];

export function createSfx2(base) {
  base = base || '';
  var W = typeof window !== 'undefined' ? window : {};
  var pools = {};   // name -> [Audio, Audio]
  var loops = {};   // name -> Audio currently looping

  function mkEl(name) {
    if (typeof W.Audio !== 'function') return null;
    var el = new W.Audio();
    el.preload = 'auto';
    el.src = base + 'assets/city/sfx2/' + SFX2_FILES[name];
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
    if (!SFX2_FILES[name]) return false;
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
    names: HOOKED2.slice(),
    files: SFX2_FILES,
    attach: function (audio) {
      if (!audio || typeof audio.sfx !== 'function' || audio.__sfx2) return pack;
      var orig = audio.sfx;
      audio.sfx = function (name, opts) {
        if (HOOKED2.indexOf(name) >= 0 && play(name, opts)) return true;
        return orig(name, opts);
      };
      audio.__sfx2 = true;
      audio.sfx2 = pack;
      return pack;
    }
  };
  return pack;
}
