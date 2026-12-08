/* Jerica's City — friend-code multiplayer (JC-P4-02 Phase C, 2-player P2P).
   Mirrors Jadon's proven model (lib/jadon/jadon-net.js, jadon.pro) exactly
   where it fits, shrunk to Jerica's 2-player scope:
   - PeerJS (vendored at /lib/jadon/vendor/peerjs.min.js, MIT) over WebRTC,
     free public signalling at 0.peerjs.com, Google STUN first + Open Relay
     Project free TURN fallback (same ICE_SERVERS as Jadon).
   - One player hosts: room id PEER_PREFIX + 6-char CODE. The other joins
     by typing that code. Direct P2P data channel — no central game server.
     (Jadon relays through the host because it allows 6 players; with 2
     players the host and the guest simply exchange state directly.)
   - Packets mirror Jadon's wire format: full 'st' object (position,
     heading, anim, nick, colour, outfit/look) on join + 1 s keyframe +
     outfit change; compact 's2' array between keyframes (15 Hz, only
     when something actually changed).
   - Kid safety (V12 hard rules): NO text chat, NO voice, NO stranger
     matching, NO random matchmaking, NO trackers. Nicknames only from the
     preset NICKS list, colours only from the preset palette. Friend codes
     only — nothing is discoverable. A second guest gets 'full' and is
     turned away. Every inbound packet is validated and rate-limited.
   - Graceful failure: if PeerJS cannot load or connect (offline, blocked,
     no room, timeout), the game plays solo exactly as before with a plain
     "couldn't connect — playing solo" note. Multiplayer NEVER breaks solo.
   - No document / window / THREE access at module top level (Jadon rule):
     pure helpers + the transport-free session are importable in Node for
     the harness; init(ctx) does all browser work. THREE comes from
     ctx.THREE; buildPerson is dynamically imported from
     '/lib/jadon/jadon-characters.js' (absolute path — no import map, no
     bare 'three', CSP-safe like jerica-game.js).
   - CSP NOTE (V18, JC-P4-04 — READ FIRST): the live _headers does NOT
     allow the PeerJS signalling channel any more. p4-02/p4-03 _headers
     had `connect-src 'self' https://0.peerjs.com wss://0.peerjs.com`,
     but the 09e59fc2 re-integration regenerated the CSP from
     tools/csp.mjs (whose BASE has connect-src 'self' only) and WIPED
     the PeerJS origins — live header on /game/ verified 2026-12-08:
     `connect-src 'self'`. PeerJS 1.5.5 builds its signalling socket
     with a bare `new WebSocket(...)` (no try/catch, no onerror) inside
     the Peer constructor, so a CSP-blocked socket throws synchronously
     out of `new Peer()` and NO join can ever start. No JavaScript in
     this file can relax CSP: the _headers fix MUST land with this
     patch (coordinator-owned: add the two 0.peerjs.com origins to
     tools/csp.mjs BASE['connect-src'] and regenerate _headers, then
     verify the live header). Until then every host/join fails fast
     with 'server' — which is at least honest and immediate, unlike
     the old 15 s 'slow' hang.
   - V18 (JC-P4-04, play-test #8 FAIL 4 — guest join 'slow' twice):
     the V13 guest-id fix is real and kept, but the join path had
     three more holes. (1) TIMEOUT INCLUDED THE SIGNALLING OPEN: the
     guest's 15 s 'slow' timer started at join(), before the Peer
     signalling socket had even opened — a cold PeerJS cloud handshake
     (socket + TLS + registration) can eat the whole budget, so the
     join died before peer.connect was ever attempted. The timer now
     starts at peer 'open' (new handlers.onReady), with a separate
     30 s SIGNAL_TIMEOUT_MS budget for the socket to open. (2) HOST
     SHOWED THE CODE BEFORE REGISTRATION: host() set 'hosting' (and
     the panel showed the code) the instant `new Peer()` returned,
     while the id only becomes routable at peer 'open' — a guest
     joining in that window got 'peer-unavailable' / "No room". The
     host now sits in a new 'registering' state (code hidden) until
     peer 'open' confirms the room exists, with a 30 s registration
     timeout instead of waiting forever. A taken room id is retried
     once with a fresh code. (3) JOIN TIMEOUT 15 s → 30 s: cold
     ICE + hello/welcome now gets a full 30 s after signalling is
     ready, re-armed at DataConnection open. (4) fail() RE-ENTRANCY:
     fail() used to tear the link down BEFORE setting state 'solo',
     so a synchronous 'close' from DataConnection.close() (PeerJS
     emits it whenever the channel is open) re-entered handleClose()
     while still 'joining' and failed AGAIN with a wrong error that
     fired first — a welcome timeout reported 'server' instead of
     'slow', a 'full' room reported 'server'. fail() now sets the
     terminal state first and closeLink() carries a tearingDown
     guard, so exactly one 'failed' event fires with the true reason.
     peerLinkFactory is now exported so the harness can drive the
     REAL adapter.
   - V13 (JC-P4-03 defect #8): a host whose signalling connection
     fails used to sit in "Waiting for your friend…" forever — the
     peer 'error' in 'hosting' state fell through handleClose() with
     no matching branch, and a synchronously-throwing Peer
     constructor was swallowed the same way. handleClose() now fails
     a host with no peer yet ('server'), and peerLinkFactory re-throws
     a constructor failure so host()/join() fail cleanly to solo.
   - V13 (JC-P4-03 defect #8, ROOT CAUSE): the guest used to create
     its Peer with the ROOM id as its own id — but the host already
     holds that id, so PeerJS answers 'unavailable-id' and EVERY join
     failed with "No room with that code" even when the room existed.
     The guest now registers under its own unique id (room id +
     '-g-' + random) and connects TO the room id; the host keeps the
     room id as its own. Proven in the harness with a fake PeerJS
     transport that replicates the per-id registry.
   - UI: a standalone 👥 Friends HUD button + panel (NOT a phone tab —
     play-test #6 found the phone's Shop/Dress Up dialogs invisible, so
     multiplayer does not depend on the phone dialog at all). */

export var CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0 O 1 I (Jadon)
export var CODE_LEN = 6;
export var PEER_PREFIX = 'jerica-'; // Jadon uses 'jcity-'; Jerica rooms are separate
export var MAX_PLAYERS = 2; // 2-player only — host + one guest
export var SEND_EVERY_MS = 66; // ~15 Hz own-state send (Jadon: 20 near / 10 far)
export var KEYFRAME_MS = 1000; // full 'st' at least once a second (Jadon)
export var JOIN_TIMEOUT_MS = 30000; // V18: was 15000 — too short for a cold PeerJS handshake once signalling + ICE are counted (see header note). Budget runs from peer 'open', re-armed at DataConnection open.
export var SIGNAL_TIMEOUT_MS = 30000; // V18: budget for the Peer signalling socket to open + register, per attempt (host register, guest join, guest rejoin). Fails closed instead of waiting forever.
export var REJOIN_BACKOFF_MS = [1000, 2000, 4000]; // guest auto-rejoin, max 3 (Jadon)
export var HOST_CODE_RETRIES = 1; // V18: one fresh-code retry when the room id is already taken while registering
export var MIN_PACKET_GAP_MS = 15; // inbound rate limit (~66/s max per peer)
export var WORLD_BOUND = 2000; // |x|,|z| sanity bound for inbound positions
export var HEIGHT_BOUND = 500; // |y| sanity bound

