/* Jadon's City radio (Piece 7, RADIO-OUTFITS-SAVE.md §1).
   Stations are DATA: { id, name, djLine, tracks: [{ title, src, duration }] }.
   Only the Boss's own published 3000 Studios songs may ever appear on a
   3000 FM station. A station with no delivered tracks plays its station
   ident + a vinyl-static sweep, then auto-advances. NO substitute songs.

   Playback: one <audio> element, same-origin files under /audio/radio/,
   300 ms crossfade between tracks, own volume (Settings slider), auto-duck
   while a character speaks. Plays on foot and in cars alike; changing
   seats never restarts the track.

   ALWAYS ON (Final touches): once the game has started the radio plays
   continuously — on foot, in cars, in menus and panels. The ONLY stop is
   the OFF station, and only the player can choose it: toggle() (the Play
   buttons / P key) flips between OFF and Boss Beats instead of pausing,
   so nothing in the game can silently pause the music. Two volume buses
   stack: the radio's own volume (setVolume, Settings "Radio volume") and
   a music master (setMusicVolume, Settings "Music volume") that the
   radio's gain routes through.
   Nothing touches window/document until createRadio() is called. */

/* ================= station data =================
   TO ADD A SONG (station population checklist, spec §1):
   1. Drop the file into  audio/radio/<station-folder>/  in the repo.
   2. Add a track entry below with the title exactly as published.
   3. Commit, auto-deploy, verify live.                                  */
