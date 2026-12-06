/* Jadon's City friend-code multiplayer (2026-12-02; netcode hardening 2026-12-05).
   Peer to peer over WebRTC with PeerJS (vendored, MIT, loaded lazily only when
   the player opens multiplayer). Signalling uses the free PeerJS cloud server
   0.peerjs.com. ICE: Google STUN first, then the Open Relay Project's free
   public TURN relays as a fallback for stubborn home routers (see ICE_SERVERS).
   Star topology: the host owns the room id 'jcity-' + CODE, every client
   connects to the host, the host relays everyone's state — near players at
   20 Hz, far players at 10 Hz, unchanged players only on the 1 s keyframe.
   Clients send the host a compact array state ('s2'); the wordy 'st' object
   is still understood for the first packet and outfit changes.
   If a client's connection drops it rejoins by itself with backoff (the host
   recognises a private rejoin token and hands the player their seat, score
   and name back). If the host truly leaves, guests land on a friendly
   "host left" screen with a ready-made new room code instead of a dead room.
   Paintball match is host authoritative: clients only report hits, the host
   applies them and broadcasts hurt / ko / respawn / score / end.
   Kid safety: no text chat at all, nicknames only from the preset NICKS list,
   every message from the network is validated and rate limited.
   No document / window access at module top level; THREE comes from ctx. */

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
export var CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0 O 1 I
export var CODE_LEN = 6;
export var PEER_PREFIX = 'jcity-';
export var MAX_PLAYERS = 6;
export var MATCH_HP = 100;
export var RESPAWN_S = 3;
export var ANIMS = ['idle', 'walk', 'run', 'jump', 'fly', 'fall', 'drive', 'ride', 'swim', 'punch', 'slap', 'throw', 'aim', 'ko', 'emote', 'sit', 'crouch', 'grab', 'eat', 'drink'];
/* ICE servers, tried in order. STUN is free and instant and solves most
   home networks on its own. TURN is the fallback for the rest (two routers
   in a row, strict NAT, some school/apartment networks): the Open Relay
   Project (openrelay.metered.ca) publishes these relays + this shared
   username/password for anyone to use, free, no account, no key of ours.
   Honest limits: it is a public demo service — best-effort, sometimes busy,
   sometimes slow, and it could change or vanish. That is why it is LAST in
   the list and only ever carries traffic when no direct path exists.
   iceTransportPolicy stays 'all' so direct/STUN paths always win. */
export var ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turns:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
];
export var PEER_OPTIONS = { host: '0.peerjs.com', port: 443, secure: true, path: '/', key: 'peerjs', debug: 0, config: { iceServers: ICE_SERVERS, iceTransportPolicy: 'all' } };

/* Connection-quality words for the room panel. The game shows these, never
   raw error codes: the link is either fine, wobbly, or being rebuilt. */
export var LINK_TEXT = {
  good: 'Connected!',
  wobbly: 'Connection is wobbly…',
  reconnecting: 'Reconnecting… hang on!',
  off: ''
};

export var MESSAGES = {
  load: "Multiplayer couldn't load. Check your internet and try again!",
  browser: "This browser can't do multiplayer. Try Chrome, Edge or Safari!",
  server: "Can't reach the game server right now. Check your internet and try again!",
  noroom: 'No room with that code. Double-check it and try again!',
  badcode: 'Room codes are 6 letters and numbers. Check it and try again!',
  badnick: 'Pick a nickname from the list!',
  full: 'That room is full (6 players max). Try another one!',
  slow: 'Taking too long to connect. Try again!',
  hostleft: 'The host left the game.',
  back: "You're back in the room!",
  lost: 'Lost connection to the room.',
  inuse: 'Already in a room. Leave it first!',
  generic: 'Something went wrong with multiplayer. Try again!'
};

export function makeCode(rand) {
  rand = rand || Math.random;
  var s = '';
  for (var i = 0; i < CODE_LEN; i++) s += CODE_ALPHABET.charAt(Math.floor(rand() * CODE_ALPHABET.length) % CODE_ALPHABET.length);
  return s;
}
/* A rejoin token: handed to one player, once, inside their encrypted
   welcome packet. Whoever presents it gets that player's seat back — so
   it is long, random, and rotated on every (re)join. */