export var NICKS = [
  'Turbo Taco', 'Captain Pickle', 'Noodle Ninja', 'Pizza Pilot', 'Waffle Wizard',
  'Banana Boss', 'Bubble Bandit', 'Disco Dino', 'Jelly Jet', 'Muffin Monster',
  'Nacho Knight', 'Pancake Pirate', 'Rainbow Racer', 'Sneaky Sock', 'Taco Tornado',
  'Zippy Zebra', 'Bouncy Bean', 'Cosmic Cookie', 'Donut Duke', 'Funky Frog',
  'Giggle Goose', 'Happy Hotdog', 'Lazer Llama', 'Mega Meatball', 'Ninja Nugget',
  'Pickle Pop', 'Robo Rabbit', 'Silly Sloth', 'Spicy Sprout', 'Super Spud',
  'Thunder Toast', 'Wobbly Walrus', 'Yo-Yo Yeti', 'Cheese Comet', 'Crunchy Cactus',
  'Dizzy Dolphin', 'Fluffy Falcon', 'Gummy Gorilla', 'Jumpy Jaguar', 'Marshmallow Moose',
  'Popcorn Panda', 'Sparkle Shark'
];
export var COLORS = ['#ff3b3b', '#ff8a1f', '#ffd21f', '#4cd137', '#1fd1c1', '#2e86ff', '#7b5cff', '#ff4fd8', '#ff6f91', '#00b894', '#fdcb6e', '#a29bfe'];
/* Jerica on-foot anims only. A friend in the Jeep still shows at the Jeep's
   spot with the 'drive' pose; there is no remote car mesh in Phase C. */
export var ANIMS = ['idle', 'walk', 'run', 'jump', 'drive'];

export var ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turns:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
];
export var PEER_OPTIONS = { host: '0.peerjs.com', port: 443, secure: true, path: '/', key: 'peerjs', debug: 0, config: { iceServers: ICE_SERVERS, iceTransportPolicy: 'all' } };
export var PEERJS_SRC = '/lib/jadon/vendor/peerjs.min.js'; // vendored in-repo, same file Jadon uses

export var MESSAGES = {
  load: "Multiplayer couldn't load. Check your internet and try again!",
  browser: "This browser can't do multiplayer. Try Chrome, Edge or Safari!",
  server: "Can't reach the game server right now. Check your internet and try again!",
  noroom: 'No room with that code. Double-check it and try again!',
  badcode: 'Room codes are 6 letters and numbers. Check it and try again!',
  badnick: 'Pick a nickname from the list!',
  full: 'That room is full (2 players max). Try another one!',
  slow: 'Taking too long to connect. Try again!',
  hostleft: 'Your friend left the game.',
  guestleft: 'Your friend left the game.',
  back: "You're back in the room!",
  lost: 'Lost connection to the room.',
  inuse: 'Already in a room. Leave it first!',
  generic: 'Something went wrong with multiplayer. Try again!'
};
export var SOLO_NOTE = "Couldn't connect — playing solo. The game works fine on its own!";

/* Look keys synced with the outfit (customize.js DEFAULT_LOOK). Only
   string ids travel; unknown ids fall back to Jerica's classic look. */
export var LOOK_KEYS = ['top', 'bottom', 'shoes', 'jacket', 'hairStyle', 'hairColor', 'skin', 'hat', 'glasses', 'backpack', 'jewelry'];
export var DEFAULT_LOOK = {
  top: 'top-pink-hoodie', bottom: 'bot-purple-skirt', shoes: 'shoe-white',
  jacket: 'jacket-none', hairStyle: 'hair-ponytail', hairColor: 'hc-pink',
  skin: 'skin-tan', hat: 'hat-none', glasses: 'glasses-none',
  backpack: 'pack-none', jewelry: 'jewel-none'
};

/* ---------------- pure helpers (harness-tested) ---------------- */

export function makeCode(rand) {
  rand = rand || Math.random;
  var s = '';
  for (var i = 0; i < CODE_LEN; i++) s += CODE_ALPHABET.charAt(Math.floor(rand() * CODE_ALPHABET.length) % CODE_ALPHABET.length);
  return s;
}
export function makeRid() {
  var s = '';
  for (var i = 0; i < 16; i++) s += CODE_ALPHABET.charAt(Math.floor(Math.random() * CODE_ALPHABET.length) % CODE_ALPHABET.length);
  return s;
}
export function normCode(str) { return String(str == null ? '' : str).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
export function validCode(str) {
  if (typeof str !== 'string') return false;
  var c = normCode(str);
  if (c.length !== CODE_LEN) return false;
  for (var i = 0; i < c.length; i++) if (CODE_ALPHABET.indexOf(c.charAt(i)) < 0) return false;
  return true;
}
export function validNick(n) { return typeof n === 'string' && NICKS.indexOf(n) >= 0; }
export function validColor(c) { return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c); }

export function friendlyError(err) {
  var t = err && (err.type || err.message || err) || '';
  t = String(t);
  if (t === 'browser-incompatible') return MESSAGES.browser;
  if (t === 'peer-unavailable') return MESSAGES.noroom;
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed' || t === 'ssl-unavailable' || t === 'disconnected') return MESSAGES.server;
  if (MESSAGES[t]) return MESSAGES[t];
  return MESSAGES.generic;
}

export function r2(v) { return Math.round(v * 100) / 100; }
export function r3(v) { return Math.round(v * 1000) / 1000; }

/* Anim from movement, mirroring jerica-game.js step(): sprinting is
   speed > 6.5 m/s (line ~2077); airborne is !grounded. */
export function deriveAnim(o) {
  o = o || {};
  if (!o.grounded) return 'jump';
  if (o.driving) return 'drive';
  var sp = o.speed || 0;
  if (sp > 6.5 || (o.sprinting && sp > 0.5)) return 'run';
  if (sp > 0.5) return 'walk';
  return 'idle';
}

export function sanitizeLook(o) {
  var out = {};
  var i, k;
  for (i = 0; i < LOOK_KEYS.length; i++) {
    k = LOOK_KEYS[i];
    out[k] = (o && typeof o[k] === 'string' && o[k].length <= 40) ? o[k] : DEFAULT_LOOK[k];
  }
  return out;
}
export function sameLook(a, b) {
  if (!a || !b) return a === b;
  for (var i = 0; i < LOOK_KEYS.length; i++) if (a[LOOK_KEYS[i]] !== b[LOOK_KEYS[i]]) return false;
  return true;
}

/* Full state ('st', Jadon format): position, heading, anim, identity, look. */
export function encodeFull(state) {
  return {
    t: 'st',
    p: [r2(state.x || 0), r2(state.y || 0), r2(state.z || 0)],
    h: r3(state.heading || 0),
    a: ANIMS.indexOf(state.anim) >= 0 ? state.anim : 'idle',
    nick: state.nick || '', col: state.color || '', o: sanitizeLook(state.look)
  };
}
/* Compact state ('s2', Jadon format): [x, y, z, heading, animIndex]. */
export function encodeCompact(state) {
  return { t: 's2', l: [r2(state.x || 0), r2(state.y || 0), r2(state.z || 0), r3(state.heading || 0), Math.max(0, ANIMS.indexOf(state.anim))] };
}

/* Validate + normalise any inbound state packet. Returns null when the
   packet must be dropped (bad shape, bad numbers, out of bounds, unknown
   anim, bad identity). Never throws. */