export var STATIONS = [
  { id: 'off', name: 'Radio Off', djLine: '', tracks: [] },
  {
    id: 'boss', name: '3000 FM', sub: 'Boss Beats', djLine: 'Boss Beats! Songs by 3000 Studios.',
    tracks: [
      { title: 'The Ride Does Not Ask', artist: '3000 Studios', src: 'audio/radio/boss-beats/the-ride-does-not-ask.mp3', duration: 40 },
      { title: 'Subwoofer Pressure', artist: '3000 Studios', src: 'audio/radio/boss-beats/subwoofer-pressure.mp3', duration: 179 },
      { title: 'Always Feel Like', artist: '3000 Studios', src: 'audio/radio/boss-beats/always-feel-like.mp3', duration: 195 },
      { title: 'Gemini', artist: '3000 Studios', src: 'audio/radio/boss-beats/gemini.mp3', duration: 69 },
      { title: 'After Hours Heaven', artist: '3000 Studios', src: 'audio/radio/boss-beats/after-hours-heaven.mp3', duration: 309 },
      { title: 'Got a Lot Going On', artist: '3000 Studios', src: 'audio/radio/boss-beats/got-a-lot-going-on.mp3', duration: 147 },
      { title: 'Black Hole Thumb', artist: '3000 Studios', src: 'audio/radio/boss-beats/black-hole-thumb.mp3', duration: 190 },
      { title: 'Watch Me Move', artist: '3000 Studios', src: 'audio/radio/boss-beats/watch-me-move.mp3', duration: 237 },
      { title: 'Saxx', artist: '3000 Studios', src: 'audio/radio/boss-beats/saxx.mp3', duration: 82 },
      { title: 'Entertain Us', artist: '3000 Studios', src: 'audio/radio/boss-beats/entertain-us.mp3', duration: 270 },
      { title: 'More Mass', artist: '3000 Studios', src: 'audio/radio/boss-beats/more-mass.mp3', duration: 217 },
      { title: 'What\'s Up', artist: '3000 Studios', src: 'audio/radio/boss-beats/whats-up.mp3', duration: 479 },
      { title: 'Dressed Like a Rumor', artist: '3000 Studios', src: 'audio/radio/boss-beats/dressed-like-a-rumor.mp3', duration: 200 },
      { title: 'Famous in This Lighting', artist: '3000 Studios', src: 'audio/radio/boss-beats/famous-in-this-lighting.mp3', duration: 238 },
      { title: 'Rising to the Potential', artist: '3000 Studios', src: 'audio/radio/boss-beats/rising-to-the-potential.mp3', duration: 136 },
      { title: 'Not Giving Up Tonight', artist: '3000 Studios', src: 'audio/radio/boss-beats/not-giving-up-tonight.mp3', duration: 228 },
      { title: 'Electric Skies', artist: '3000 Studios', src: 'audio/radio/boss-beats/electric-skies.mp3', duration: 431 },
      { title: 'Don\'t Tell Me What That Is', artist: '3000 Studios', src: 'audio/radio/boss-beats/dont-tell-me-what-that-is.mp3', duration: 200 },
      { title: 'Fresh Prince of Mars', artist: '3000 Studios', src: 'audio/radio/boss-beats/fresh-prince-of-mars.mp3', duration: 104 },
      { title: 'Microwave Cowboy', artist: '3000 Studios', src: 'audio/radio/boss-beats/microwave-cowboy.mp3', duration: 151 },
      { title: 'The Peepers', artist: '3000 Studios', src: 'audio/radio/boss-beats/the-peepers.mp3', duration: 208 },
      { title: 'Quarter Goblin', artist: '3000 Studios', src: 'audio/radio/boss-beats/quarter-goblin.mp3', duration: 210 },
      { title: 'Motel Television', artist: '3000 Studios', src: 'audio/radio/boss-beats/motel-television.mp3', duration: 208 },
      { title: 'Go Get the Shovel', artist: '3000 Studios', src: 'audio/radio/boss-beats/go-get-the-shovel.mp3', duration: 166 },
      { title: 'Cruise Voltage', artist: '3000 Studios', src: 'audio/radio/boss-beats/cruise-voltage.mp3', duration: 163 }
    ]
  },
  {
    id: 'cruise', name: '3000 FM-2', sub: 'Cruise Mix', djLine: 'Cruise Mix! Chill songs by 3000 Studios.',
    tracks: [
      { title: 'Tropical Bass Land', artist: '3000 Studios', src: 'audio/radio/cruise-mix/tropical-bass-land.mp3', duration: 108 },
      { title: 'The Room Goes Cold', artist: '3000 Studios', src: 'audio/radio/cruise-mix/the-room-goes-cold.mp3', duration: 193 },
      { title: 'Battleship The Room Gets Cold', artist: '3000 Studios', src: 'audio/radio/cruise-mix/battleship-the-room-gets-cold.mp3', duration: 192 },
      { title: 'Boss Room Goes Cold', artist: '3000 Studios', src: 'audio/radio/cruise-mix/boss-room-goes-cold.mp3', duration: 193 },
      { title: 'Bass Polya', artist: '3000 Studios', src: 'audio/radio/cruise-mix/bass-polya.mp3', duration: 199 },
      { title: 'Put On Feeling It', artist: '3000 Studios', src: 'audio/radio/cruise-mix/put-on-feeling-it.mp3', duration: 160 },
      { title: 'Podcast Theme', artist: '3000 Studios', src: 'audio/radio/cruise-mix/podcast-theme.mp3', duration: 164 },
      { title: 'Midnight Haunt DnB', artist: '3000 Studios', src: 'audio/radio/cruise-mix/midnight-haunt-dnb.mp3', duration: 207 },
      { title: 'Pressure Has a Name', artist: '3000 Studios', src: 'audio/radio/cruise-mix/pressure-has-a-name.mp3', duration: 182 },
      { title: 'Taqueesha Can\'t Never Get', artist: '3000 Studios', src: 'audio/radio/cruise-mix/taqueesha-cant-never-get.mp3', duration: 197 },
      { title: 'Cloaked', artist: '3000 Studios', src: 'audio/radio/cruise-mix/cloaked.mp3', duration: 257 },
      { title: 'Sub Bass Heartbeat', artist: '3000 Studios', src: 'audio/radio/cruise-mix/sub-bass-heartbeat.mp3', duration: 72 },
      { title: 'Hangar Forge', artist: '3000 Studios', src: 'audio/radio/cruise-mix/hangar-forge.mp3', duration: 360 },
      { title: 'God in the Subwoofer', artist: '3000 Studios', src: 'audio/radio/cruise-mix/god-in-the-subwoofer.mp3', duration: 208 },
      { title: 'Menu Ambient', artist: '3000 Studios', src: 'audio/radio/cruise-mix/menu-ambient.mp3', duration: 105 },
      { title: 'Die in a Fire', artist: '3000 Studios', src: 'audio/radio/cruise-mix/die-in-a-fire.mp3', duration: 479 }
    ]
  },
  {
    id: 'talk', name: 'City Talk 101', sub: 'Town Talk', djLine: 'City Talk 101! News you almost need.',
    tracks: [] /* no songs: rotating announcements, see TALK_LINES */
  }
];