function makeRid() {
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

/* ---------- lazy PeerJS loader (shared, one script tag per page) ---------- */
var peerPromise = null;
export function loadPeerJS(timeoutMs) {
  if (typeof window !== 'undefined' && window.Peer) return Promise.resolve(window.Peer);
  if (peerPromise) return peerPromise;
  if (typeof document === 'undefined') return Promise.reject(new Error('load'));
  peerPromise = new Promise(function (resolve, reject) {
    var done = false;
    var s = document.createElement('script');
    var to = setTimeout(function () { finish(new Error('load')); }, timeoutMs || 15000);
    function finish(err) {
      if (done) return; done = true; clearTimeout(to);
      if (err || !window.Peer) { peerPromise = null; if (s.parentNode) s.parentNode.removeChild(s); reject(err || new Error('load')); }
      else resolve(window.Peer);
    }
    s.async = true;
    s.src = new URL('./vendor/peerjs.min.js', import.meta.url).href;
    s.onload = function () { finish(null); };
    s.onerror = function () { finish(new Error('load')); };
    (document.head || document.documentElement).appendChild(s);
  });
  return peerPromise;
}

/* ---------- small helpers ---------- */
function num(v, lo, hi, dflt) { v = +v; if (!isFinite(v)) return dflt; return v < lo ? lo : v > hi ? hi : v; }
function r2(v) { return Math.round(v * 100) / 100; }
function vec3Arr(a, lim) {
  if (!a || typeof a.length !== 'number' || a.length !== 3) return null;
  var x = +a[0], y = +a[1], z = +a[2];
  if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return null;
  return [num(x, -lim, lim, 0), num(y, -lim, lim, 0), num(z, -lim, lim, 0)];
}
function angLerp(a, b, k) { var d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; }
function shallow(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }

var SNAPS = 12;
var MAX_DMG = 25;     // biggest hit a normal player can report
var OWNER_DMG = 40;   // biggest hit a host-checked owner can report (the rubber chicken)
var INTERP_DELAY = 0.1;
var SEND_EVERY = 0.1;        // client -> host state, normal tier (10 Hz)
var SEND_FAST = 0.05;        // client -> host while running / driving / flying (20 Hz)
var SEND_IDLE = 0.2;         // client -> host while standing still (5 Hz is plenty)
var HOST_TICK = 0.05;        // host relay scheduler tick (20 Hz)
var NEAR_DIST = 45;          // host relay: players nearer than this (to the receiver) ride every tick
var FAR_EVERY_MS = 200;      // host relay: far players ride at 10 Hz
var FAR_VOICE_MS = 400;      // host relay: far players while a voice call is live (voice gets the pipe)
var KEYFRAME_MS = 1000;      // host relay: everybody + outfits, at least this often
var SEAT_KEEP_MS = 120000;   // host: a dropped player's seat (name/score) is kept this long for a rejoin
var HOST_SILENCE_MS = 12000; // guest: no word from the host for this long = start rejoining
var WOBBLY_MS = 4000;        // silence past this = the link shows as wobbly
var REJOIN_DELAYS = [1000, 2000, 4000, 8000, 15000, 15000, 15000, 15000]; // guest rejoin backoff, then give up
var TIMEOUT_MS = 30000;

export function createNet(ctx, opts) {
  ctx = ctx || {};
  opts = opts || {};
  var THREE = ctx.THREE || null;
  var clock = opts.clock || function () { return Date.now(); };          // wall clock ms (timers, heartbeats)
  var gameNow = function () { return ctx.time ? ctx.time() : clock() / 1000; }; // seconds (interpolation)
  var listeners = [];
  var peers = new Map();
  var peer = null, hostConn = null, hbTimer = null, connectTimer = null;
  var sendAcc = 0;
  var relayState = {};            // host: id -> last compact state (persistent; the relay scheduler picks from it)
  var relayOutfits = {};          // host: id -> outfit id, rides the 'sts' broadcast (Piece 7)
  var outfitsVer = 0;             // bumps whenever relayOutfits changes
  var stsAcc = 0;                 // host relay scheduler accumulator (seconds)
  var stsSent = {};               // host: clientId -> { map: {entryId: {e, t}}, keyAt, outVer }
  var session = null;             // guest: { code, nick, rid } kept across a rejoin (never across Leave)
  var seats = {};                 // host: rid -> { nick, col, score, hp, leftAt } for dropped players
  var canS2 = false;              // host speaks the compact 's2' state (welcome v >= 2)
  var outfitDirty = true;         // next own-state send must be the full 'st' (carries the outfit)
  var idleTime = 0, lastPX = null, lastPZ = null; // guest send-rate tiers
  var rgen = 0;                   // rejoin generation: bumps cancel pending rejoin timers
  var rejoinTimer = null, rejoinAttempt = 0, rejoinPeerGone = 0;
  var forcedCode = null;          // one-shot room code for net.newRoom()
  var suggestedCode = null;       // the ready-made code offered on the host-left screen
  var sigDown = false;            // host: PeerJS signalling socket is down right now
  var hm = null;                  // host match bookkeeping
  var targets = [];
  var spawnList = null;
  var shared = null;              // shared avatar geometries/materials
  var lastHostMsg = 0;
  var lastSent = 0;
  var gen = 0;                    // bumps on every leave, stale callbacks check it

  var net = {
    peers: peers,
    isHost: false,
    code: null,
    myId: null,
    nick: null,
    outfit: 'classic',
    col: validColor(opts.color) ? opts.color : COLORS[Math.floor(Math.random() * COLORS.length)],
    state: 'off',
    match: { mode: 'paint', timeLeft: 0, duration: 0, scores: {}, hp: {}, names: {}, winners: [] },
    host: host, join: join, leave: leave, send: send, update: update, onEvent: onEvent,
    link: 'off', linkText: function () { return LINK_TEXT[net.link] || ''; },
    newRoom: newRoom, dismissHostLeft: dismissHostLeft,
    startMatch: startMatch, remoteTargets: remoteTargets, reportHit: reportHit,
    voiceCall: voiceCall, voiceAnswer: voiceAnswer, voiceDecline: voiceDecline,
    voiceHangup: voiceHangup, voiceConfigure: voiceConfigure, voiceState: voiceState,
    setColor: setColor, setOutfit: setOutfit, playerCount: playerCount,
    owner: false,                     // this player holds a server-checked owner ticket (set by the game)
    setOwner: function (v) { net.owner = !!v; }, sendOwnerTicket: sendOwnerTicket, isOwnerId: isOwnerId
  };

  function emit(ev) {
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](ev); } catch (e) { if (opts.debug) console.warn('[jadon-net] listener', e); } }
  }
  function onEvent(cb) {
    if (typeof cb !== 'function') return function () {};
    listeners.push(cb);
    return function () { var i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); };
  }
  function setState(s) { if (net.state === s) return; net.state = s; emit({ type: 'state', state: s }); }
  function setLink(l) {
    if (net.link === l) return;
    net.link = l;
    emit({ type: 'link', link: l, text: LINK_TEXT[l] || '' });
  }
  function toast(t) { if (opts.toasts !== false && ctx.hud && ctx.hud.toast) { try { ctx.hud.toast(t); } catch (e) { /* hud optional */ } } }
  function playerCount() { return net.state === 'off' ? 0 : peers.size + 1; }
  function setColor(c) { if (validColor(c) && net.state === 'off') net.col = c; return net.col; }
  /* Outfit sync (Piece 7): the outfit id rides the state channel like
     position does — full 'st' up to the host, a small id->outfit map on
     the host's 'sts' broadcast back down. Payload is the id string only. */
  function setOutfit(o) { if (typeof o === 'string' && o && o.length <= 24 && o !== net.outfit) { net.outfit = o; outfitDirty = true; } return net.outfit; }
  function applyOutfitMsg(rp, o) {
    if (!rp || typeof o !== 'string' || !o || o.length > 24 || o === rp.outfit) return;
    rp.outfit = o;
    var colors = opts.outfitColors || {};
    if (rp.avatar && rp.avatar.shirt && colors[o]) { try { rp.avatar.shirt.color.set(colors[o]); } catch (e) {} }
  }
  function nameOf(id) { return id === net.myId ? net.nick : (peers.get(id) ? peers.get(id).nick : (net.match.names[id] || 'Someone')); }

  function getPeerCtor() {
    if (opts.Peer) return Promise.resolve(opts.Peer);
    return loadPeerJS(opts.loadTimeout);
  }
  function makePeer(Ctor, id) {
    var o = shallow(PEER_OPTIONS);
    o.config = { iceServers: opts.iceServers || ICE_SERVERS, iceTransportPolicy: 'all' };
    if (opts.peerOptions) { for (var k in opts.peerOptions) o[k] = opts.peerOptions[k]; }
    return id ? new Ctor(id, o) : new Ctor(o);
  }
  /* Watch the raw ICE connection under a data connection (where the browser
     exposes it): 'disconnected' is usually a wobble that heals itself,
     'failed' means the path is gone. Purely observational — never throws. */
  function watchIce(conn, onFail) {
    try {
      var pc = conn && conn.peerConnection;
      if (!pc || typeof pc.addEventListener !== 'function') return;
      pc.addEventListener('iceconnectionstatechange', function () {
        var s = pc.iceConnectionState;
        if (s === 'disconnected') setLink('wobbly');
        else if (s === 'failed' || s === 'closed') { try { onFail(); } catch (e) { /* ignore */ } }
        else if ((s === 'connected' || s === 'completed') && net.state !== 'rejoining') setLink('good');
      });
    } catch (e) { /* ICE state is a bonus signal, never required */ }
  }
  function parse(raw) {
    var m = raw;
    if (typeof raw === 'string') { if (raw.length > 4096) return null; try { m = JSON.parse(raw); } catch (e) { return null; } }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return null;
    return m;
  }
  function safeSend(conn, msg) { try { if (conn && conn.open !== false) conn.send(msg); } catch (e) { /* closed */ } }

  /* ---------- spawns ---------- */
  function spawns() {
    if (spawnList) return spawnList;
    if (opts.spawns && opts.spawns.length) { spawnList = opts.spawns.map(function (p) { return [p.x !== undefined ? p.x : p[0], p.y !== undefined ? p.y : (p[1] || 0), p.z !== undefined ? p.z : p[2]]; }); return spawnList; }
    var L = ctx.layout, pitch = (L && L.PITCH) || 90, out = [];
    var c = pitch / 2, off = 9;
    var corners = [[-c, -c], [c, -c], [c, c], [-c, c]];
    for (var i = 0; i < corners.length; i++) {
      var sx = corners[i][0] < 0 ? -1 : 1, sz = corners[i][1] < 0 ? -1 : 1;
      out.push([corners[i][0] + off * sx, 0, corners[i][1] + off * sz]);
      out.push([corners[i][0] - off * sx, 0, corners[i][1] - off * sz]);
    }
    for (var j = 0; j < out.length; j++) {
      var y = 0.15;
      if (ctx.groundY) { try { y = ctx.groundY(out[j][0], out[j][2]); } catch (e) { y = 0.15; } }
      out[j][1] = isFinite(y) ? y : 0.15;
    }
    spawnList = out;
    return out;
  }
  function spawnFor(i) { var s = spawns(); var p = s[((i % s.length) + s.length) % s.length]; return [p[0], p[1], p[2]]; }
  function teleportMe(p) {
    if (opts.autoTeleport === false || !p || !ctx.player || !ctx.player.pos) return;
    var pl = ctx.player;
    if (pl.pos.set) pl.pos.set(p[0], p[1], p[2]); else { pl.pos.x = p[0]; pl.pos.y = p[1]; pl.pos.z = p[2]; }
    if (pl.vel && pl.vel.set) pl.vel.set(0, 0, 0);
  }

  /* ---------- remote players ---------- */
  function V3(x, y, z) { return THREE ? new THREE.Vector3(x, y, z) : { x: x, y: y, z: z, set: function (a, b, c) { this.x = a; this.y = b; this.z = c; return this; } }; }
  function newSnap() { return { t: 0, x: 0, y: 0, z: 0, h: 0, a: 'idle', d: false, c: false, hp: 0 }; }
  function addRemote(id, nick, col) {
    var rp = peers.get(id);
    if (rp) { rp.nick = nick; return rp; }
    rp = {
      id: id, nick: nick, outfit: 'classic', col: validColor(col) ? col : COLORS[0],
      snaps: [], head: 0, count: 0,
      pos: V3(0, 0, 0), heading: 0, anim: 'idle', onDog: false, inCar: false, hp: MATCH_HP,
      speed: 0, phase: 0, px: 0, pz: 0, seen: false, ko: false,
      avatar: null, dog: null, car: null,
      target: null, conn: null, lastSeen: clock(), rid: null, iceDead: false,
      bucket: { shot: 15, hit: 12, emote: 3, chk: 3, own: 3, t: clock() },
      owner: false, ownerCheck: false
    };
    for (var i = 0; i < SNAPS; i++) rp.snaps.push(newSnap());
    rp.target = { pos: V3(0, 0, 0), radius: 0.55, kind: 'remote', ref: id };
    peers.set(id, rp);
    net.match.names[id] = nick;
    buildAvatar(rp);
    return rp;
  }
  function removeRemote(id) {
    var rp = peers.get(id);
    if (!rp) return null;
    peers.delete(id);
    disposeAvatar(rp);
    delete relayState[id];
    if (relayOutfits[id] !== undefined) { delete relayOutfits[id]; outfitsVer++; }
    delete stsSent[id];
    return rp;
  }
  function pushSnap(rp, x, y, z, h, a, d, c, hp) {
    var s = rp.snaps[rp.head];
    rp.head = (rp.head + 1) % SNAPS;
    if (rp.count < SNAPS) rp.count++;
    s.t = gameNow(); s.x = x; s.y = y; s.z = z; s.h = h; s.a = a; s.d = d; s.c = c; s.hp = hp;
    if (!rp.seen) { rp.seen = true; rp.pos.set(x, y, z); rp.heading = h; rp.px = x; rp.pz = z; }
  }
  function sampleRemote(rp, rt) {
    if (!rp.count) return;
    var older = null, newer = null, newest = rp.snaps[(rp.head - 1 + SNAPS) % SNAPS];
    for (var i = 0; i < rp.count; i++) {
      var s = rp.snaps[(rp.head - 1 - i + SNAPS * 2) % SNAPS];
      if (s.t <= rt) { older = s; break; }
      newer = s;
    }
    // No snap old enough to interpolate from yet: hold the NEWEST snap.
    // (The old code fell back to the oldest snap in the ring, which yanked
    // the avatar backwards by up to a second of movement after a stall —
    // exactly when the connection wobbles and rates vary between 5-20 Hz.)
    var src = older || newest;
    if (older && newer && newer.t > older.t) {
      var k = (rt - older.t) / (newer.t - older.t);
      rp.pos.set(older.x + (newer.x - older.x) * k, older.y + (newer.y - older.y) * k, older.z + (newer.z - older.z) * k);
      rp.heading = angLerp(older.h, newer.h, k);
    } else {
      rp.pos.set(src.x, src.y, src.z);
      rp.heading = src.h;
    }
    rp.anim = src.a; rp.onDog = src.d; rp.inCar = src.c; rp.hp = src.hp;
  }

  /* ---------- avatar visuals (only when THREE + scene exist) ---------- */
  function sharedParts() {
    if (shared) return shared;
    var T = THREE;
    var low = ctx.quality === 'low';
    var M = low ? function (o) { delete o.roughness; return new T.MeshLambertMaterial(o); } : function (o) { return new T.MeshStandardMaterial(o); };
    function g(geo, x, y, z) { geo.translate(x, y, z); return geo; }
    shared = {
      low: low, M: M,
      body: g(new T.BoxGeometry(0.56, 0.62, 0.34), 0, 0, 0),
      head: new T.SphereGeometry(0.26, low ? 10 : 16, low ? 8 : 12),
      eye: new T.SphereGeometry(0.045, 6, 5),
      leg: g(new T.BoxGeometry(0.2, 0.52, 0.2), 0, -0.26, 0),
      arm: g(new T.BoxGeometry(0.15, 0.5, 0.15), 0, -0.23, 0),
      cap: g(new T.CylinderGeometry(0.27, 0.27, 0.12, low ? 10 : 16), 0, 0.2, 0),
      brim: g(new T.BoxGeometry(0.34, 0.03, 0.22), 0, 0.15, 0.24),
      dogBody: g(new T.BoxGeometry(0.7, 0.6, 1.6), 0, 0.75, 0),
      dogHead: g(new T.BoxGeometry(0.5, 0.5, 0.55), 0, 1.15, 0.95),
      dogLeg: g(new T.BoxGeometry(0.18, 0.5, 0.18), 0, 0.25, 0),
      carBody: g(new T.BoxGeometry(1.9, 0.8, 4.0), 0, 0.65, 0),
      carTop: g(new T.BoxGeometry(1.6, 0.6, 2.0), 0, 1.35, -0.2),
      skin: M({ color: 0xf1c27d, roughness: 0.8 }),
      pants: M({ color: 0x2f4f9e, roughness: 0.9 }),
      eyeMat: M({ color: 0x111111, roughness: 0.4 }),
      dogMat: M({ color: 0xb5793a, roughness: 0.9 }),
      glass: M({ color: 0x9fd8ff, roughness: 0.2 })
    };
    return shared;
  }
  function mesh(geo, mat, parent, x, y, z) {
    var m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (!shared.low) { m.castShadow = true; }
    parent.add(m);
    return m;
  }
  function labelSprite(text, col) {
    if (typeof document === 'undefined') return null;
    try {
      var cv = document.createElement('canvas');
      cv.width = 256; cv.height = 64;
      var g = cv.getContext('2d');
      if (!g) return null;
      g.font = 'bold 30px system-ui, -apple-system, Segoe UI, sans-serif';
      var w = Math.min(248, g.measureText(text).width + 32), x0 = (256 - w) / 2;
      g.fillStyle = 'rgba(10,12,30,0.72)';
      g.beginPath();
      if (g.roundRect) g.roundRect(x0, 8, w, 48, 22); else g.rect(x0, 8, w, 48);
      g.fill();
      g.lineWidth = 4; g.strokeStyle = col; g.stroke();
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 128, 33);
      var tex = new THREE.CanvasTexture(cv);
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      sp.scale.set(2.0, 0.5, 1);
      sp.renderOrder = 10;
      return sp;
    } catch (e) { return null; }
  }
  function buildAvatar(rp) {
    if (!THREE || !ctx.scene || opts.avatars === false) return;
    var S = sharedParts();
    var group = new THREE.Group();
    group.name = 'remote:' + rp.id;
    var shirt = S.M({ color: new THREE.Color(rp.col), roughness: 0.7 });
    var rig = new THREE.Group(); group.add(rig);
    var body = mesh(S.body, shirt, rig, 0, 0.83, 0);
    var head = mesh(S.head, S.skin, rig, 0, 1.4, 0);
    mesh(S.eye, S.eyeMat, head, -0.09, 0.04, 0.23);
    mesh(S.eye, S.eyeMat, head, 0.09, 0.04, 0.23);
    mesh(S.cap, shirt, head, 0, 0, 0);
    mesh(S.brim, shirt, head, 0, 0, 0);
    var legL = mesh(S.leg, S.pants, rig, -0.13, 0.52, 0);
    var legR = mesh(S.leg, S.pants, rig, 0.13, 0.52, 0);
    var armL = mesh(S.arm, shirt, rig, -0.37, 1.1, 0);
    var armR = mesh(S.arm, shirt, rig, 0.37, 1.1, 0);
    var label = labelSprite(rp.nick, rp.col);
    if (label) { label.position.set(0, 2.05, 0); group.add(label); }
    group.visible = false;
    ctx.scene.add(group);
    rp.avatar = { group: group, rig: rig, body: body, head: head, legL: legL, legR: legR, armL: armL, armR: armR, shirt: shirt, label: label };
  }
  function makeDogProxy(rp) {
    if (opts.makeDog) {
      try { var d = opts.makeDog(rp.col); if (d && d.group) { ctx.scene.add(d.group); return d; } } catch (e) { /* fall back */ }
    }
    var S = sharedParts();
    var grp = new THREE.Group();
    mesh(S.dogBody, S.dogMat, grp); mesh(S.dogHead, S.dogMat, grp);
    mesh(S.dogLeg, S.dogMat, grp, -0.22, 0, 0.6); mesh(S.dogLeg, S.dogMat, grp, 0.22, 0, 0.6);
    mesh(S.dogLeg, S.dogMat, grp, -0.22, 0, -0.6); mesh(S.dogLeg, S.dogMat, grp, 0.22, 0, -0.6);
    ctx.scene.add(grp);
    return { group: grp, proxy: true };
  }
  function makeCarProxy(rp) {
    var S = sharedParts();
    var grp = new THREE.Group();
    mesh(S.carBody, rp.avatar.shirt, grp); mesh(S.carTop, S.glass, grp);
    ctx.scene.add(grp);
    return { group: grp };
  }
  function disposeAvatar(rp) {
    var av = rp.avatar;
    if (av) {
      if (av.group.parent) av.group.parent.remove(av.group);
      av.shirt.dispose();
      if (av.label) { av.label.material.map.dispose(); av.label.material.dispose(); }
      rp.avatar = null;
    }
    if (rp.dog) { if (rp.dog.group.parent) rp.dog.group.parent.remove(rp.dog.group); if (rp.dog.dispose) { try { rp.dog.dispose(); } catch (e) { /* ignore */ } } rp.dog = null; }
    if (rp.car) { if (rp.car.group.parent) rp.car.group.parent.remove(rp.car.group); rp.car = null; }
  }
  var dogState = { mode: 'ride', speed: 0, fly: 0, bank: 0, pitch: 0, playerPos: null, playerHeading: 0, moving: false };
  function animateRemote(rp, dt) {
    var dx = rp.pos.x - rp.px, dz = rp.pos.z - rp.pz;
    rp.px = rp.pos.x; rp.pz = rp.pos.z;
    var sp = dt > 0 ? Math.sqrt(dx * dx + dz * dz) / dt : 0;
    rp.speed += (Math.min(sp, 40) - rp.speed) * Math.min(1, dt * 8);
    rp.phase += dt * Math.min(rp.speed, 9) * 2.2;
    rp.target.pos.set(rp.pos.x, rp.pos.y + (rp.onDog ? 1.8 : 0.9), rp.pos.z);
    var av = rp.avatar;
    if (!av) return;
    var g = av.group;
    g.visible = rp.seen;
    g.position.copy(rp.pos);
    g.rotation.y = rp.heading;
    var seated = rp.onDog || rp.inCar;
    var swing = seated ? 0 : Math.sin(rp.phase) * Math.min(0.9, rp.speed * 0.12);
    av.legL.rotation.x = seated ? -1.3 : swing;
    av.legR.rotation.x = seated ? -1.3 : -swing;
    av.armL.rotation.x = rp.anim === 'fly' ? -2.9 : -swing * 0.8;
    av.armR.rotation.x = rp.anim === 'fly' ? -2.9 : (rp.anim === 'aim' ? -1.5 : swing * 0.8);
    av.rig.position.y = rp.onDog ? 0.95 : (rp.inCar ? 0.35 : 0);
    av.rig.rotation.z = rp.ko ? Math.PI / 2 : 0;
    av.rig.position.x = rp.ko ? 0.8 : 0;
    if (rp.onDog) {
      if (!rp.dog) rp.dog = makeDogProxy(rp);
      rp.dog.group.visible = true;
      rp.dog.group.position.copy(rp.pos);
      rp.dog.group.rotation.y = rp.heading;
      if (rp.dog.update) {
        dogState.speed = rp.speed; dogState.fly = rp.anim === 'fly' || rp.pos.y > 2 ? 1 : 0;
        dogState.playerPos = rp.pos; dogState.playerHeading = rp.heading; dogState.moving = rp.speed > 0.3;
        try { rp.dog.update(dt, dogState); } catch (e) { /* dog optional */ }
      }
    } else if (rp.dog) rp.dog.group.visible = false;
    if (rp.inCar) {
      if (!rp.car) rp.car = makeCarProxy(rp);
      rp.car.group.visible = true;
      rp.car.group.position.copy(rp.pos);
      rp.car.group.rotation.y = rp.heading;
    } else if (rp.car) rp.car.group.visible = false;
  }

  /* ---------- outgoing own state ---------- */
  function myStateMsg() {
    var pl = ctx.player || {};
    var p = pl.pos || { x: 0, y: 0, z: 0 };
    var a = pl.anim;
    if (ANIMS.indexOf(a) < 0) a = pl.inCar ? 'drive' : pl.onDog ? 'ride' : 'idle';
    var hp = net.state === 'match' && net.match.hp[net.myId] !== undefined ? net.match.hp[net.myId] : (isFinite(pl.hp) ? pl.hp : MATCH_HP);
    return { t: 'st', p: [r2(p.x), r2(p.y), r2(p.z)], h: Math.round((pl.heading || 0) * 1000) / 1000, a: a, d: !!pl.onDog, c: !!pl.inCar, hp: Math.round(hp), nick: net.nick, col: net.col, o: net.outfit };
  }
  function compact(id, m) { return [id, m.p[0], m.p[1], m.p[2], m.h, m.a, m.d ? 1 : 0, m.c ? 1 : 0, m.hp]; }
  /* The compact twin of myStateMsg: [x, y, z, heading, animIndex, onDog,
     inCar, hp] — no nick/colour/outfit (the host already has those from
     the hello and the occasional full 'st'). Measured in the net tests:
     48 bytes on the wire vs 137 for 'st' with a typical nickname. */
  function myCompactMsg() {
    var pl = ctx.player || {};
    var p = pl.pos || { x: 0, y: 0, z: 0 };
    var a = pl.anim;
    if (ANIMS.indexOf(a) < 0) a = pl.inCar ? 'drive' : pl.onDog ? 'ride' : 'idle';
    var hp = net.state === 'match' && net.match.hp[net.myId] !== undefined ? net.match.hp[net.myId] : (isFinite(pl.hp) ? pl.hp : MATCH_HP);
    return { t: 's2', l: [r2(p.x), r2(p.y), r2(p.z), Math.round((pl.heading || 0) * 1000) / 1000, ANIMS.indexOf(a), pl.onDog ? 1 : 0, pl.inCar ? 1 : 0, Math.round(hp)] };
  }

  /* ---------- host relay scheduler ---------- */
  function entryChanged(a, b) {
    if (!a) return true;
    if (Math.abs(a[1] - b[1]) > 0.05 || Math.abs(a[2] - b[2]) > 0.05 || Math.abs(a[3] - b[3]) > 0.05) return true;
    if (Math.abs(a[4] - b[4]) > 0.02) return true;
    return a[5] !== b[5] || a[6] !== b[6] || a[7] !== b[7] || a[8] !== b[8];
  }
  /* Runs at 20 Hz on the host. Every guest gets a state list tailored to
     THEM: players near them ride every tick (20 Hz), far players at
     10 Hz, and an entry only rides at all if it changed since that guest
     last saw it. A refresh tick at least once a second per guest re-sends
     the outfit map and re-checks every entry, so nothing can drift.
     While a voice call is live, far updates slow to 2.5 Hz — voice keeps
     priority over position packets on a home uplink. Before this change
     the host blasted the full list to everyone at 10 Hz. */
  function relayTick() {
    relayState[net.myId] = compact(net.myId, myStateMsg());
    if (relayOutfits[net.myId] !== net.outfit) { relayOutfits[net.myId] = net.outfit; outfitsVer++; }
    if (!peers.size) return;
    var t = clock();
    var farEvery = voiceActiveCount() > 0 ? FAR_VOICE_MS : FAR_EVERY_MS;
    peers.forEach(function (rc) {
      if (!rc.conn) return;
      var book = stsSent[rc.id];
      if (!book) book = stsSent[rc.id] = { map: {}, keyAt: 0, outVer: -1 };
      var key = t - book.keyAt >= KEYFRAME_MS;
      var mine = relayState[rc.id];
      var mx = mine ? mine[1] : 0, mz = mine ? mine[3] : 0;
      var list = [];
      for (var id in relayState) {
        if (id === rc.id) continue;
        var e = relayState[id];
        var prev = book.map[id];
        if (!key && prev && !entryChanged(prev.e, e)) continue;
        if (!key && prev) {
          var ddx = e[1] - mx, ddz = e[3] - mz;
          var near = ddx * ddx + ddz * ddz < NEAR_DIST * NEAR_DIST;
          if (!near && t - prev.t < farEvery) continue;
        }
        list.push(e);
        book.map[id] = { e: e.slice(), t: t };
      }
      if (!list.length && !key && book.outVer === outfitsVer) return;
      var msg = { t: 'sts', l: list };
      if (key || book.outVer !== outfitsVer) { msg.o = relayOutfits; book.outVer = outfitsVer; }
      if (key) book.keyAt = t;
      safeSend(rc.conn, msg);
      lastSent = t;
    });
  }

  /* ---------- host ---------- */
  function host(nick) {
    if (net.state !== 'off') return Promise.reject(new Error(MESSAGES.inuse));
    if (!validNick(nick)) { emit({ type: 'error', msg: MESSAGES.badnick }); return Promise.reject(new Error(MESSAGES.badnick)); }
    var my = ++gen;
    net.nick = nick;
    setState('connecting');
    return getPeerCtor().then(function (Ctor) {
      return new Promise(function (resolve, reject) {
        var tries = 0, settled = false;
        function fail(key) {
          if (settled) return; settled = true;
          var msg = MESSAGES[key] || friendlyError(key);
          cleanup();
          emit({ type: 'error', msg: msg });
          reject(new Error(msg));
        }
        connectTimer = setTimeout(function () { if (my === gen) fail('slow'); }, opts.connectTimeout || 15000);
        function attempt() {
          if (my !== gen) return;
          var code = forcedCode || (opts.codeFor ? opts.codeFor(tries) : makeCode());
          forcedCode = null;
          var opened = false;
          var p;
          try { p = makePeer(Ctor, PEER_PREFIX + code); } catch (e) { fail('browser'); return; }
          peer = p;
          p.on('open', function (id) {
            if (my !== gen || peer !== p) return;
            opened = true; settled = true;
            sigDown = false;
            clearTimeout(connectTimer); connectTimer = null;
            net.isHost = true; net.code = code; net.myId = id || PEER_PREFIX + code;
            net.match.names = {}; net.match.names[net.myId] = net.nick;
            hm = { dead: {}, respawnAt: {}, endAt: 0, lastTick: 0 };
            startHeartbeat();
            setState('lobby');
            setLink('good');
            resolve(code);
          });
          p.on('connection', function (conn) { if (my === gen && peer === p) acceptConn(conn); });
          p.on('call', function (call) { if (my === gen && peer === p) onVoiceCall(call); });
          p.on('disconnected', function () {
            if (my !== gen || peer !== p || !opened) return;
            sigDown = true; setLink('wobbly');
            setTimeout(function () { if (my === gen && peer === p && !p.destroyed) { try { p.reconnect(); } catch (e) { /* ignore */ } } }, 2000);
          });
          p.on('error', function (err) {
            if (my !== gen || peer !== p) return;
            var type = err && err.type;
            if (!opened) {
              if (type === 'unavailable-id' && tries < 4) { tries++; try { p.destroy(); } catch (e) { /* ignore */ } attempt(); return; }
              fail(type || 'server');
            } else if (type === 'browser-incompatible') {
              lost(MESSAGES.browser);
            } else if (opts.debug) console.warn('[jadon-net] host peer error', type);
          });
        }
        attempt();
      });
    }, function () {
      cleanup();
      emit({ type: 'error', msg: MESSAGES.load });
      throw new Error(MESSAGES.load);
    });
  }

  function acceptConn(conn) {
    var accepted = false;
    var hello = setTimeout(function () { if (!accepted) { try { conn.close(); } catch (e) { /* ignore */ } } }, 10000);
    conn.on('data', function (raw) {
      var m = parse(raw);
      if (!m) return;
      if (!accepted) {
        if (m.t !== 'hello') return;
        clearTimeout(hello);
        if (!validNick(m.nick)) { safeSend(conn, { t: 'reject', why: 'badnick' }); closeSoon(conn); return; }
        // Rejoin? A hello carrying a rejoin token either rekeys a live-but-
        // stale seat, restores a recently dropped seat, or is refused — a
        // token whose seat is warm and busy belongs to someone playing.
        var reRp = null, seat = null;
        if (typeof m.rid === 'string' && m.rid) {
          peers.forEach(function (o) { if (o.rid && o.rid === m.rid) reRp = o; });
          if (reRp && !(clock() - reRp.lastSeen > 3000 || reRp.iceDead || !reRp.conn || reRp.conn.open === false)) {
            safeSend(conn, { t: 'reject', why: 'generic' }); closeSoon(conn); return;
          }
          if (!reRp) {
            seat = seats[m.rid] || null;
            if (seat && clock() - seat.leftAt > SEAT_KEEP_MS) { delete seats[m.rid]; seat = null; }
          }
        }
        if (!reRp && peers.size + 1 >= MAX_PLAYERS) { safeSend(conn, { t: 'full' }); closeSoon(conn); return; }
        if (peers.has(conn.peer) && !reRp) { safeSend(conn, { t: 'reject', why: 'generic' }); closeSoon(conn); return; }
        accepted = true;
        var nick, col, rp;
        if (reRp) {
          rp = rekeyRemote(reRp, conn);
          nick = rp.nick; col = rp.col;
        } else {
          nick = seat ? seat.nick : uniqueNick(m.nick);
          col = seat ? seat.col : (validColor(m.col) ? m.col : COLORS[peers.size % COLORS.length]);
          rp = addRemote(conn.peer, nick, col);
          rp.conn = conn;
          rp.lastSeen = clock();
          if (net.state === 'match') {
            if (net.match.scores[rp.id] === undefined) net.match.scores[rp.id] = 0;
            net.match.hp[rp.id] = MATCH_HP;
          }
          if (seat) {
            delete seats[m.rid];
            if (net.state === 'match') {
              if (seat.score !== undefined) net.match.scores[rp.id] = seat.score;
              if (seat.hp) net.match.hp[rp.id] = seat.hp;
            }
          }
        }
        rp.rid = makeRid();
        rp.iceDead = false;
        watchIce(conn, function () { var r = peers.get(conn.peer); if (r) r.iceDead = true; });
        var roster = [{ id: net.myId, nick: net.nick, col: net.col }];
        peers.forEach(function (o) { if (o.id !== rp.id) roster.push({ id: o.id, nick: o.nick, col: o.col }); });
        safeSend(conn, {
          t: 'welcome', v: 2, rid: rp.rid, id: rp.id, nick: nick, host: net.myId, code: net.code, players: roster,
          state: net.state, match: { tl: net.match.timeLeft, dur: net.match.duration, scores: net.match.scores, hp: net.match.hp, winners: net.match.winners }
        });
        if (reRp) {
          emit({ type: 'rejoin', id: rp.id, nick: nick });
          toast(nick + ' is back!');
        } else {
          broadcast({ t: 'join', id: rp.id, nick: nick, col: col }, rp.id);
          emit({ type: seat ? 'rejoin' : 'join', id: rp.id, nick: nick, col: col });
          toast(seat ? nick + ' is back!' : nick + ' joined!');
        }
        return;
      }
      hostReceive(conn.peer, m);
    });
    conn.on('close', function () { clearTimeout(hello); if (accepted) dropClient(conn.peer, false); });
    conn.on('error', function () { if (accepted) dropClient(conn.peer, false); });
  }
  function closeSoon(conn) { setTimeout(function () { try { conn.close(); } catch (e) { /* ignore */ } }, 400); }
  /* A rejoining player arrives on a brand-new PeerJS connection with a new
     peer id. Move their whole identity — avatar, relay slot, match score,
     respawn bookkeeping — from the old id to the new one, and tell every
     other guest to swap the id too ('rekey'), so nobody sees a ghost or a
     duplicate. Their seat, score and name survive the drop. */
  function rekeyRemote(rp, newConn) {
    var oldId = rp.id, newId = newConn.peer;
    endVoiceWith(oldId, false);
    if (rp.conn && rp.conn !== newConn) { try { rp.conn.close(); } catch (e) { /* ignore */ } }
    if (oldId !== newId) {
      peers.delete(oldId); rp.id = newId; peers.set(newId, rp);
      if (relayState[oldId]) { relayState[newId] = relayState[oldId]; delete relayState[oldId]; }
      if (relayOutfits[oldId] !== undefined) { relayOutfits[newId] = relayOutfits[oldId]; delete relayOutfits[oldId]; }
      for (var cid in stsSent) delete stsSent[cid].map[oldId];
      if (net.match.scores[oldId] !== undefined) { net.match.scores[newId] = net.match.scores[oldId]; delete net.match.scores[oldId]; }
      if (net.match.hp[oldId] !== undefined) { net.match.hp[newId] = net.match.hp[oldId]; delete net.match.hp[oldId]; }
      if (net.match.names[oldId]) { net.match.names[newId] = net.match.names[oldId]; delete net.match.names[oldId]; }
      if (hm) {
        if (hm.dead[oldId]) { hm.dead[newId] = true; delete hm.dead[oldId]; }
        if (hm.respawnAt[oldId]) { hm.respawnAt[newId] = hm.respawnAt[oldId]; delete hm.respawnAt[oldId]; }
      }
      rp.target.ref = newId;
      broadcast({ t: 'rekey', from: oldId, to: newId });
    }
    rp.conn = newConn;
    rp.lastSeen = clock();
    return rp;
  }
  /* Guest side of a rekey: the host moved a friend to a new peer id. */
  function applyRekey(oldId, newId) {
    var rp = peers.get(oldId);
    if (!rp || oldId === newId) return;
    peers.delete(oldId); rp.id = newId; peers.set(newId, rp);
    rp.target.ref = newId;
    if (net.match.scores[oldId] !== undefined) { net.match.scores[newId] = net.match.scores[oldId]; delete net.match.scores[oldId]; }
    if (net.match.hp[oldId] !== undefined) { net.match.hp[newId] = net.match.hp[oldId]; delete net.match.hp[oldId]; }
    if (net.match.names[oldId]) { net.match.names[newId] = net.match.names[oldId]; delete net.match.names[oldId]; }
    emit({ type: 'rejoin', id: newId, nick: rp.nick });
  }
  function uniqueNick(n) {
    var taken = {}; taken[net.nick] = 1;
    peers.forEach(function (o) { taken[o.nick] = 1; });
    if (!taken[n]) return n;
    for (var i = 2; i < 10; i++) if (!taken[n + ' ' + i]) return n + ' ' + i;
    return n + ' ' + (peers.size + 2);
  }
  function dropClient(id, kick) {
    var rp = peers.get(id);
    if (!rp) return;
    endVoiceWith(id, false);
    // Keep the seat warm: if this player rejoins with their token within
    // SEAT_KEEP_MS they get their name, colour and match score back.
    if (rp.rid) seats[rp.rid] = { nick: rp.nick, col: rp.col, score: net.match.scores[id], hp: net.match.hp[id], leftAt: clock() };
    if (kick && rp.conn) { try { rp.conn.close(); } catch (e) { /* ignore */ } }
    removeRemote(id);
    if (hm) { delete hm.dead[id]; delete hm.respawnAt[id]; }
    delete net.match.hp[id];
    if (net.state === 'match') delete net.match.scores[id];
    broadcast({ t: 'leave', id: id });
    emit({ type: 'leave', id: id, nick: rp.nick });
    toast(rp.nick + ' left.');
    if (net.state === 'match') broadcastMatch({ t: 'score', scores: net.match.scores });
  }
  function broadcast(msg, exceptId) {
    peers.forEach(function (rp) { if (rp.id !== exceptId && rp.conn) safeSend(rp.conn, msg); });
    lastSent = clock();
  }
  function broadcastMatch(msg) { broadcast(msg); matchMsg(msg); }   // host is a player too
  function takeToken(rp, kind) {
    var b = rp.bucket, t = clock();
    var el = (t - b.t) / 1000; b.t = t;
    b.shot = Math.min(15, b.shot + el * 15); b.hit = Math.min(12, b.hit + el * 10); b.emote = Math.min(3, b.emote + el * 1);
    b.chk = Math.min(3, b.chk + el * 2); b.own = Math.min(3, b.own + el * 0.05);
    if (b[kind] < 1) return false;
    b[kind] -= 1;
    return true;
  }
  function hostReceive(id, m) {
    var rp = peers.get(id);
    if (!rp) return;
    rp.lastSeen = clock();
    switch (m.t) {
      case 'st': {
        var p = vec3Arr(m.p, 2000); if (!p) return;
        var h = num(m.h, -1000, 1000, 0);
        var a = ANIMS.indexOf(m.a) >= 0 ? m.a : 'idle';
        var hp = net.state === 'match' && net.match.hp[id] !== undefined ? net.match.hp[id] : Math.round(num(m.hp, 0, 9999, MATCH_HP));
        var st = { p: [r2(p[0]), r2(p[1]), r2(p[2])], h: h, a: a, d: !!m.d, c: !!m.c, hp: hp };
        relayState[id] = compact(id, st);
        if (m.o) { applyOutfitMsg(rp, m.o); if (relayOutfits[id] !== rp.outfit) { relayOutfits[id] = rp.outfit; outfitsVer++; } }
        pushSnap(rp, st.p[0], st.p[1], st.p[2], h, a, st.d, st.c, hp);
        break;
      }
      case 's2': {
        // Compact state: l = [x, y, z, heading, animIndex, onDog, inCar, hp].
        // Same validation + relay + snapshot path as 'st', a third the bytes.
        var l = m.l;
        if (!Array.isArray(l) || l.length !== 8) return;
        var p2 = vec3Arr([l[0], l[1], l[2]], 2000); if (!p2) return;
        var h2 = num(l[3], -1000, 1000, 0);
        var ai = Math.round(num(l[4], 0, ANIMS.length - 1, 0));
        var a2 = ANIMS[ai] || 'idle';
        var hp2 = net.state === 'match' && net.match.hp[id] !== undefined ? net.match.hp[id] : Math.round(num(l[7], 0, 9999, MATCH_HP));
        var st2 = { p: [r2(p2[0]), r2(p2[1]), r2(p2[2])], h: h2, a: a2, d: !!l[5], c: !!l[6], hp: hp2 };
        relayState[id] = compact(id, st2);
        pushSnap(rp, st2.p[0], st2.p[1], st2.p[2], h2, a2, st2.d, st2.c, hp2);
        break;
      }
      case 'shot': {
        if (!takeToken(rp, 'shot')) return;
        var sm = cleanShot(m); if (!sm) return;
        sm.from = id;
        broadcast(sm, id);
        emitShot(sm);
        break;
      }
      case 'emote': {
        if (!takeToken(rp, 'emote')) return;
        var e = Math.round(num(m.e, 0, 15, 0));
        broadcast({ t: 'emote', from: id, e: e }, id);
        emit({ type: 'emote', from: id, e: e });
        break;
      }
      case 'hit': {
        if (!takeToken(rp, 'hit')) return;
        applyHit(id, String(m.target), m.dmg, rp.owner ? OWNER_DMG : MAX_DMG);
        break;
      }
      case 'own': {
        // owner ticket from this player: only a ticket signed by the site's server, for this player id, counts
        if (rp.owner || rp.ownerCheck || !takeToken(rp, 'own') || typeof m.tk !== 'string' || m.tk.length > 2048) return;
        if (typeof opts.checkOwner !== 'function') return;
        rp.ownerCheck = true;
        Promise.resolve(opts.checkOwner(m.tk, id)).then(function (ok) {
          rp.ownerCheck = false;
          if (!ok || peers.get(id) !== rp) return;
          rp.owner = true;
          broadcast({ t: 'boss', id: id });
          emit({ type: 'boss', id: id, nick: rp.nick });
        }, function () { rp.ownerCheck = false; });
        break;
      }
      case 'chk': {
        // the owner's secret weapon: ignored from anyone the host has not checked
        if (!rp.owner || !takeToken(rp, 'chk')) return;
        var cm = cleanChk(m); if (!cm) return;
        cm.from = id;
        broadcast(cm, id);
        emit({ type: 'chk', from: id, o: cm.o, d: cm.d });
        break;
      }
      case 'vring': {
        // Call Dad ring from a player in this room: ring the host's game too,
        // and pass it on to the other players. No cooldown by design (the 60 s
        // limit lives on the phone push, not the in-game ring).
        broadcast({ t: 'vring', from: id }, id);
        emit({ type: 'vring', from: id, nick: rp.nick });
        break;
      }
      case 'vend': {
        endVoiceWith(id, false);
        broadcast({ t: 'vend', from: id }, id);
        emit({ type: 'vend', from: id });
        break;
      }
      case 'bye': dropClient(id, true); break;
      default: break; // 'hb' and unknown types only refresh lastSeen
    }
  }
  function cleanChk(m) {
    var c = cleanShot(m); if (!c) return null;
    return { t: 'chk', o: c.o, d: c.d };
  }
  function isOwnerId(id) { if (id === net.myId) return net.owner; var rp = peers.get(id); return !!(rp && rp.owner); }
  function sendOwnerTicket(tk) {
    if (net.isHost || !hostConn || typeof tk !== 'string') return false;
    safeSend(hostConn, { t: 'own', tk: tk }); lastSent = clock(); return true;
  }
  function cleanShot(m) {
    var o = vec3Arr(m.o, 2000), d = vec3Arr(m.d, 10);
    if (!o || !d) return null;
    var len = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
    if (len < 1e-6) return null;
    d = [d[0] / len, d[1] / len, d[2] / len];
    return { t: 'shot', o: o, d: d, col: validColor(m.col) ? m.col : '#ff4fd8' };
  }
  function emitShot(sm) {
    var ev = { type: 'shot', from: sm.from, o: sm.o, d: sm.d, col: sm.col, origin: null, dir: null };
    if (THREE) { ev.origin = new THREE.Vector3(sm.o[0], sm.o[1], sm.o[2]); ev.dir = new THREE.Vector3(sm.d[0], sm.d[1], sm.d[2]); }
    emit(ev);
  }
  function applyHit(shooter, target, dmg, cap) {
    if (!net.isHost || net.state !== 'match' || !hm) return false;
    if (shooter === target) return false;
    if (net.match.hp[target] === undefined || net.match.hp[shooter] === undefined) return false;
    if (hm.dead[target] || hm.dead[shooter]) return false;
    dmg = Math.round(num(dmg, 1, cap || MAX_DMG, 10));
    var hp = Math.max(0, net.match.hp[target] - dmg);
    broadcastMatch({ t: 'hurt', target: target, by: shooter, dmg: dmg, hp: hp });
    if (hp <= 0) {
      hm.dead[target] = true;
      hm.respawnAt[target] = clock() + RESPAWN_S * 1000;
      var scores = shallow(net.match.scores);
      scores[shooter] = (scores[shooter] || 0) + 1;
      broadcastMatch({ t: 'ko', target: target, by: shooter, scores: scores });
    }
    return true;
  }

  function startMatch(seconds) {
    if (!net.isHost || (net.state !== 'lobby' && net.state !== 'done' && net.state !== 'match')) return false;
    var secs = Math.round(num(seconds === undefined ? 180 : seconds, 30, 900, 180));
    var ids = [net.myId]; peers.forEach(function (rp) { ids.push(rp.id); });
    var off = Math.floor(Math.random() * spawns().length);
    var scores = {}, sp = {};
    for (var i = 0; i < ids.length; i++) { scores[ids[i]] = 0; sp[ids[i]] = spawnFor(off + i); }
    hm.dead = {}; hm.respawnAt = {};
    hm.endAt = clock() + secs * 1000;
    hm.lastTick = clock();
    broadcastMatch({ t: 'match', secs: secs, scores: scores, sp: sp });
    return true;
  }
  function endMatch() {
    var best = -1, winners = [];
    for (var id in net.match.scores) {
      var s = net.match.scores[id];
      if (s > best) { best = s; winners = [id]; } else if (s === best) winners.push(id);
    }
    broadcastMatch({ t: 'end', scores: shallow(net.match.scores), winners: winners });
  }
  function hostTick() {
    if (net.state !== 'match' || !hm) return;
    var t = clock();
    for (var id in hm.respawnAt) {
      if (hm.respawnAt[id] <= t) {
        delete hm.respawnAt[id]; delete hm.dead[id];
        broadcastMatch({ t: 'respawn', id: id, p: spawnFor(Math.floor(Math.random() * 64)) });
      }
    }
    var left = Math.max(0, (hm.endAt - t) / 1000);
    net.match.timeLeft = left;
    if (left <= 0) { endMatch(); return; }
    if (t - hm.lastTick >= 1000) { hm.lastTick = t; broadcast({ t: 'tick', tl: Math.round(left * 10) / 10 }); }
  }

  /* ---------- match messages (run by host and clients alike) ---------- */
  function matchMsg(m) {
    var M = net.match;
    switch (m.t) {
      case 'match': {
        M.duration = M.timeLeft = num(m.secs, 1, 900, 180);
        M.scores = cleanScores(m.scores);
        M.hp = {}; M.winners = [];
        for (var id in M.scores) M.hp[id] = MATCH_HP;
        peers.forEach(function (rp) { rp.ko = false; });
        var mine = m.sp && vec3Arr(m.sp[net.myId], 2000);
        if (mine) teleportMe(mine);
        setState('match');
        emit({ type: 'match', timeLeft: M.timeLeft, spawn: mine || null });
        toast('Paintball match! ' + Math.round(M.timeLeft) + ' seconds. Splat your friends!');
        break;
      }
      case 'tick': M.timeLeft = num(m.tl, 0, 900, M.timeLeft); break;
      case 'hurt': {
        var tg = String(m.target), by = String(m.by);
        M.hp[tg] = Math.round(num(m.hp, 0, MATCH_HP, 0));
        var dmg = Math.round(num(m.dmg, 0, 25, 0));
        var meHit = tg === net.myId;
        if (meHit && opts.hurtPlayer !== false && ctx.onPlayerHit) {
          var src = peers.get(by);
          try { ctx.onPlayerHit(dmg, src ? src.pos : null); } catch (e) { /* core optional */ }
        }
        emit({ type: 'hurt', target: tg, by: by, dmg: dmg, hp: M.hp[tg], mine: meHit, byMe: by === net.myId });
        break;
      }
      case 'ko': {
        var t2 = String(m.target), b2 = String(m.by);
        M.scores = cleanScores(m.scores);
        M.hp[t2] = 0;
        var rk = peers.get(t2); if (rk) rk.ko = true;
        emit({ type: 'ko', target: t2, by: b2, targetNick: nameOf(t2), byNick: nameOf(b2), scores: M.scores, mine: t2 === net.myId, byMe: b2 === net.myId });
        emit({ type: 'score', scores: M.scores });
        if (t2 === net.myId) toast('SPLAT! ' + nameOf(b2) + ' got you!');
        else if (b2 === net.myId) toast('You splatted ' + nameOf(t2) + '! +1');
        else toast(nameOf(b2) + ' splatted ' + nameOf(t2) + '!');
        break;
      }
      case 'respawn': {
        var rid = String(m.id);
        M.hp[rid] = MATCH_HP;
        var rr = peers.get(rid); if (rr) rr.ko = false;
        var p = vec3Arr(m.p, 2000);
        if (rid === net.myId && p) teleportMe(p);
        emit({ type: 'respawn', id: rid, pos: p, mine: rid === net.myId });
        break;
      }
      case 'score': M.scores = cleanScores(m.scores); emit({ type: 'score', scores: M.scores }); break;
      case 'end': {
        M.scores = cleanScores(m.scores);
        M.timeLeft = 0;
        M.winners = Array.isArray(m.winners) ? m.winners.slice(0, MAX_PLAYERS).map(String) : [];
        peers.forEach(function (rp) { rp.ko = false; });
        setState('done');
        var names = M.winners.map(nameOf);
        var iWon = M.winners.indexOf(net.myId) >= 0;
        emit({ type: 'end', winners: M.winners, winner: M.winners.length === 1 ? M.winners[0] : null, winnerNicks: names, scores: M.scores, iWon: iWon });
        toast(M.winners.length === 1 ? (iWon ? 'YOU WIN! Paint champion!' : names[0] + ' wins!') : 'It\'s a tie! ' + names.join(' & '));
        break;
      }
      default: break;
    }
  }
  function cleanScores(s) {
    var out = {};
    if (!s || typeof s !== 'object') return out;
    var n = 0;
    for (var k in s) { if (n++ >= 16) break; out[String(k)] = Math.round(num(s[k], 0, 9999, 0)); }
    return out;
  }

  /* ---------- client ---------- */
  function join(code, nick) {
    if (net.state !== 'off') return Promise.reject(new Error(MESSAGES.inuse));
    if (!validCode(code)) { emit({ type: 'error', msg: MESSAGES.badcode }); return Promise.reject(new Error(MESSAGES.badcode)); }
    if (!validNick(nick)) { emit({ type: 'error', msg: MESSAGES.badnick }); return Promise.reject(new Error(MESSAGES.badnick)); }
    code = normCode(code);
    var my = ++gen;
    net.nick = nick;
    setState('connecting');
    return getPeerCtor().then(function (Ctor) {
      return dialHost(Ctor, code, null, my, opts.connectTimeout || 15000).then(function () { return code; }, function (err) {
        var key = (err && err.key) || 'server';
        var msg = MESSAGES[key] || friendlyError(key);
        cleanup();
        emit({ type: 'error', msg: msg });
        throw new Error(msg);
      });
    }, function () {
      cleanup();
      emit({ type: 'error', msg: MESSAGES.load });
      throw new Error(MESSAGES.load);
    });
  }

  /* One attempt at reaching the host of `code` and being welcomed.
     Resolves once welcome() has run; rejects with err.key set to a
     MESSAGES/friendlyError key. On failure it destroys only its own peer
     and connection — never the session — so the caller (first join vs
     rejoin) decides what a failure means. A drop AFTER the welcome does
     not reject: it starts the rejoin machinery (or, if the host said
     'bye', the host-left flow) and this promise simply stays settled. */
  function dialHost(Ctor, code, rid, myGen, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var joined = false, settled = false;
      var p = null, c = null;
      function fail(key) {
        if (settled) return; settled = true;
        if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
        if (c) { try { c.close(); } catch (e) { /* ignore */ } if (hostConn === c) hostConn = null; }
        if (p) { try { p.destroy(); } catch (e) { /* ignore */ } if (peer === p) peer = null; }
        var err = new Error(key); err.key = key;
        reject(err);
      }
      connectTimer = setTimeout(function () { if (myGen === gen) fail('slow'); }, timeoutMs || 15000);
      if (connectTimer && connectTimer.unref) connectTimer.unref();
      try { p = makePeer(Ctor, null); } catch (e) { fail('browser'); return; }
      peer = p;
      p.on('call', function (call) { if (myGen === gen && peer === p) onVoiceCall(call); });
      p.on('disconnected', function () {
        // Signalling hiccup while in the room: PeerJS can heal this itself.
        if (myGen !== gen || peer !== p || !joined) return;
        setLink('wobbly');
        setTimeout(function () { if (myGen === gen && peer === p && !p.destroyed) { try { p.reconnect(); } catch (e) { /* ignore */ } } }, 1500);
      });
      p.on('open', function (id) {
        if (myGen !== gen || peer !== p) return;
        try { c = p.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' }); } catch (e) { fail('server'); return; }
        hostConn = c;
        watchIce(c, function () { if (myGen === gen && hostConn === c && joined) startRejoin(); });
        c.on('open', function () {
          var hello = { t: 'hello', nick: net.nick, col: net.col, v: 2 };
          if (rid) hello.rid = rid;
          safeSend(c, hello);
        });
        c.on('data', function (raw) {
          if (myGen !== gen || hostConn !== c) return;
          var m = parse(raw);
          if (!m) return;
          lastHostMsg = clock();
          if (!joined) {
            if (m.t === 'full') { fail('full'); return; }
            if (m.t === 'reject') { fail(m.why === 'badnick' ? 'badnick' : 'generic'); return; }
            if (m.t !== 'welcome') return;
            joined = true; settled = true;
            if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
            welcome(m, id, code);
            resolve(code);
            return;
          }
          if (m.t === 'bye') { hostGone(); return; }  // the host said goodbye: no rejoin, straight to the new-room flow
          clientReceive(m);
        });
        c.on('close', function () {
          if (myGen !== gen || hostConn !== c) return;
          if (!joined) fail('noroom');
          else startRejoin();
        });
        c.on('error', function () { if (myGen !== gen || hostConn !== c) return; if (!joined) fail('server'); });
      });
      p.on('error', function (err) {
        if (myGen !== gen || peer !== p) return;
        var type = err && err.type;
        if (!joined) fail(type === 'peer-unavailable' ? 'noroom' : (type || 'server'));
        else if (type === 'peer-unavailable' || type === 'browser-incompatible') startRejoin();
      });
    });
  }

  /* ---------- guest rejoin + host-left flow ---------- */
  /* The connection dropped (wifi blip, router hiccup, laptop sleep). The
     room, the match and every avatar stay exactly where they were — only
     the pipe is rebuilt, with backoff, until the host welcomes us back
     (our rejoin token gets our seat and score back) or it is clear the
     host is really gone. Nothing the player earned is thrown away. */
  function startRejoin() {
    if (!session || net.isHost) return;
    if (net.state === 'off' || net.state === 'connecting' || net.state === 'hostleft' || net.state === 'rejoining') return;
    var myR = ++rgen;
    rejoinAttempt = 0; rejoinPeerGone = 0;
    voiceReset();
    if (hostConn) { try { hostConn.close(); } catch (e) { /* ignore */ } hostConn = null; }
    if (peer) { try { peer.destroy(); } catch (e) { /* ignore */ } peer = null; }
    setState('rejoining');
    setLink('reconnecting');
    emit({ type: 'rejoining' });
    scheduleRejoin(myR);
  }
  function scheduleRejoin(myR) {
    if (myR !== rgen) return;
    var delays = opts.rejoinDelays || REJOIN_DELAYS;
    if (rejoinAttempt >= delays.length) { hostGone(); return; }
    var wait = delays[rejoinAttempt];
    rejoinTimer = setTimeout(function () {
      if (myR !== rgen || net.state !== 'rejoining') return;
      rejoinAttempt++;
      tryRejoin(myR);
    }, wait);
    if (rejoinTimer && rejoinTimer.unref) rejoinTimer.unref();
  }
  function tryRejoin(myR) {
    getPeerCtor().then(function (Ctor) {
      if (myR !== rgen || net.state !== 'rejoining' || !session) return;
      dialHost(Ctor, session.code, session.rid, gen, opts.rejoinTimeout || 6000).then(function () {
        if (myR !== rgen) return;
        setLink('good');
        emit({ type: 'rejoined', code: net.code });
        toast(MESSAGES.back);
      }, function (err) {
        if (myR !== rgen || net.state !== 'rejoining') return;
        var key = err && err.key;
        if (key === 'noroom') { rejoinPeerGone++; if (rejoinPeerGone >= 2) { hostGone(); return; } }
        if (key === 'full' || key === 'generic' || key === 'badnick') { hostGone(); return; }
        scheduleRejoin(myR);
      });
    }, function () { if (myR === rgen) scheduleRejoin(myR); });
  }
  /* The host is gone for good (they said 'bye', or every rejoin found no
     room). Instead of a dead room, land on the host-left state: the game
     shows the old code, a ready-made NEW code, and one tap starts a fresh
     room with it — friends just type the new code. */
  function hostGone() {
    if (net.state === 'off' || net.state === 'hostleft' || net.state === 'connecting') return;
    var nick = net.nick, code = net.code;
    cleanup();
    net.nick = nick;
    suggestedCode = makeCode();
    session = { code: code, nick: nick, rid: null };
    setState('hostleft');
    setLink('off');
    emit({ type: 'hostleft', code: suggestedCode, oldCode: code });
    toast(MESSAGES.hostleft);
  }
  function newRoom() {
    if (net.state !== 'hostleft' || !session) return Promise.reject(new Error(MESSAGES.generic));
    var nick = session.nick, code = suggestedCode || makeCode();
    cleanup();
    session = null; suggestedCode = null;
    forcedCode = code;
    return host(nick);
  }
  function dismissHostLeft() {
    if (net.state !== 'hostleft') return;
    cleanup();
    session = null; suggestedCode = null;
  }
  function welcome(m, fallbackId, code) {
    net.isHost = false;
    net.code = code;
    net.myId = typeof m.id === 'string' ? m.id : fallbackId;
    if (typeof m.nick === 'string' && validNick(m.nick.replace(/ \d+$/, ''))) net.nick = m.nick;
    net.match.names = {}; net.match.names[net.myId] = net.nick;
    // Remember the session (room + rejoin token) so a dropped pipe can be
    // rebuilt without losing our seat. The first state packet after any
    // (re)join is the full 'st'; after that the compact 's2' takes over.
    session = { code: code, nick: net.nick, rid: typeof m.rid === 'string' ? m.rid : null };
    canS2 = typeof m.v === 'number' && m.v >= 2;
    outfitDirty = true;
    var list = Array.isArray(m.players) ? m.players.slice(0, MAX_PLAYERS) : [];
    // The roster is the truth: anyone we still show who is not in it has
    // left while we were away (only matters on a rejoin, harmless on join).
    var keep = {}; keep[String(m.host)] = 1;
    for (var k2 = 0; k2 < list.length; k2++) if (list[k2] && typeof list[k2].id === 'string') keep[list[k2].id] = 1;
    var drop = [];
    peers.forEach(function (rp) { if (!keep[rp.id]) drop.push(rp.id); });
    for (var d = 0; d < drop.length; d++) { var gone = removeRemote(drop[d]); if (gone) emit({ type: 'leave', id: gone.id, nick: gone.nick }); }
    for (var i = 0; i < list.length; i++) {
      var pl = list[i];
      if (!pl || typeof pl.id !== 'string' || pl.id === net.myId) continue;
      addRemote(pl.id, cleanNick(pl.nick), pl.col);
    }
    var mm = m.match || {};
    net.match.scores = cleanScores(mm.scores);
    net.match.hp = {};
    if (mm.hp && typeof mm.hp === 'object') for (var k in mm.hp) net.match.hp[k] = Math.round(num(mm.hp[k], 0, MATCH_HP, MATCH_HP));
    net.match.timeLeft = num(mm.tl, 0, 900, 0);
    net.match.duration = num(mm.dur, 0, 900, 0);
    net.match.winners = Array.isArray(mm.winners) ? mm.winners.map(String) : [];
    lastHostMsg = clock();
    startHeartbeat();
    setState(m.state === 'match' ? 'match' : m.state === 'done' ? 'done' : 'lobby');
    setLink('good');
    emit({ type: 'joined', code: code, id: net.myId, nick: net.nick, players: playerCount() });
  }
  function cleanNick(n) {
    if (typeof n !== 'string') return 'Player';
    var base = n.replace(/ \d+$/, '');
    return validNick(base) ? n.slice(0, 32) : 'Player';
  }
  function clientReceive(m) {
    switch (m.t) {
      case 'sts': {
        if (!Array.isArray(m.l)) return;
        for (var i = 0; i < m.l.length && i < MAX_PLAYERS; i++) {
          var e = m.l[i];
          if (!Array.isArray(e) || e[0] === net.myId) continue;
          var rp = peers.get(e[0]);
          if (!rp) continue;
          var x = num(e[1], -2000, 2000, NaN), y = num(e[2], -2000, 2000, NaN), z = num(e[3], -2000, 2000, NaN);
          if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue;
          pushSnap(rp, x, y, z, num(e[4], -1000, 1000, 0), ANIMS.indexOf(e[5]) >= 0 ? e[5] : 'idle', !!e[6], !!e[7], Math.round(num(e[8], 0, 9999, MATCH_HP)));
        }
        if (m.o && typeof m.o === 'object') for (var oid in m.o) { var orp = peers.get(oid); if (orp) applyOutfitMsg(orp, m.o[oid]); }
        break;
      }
      case 'join': {
        if (typeof m.id !== 'string' || m.id === net.myId || peers.size + 1 >= MAX_PLAYERS) return;
        var nk = cleanNick(m.nick);
        addRemote(m.id, nk, m.col);
        if (net.state === 'match') { if (net.match.scores[m.id] === undefined) net.match.scores[m.id] = 0; net.match.hp[m.id] = MATCH_HP; }
        emit({ type: 'join', id: m.id, nick: nk, col: m.col });
        toast(nk + ' joined!');
        break;
      }
      case 'leave': {
        var gone = removeRemote(String(m.id));
        if (gone) { delete net.match.hp[gone.id]; emit({ type: 'leave', id: gone.id, nick: gone.nick }); toast(gone.nick + ' left.'); }
        break;
      }
      case 'shot': {
        if (m.from === net.myId) return;
        var sm = cleanShot(m); if (!sm) return;
        sm.from = typeof m.from === 'string' ? m.from : '';
        emitShot(sm);
        break;
      }
      case 'chk': {
        if (m.from === net.myId) return;
        var ck = cleanChk(m); if (!ck) return;
        emit({ type: 'chk', from: typeof m.from === 'string' ? m.from : '', o: ck.o, d: ck.d });
        break;
      }
      case 'boss': {
        var bp = peers.get(String(m.id));
        if (bp) { bp.owner = true; emit({ type: 'boss', id: bp.id, nick: bp.nick }); }
        else if (m.id === net.myId) emit({ type: 'boss', id: net.myId, nick: net.nick, mine: true });
        break;
      }
      case 'rekey': {
        if (typeof m.from === 'string' && typeof m.to === 'string') applyRekey(m.from, m.to);
        break;
      }
      case 'vring': {
        if (m.from === net.myId) return;
        var vrp = peers.get(String(m.from));
        emit({ type: 'vring', from: String(m.from), nick: vrp ? vrp.nick : 'A friend' });
        break;
      }
      case 'vend': {
        if (m.from === net.myId) return;
        endVoiceWith(String(m.from), false);
        emit({ type: 'vend', from: String(m.from) });
        break;
      }
      case 'emote': if (m.from !== net.myId) emit({ type: 'emote', from: String(m.from), e: Math.round(num(m.e, 0, 15, 0)) }); break;
      case 'match': case 'tick': case 'hurt': case 'ko': case 'respawn': case 'score': case 'end':
        matchMsg(m); break;
      default: break;
    }
  }

  /* ---------- voice chat: PeerJS media calls on the friend-code session ----------
     Voice exists ONLY inside a friend-code session. Every entry point checks
     that a session is live and that the other side is a peer of this session
     (a room member for the host, the room host for a guest). The microphone is
     requested only when a call actually starts (voiceCall / voiceAnswer) —
     never on page load, never for an incoming ring. Nothing is recorded or
     stored anywhere: remote audio plays live through an <audio> element and
     is dropped when the call ends. */
  var voiceCfg = { enabled: true, ptt: true, muted: false, hearing: true, talking: false };
  var voiceCalls = {};    // peerId -> { call, audio }
  var voicePending = {};  // peerId -> incoming MediaConnection waiting for voiceAnswer()
  var voiceStream = null; // local mic stream (limiter-processed), live only during a call
  var voiceAC = null;     // shared AudioContext for the limiter chain

  function voicePeerIds() {
    if (net.state === 'off' || net.state === 'connecting') return [];
    if (net.isHost) { var ids = []; peers.forEach(function (rp) { ids.push(rp.id); }); return ids; }
    return hostConn && hostConn.peer ? [hostConn.peer] : [];
  }
  function voiceKnown(id) { return typeof id === 'string' && voicePeerIds().indexOf(id) >= 0; }
  function voiceGate() {
    // push-to-talk + mute + master switch all gate the one mic track switch
    if (!voiceStream || !voiceStream.getAudioTracks) return;
    var on = voiceCfg.enabled && !voiceCfg.muted && (!voiceCfg.ptt || voiceCfg.talking);
    var tracks = voiceStream.getAudioTracks();
    for (var i = 0; i < tracks.length; i++) tracks[i].enabled = on;
  }
  function getMic() {
    if (voiceStream) return Promise.resolve(voiceStream);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('nomic'));
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (raw) {
      var stream = raw;
      try {
        var AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (AC) {
          if (!voiceAC) voiceAC = new AC();
          if (voiceAC.state === 'suspended' && voiceAC.resume) voiceAC.resume();
          var src = voiceAC.createMediaStreamSource(raw);
          var comp = voiceAC.createDynamicsCompressor(); // hard limiter against yells + clipping
          comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.25;
          var dest = voiceAC.createMediaStreamDestination();
          src.connect(comp); comp.connect(dest);
          stream = dest.stream;
          stream.__raw = raw; // keep the raw stream so stopMic() can stop the real mic tracks
        }
      } catch (e) { stream = raw; }
      voiceStream = stream;
      voiceGate();
      return stream;
    });
  }
  function stopMic() {
    if (!voiceStream) return;
    var streams = [voiceStream, voiceStream.__raw];
    for (var i = 0; i < streams.length; i++) {
      var s = streams[i];
      if (!s || !s.getTracks) continue;
      var tr = s.getTracks();
      for (var j = 0; j < tr.length; j++) { try { tr[j].stop(); } catch (e) { /* ignore */ } }
    }
    voiceStream = null;
  }
  function voiceActiveCount() { var n = 0; for (var k in voiceCalls) if (Object.prototype.hasOwnProperty.call(voiceCalls, k)) n++; return n; }
  function attachVoice(id, call) {
    var rec = { call: call, audio: null };
    voiceCalls[id] = rec;
    call.on('stream', function (remote) {
      if (voiceCalls[id] !== rec) return;
      try {
        if (typeof document !== 'undefined') {
          var a = document.createElement('audio');
          a.autoplay = true;
          a.srcObject = remote;
          a.muted = !voiceCfg.hearing;
          if (a.play) { var pr = a.play(); if (pr && pr.catch) pr.catch(function () { /* the call UI's next tap retries via voiceConfigure */ }); }
          rec.audio = a;
        }
      } catch (e) { /* playback is best-effort; the call itself still counts as on */ }
      emit({ type: 'voice-on', id: id, nick: nameOf(id) });
    });
    call.on('close', function () { endVoiceWith(id, false); });
    call.on('error', function () { endVoiceWith(id, false); emit({ type: 'voice-failed', id: id }); });
    return rec;
  }
  function endVoiceWith(id, notify) {
    var rec = voiceCalls[id];
    if (rec) {
      delete voiceCalls[id];
      if (rec.audio) { try { rec.audio.srcObject = null; } catch (e) { /* ignore */ } }
      if (notify) { try { rec.call.close(); } catch (e) { /* ignore */ } }
      emit({ type: 'voice-off', id: id });
    }
    var pend = voicePending[id];
    if (pend) {
      delete voicePending[id];
      if (notify) { try { pend.close(); } catch (e) { /* ignore */ } }
    }
    if (!voiceActiveCount() && !Object.keys(voicePending).length) stopMic();
  }
  function voiceCall(id) {
    if (!voiceCfg.enabled || !peer) return Promise.resolve(false);
    var ids = id ? (voiceKnown(id) ? [id] : []) : voicePeerIds();
    if (!ids.length) return Promise.resolve(false);
    return getMic().then(function (stream) {
      var placed = false;
      for (var i = 0; i < ids.length; i++) {
        var tid = ids[i];
        if (voiceCalls[tid] || voicePending[tid]) continue;
        var call;
        try { call = peer.call(tid, stream); } catch (e) { continue; }
        if (!call) continue;
        attachVoice(tid, call);
        placed = true;
      }
      if (!placed && !voiceActiveCount()) stopMic();
      return placed;
    }, function () { emit({ type: 'voice-mic-denied' }); return false; });
  }
  function voiceAnswer() {
    var ids = Object.keys(voicePending);
    if (!voiceCfg.enabled || !ids.length) return Promise.resolve(false);
    return getMic().then(function (stream) {
      for (var i = 0; i < ids.length; i++) {
        var id = ids[i], call = voicePending[id];
        delete voicePending[id];
        if (!call) continue;
        attachVoice(id, call);
        try { call.answer(stream); } catch (e) { endVoiceWith(id, false); }
      }
      return true;
    }, function () { emit({ type: 'voice-mic-denied' }); return false; });
  }
  function voiceDecline() {
    var ids = Object.keys(voicePending);
    for (var i = 0; i < ids.length; i++) endVoiceWith(ids[i], true);
  }
  function voiceHangup() {
    var ids = Object.keys(voiceCalls);
    for (var i = 0; i < ids.length; i++) endVoiceWith(ids[i], true);
    voiceDecline();
    stopMic();
    if (net.state !== 'off' && net.state !== 'connecting') send('vend');
  }
  function voiceConfigure(patch) {
    if (!patch) return voiceState();
    if (patch.enabled !== undefined) voiceCfg.enabled = !!patch.enabled;
    if (patch.ptt !== undefined) voiceCfg.ptt = !!patch.ptt;
    if (patch.muted !== undefined) voiceCfg.muted = !!patch.muted;
    if (patch.talking !== undefined) voiceCfg.talking = !!patch.talking;
    if (patch.hearing !== undefined) {
      voiceCfg.hearing = !!patch.hearing;
      for (var k in voiceCalls) if (voiceCalls[k].audio) voiceCalls[k].audio.muted = !voiceCfg.hearing;
    }
    if (!voiceCfg.enabled && (voiceActiveCount() || Object.keys(voicePending).length)) voiceHangup();
    voiceGate();
    return voiceState();
  }
  function voiceState() {
    return {
      active: voiceActiveCount() > 0, calls: Object.keys(voiceCalls), pending: Object.keys(voicePending),
      enabled: voiceCfg.enabled, ptt: voiceCfg.ptt, muted: voiceCfg.muted, hearing: voiceCfg.hearing,
      stream: voiceStream
    };
  }
  function onVoiceCall(call) {
    // An incoming media call is only ever a ring: it is stored, never answered
    // here, and the mic is never touched. Calls from outside this session, or
    // while voice is switched off, are refused on the spot.
    if (!call || typeof call.peer !== 'string') return;
    if (net.state === 'off' || net.state === 'connecting' || !voiceCfg.enabled || !voiceKnown(call.peer)) { try { call.close(); } catch (e) { /* ignore */ } return; }
    if (voiceCalls[call.peer] || voicePending[call.peer]) { try { call.close(); } catch (e) { /* ignore */ } return; }
    voicePending[call.peer] = call;
    call.on('close', function () {
      if (voicePending[call.peer] === call) { delete voicePending[call.peer]; stopMicIfIdle(); emit({ type: 'voice-off', id: call.peer }); }
    });
    emit({ type: 'voice-incoming', from: call.peer, nick: nameOf(call.peer) });
  }
  function stopMicIfIdle() { if (!voiceActiveCount() && !Object.keys(voicePending).length) stopMic(); }
  function voiceReset() {
    var ids = Object.keys(voiceCalls);
    for (var i = 0; i < ids.length; i++) {
      var rec = voiceCalls[ids[i]];
      if (rec) {
        if (rec.audio) { try { rec.audio.srcObject = null; } catch (e) { /* ignore */ } }
        try { rec.call.close(); } catch (e) { /* ignore */ }
      }
    }
    voiceCalls = {};
    var pids = Object.keys(voicePending);
    for (var j = 0; j < pids.length; j++) { try { voicePending[pids[j]].close(); } catch (e) { /* ignore */ } }
    voicePending = {};
    stopMic();
  }

  /* ---------- public sending ---------- */
  function send(type, data) {
    if (net.state === 'off' || net.state === 'connecting') return false;
    data = data || {};
    var msg;
    if (type === 'shot') { msg = cleanShot({ o: data.o || data.origin && [data.origin.x, data.origin.y, data.origin.z], d: data.d || data.dir && [data.dir.x, data.dir.y, data.dir.z], col: data.col || data.color }); if (!msg) return false; }
    else if (type === 'emote') msg = { t: 'emote', e: Math.round(num(data.e, 0, 15, 0)) };
    else if (type === 'vring') msg = { t: 'vring' };
    else if (type === 'vend') msg = { t: 'vend' };
    else if (type === 'chk') { if (!net.owner) return false; msg = cleanChk({ o: data.o, d: data.d }); if (!msg) return false; }
    else return false; // no free-form messages: kids' safety, no chat
    if (net.isHost) { msg.from = net.myId; broadcast(msg); }
    else if (hostConn) { safeSend(hostConn, msg); lastSent = clock(); }
    return true;
  }
  function reportHit(targetId, dmg) {
    if (net.state !== 'match' || typeof targetId !== 'string') return false;
    var cap = net.owner ? OWNER_DMG : MAX_DMG;
    if (net.isHost) return applyHit(net.myId, targetId, dmg, cap);
    if (!hostConn) return false;
    safeSend(hostConn, { t: 'hit', target: targetId, dmg: Math.round(num(dmg, 1, cap, 10)) });
    lastSent = clock();
    return true;
  }
  function remoteTargets() {
    targets.length = 0;
    peers.forEach(function (rp) {
      if (!rp.seen || rp.ko) return;
      if (net.state === 'match' && net.match.hp[rp.id] !== undefined && net.match.hp[rp.id] <= 0) return;
      targets.push(rp.target);
    });
    return targets;
  }

  /* ---------- per frame ---------- */
  function update(dt) {
    dt = num(dt, 0, 0.5, 0);
    if (net.state === 'off' || net.state === 'connecting' || net.state === 'hostleft') return;
    if (net.isHost) {
      stsAcc += dt;
      if (stsAcc >= HOST_TICK) { stsAcc %= HOST_TICK; relayTick(); }
      hostTick();
    } else if (net.state !== 'rejoining') {
      // Guest: send our state at a rate that matches what we're doing —
      // 20 Hz while moving fast, 10 Hz pottering about, 5 Hz standing
      // still. While a voice call is live we never go above 10 Hz:
      // voices keep priority over position packets.
      var pl = ctx.player || {};
      var pp = pl.pos || { x: 0, z: 0 };
      var dx = lastPX === null ? 0 : pp.x - lastPX, dz = lastPZ === null ? 0 : pp.z - lastPZ;
      lastPX = pp.x; lastPZ = pp.z;
      var spd = dt > 0 ? Math.sqrt(dx * dx + dz * dz) / dt : 0;
      var anim = pl.anim || 'idle';
      if (spd < 0.3 && (anim === 'idle' || anim === 'sit' || anim === 'crouch')) idleTime += dt; else idleTime = 0;
      var tier = SEND_EVERY;
      if (idleTime > 2) tier = SEND_IDLE;
      else if (spd > 6 || pl.inCar || pl.onDog) tier = SEND_FAST;
      if (voiceActiveCount() > 0 && tier < SEND_EVERY) tier = SEND_EVERY;
      sendAcc += dt;
      if (sendAcc >= tier) {
        sendAcc %= tier;
        if (hostConn) {
          if (canS2 && !outfitDirty) safeSend(hostConn, myCompactMsg());
          else { safeSend(hostConn, myStateMsg()); outfitDirty = false; }
          lastSent = clock();
        }
      }
      if (net.state === 'match') net.match.timeLeft = Math.max(0, net.match.timeLeft - dt);
    }
    var rt = gameNow() - INTERP_DELAY;
    peers.forEach(function (rp) { sampleRemote(rp, rt); animateRemote(rp, dt); });
  }

  /* heartbeat + timeouts on a timer, so a hidden tab (no rAF) keeps the room alive */
  function startHeartbeat() {
    stopHeartbeat();
    hbTimer = setInterval(heartbeat, 1000);
    if (hbTimer && hbTimer.unref) hbTimer.unref();
  }
  function stopHeartbeat() { if (hbTimer) { clearInterval(hbTimer); hbTimer = null; } }
  function heartbeat() {
    var t = clock();
    if (net.isHost) {
      if (t - lastSent > 900 && peers.size) broadcast({ t: 'hb' });
      var stale = [];
      peers.forEach(function (rp) { if (t - rp.lastSeen > TIMEOUT_MS) stale.push(rp.id); });
      for (var i = 0; i < stale.length; i++) dropClient(stale[i], true);
      hostTick();
      // Host link honesty: signalling down, or any guest gone quiet.
      var wob = sigDown;
      if (!wob) peers.forEach(function (rp) { if (t - rp.lastSeen > 6000) wob = true; });
      if (net.state !== 'off' && net.state !== 'connecting') setLink(wob ? 'wobbly' : 'good');
      for (var rid in seats) if (t - seats[rid].leftAt > SEAT_KEEP_MS) delete seats[rid];
    } else if (net.state !== 'rejoining' && net.state !== 'hostleft' && net.state !== 'off') {
      if (hostConn && t - lastSent > 900) { safeSend(hostConn, { t: 'hb' }); lastSent = t; }
      var silence = t - lastHostMsg;
      if (silence > HOST_SILENCE_MS) startRejoin();
      else if (silence > WOBBLY_MS) setLink('wobbly');
      else if (net.link === 'wobbly') setLink('good');
    }
  }

  function lost(msg) {
    cleanup();
    emit({ type: 'error', msg: msg });
  }
  function cleanup() {
    gen++;
    rgen++;
    if (rejoinTimer) { clearTimeout(rejoinTimer); rejoinTimer = null; }
    voiceReset();
    stopHeartbeat();
    if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
    var ids = [];
    peers.forEach(function (rp) { ids.push(rp.id); });
    for (var i = 0; i < ids.length; i++) removeRemote(ids[i]);
    if (hostConn) { try { hostConn.close(); } catch (e) { /* ignore */ } hostConn = null; }
    if (peer) { try { peer.destroy(); } catch (e) { /* ignore */ } peer = null; }
    relayState = {}; relayOutfits = {}; stsSent = {}; seats = {}; hm = null;
    canS2 = false; sigDown = false; rejoinAttempt = 0;
    net.isHost = false; net.code = null; net.myId = null;
    net.match.timeLeft = 0; net.match.duration = 0; net.match.scores = {}; net.match.hp = {}; net.match.names = {}; net.match.winners = [];
    sendAcc = 0; stsAcc = 0;
    setLink('off');
    setState('off');
  }
  function leave() {
    if (net.state === 'off') return;
    session = null; suggestedCode = null;   // leaving on purpose: no rejoin, no host-left screen
    if (net.isHost) broadcast({ t: 'bye' });
    else if (hostConn) safeSend(hostConn, { t: 'bye' });
    var p = peer, c = hostConn;
    peer = null; hostConn = null;
    // let the bye flush before tearing the connections down
    setTimeout(function () {
      if (c) { try { c.close(); } catch (e) { /* ignore */ } }
      if (p) { try { p.destroy(); } catch (e) { /* ignore */ } }
    }, 150);
    peers.forEach(function (rp) { rp.conn = null; });
    cleanup();
  }

  return net;
}