export function decodeState(raw) {
  try {
    if (!raw || typeof raw !== 'object') return null;
    var out = null;
    if (raw.t === 'st') {
      if (!raw.p || raw.p.length !== 3) return null;
      var x = +raw.p[0], y = +raw.p[1], z = +raw.p[2], h = +raw.h;
      if (!isFinite(x) || !isFinite(y) || !isFinite(z) || !isFinite(h)) return null;
      if (Math.abs(x) > WORLD_BOUND || Math.abs(z) > WORLD_BOUND || Math.abs(y) > HEIGHT_BOUND) return null;
      var a = typeof raw.a === 'string' && ANIMS.indexOf(raw.a) >= 0 ? raw.a : 'idle';
      out = { x: x, y: y, z: z, heading: h, anim: a, full: true };
      if (typeof raw.nick === 'string' && validNick(raw.nick)) out.nick = raw.nick;
      if (typeof raw.col === 'string' && validColor(raw.col)) out.color = raw.col;
      if (raw.o && typeof raw.o === 'object') out.look = sanitizeLook(raw.o);
    } else if (raw.t === 's2') {
      if (!raw.l || raw.l.length !== 5) return null;
      var cx = +raw.l[0], cy = +raw.l[1], cz = +raw.l[2], ch = +raw.l[3], ca = +raw.l[4];
      if (!isFinite(cx) || !isFinite(cy) || !isFinite(cz) || !isFinite(ch) || !isFinite(ca)) return null;
      if (Math.abs(cx) > WORLD_BOUND || Math.abs(cz) > WORLD_BOUND || Math.abs(cy) > HEIGHT_BOUND) return null;
      if (ca < 0 || ca >= ANIMS.length || Math.floor(ca) !== ca) return null;
      out = { x: cx, y: cy, z: cz, heading: ch, anim: ANIMS[ca], full: false };
    } else {
      return null;
    }
    return out;
  } catch (e) { return null; }
}

/* ---------------- session: protocol + state machine ----------------
   Transport-free: the caller injects linkFactory(role, peerId, handlers)
   returning { send(obj), close() }. handlers: onReady (Peer signalling
   socket open + registered — V18: the join/register timers start HERE,
   not at link creation), onOpen (DataConnection open), onData, onClose,
   onError. The live adapter (PeerJS, in init()) and the harness adapter
   both speak this contract. Session states: solo | registering (host,
   room id not yet confirmed — V18) | hosting | joining |
   connected | reconnecting. Events via opts.onEvent(ev, data):
   status, peer (remote identity), remote (decoded state), left. */