/* City Talk 101: funny town announcements (spec §1 station 3). */
export var TALK_LINES = [
  'City Talk 101! Traffic is stopped on Duck Street. The ducks are crossing. Again. Nobody minds.',
  'Weather update: it is a great day to be a kid in this city. More sunshine after the break.',
  'Lost and found: one rocket dog was seen flying over the park. He looked very happy. He is not lost.',
  'Traffic alert: a banana peel has been spotted near the arcade. Drive careful, everybody!',
  'The lighthouse keeper says the light is extra sparkly tonight. Picnics are go.',
  'Sports news: the Great Car Swap Meet is coming. Shine your hubcaps, Jadon City!',
  'Public notice: Grumble the troll has been grumbling near the bridge. He is mostly harmless. Mostly.',
  'Duck Street update: the ducks have finished crossing. Traffic is moving. The ducks thank you.',
  'Weather desk: if it rains paint today, it is probably Jadon. Back to you in the studio.',
  'Reminder: the Toy Box has new capes for Rocket. That is all. That is the announcement.'
];

var FADE_MS = 300, IDENT_MS = 3000, TALK_EVERY_MS = 20000;

/* createRadio({ base, say(text), onChange(state), onDirty() })
   - base: asset base prefix (the game's BASE, e.g. '/').
   - say: optional TTS hook (the game's AUDIO.say) for City Talk lines.
   - onChange: HUD updates (station, track, playing).
   - onDirty: persistence hook (auto-save markDirty). */