export function createSession(opts) {
  opts = opts || {};
  var linkFactory = opts.linkFactory;
  var onEvent = opts.onEvent || function () {};
  var now = opts.now || function () { return Date.now(); };
  var setTimeoutFn = (opts.timers && opts.timers.setTimeout) || setTimeout;
  var clearTimeoutFn = (opts.timers && opts.timers.clearTimeout) || clearTimeout;
  var minGap = (typeof opts.minIntervalMs === 'number') ? opts.minIntervalMs : MIN_PACKET_GAP_MS;

  var s = {
    state: 'solo', role: null, code: null, nick: null, color: null, look: null,
    rid: null, peer: null, link: null, joinTimer: null, signalTimer: null, rejoinTimer: null,
    rejoinCount: 0, hostAttempts: 0, leaving: false, tearingDown: false, lastRx: 0, dropped: 0, gotBye: false,
    lastHelloFrom: null
  };

  function emit(ev, data) { try { onEvent(ev, data); } catch (e) { /* listener must never break the session */ } }
  function setState(st, detail) {
    s.state = st;
    emit('status', { state: st, detail: detail || null, code: s.code, role: s.role });
  }
  function clearTimers() {
    if (s.joinTimer) { try { clearTimeoutFn(s.joinTimer); } catch (e) {} s.joinTimer = null; }
    if (s.signalTimer) { try { clearTimeoutFn(s.signalTimer); } catch (e) {} s.signalTimer = null; }
    if (s.rejoinTimer) { try { clearTimeoutFn(s.rejoinTimer); } catch (e) {} s.rejoinTimer = null; }
  }
  /* V18: budget for the signalling socket to open. Fires fail() only
     while still waiting (registering / joining / reconnecting) — once
     the peer is open the timer is gone and the join timer owns the
     remaining budget. kind is the user-visible failure for that wait:
     'server' (host register), 'slow' (guest join), 'lost' (rejoin). */
  function armSignalTimer(kind) {
    if (s.signalTimer) { try { clearTimeoutFn(s.signalTimer); } catch (e) {} s.signalTimer = null; }
    s.signalTimer = setTimeoutFn(function () {
      s.signalTimer = null;
      if (s.state === 'registering' || s.state === 'joining' || s.state === 'reconnecting') fail(kind);
    }, SIGNAL_TIMEOUT_MS);
  }
  /* V18: (re)arm the join timer — the budget for the DataConnection to
     open AND the hello/welcome handshake to complete, counted from
     signalling-ready (onReady) or DataConnection-open (onOpen). */
  function armJoinTimer() {
    if (s.joinTimer) { try { clearTimeoutFn(s.joinTimer); } catch (e) {} s.joinTimer = null; }
    s.joinTimer = setTimeoutFn(function () {
      s.joinTimer = null;
      if (s.state === 'joining') fail('slow');
      else if (s.state === 'reconnecting') fail('lost');
    }, JOIN_TIMEOUT_MS);
  }
  function fail(kind, detail) {
    /* V18: set the terminal state FIRST, then tear down the link.
       closeLink() can synchronously emit 'close' (PeerJS 1.5.5
       DataConnection.close() emits 'close' whenever the channel is
       open), and the old order let that re-enter handleClose() while
       the state was still 'joining' — which failed AGAIN with a
       different (wrong) error that fired first and masked the real
       one: a welcome timeout reported 'server' instead of 'slow',
       a 'full' room reported 'server'. With the state set first the
       re-entrant event sees 'solo' and no-ops, and exactly one
       'failed' event fires. */
    var msg = MESSAGES[kind] || MESSAGES.generic;
    s.peer = null;
    setState('solo', { error: kind, message: msg });
    closeLink();
    emit('failed', { error: kind, message: msg, detail: detail || null });
  }
  function closeLink() {
    clearTimers();
    var l = s.link; s.link = null;
    if (l) {
      /* V18: teardown guard — a synchronous 'close'/'error' from
         closing the link must not re-enter handleClose()/onError()
         while the caller (fail, or the unavailable-id retry) is
         mid-teardown. Set false again right after; l.close() is
         synchronous in the PeerJS adapter. */
      s.tearingDown = true;
      try { l.close(); } catch (e) {}
      s.tearingDown = false;
    }
  }
  function helloMsg() {
    return { t: 'hello', nick: s.nick, col: s.color, o: sanitizeLook(s.look), rid: s.rid };
  }
  function welcomeMsg() {
    return { t: 'welcome', nick: s.nick, col: s.color, o: sanitizeLook(s.look), rid: s.rid };
  }

  function handleData(raw) {
    var t = now();
    if (t - s.lastRx < minGap) { s.dropped++; return; }
    s.lastRx = t;
    if (!raw || typeof raw !== 'object' || typeof raw.t !== 'string') { s.dropped++; return; }
    if (raw.t === 'hello') {
      if (s.role !== 'host') { s.dropped++; return; }
      if (!validNick(raw.nick) || !validColor(raw.col)) { s.dropped++; return; }
      var isRejoin = s.peer && raw.rid && s.peer.rid === raw.rid && s.peer.nick === raw.nick;
      s.peer = { nick: raw.nick, color: raw.col, look: sanitizeLook(raw.o), rid: (typeof raw.rid === 'string' ? raw.rid : null) };
      s.lastHelloFrom = raw.nick;
      try { if (s.link) s.link.send(welcomeMsg()); } catch (e) {}
      setState('connected');
      emit('peer', { peer: s.peer, rejoined: !!isRejoin });
      if (isRejoin) emit('status', { state: 'connected', detail: { message: MESSAGES.back }, code: s.code, role: s.role });
      return;
    }
    if (raw.t === 'welcome') {
      if (s.role !== 'guest') { s.dropped++; return; }
      if (!validNick(raw.nick) || !validColor(raw.col)) { s.dropped++; return; }
      clearTimers();
      s.rejoinCount = 0;
      s.peer = { nick: raw.nick, color: raw.col, look: sanitizeLook(raw.o), rid: (typeof raw.rid === 'string' ? raw.rid : null) };
      setState('connected');
      emit('peer', { peer: s.peer, rejoined: false });
      return;
    }
    if (raw.t === 'full') { fail('full'); return; }
    if (raw.t === 'bye') {
      s.gotBye = true;
      var wasHost = s.role === 'host';
      closeLink();
      s.peer = null;
      setState(wasHost ? 'hosting' : 'solo', { message: wasHost ? MESSAGES.guestleft : MESSAGES.hostleft });
      emit('left', { byPeer: true, message: wasHost ? MESSAGES.guestleft : MESSAGES.hostleft });
      return;
    }
    if (raw.t === 'st' || raw.t === 's2') {
      if (s.state !== 'connected' && s.state !== 'reconnecting') { s.dropped++; return; }
      var st = decodeState(raw);
      if (!st) { s.dropped++; return; }
      if (st.full && (st.nick || st.color || st.look)) {
        if (s.peer) {
          if (st.nick) s.peer.nick = st.nick;
          if (st.color) s.peer.color = st.color;
          if (st.look) s.peer.look = st.look;
          emit('peer', { peer: s.peer, rejoined: false });
        }
      }
      emit('remote', st);
      return;
    }
    s.dropped++;
  }

  function handleClose() {
    if (s.leaving || s.gotBye || s.tearingDown) return; // clean leave — nothing to rebuild
    if (s.state === 'connected' && s.role === 'guest' && s.rejoinCount < REJOIN_BACKOFF_MS.length) {
      var delay = REJOIN_BACKOFF_MS[s.rejoinCount];
      s.rejoinCount++;
      setState('reconnecting', { message: MESSAGES.lost, attempt: s.rejoinCount });
      s.rejoinTimer = setTimeoutFn(function () {
        s.rejoinTimer = null;
        if (s.leaving || s.state === 'solo') return;
        try {
          s.link = linkFactory('guest', PEER_PREFIX + s.code, makeHandlers());
        } catch (e) { fail('server'); return; }
        /* V18: the rejoin's signalling open gets its own budget — a
           rejoin that never opens used to sit in 'reconnecting'
           forever. onReady arms the join timer from there. */
        armSignalTimer('lost');
      }, delay);
      return;
    }
    if (s.state === 'connected' && s.role === 'host') {
      s.peer = null;
      setState('hosting', { message: MESSAGES.guestleft });
      emit('left', { byPeer: true, message: MESSAGES.guestleft });
      return;
    }
    if (s.state === 'joining') { fail('server'); return; }
    if (s.state === 'reconnecting') { fail('lost'); return; }
    /* V18: a host still registering has no connection to lose — a close
       here means the signalling channel died (or the peer id was
       taken). Fail to solo instead of waiting forever for a friend
       who can never arrive. */
    if (s.state === 'registering') { fail('server'); return; }
    /* V13: a host with no peer yet has no connection to lose — a close
       here means the signalling channel died (or the peer id was
       taken). Fail to solo instead of waiting forever for a friend
       who can never arrive. */
    if (s.state === 'hosting') { fail('server'); return; }
  }

  function makeHandlers() {
    return {
      /* V18: the Peer signalling socket is open and the id is
         registered with the cloud. For the host this is the moment
         the room actually exists (code becomes shareable); for the
         guest this is when the join budget starts and peer.connect
         is issued by the adapter. */
      onReady: function () {
        if (s.role === 'host') {
          if (s.state === 'registering') {
            if (s.signalTimer) { try { clearTimeoutFn(s.signalTimer); } catch (e) {} s.signalTimer = null; }
            setState('hosting');
          }
          return;
        }
        if (s.state === 'joining' || s.state === 'reconnecting') {
          if (s.signalTimer) { try { clearTimeoutFn(s.signalTimer); } catch (e) {} s.signalTimer = null; }
          armJoinTimer();
        }
      },
      onOpen: function () {
        if (s.role === 'guest') {
          clearTimers();
          try { if (s.link) s.link.send(helloMsg()); } catch (e) {}
          /* V18: re-arm from DataConnection open — the welcome wait
             gets the full JOIN_TIMEOUT_MS, and the fire-time state
             check means a late timer can never kill a live room. */
          armJoinTimer();
        }
      },
      onData: handleData,
      onClose: handleClose,
      onError: function (err) {
        if (s.tearingDown) return; // mid-teardown — the failure is already being reported
        var t = err && err.type;
        if (s.state === 'registering') {
          /* V18: room id taken while registering — one retry with a
             fresh code. Any other error (or a second collision)
             fails cleanly to solo. */
          if (t === 'unavailable-id' && s.role === 'host' && s.hostAttempts < HOST_CODE_RETRIES) {
            s.hostAttempts++;
            closeLink();
            s.code = makeCode();
            if (beginHostLink()) { setState('registering'); armSignalTimer('server'); }
            return;
          }
          fail('server');
          return;
        }
        if (s.state === 'joining') fail(t === 'peer-unavailable' ? 'noroom' : 'server');
        else if (s.state === 'connected' || s.state === 'hosting') handleClose();
        else if (s.state === 'reconnecting') fail('lost');
      }
    };
  }

  /* V18: (re)create the host link for the current code. Factored out
     of host() so the unavailable-id retry can run it again with a
     fresh code. Returns false after failing to solo. */
  function beginHostLink() {
    try {
      s.link = linkFactory('host', PEER_PREFIX + s.code, makeHandlers());
    } catch (e) { fail('server'); return false; }
    if (!s.link) { fail('server'); return false; }
    return true;
  }

  var api = {
    get state() { return s.state; },
    get code() { return s.code; },
    get role() { return s.role; },
    get peer() { return s.peer; },
    get dropped() { return s.dropped; },
    host: function (nick, color, look) {
      if (s.state !== 'solo') { emit('failed', { error: 'inuse', message: MESSAGES.inuse }); return false; }
      if (!validNick(nick)) { emit('failed', { error: 'badnick', message: MESSAGES.badnick }); return false; }
      if (!validColor(color)) color = COLORS[0];
      s.role = 'host'; s.nick = nick; s.color = color; s.look = sanitizeLook(look);
      s.code = makeCode(); s.rid = makeRid(); s.leaving = false; s.gotBye = false; s.rejoinCount = 0; s.hostAttempts = 0;
      if (!beginHostLink()) return false;
      /* V18: the room does NOT exist yet — the id only becomes
         routable when the Peer 'open' fires (onReady → 'hosting').
         Until then the panel shows 'registering' and hides the code,
         so nobody can join (and fail) against an unregistered id.
         A peer that never opens fails via the signal timer instead
         of sitting in "Waiting for your friend…" forever. */
      setState('registering');
      armSignalTimer('server');
      return true;
    },
    join: function (code, nick, color, look) {
      if (s.state !== 'solo') { emit('failed', { error: 'inuse', message: MESSAGES.inuse }); return false; }
      if (!validCode(code)) { emit('failed', { error: 'badcode', message: MESSAGES.badcode }); return false; }
      if (!validNick(nick)) { emit('failed', { error: 'badnick', message: MESSAGES.badnick }); return false; }
      if (!validColor(color)) color = COLORS[0];
      s.role = 'guest'; s.nick = nick; s.color = color; s.look = sanitizeLook(look);
      s.code = normCode(code); s.rid = makeRid(); s.leaving = false; s.gotBye = false; s.rejoinCount = 0;
      try {
        s.link = linkFactory('guest', PEER_PREFIX + s.code, makeHandlers());
      } catch (e) { fail('server'); return false; }
      if (!s.link) { fail('server'); return false; }
      setState('joining');
      /* V18: the 'slow' budget does NOT start here any more — the
         Peer signalling socket still has to open first, and a cold
         cloud handshake can eat the whole 15 s (the play-test #8
         failure). The signal timer bounds the socket open; onReady
         arms the 30 s join timer from signalling-ready. */
      armSignalTimer('slow');
      return true;
    },
    leave: function () {
      s.leaving = true;
      if (s.link && s.state === 'connected') { try { s.link.send({ t: 'bye' }); } catch (e) {} }
      closeLink();
      s.peer = null; s.role = null; s.code = null; s.leaving = false; s.gotBye = false; s.rejoinCount = 0; s.hostAttempts = 0;
      setState('solo');
      emit('left', { byPeer: false });
      return true;
    },
    /* Send own state. forceFull sends 'st' (join / keyframe / outfit
       change); otherwise the compact 's2'. Returns false when not linked. */
    sendState: function (state, forceFull) {
      if (!s.link || (s.state !== 'connected' && s.state !== 'reconnecting')) return false;
      var msg = forceFull
        ? encodeFull({ x: state.x, y: state.y, z: state.z, heading: state.heading, anim: state.anim, nick: s.nick, color: s.color, look: s.look })
        : encodeCompact(state);
      try { s.link.send(msg); return true; } catch (e) { return false; }
    },
    _handleData: handleData, // harness hook: inject an inbound packet
    _handleClose: handleClose // harness hook: inject a dropped connection
  };
  return api;
}

/* ---------------- live browser wiring: init(ctx) ---------------- */

var _ctx = null;
var _session = null;
var _panel = null;
var _hudBtn = null;
var _statusEl = null;
var _codeEl = null;
var _nickSel = null;
var _colorRow = null;
var _joinInput = null;
var _styleDone = false;
var _peerPromise = null;
var _buildPerson = null; // dynamically imported, cached
var _catalogs = null; // customize.js catalogs, dynamically imported, cached
var _remote = null; // { group, pivots, nick, color, look, tx, ty, tz, th, anim, phase, speed, label, labelCanvas, labelTex }
var _pendingRemote = null; // first state packet received before the avatar mesh exists
var _myColor = '#ff5da2';
var _myNick = 'Turbo Taco';
var _lastSent = null; // last compact payload sent (change gate)
var _lastSendAt = 0;
var _lastKeyAt = 0;
var _lastLookJson = '';
var _lookCheckAt = 0;
var _status = 'solo';
var _statusDetail = null;

function hasDom() {
  try { return typeof document !== 'undefined' && !!document && !!document.createElement; } catch (e) { return false; }
}
function el(id) { try { return document.getElementById(id); } catch (e) { return null; } }

function loadPeerJS() {
  if (_peerPromise) return _peerPromise;
  _peerPromise = new Promise(function (resolve, reject) {
    try {
      if (typeof window !== 'undefined' && window.Peer) { resolve(window.Peer); return; }
      var sc = document.createElement('script');
      sc.src = PEERJS_SRC;
      sc.async = true;
      sc.onload = function () {
        if (window.Peer) resolve(window.Peer);
        else reject(new Error('browser-incompatible'));
      };
      sc.onerror = function () { reject(new Error('network')); };
      document.head.appendChild(sc);
      setTimeout(function () { if (!window.Peer) reject(new Error('network')); }, 10000);
    } catch (e) { reject(e); }
  });
  _peerPromise.catch(function () { _peerPromise = null; }); // allow a later retry
  return _peerPromise;
}

/* PeerJS link adapter for the uniform contract createSession expects.
   Host side: the FIRST connection becomes the peer; any extra connection
   while one is live gets {t:'full'} and is closed (2-player max). */
/* Exported (V18) so the harness can drive the REAL adapter against a
   fake PeerJS transport instead of a copy of it. */
export function peerLinkFactory(PeerCtor) {
  var peer = null;
  var conn = null;
  return function (role, peerId, handlers) {
    var link = {
      send: function (obj) { try { if (conn && conn.open) conn.send(obj); } catch (e) {} },
      close: function () {
        try { if (conn) conn.close(); } catch (e) {}
        try { if (peer) peer.destroy(); } catch (e) {}
        conn = null; peer = null;
      }
    };
    try {
      /* V13 (JC-P4-03 defect #8, root cause): the guest MUST register
         under its OWN id. V12 created the guest Peer with the room id
         — which the host already holds — so PeerJS answered
         'unavailable-id' and every join failed with "No room with
         that code" even when the room existed. The guest now gets a
         unique id (room id + '-g-' + random) and connects TO the room
         id; the host keeps the room id as its own. */
      var ownId = role === 'guest' ? peerId + '-g-' + makeRid() : peerId;
      peer = new PeerCtor(ownId, PEER_OPTIONS);
    } catch (e) {
      /* V13: re-throw — createSession.host()/join() catch this and fail
         cleanly to solo. Swallowing it here used to leave the host
         stuck in "hosting" with a dead link and a code nobody could
         ever join. */
      throw e;
    }
    peer.on('error', function (err) { handlers.onError(err); });
    /* V18: ONE 'open' handler for both roles. Peer 'open' means the
       signalling socket is up and this id is registered with the
       cloud — the session's onReady gates on exactly this: the host
       only becomes 'hosting' (code shown) now, and the guest only
       starts its join budget now and only then issues peer.connect.
       Previously the host showed its code the instant `new Peer()`
       returned (pre-registration), and the guest's 15 s timer ran
       from join() while the socket was still opening. */
    peer.on('open', function () {
      if (handlers.onReady) { try { handlers.onReady(); } catch (e) {} }
      if (role === 'guest') {
        try {
          conn = peer.connect(peerId, { reliable: true, serialization: 'json' });
          wireConn(conn, handlers);
        } catch (e) { handlers.onError(e); }
      }
    });
    if (role === 'host') {
      peer.on('connection', function (c) {
        if (conn && conn.open) {
          try { c.on('open', function () { try { c.send({ t: 'full' }); } catch (e) {} try { c.close(); } catch (e) {} }); } catch (e) {}
          return;
        }
        conn = c;
        wireConn(c, handlers);
        handlers.onOpen();
      });
    }
    return link;
    function wireConn(c, h) {
      try {
        c.on('open', function () { h.onOpen(); });
        c.on('data', function (d) { h.onData(d); });
        c.on('close', function () { if (conn === c) conn = null; h.onClose(); });
        c.on('error', function (err) { h.onError(err); });
      } catch (e) { h.onError(e); }
    }
  };
}