export function createRadio(opts) {
  opts = opts || {};
  var W = typeof window !== 'undefined' ? window : {};
  var base = opts.base || '';
  var el = null, ctx = null;
  var stationIdx = 0, trackIdx = 0;
  var playing = false, wantPlay = false;
  var volume = 0.6, musicVol = 1, ducked = false, duckTimer = 0;   /* FINAL-TOUCHES: musicVol = Music volume master bus */
  var duckF = 1;   /* SOUND piece: continuous duck factor (1 = full volume);
                      setDucked() is the binary 0.3 hold, setDuckLevel(f)
                      is the cutscene engine's per-shot curve. */
  var fadeTimer = 0, identTimer = 0, talkTimer = 0, talkLine = 0;
  var restored = null;

  function station() { return STATIONS[stationIdx]; }
  function track() { var s = station(); return s.tracks[trackIdx] || null; }
  function state() {
    var s = station(), t = track();
    return {
      stationIdx: stationIdx, stationId: s.id, stationName: s.name, stationSub: s.sub || '',
      trackIdx: trackIdx, track: t, playing: playing, volume: volume, musicVolume: musicVol,
      title: s.id === 'talk' ? 'Town announcements' : t ? t.title : s.id === 'off' ? '' : 'Station ident'
    };
  }
  function emit() { if (opts.onChange) { try { opts.onChange(state()); } catch (e) {} } }
  function dirty() { if (opts.onDirty) { try { opts.onDirty(); } catch (e) {} } }

  function ensureEl() {
    if (el || typeof W.Audio !== 'function') return el;
    el = new W.Audio();
    el.preload = 'metadata';
    el.addEventListener('ended', function () { nextTrack(1); });
    el.addEventListener('error', function () { if (station().tracks.length) nextTrack(1); });
    return el;
  }

  /* --- tiny WebAudio kit for the ident jingle + vinyl static (no files) --- */
  function ensureCtx() {
    if (ctx) return ctx;
    var AC = W.AudioContext || W.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    return ctx;
  }
  function playIdent() {
    var c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
    var t0 = c.currentTime + 0.02, out = c.createGain();
    out.gain.value = targetVol();
    out.connect(c.destination);
    // two-note station ident (cheerful fifth)
    [523.25, 783.99].forEach(function (f, i) {
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.22 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.22 + 0.3);
      o.connect(g); g.connect(out); o.start(t0 + i * 0.22); o.stop(t0 + i * 0.22 + 0.35);
    });
    // vinyl static sweep: 1.6 s of softening filtered noise
    var len = Math.floor(c.sampleRate * 1.6);
    var buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = c.createBufferSource(); src.buffer = buf;
    var hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400;
    var ng = c.createGain(); ng.gain.value = 0.12;
    src.connect(hp); hp.connect(ng); ng.connect(out); src.start(t0 + 0.45);
  }

  function targetVol() { return volume * duckF * musicVol; }   /* radio bus x duck curve x Music master (FINAL-TOUCHES x SOUND) */

  /* SOUND piece: a short tuning-static tick when the listener changes
     station (the ident's vinyl sweep, shrunk to a 0.35 s burst). */
  function playStaticTick() {
    var c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
    var t0 = c.currentTime + 0.01, out = c.createGain();
    out.gain.value = Math.max(0.05, targetVol());
    out.connect(c.destination);
    var len = Math.floor(c.sampleRate * 0.35);
    var buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / len);
    var src = c.createBufferSource(); src.buffer = buf;
    var hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    var ng = c.createGain(); ng.gain.value = 0.1;
    src.connect(hp); hp.connect(ng); ng.connect(out); src.start(t0);
  }
  function fadeTo(v, done) {
    if (!el) { if (done) done(); return; }
    if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = 0; }
    var from = el.volume, steps = 6, i = 0;
    fadeTimer = setInterval(function () {
      i++;
      el.volume = Math.max(0, Math.min(1, from + (v - from) * (i / steps)));
      if (i >= steps) { clearInterval(fadeTimer); fadeTimer = 0; if (done) done(); }
    }, FADE_MS / 2 / steps);
  }
  function fadeIn() { fadeTo(targetVol(), null); }

  function stopTalk() { if (talkTimer) { clearInterval(talkTimer); talkTimer = 0; } }
  function startTalk() {
    stopTalk();
    var announce = function () {
      var line = TALK_LINES[talkLine % TALK_LINES.length]; talkLine++;
      if (opts.say) { try { opts.say(line); } catch (e) {} }
      if (opts.onChange) { try { opts.onChange(state(), line); } catch (e) {} }
    };
    announce();
    talkTimer = setInterval(announce, TALK_EVERY_MS);
  }

  function clearIdent() { if (identTimer) { clearTimeout(identTimer); identTimer = 0; } }

  function loadTrack(i, autoplay) {
    var s = station();
    if (!s.tracks.length) return;
    trackIdx = ((i % s.tracks.length) + s.tracks.length) % s.tracks.length;
    var t = track();
    if (!ensureEl()) return;
    el.src = base + t.src;
    el.volume = 0;
    if (autoplay) {
      var p = el.play();
      if (p && p.then) p.then(function () { playing = true; fadeIn(); emit(); }, function () { playing = false; emit(); });
      else { playing = true; fadeIn(); }
    }
    emit(); dirty();
  }

  function applyStation(autoplay) {
    clearIdent(); stopTalk();
    var s = station();
    if (el) { el.pause(); playing = false; }
    if (s.id === 'off') { wantPlay = false; emit(); dirty(); return; }
    if (s.id === 'talk') { wantPlay = !!autoplay; if (autoplay) startTalk(); emit(); dirty(); return; }
    if (!s.tracks.length) {
      // empty station: ident + static, then auto-advance (spec §1)
      wantPlay = !!autoplay;
      if (autoplay) {
        playIdent();
        identTimer = setTimeout(function () { identTimer = 0; nextStation(1); }, IDENT_MS);
      }
      emit(); dirty(); return;
    }
    trackIdx = Math.max(0, Math.min(s.tracks.length - 1, trackIdx | 0));
    wantPlay = !!autoplay;
    loadTrack(trackIdx, autoplay);
    emit(); dirty();
  }

  function setStation(i, autoplay) {
    stationIdx = ((i % STATIONS.length) + STATIONS.length) % STATIONS.length;
    trackIdx = 0;
    applyStation(autoplay == null ? wantPlay || playing : autoplay);
  }
  function nextStation(dir) { playStaticTick(); setStation(stationIdx + (dir < 0 ? -1 : 1), true); }
  function nextTrack(dir) {
    var s = station();
    if (!s.tracks.length) { nextStation(dir); return; }
    loadTrack(trackIdx + (dir < 0 ? -1 : 1), playing || wantPlay);
  }

  function play() {
    var s = station();
    if (s.id === 'off') { nextStation(1); return; }
    wantPlay = true;
    if (s.id === 'talk') { startTalk(); emit(); return; }
    if (!s.tracks.length) { applyStation(true); return; }
    if (!ensureEl()) return;
    if (!el.src) loadTrack(trackIdx, true);
    else {
      var p = el.play();
      if (p && p.then) p.then(function () { playing = true; fadeIn(); emit(); }, function () { playing = false; emit(); });
      else { playing = true; fadeIn(); }
    }
    emit();
  }
  function pause() {
    wantPlay = false; stopTalk(); clearIdent();
    if (el) fadeTo(0, function () { if (el) el.pause(); });
    playing = false; emit();
  }
  /* The Play buttons / P key are the radio's on/off switch, and OFF is a
     STATION (Final touches): turning the radio off means choosing the Off
     station, turning it on means Boss Beats. There is no pause state the
     game can fall into — the music only ever stops at the Off station,
     and only the player can put it there. (pause() below stays for the
     OS media-session handler, an explicit player control.) */
  function toggle() {
    if (station().id === 'off') { setStation(bossIdx(), true); return; }
    if (playing || wantPlay) { setStation(offIdx(), false); return; }
    play();
  }
  function offIdx() { for (var i = 0; i < STATIONS.length; i++) if (STATIONS[i].id === 'off') return i; return 0; }
  function bossIdx() { for (var i = 0; i < STATIONS.length; i++) if (STATIONS[i].id === 'boss') return i; return 1; }

  /* auto-duck to 30% while a character speaks (spec §1). duckPulse covers
     one spoken line; setDucked is the manual hold. */
  function setDucked(on) {
    ducked = !!on;
    duckF = ducked ? 0.3 : 1;
    if (el && playing) el.volume = targetVol();
  }
  /* SOUND piece: continuous duck level for the cutscene engine's per-shot
     duck curves (0 = silent, 1 = full). setDucked() stays the binary hold
     and resets the factor to the classic 0.3 / 1. */
  function setDuckLevel(f) {
    duckF = Math.max(0, Math.min(1, +f == null ? 1 : +f));
    ducked = duckF < 1;
    if (el && playing) el.volume = targetVol();
  }
  function duckPulse() {
    setDucked(true);
    if (duckTimer) clearTimeout(duckTimer);
    duckTimer = setTimeout(function () { duckTimer = 0; setDucked(false); }, 2600);
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, +v || 0));
    if (el && playing) el.volume = targetVol();
    emit(); dirty();
  }

  /* Music volume: the master music bus (Settings slider). The radio's
     own gain routes through it — effective level = radio volume x music
     volume (x 0.3 while ducked). Persisted by the game in the save
     settings next to the radio's own volume. */
  function setMusicVolume(v) {
    musicVol = Math.max(0, Math.min(1, +v == null ? 1 : +v));
    if (el && playing) el.volume = targetVol();
    emit(); dirty();
  }

  /* restore from the auto-save: station + track, paused until the first
     user gesture (browser autoplay rules), then userGesture() resumes. */
  function restore(saved) {
    restored = saved || null;
    if (!saved) return;
    var idx = 0;
    for (var i = 0; i < STATIONS.length; i++) if (STATIONS[i].id === saved.station) idx = i;
    stationIdx = idx;
    trackIdx = saved.track | 0;
    if (saved.volume != null) volume = Math.max(0, Math.min(1, +saved.volume));
    var s = station();
    if (s.tracks.length) {
      trackIdx = Math.max(0, Math.min(s.tracks.length - 1, trackIdx));
      if (ensureEl()) { el.src = base + track().src; el.volume = 0; }
    }
    emit();
  }
  function userGesture() {
    if (station().id === 'off') return;
    if (!playing && !wantPlay) { wantPlay = true; applyStation(true); }
  }

  function savedState() { return { station: station().id, track: trackIdx, volume: volume }; }

  /* DADSUMMON PIECE: cut straight to one named track, playing now (the
     Dad Summon drops "The Room Gets Cold" the second the gesture lands).
     Snapshot with savedState() first; resumeState() puts it back after. */
  function playTrack(stationId, title) {
    var si = -1, ti = -1;
    for (var i = 0; i < STATIONS.length; i++) {
      if (STATIONS[i].id !== stationId) continue;
      si = i;
      for (var j = 0; j < STATIONS[i].tracks.length; j++) if (STATIONS[i].tracks[j].title === title) { ti = j; break; }
      break;
    }
    if (si < 0) return false;
    stationIdx = si; trackIdx = ti >= 0 ? ti : 0;
    wantPlay = true;
    applyStation(true);
    return true;
  }
  function resumeState(saved) {
    if (!saved) return;
    restore(saved);
    if (station().id !== 'off') { wantPlay = true; applyStation(true); }
  }

  if (typeof W !== 'undefined' && W.navigator && W.navigator.mediaSession && W.MediaMetadata) {
    try {
      W.navigator.mediaSession.setActionHandler('nexttrack', function () { nextStation(1); });
      W.navigator.mediaSession.setActionHandler('previoustrack', function () { nextStation(-1); });
      W.navigator.mediaSession.setActionHandler('play', play);
      W.navigator.mediaSession.setActionHandler('pause', pause);
    } catch (e) {}
  }

  return {
    state: state, savedState: savedState,
    nextStation: nextStation, prevStation: function () { nextStation(-1); },
    nextTrack: function () { nextTrack(1); }, prevTrack: function () { nextTrack(-1); },
    play: play, pause: pause, toggle: toggle,
    setVolume: setVolume, setDucked: setDucked, setDuckLevel: setDuckLevel, duckPulse: duckPulse,
    setVolume: setVolume, setMusicVolume: setMusicVolume, setDucked: setDucked, duckPulse: duckPulse,
    restore: restore, userGesture: userGesture,
    playTrack: playTrack, resumeState: resumeState,   /* DADSUMMON PIECE */
    stations: STATIONS
  };
}