/* JC-P4-02 integration: styles moved verbatim into game.css (linked stylesheet).
   The live CSP (style-src 'self', no 'unsafe-inline') refuses injected <style>
   elements, so ensureStyle is now a no-op — the panel classes still work via game.css. */
function ensureStyle() { _styleDone = true; return; }

function setStatusText() {
  if (!_statusEl) return;
  var map = {
    solo: 'Playing solo. Host a game to get a friend code, or join a friend with theirs.',
    registering: 'Setting up your room… one moment.',
    hosting: 'Waiting for your friend… share this code with them in person.',
    joining: 'Connecting to your friend…',
    connected: _session && _session.peer ? ('Playing with ' + _session.peer.nick + ' — have fun!') : 'Connected!',
    reconnecting: 'Connection wobbled — reconnecting… hang on!'
  };
  var txt = map[_status] || map.solo;
  if (_statusDetail && _statusDetail.message) txt = _statusDetail.message;
  if (_status === 'solo' && _statusDetail && _statusDetail.error) txt = _statusDetail.message + ' ' + SOLO_NOTE;
  _statusEl.textContent = txt;
  if (_codeEl) {
    var showCode = (_status === 'hosting' || _status === 'connected') && _session && _session.code;
    _codeEl.style.display = showCode ? '' : 'none';
    if (showCode) _codeEl.textContent = _session.code;
  }
  if (_hudBtn) _hudBtn.style.outline = (_status === 'connected') ? '2px solid #4cd137' : '';
}

function buildPanel() {
  if (_panel || !hasDom()) return;
  ensureStyle();
  var root = document.createElement('div');
  root.id = 'jerica-friends';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Play with a friend');
  var html = '<button type="button" class="fr-close" aria-label="Close">✕</button>' +
    '<h2>👥 Play with a friend</h2>' +
    '<p class="fr-status"></p>' +
    '<div class="fr-code" title="Tap to copy your friend code"></div>' +
    '<label>Your nickname (pick one)</label><select class="fr-nick"></select>' +
    '<label>Your colour</label><div class="fr-swatches"></div>' +
    '<label>Friend\'s code (6 letters + numbers)</label><input class="fr-join" maxlength="8" placeholder="e.g. K7Q2XA" autocomplete="off">' +
    '<div class="fr-row"><button type="button" class="fr-btn go fr-host">Host — get my code</button>' +
    '<button type="button" class="fr-btn go fr-joinbtn">Join</button></div>' +
    '<div class="fr-row"><button type="button" class="fr-btn ghost fr-leave">Leave game</button></div>' +
    '<p class="fr-note">Friend codes only — share yours in person. No strangers, no matching, no chat, no voice. ' +
    'Just you and one friend in Diamond Downtown. 2 players max.</p>';
  root.innerHTML = html;
  document.body.appendChild(root);
  _panel = root;
  _statusEl = root.querySelector('.fr-status');
  _codeEl = root.querySelector('.fr-code');
  _nickSel = root.querySelector('.fr-nick');
  _joinInput = root.querySelector('.fr-join');
  NICKS.forEach(function (n) {
    var o = document.createElement('option');
    o.value = n; o.textContent = n;
    _nickSel.appendChild(o);
  });
  _nickSel.value = _myNick;
  _nickSel.addEventListener('change', function () { _myNick = _nickSel.value; });
  _colorRow = root.querySelector('.fr-swatches');
  COLORS.forEach(function (c) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'fr-sw' + (c === _myColor ? ' on' : '');
    b.style.background = c; b.setAttribute('aria-label', 'Colour ' + c);
    b.addEventListener('click', function () {
      _myColor = c;
      var kids = _colorRow.querySelectorAll('.fr-sw');
      for (var i = 0; i < kids.length; i++) kids[i].classList.toggle('on', kids[i] === b);
    });
    _colorRow.appendChild(b);
  });
  root.querySelector('.fr-close').addEventListener('click', function () { _panel.hidden = true; });
  _codeEl.addEventListener('click', function () {
    var code = _session && _session.code ? _session.code : '';
    if (!code) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code);
    } catch (e) {}
    if (_ctx && _ctx.toast) _ctx.toast('Friend code copied: ' + code);
  });
  root.querySelector('.fr-host').addEventListener('click', function () { hostGame(); });
  root.querySelector('.fr-joinbtn').addEventListener('click', function () { joinGame(_joinInput.value); });
  _joinInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') joinGame(_joinInput.value); });
  root.querySelector('.fr-leave').addEventListener('click', function () { leaveGame(); });
  setStatusText();
}

function buildHudButton() {
  if (_hudBtn || !hasDom()) return;
  try {
    var eye = el('hudBtn');
    var b = document.createElement('button');
    b.id = 'jerica-friendsbtn';
    b.className = 'hbtn hudbtn';
    b.type = 'button';
    b.textContent = '👥';
    b.setAttribute('aria-label', 'Play with a friend (multiplayer)');
    b.title = 'Play with a friend';
    b.addEventListener('click', function (e) {
      try { e.stopPropagation(); } catch (e2) {}
      buildPanel();
      _panel.hidden = !_panel.hidden;
    });
    if (eye && eye.parentNode) eye.parentNode.insertBefore(b, eye.nextSibling);
    else if (document.body) document.body.appendChild(b);
    _hudBtn = b;
  } catch (e) { /* HUD button is a bonus — the panel is unreachable without it, but solo play is unaffected */ }
}

/* --- session event plumbing --- */

function onSessionEvent(ev, data) {
  if (ev === 'status') {
    _status = data.state;
    _statusDetail = data.detail || null;
    setStatusText();
    if (data.state === 'connected' && _ctx && _ctx.toast && _session && _session.peer) {
      _ctx.toast('Connected — playing with ' + _session.peer.nick + '!');
    }
    if (data.state === 'solo' && data.detail && data.detail.error && _ctx && _ctx.toast) {
      _ctx.toast(data.detail.message);
    }
    return;
  }
  if (ev === 'failed') {
    _status = 'solo';
    _statusDetail = { error: data.error, message: data.message };
    setStatusText();
    if (_ctx && _ctx.toast) _ctx.toast(data.message + ' ' + SOLO_NOTE);
    return;
  }
  if (ev === 'peer') {
    var peer = data.peer;
    if (peer && peer.look) applyRemoteLook(peer.look);
    if (peer) setStatusText();
    return;
  }
  if (ev === 'remote') {
    receiveRemote(data);
    return;
  }
  if (ev === 'left') {
    if (_ctx && _ctx.toast && data && data.byPeer) _ctx.toast(data.message || MESSAGES.hostleft);
    removeRemoteAvatar();
    setStatusText();
    return;
  }
}

function ensureSession() {
  if (_session) return _session;
  _session = createSession({
    linkFactory: function (role, peerId, handlers) {
      /* PeerJS must be loaded before any link exists. If it is not (yet),
         throw — createSession turns that into a friendly solo fallback. */
      if (typeof window === 'undefined' || !window.Peer) throw new Error('browser-incompatible');
      return peerLinkFactory(window.Peer)(role, peerId, handlers);
    },
    onEvent: onSessionEvent
  });
  return _session;
}

function hostGame() {
  buildPanel();
  if (_session && _session.state !== 'solo') {
    if (_ctx && _ctx.toast) _ctx.toast(MESSAGES.inuse);
    return;
  }
  loadPeerJS().then(function () {
    ensureSession();
    _session.host(_myNick, _myColor, currentLook());
  }).catch(function (err) {
    onSessionEvent('failed', { error: 'load', message: friendlyError(err) });
  });
}
function joinGame(rawCode) {
  buildPanel();
  if (_session && _session.state !== 'solo') {
    if (_ctx && _ctx.toast) _ctx.toast(MESSAGES.inuse);
    return;
  }
  if (!validCode(rawCode)) {
    onSessionEvent('failed', { error: 'badcode', message: MESSAGES.badcode });
    return;
  }
  loadPeerJS().then(function () {
    ensureSession();
    _session.join(rawCode, _myNick, _myColor, currentLook());
  }).catch(function (err) {
    onSessionEvent('failed', { error: 'load', message: friendlyError(err) });
  });
}
function leaveGame() {
  if (_session) _session.leave();
  removeRemoteAvatar();
  _status = 'solo'; _statusDetail = null;
  setStatusText();
}

/* --- own look / state --- */

function currentLook() {
  try {
    if (_ctx && _ctx.save && _ctx.save.look) return sanitizeLook(_ctx.save.look);
  } catch (e) {}
  return sanitizeLook(null);
}
function myState() {
  var p = (_ctx && _ctx.G && _ctx.G.player) || { x: 0, y: 0, z: 0, heading: 0, grounded: true, vx: 0, vz: 0 };
  var sp = Math.sqrt((p.vx || 0) * (p.vx || 0) + (p.vz || 0) * (p.vz || 0));
  /* T2 Jeep: while driving, jeep.js writes the Jeep's position into
     G.player (jeep.js step, pp.x = S.x), so position/heading above are
     already the Jeep's. The 'drive' anim comes from ctx.jeep.state. */
  var driving = false;
  try { driving = !!(_ctx && _ctx.jeep && _ctx.jeep.state && _ctx.jeep.state.driving); } catch (e) {}
  return {
    x: p.x || 0, y: p.y || 0, z: p.z || 0, heading: p.heading || 0,
    anim: deriveAnim({ grounded: !!p.grounded, speed: sp, sprinting: sp > 6.5, driving: driving })
  };
}

/* --- remote avatar --- */

/* Pure + exported for the harness: map a friend's look ids to a
   buildPerson spec (JERICA_SPEC shape). Colours resolve through the
   customize.js catalogs when supplied; any unknown id falls back to
   Jerica's classic pink/purple — so a made-up or future id can never
   break the remote avatar or smuggle a value through. */
export function specForLook(look, catalogs) {
  var spec = {
    id: 'friend', name: 'Friend', age: 9, height: 1.32, build: 'kid',
    skin: '#F1C27D', hairColor: '#FF5DA2', hairStyle: 'ponytail', eyeColor: '#2A4A7A',
    accent: '#FF5DA2',
    top: { type: 'hoodie', color: '#FF5DA2', sleeves: 'long' }, under: '#FFFFFF',
    bottom: { type: 'skirt', color: '#7B2FBE' }, shoes: '#FFFFFF',
    voice: { kind: 'kid', pitch: 1.4, rate: 1.05 }
  };
  try {
    var cats = catalogs || _catalogs;
    if (!cats || !look) return spec;
    var find = cats.findIn;
    var item;
    if (find) {
      item = find(cats.SKIN_TONES, look.skin); if (item && item.color) spec.skin = item.color;
      item = find(cats.HAIR_COLORS, look.hairColor); if (item && item.color) spec.hairColor = item.color;
      item = find(cats.HAIR_STYLES, look.hairStyle); if (item && item.style) spec.hairStyle = item.style;
      item = find(cats.TOPS, look.top); if (item && item.color) spec.top = { type: 'hoodie', color: item.color, sleeves: 'long' };
      item = find(cats.BOTTOMS, look.bottom); if (item && item.color) spec.bottom = { type: 'skirt', color: item.color };
      item = find(cats.SHOES, look.shoes); if (item && item.color) spec.shoes = item.color;
    }
  } catch (e) { /* classic look stands */ }
  return spec;
}

function ensureBuilders() {
  /* Dynamic imports run once, only in the browser, only after a friend
     actually connects — solo play never pays for them. */
  var jobs = [];
  if (!_buildPerson) {
    jobs.push(import('/lib/jadon/jadon-characters.js').then(function (m) {
      if (m && typeof m.buildPerson === 'function') _buildPerson = m.buildPerson;
    }).catch(function () { /* remote avatar falls back to a simple marker */ }));
  }
  if (!_catalogs) {
    jobs.push(import('./customize.js?v=17').then(function (m) { _catalogs = m; }).catch(function () {}));
  }
  return Promise.all(jobs);
}

function makeLabel(THREE, nick, color) {
  var canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  var g = canvas.getContext('2d');
  g.font = 'bold 30px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(10,10,26,0.72)';
  g.beginPath(); g.roundRect ? g.roundRect(6, 8, 244, 48, 14) : g.rect(6, 8, 244, 48); g.fill();
  g.fillStyle = color || '#ffffff';
  g.fillText(nick || 'Friend', 128, 34);
  var tex = new THREE.CanvasTexture(canvas);
  var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  var spr = new THREE.Sprite(mat);
  spr.scale.set(2.4, 0.6, 1);
  spr.position.y = 1.95;
  return { sprite: spr, canvas: canvas, tex: tex, mat: mat };
}

function buildRemoteAvatar(peer) {
  if (!_ctx || !_ctx.G || !_ctx.G.scene || !_ctx.THREE) return;
  var THREE = _ctx.THREE;
  removeRemoteAvatar();
  var spec = specForLook(peer && peer.look, _catalogs);
  var group = null;
  var pivots = null;
  if (_buildPerson) {
    try {
      group = _buildPerson(spec);
      pivots = group.userData ? group.userData.pivots : null;
      group.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    } catch (e) { group = null; }
  }
  if (!group) {
    /* Fallback marker (buildPerson unavailable): a friendly capsule-ish
       figure in the friend's colour so they are still visible. */
    group = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: (peer && peer.color) || '#ff5da2', roughness: 0.6 });
    var body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.7, 4, 10), mat);
    body.position.y = 0.85; body.castShadow = true;
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), new THREE.MeshStandardMaterial({ color: spec.skin, roughness: 0.6 }));
    head.position.y = 1.55; head.castShadow = true;
    group.add(body); group.add(head);
  }
  var label = null;
  try { label = makeLabel(THREE, peer ? peer.nick : 'Friend', peer ? peer.color : '#ffffff'); group.add(label.sprite); } catch (e) {}
  var p = _ctx.G.player || { x: 0, z: 0 };
  if (_pendingRemote) {
    group.position.set(_pendingRemote.x, _pendingRemote.y || 0, _pendingRemote.z);
    group.rotation.y = _pendingRemote.heading || 0;
  } else {
    group.position.set(p.x + 2, 0, p.z + 2); // spawn beside the local player
  }
  _ctx.G.scene.add(group);
  _remote = {
    group: group, pivots: pivots, nick: peer ? peer.nick : 'Friend',
    color: peer ? peer.color : '#ffffff', look: peer ? peer.look : null,
    tx: group.position.x, ty: group.position.y, tz: group.position.z, th: group.rotation.y,
    anim: 'idle', phase: 0, speed: 0, label: label
  };
  if (_pendingRemote) {
    _remote.tx = _pendingRemote.x; _remote.ty = _pendingRemote.y || 0;
    _remote.tz = _pendingRemote.z; _remote.th = _pendingRemote.heading || 0;
    _remote.anim = _pendingRemote.anim || 'idle';
    _pendingRemote = null;
  }
}

function removeRemoteAvatar() {
  _pendingRemote = null;
  if (!_remote || !_ctx || !_ctx.G || !_ctx.G.scene) { _remote = null; return; }
  try { _ctx.G.scene.remove(_remote.group); } catch (e) {}
  try {
    if (_remote.label) {
      if (_remote.label.tex) _remote.label.tex.dispose();
      if (_remote.label.mat) _remote.label.mat.dispose();
    }
  } catch (e) {}
  _remote = null;
}

function applyRemoteLook(look) {
  if (!_session || !_session.peer) return;
  var peer = _session.peer;
  if (peer) peer.look = sanitizeLook(look);
  if (!_remote) return;
  if (sameLook(_remote.look, peer.look)) return;
  ensureBuilders().then(function () { buildRemoteAvatar(peer); }).catch(function () {});
}

function receiveRemote(st) {
  if (!_remote) {
    _pendingRemote = st; // avatar builds async; spawn it at the real spot
    var peer = _session ? _session.peer : null;
    ensureBuilders().then(function () { buildRemoteAvatar(peer); }).catch(function () {});
    return;
  }
  _remote.tx = st.x; _remote.ty = st.y || 0; _remote.tz = st.z; _remote.th = st.heading;
  _remote.anim = st.anim || 'idle';
}

/* Walk pose for the remote avatar — same pivot names and swing math as
   poseAvatar in jerica-game.js (importing it would be a circular import:
   jerica-game.js imports this module). */
function poseRemote(pivots, o) {
  if (!pivots) return;
  var swing = Math.sin(o.phase) * 0.65 * o.speedNorm;
  var swing2 = Math.sin(o.phase) * 0.5 * o.speedNorm;
  if (o.airborne) {
    if (pivots.thighL) pivots.thighL.rotation.x = -0.55;
    if (pivots.thighR) pivots.thighR.rotation.x = 0.25;
    if (pivots.kneeL) pivots.kneeL.rotation.x = 0.9;
    if (pivots.kneeR) pivots.kneeR.rotation.x = 0.5;
    if (pivots.shoulderL) pivots.shoulderL.rotation.x = -2.4;
    if (pivots.shoulderR) pivots.shoulderR.rotation.x = -2.4;
    if (pivots.spine) pivots.spine.rotation.x = 0.08;
    return;
  }
  if (pivots.thighL) pivots.thighL.rotation.x = swing;
  if (pivots.thighR) pivots.thighR.rotation.x = -swing;
  if (pivots.kneeL) pivots.kneeL.rotation.x = Math.max(0, -Math.sin(o.phase)) * 0.9 * o.speedNorm;
  if (pivots.kneeR) pivots.kneeR.rotation.x = Math.max(0, Math.sin(o.phase)) * 0.9 * o.speedNorm;
  if (pivots.shoulderL) pivots.shoulderL.rotation.x = -swing2;
  if (pivots.shoulderR) pivots.shoulderR.rotation.x = swing2;
  if (pivots.spine) {
    pivots.spine.rotation.x = 0.06 + o.speedNorm * (o.sprint ? 0.16 : 0.06);
    pivots.spine.rotation.y = Math.sin(o.phase) * 0.06 * o.speedNorm;
  }
  if (pivots.head) pivots.head.rotation.x = -0.04 * o.speedNorm;
  if (o.speedNorm < 0.05) {
    var b = Math.sin(o.t * 2) * 0.02;
    if (pivots.spine) pivots.spine.rotation.x = b;
    if (pivots.shoulderL) pivots.shoulderL.rotation.x = b;
    if (pivots.shoulderR) pivots.shoulderR.rotation.x = b;
  }
}

function update(dt, t) {
  if (!_ctx || !_session) return;
  var nowMs = Date.now();
  /* Outfit change (checked 4x/s): the next send is a full 'st'. */
  if (nowMs - _lookCheckAt > 250) {
    _lookCheckAt = nowMs;
    var lj = JSON.stringify(currentLook());
    if (_lastLookJson && lj !== _lastLookJson && _session.state === 'connected') {
      _session.sendState(myState(), true);
      _lastKeyAt = nowMs; _lastSendAt = nowMs;
    }
    _lastLookJson = lj;
  }
  if (_session.state === 'connected') {
    var st = myState();
    var compact = encodeCompact(st);
    var changed = !_lastSent ||
      Math.abs(compact.l[0] - _lastSent[0]) > 0.05 || Math.abs(compact.l[1] - _lastSent[1]) > 0.05 ||
      Math.abs(compact.l[2] - _lastSent[2]) > 0.05 || Math.abs(compact.l[3] - _lastSent[3]) > 0.02 ||
      compact.l[4] !== _lastSent[4];
    if (changed && nowMs - _lastSendAt >= SEND_EVERY_MS) {
      if (_session.sendState(st, false)) { _lastSent = compact.l.slice(); _lastSendAt = nowMs; }
    }
    if (nowMs - _lastKeyAt >= KEYFRAME_MS) {
      if (_session.sendState(st, true)) _lastKeyAt = nowMs;
    }
  }
  /* Remote avatar: smooth toward the last received target. */
  if (_remote && _remote.group) {
    var g = _remote.group;
    var k = 1 - Math.exp(-12 * Math.min(dt || 0.016, 0.05));
    g.position.x += (_remote.tx - g.position.x) * k;
    g.position.y += (_remote.ty - g.position.y) * k;
    g.position.z += (_remote.tz - g.position.z) * k;
    var diff = _remote.th - g.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    g.rotation.y += diff * k;
    var dx = _remote.tx - g.position.x, dz = _remote.tz - g.position.z;
    var dist = Math.sqrt(dx * dx + dz * dz);
    _remote.speed = Math.min(1, dist * 2);
    var moving = _remote.anim === 'walk' || _remote.anim === 'run';
    if (moving) _remote.phase += dt * (1.9 + _remote.speed * 6);
    poseRemote(_remote.pivots, {
      phase: _remote.phase,
      speedNorm: moving ? (0.4 + _remote.speed * 0.6) : 0,
      airborne: _remote.anim === 'jump',
      sprint: _remote.anim === 'run',
      t: t || 0
    });
    if (_remote.label && _remote.label.sprite) _remote.label.sprite.position.y = 1.95;
  }
}

/* ---------------- module entry (Jadon/P3-06 init(ctx) pattern) ---------------- */

export function init(ctx) {
  try {
    _ctx = ctx || null;
    if (!ctx || !ctx.G) return null; // no game context — solo play continues untouched
    buildHudButton();
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(update);
    try {
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('pagehide', function () {
          try { if (_session) _session.leave(); } catch (e) {}
        });
      }
    } catch (e) {}
    var api = {
      getStatus: function () { return _status; },
      getSession: function () { return _session; },
      openPanel: function () { buildPanel(); if (_panel) _panel.hidden = false; },
      host: hostGame,
      join: joinGame,
      leave: leaveGame
    };
    if (ctx.modules) ctx.modules.multiplayer = api;
    return api;
  } catch (e) {
    /* init must never throw — solo play is the fallback, always. */
    try { console.warn('[multiplayer] init failed, solo only:', e && e.message ? e.message : e); } catch (e2) {}
    return null;
  }
}
