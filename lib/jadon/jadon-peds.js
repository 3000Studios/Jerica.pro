/* Jadon's City pedestrians (2026-12-02).
   Cartoon walkers on the sidewalk loops. They chat, get grumpy when slapped,
   chase and bonk back, run away, get thrown around like rag dolls, see
   stars when knocked out and always get back up fine. Slapstick only.
   Everything is drawn with a handful of InstancedMeshes (one per body part),
   so 60 people cost about 14 draw calls. No per-frame allocation in update. */
import * as THREE from 'three';
import { districtLineAt } from './jadon-living.js';   /* CONTENT2: district-flavoured ambient chatter */

export var PED_LINES = {
  greet: ['Hi there!', 'Hello!', 'Nice day, huh?', 'Howdy!', 'Hey, kiddo!', 'I love this city!', 'Have you tried the pizza?', 'Ice cream time!', 'Looking good!', 'Have a super day!'],
  weather: ['What a sunny day!', 'Looks like rain later.', 'Brr, a little chilly!', 'Perfect weather for a walk!', 'I think I saw a rainbow!'],
  dog: ['Nice dog!', 'What a fluffy pup!', 'Can I pet your dog?', 'Who is a good boy?'],
  flydog: ['Is that a flying dog?!', 'Whoa! A flying dog!', 'Up, up and away!', 'That dog has a cape!'],
  hurt: ['Ouch!', 'Hey!', 'Oof!', "Why'd you do that?"],
  mad: ["Hey! That's not nice!", 'Hey, cut it out!', 'Rude!', 'Not cool!', "I'm telling your mom!"],
  chase: ["You're gonna get it!", 'Come back here!', 'Get back here!', "I'm gonna get you!", "You can run but you can't hide!"],
  fight: ['Take that!', 'Bonk!', 'Hi-yah!', 'How do you like it?', 'Boop!'],
  car: ['Come out of there!', 'No fair hiding in a car!'],
  flee: ['Ahh! Help!', 'Run away!', 'Eek!', 'Leave me alone!'],
  giveup: ['Hmph!', 'Fine! Hmph!', "Whatever, I'm tired!", 'Next time!'],
  win: ["That'll teach you!", 'Ha! Be nice next time!'],
  ko: ["I'm seeing stars...", 'Ooh, birdies...', 'So... sleepy...', 'Wobbly...'],
  getup: ["I'm okay!", "Whew, I'm alright!", 'What happened?', 'Where am I?'],
  thrown: ['Wheeeee!', 'Whoaaaa!', 'Put me dowwwn!', 'I can fly!'],
  held: ['Hey! Put me down!', 'Let go!', "Whoa, you're strong!"],
  paint: ['My shirt!', 'Hey, I just washed this!', 'Paint?! Really?!', 'Splat! Not cool!'],
  party: ['Woo!', 'Yeah!', 'Go, Jadon!', 'Nice moves!', 'Dance party!', 'Ha ha!', 'Best day ever!'],
  taunt: ['Ha! Good one!', 'Oh yeah?', 'You rascal!', 'Too funny!', 'My turn next!']
};

var SKIN = ['#FFDBB5', '#F1C27D', '#E0AC69', '#C68642', '#8D5524', '#5C3A1E', '#FFE0BD', '#D8A47F'];
var SHIRT = ['#FF5252', '#FF9F1C', '#FFE14D', '#4CD964', '#2EC4B6', '#3A86FF', '#8338EC', '#FF5DA2', '#FFFFFF', '#00B4D8', '#9EF01A', '#F15BB5'];
var PANTS = ['#2B4C7E', '#3D3D3D', '#6B4F3A', '#1F7A8C', '#7A7A7A', '#22223B', '#5E548E', '#A26769'];
var HAIR = ['#2B1B0E', '#4A2C17', '#8B5A2B', '#D9B26F', '#B5522A', '#111111'];
var GREY = ['#D8D8D8', '#BFBFBF', '#EEEEEE'];
var HAT = ['#FF3B3B', '#3A86FF', '#FFD60A', '#2EC4B6', '#8338EC', '#222222', '#FF7F11'];
var SHOE = ['#222222', '#FFFFFF', '#B23A48', '#3A3A3A', '#5A3E2B'];
var NAMES = {
  man: ['Mr. Noodle', 'Mr. Pickles', 'Mr. Biscuit', 'Coach Taco', 'Dr. Bubbles', 'Mr. Pancake', 'Mr. Meatball', 'Uncle Waffle'],
  woman: ['Ms. Waffles', 'Mrs. Muffin', 'Ms. Sprinkles', 'Ms. Jellybean', 'Mrs. Doodle', 'Dr. Cupcake', 'Aunt Pudding'],
  kid: ['Timmy', 'Zoe', 'Max', 'Lily', 'Leo', 'Mia', 'Sam', 'Ava', 'Ben', 'Ruby'],
  grandpa: ['Grandpa Gus', 'Grandpa Joe', 'Grandpa Walt'],
  granny: ['Granny Pearl', 'Granny Rose', 'Granny Dot']
};

var TAU = Math.PI * 2;
var CALM = { walk: 1, idle: 1, talk: 1 };
function pick(a) { return a[(Math.random() * a.length) | 0]; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrapAng(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function lerpAng(a, b, k) { return a + wrapAng(b - a) * k; }

export function createPeds(ctx, opts) {
  opts = opts || {};
  var T = ctx.THREE || THREE;
  var L = ctx.layout;
  var low = ctx.quality === 'low';
  var COUNT = opts.count || (low ? 28 : 60);
  var scene = ctx.scene;
  var audio = ctx.audio || null;
  var LOOP_R = L.LOOP_R, LOOP_LEN = L.LOOP_LEN, PITCH = L.PITCH, NB = L.N, HALF = L.HALF;
  var BOUND = HALF + 24;
  var RECYCLE = opts.recycle || 150;
  var fallbackPos = new T.Vector3();
  function ppos() { return (ctx.player && ctx.player.pos) || fallbackPos; }
  function groundY(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }

  /* ---------- shared geometry ---------- */
  var seg = low ? 5 : 7;
  var G = {
    torso: new T.CapsuleGeometry(0.2, 0.32, 3, seg + 1).scale(1.05, 1, 0.68),
    head: new T.SphereGeometry(0.19, low ? 9 : 12, low ? 7 : 9),
    hair: new T.SphereGeometry(0.2, low ? 9 : 12, 5, 0, TAU, 0, Math.PI * 0.42),
    hat: new T.CylinderGeometry(0.17, 0.205, 0.16, low ? 8 : 10),
    umb: new T.ConeGeometry(0.62, 0.26, low ? 7 : 9),   /* Living Sky: rain umbrella canopy */
    eye: new T.BoxGeometry(0.045, 0.07, 0.03),
    arm: new T.CapsuleGeometry(0.06, 0.48, 2, seg).translate(0, -0.3, 0),
    hand: new T.SphereGeometry(0.068, 6, 5),
    leg: new T.CapsuleGeometry(0.085, 0.63, 2, seg).translate(0, -0.4, 0),
    shoe: new T.BoxGeometry(0.13, 0.08, 0.22).translate(0, 0, 0.035),
    blob: new T.CircleGeometry(0.42, 12).rotateX(-Math.PI / 2),
    barBg: new T.PlaneGeometry(0.78, 0.13),
    barFill: new T.PlaneGeometry(0.7, 0.08).translate(0.35, 0, 0),
    puff: new T.SphereGeometry(0.09, 6, 4),
    star: null
  };
  (function () {
    var sh = new T.Shape();
    for (var k = 0; k < 10; k++) {
      var r = k % 2 ? 0.04 : 0.095, a = k / 10 * TAU + Math.PI / 2;
      if (k === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    G.star = new T.ShapeGeometry(sh);
  })();

  var M = {
    body: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0 }),
    eye: new T.MeshBasicMaterial({ color: 0x1a1a22 }),
    blob: new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
    barBg: new T.MeshBasicMaterial({ color: 0x14141c, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }),
    barFill: new T.MeshBasicMaterial({ color: 0xffffff, depthWrite: false, toneMapped: false }),
    star: new T.MeshBasicMaterial({ color: 0xFFE14D, side: T.DoubleSide, toneMapped: false }),
    puff: new T.MeshBasicMaterial({ color: 0xFF5A3C, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })
  };

  var meshes = [];
  function inst(geo, mat, n, shadow, order) {
    var m = new T.InstancedMesh(geo, mat, n);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if (shadow && !low) m.castShadow = true;
    if (order) m.renderOrder = order;
    if (scene) scene.add(m);
    meshes.push(m);
    return m;
  }
  var I = {
    torso: inst(G.torso, M.body, COUNT, true),
    head: inst(G.head, M.body, COUNT, true),
    hair: inst(G.hair, M.body, COUNT, false),
    hat: inst(G.hat, M.body, COUNT, false),
    umb: inst(G.umb, M.body, COUNT, false),
    eye: inst(G.eye, M.eye, COUNT * 2, false),
    arm: inst(G.arm, M.body, COUNT * 2, true),
    hand: inst(G.hand, M.body, COUNT * 2, false),
    leg: inst(G.leg, M.body, COUNT * 2, true),
    shoe: inst(G.shoe, M.body, COUNT * 2, false),
    blob: inst(G.blob, M.blob, COUNT, false, 1),
    barBg: inst(G.barBg, M.barBg, COUNT, false, 5),
    barFill: inst(G.barFill, M.barFill, COUNT, false, 6),
    star: inst(G.star, M.star, COUNT * 3, false, 4),
    puff: inst(G.puff, M.puff, COUNT * 2, false, 4)
  };

  /* ---------- temps (no per-frame allocation) ---------- */
  var mBase = new T.Matrix4(), mL = new T.Matrix4(), mA = new T.Matrix4(), mB = new T.Matrix4(), mC = new T.Matrix4();
  var ZERO = new T.Matrix4().makeScale(0, 0, 0);
  var _q = new T.Quaternion(), _e = new T.Euler(), _v = new T.Vector3(), _v2 = new T.Vector3(), _s = new T.Vector3(), _c = new T.Color(), _c2 = new T.Color();
  var camQ = new T.Quaternion(), camRight = new T.Vector3(), camFwd = new T.Vector3();
  var lp = { x: 0, z: 0, dx: 0, dz: 0 };

  function localM(m, x, y, z, rx, ry, rz, sx, sy, sz) {
    _e.set(rx, ry, rz, 'XYZ'); _q.setFromEuler(_e); _v.set(x, y, z); _s.set(sx, sy, sz);
    return m.compose(_v, _q, _s);
  }

  /* ---------- sidewalk loop helpers (same math as layout.sidewalkPoint, no alloc) ---------- */
  function loopPt(i, j, s, out) {
    var cx = L.blockCenter(i), cz = L.blockCenter(j), r = LOOP_R;
    s = ((s % LOOP_LEN) + LOOP_LEN) % LOOP_LEN;
    var side = Math.floor(s / (2 * r)), t = s - side * 2 * r - r;
    if (side === 0) { out.x = cx + t; out.z = cz - r; out.dx = 1; out.dz = 0; }
    else if (side === 1) { out.x = cx + r; out.z = cz + t; out.dx = 0; out.dz = 1; }
    else if (side === 2) { out.x = cx - t; out.z = cz + r; out.dx = -1; out.dz = 0; }
    else { out.x = cx - r; out.z = cz - t; out.dx = 0; out.dz = -1; }
    return out;
  }
  function loopS(i, j, x, z) {
    var cx = L.blockCenter(i), cz = L.blockCenter(j), r = LOOP_R;
    var dN = Math.abs(z - (cz - r)), dE = Math.abs(x - (cx + r)), dS = Math.abs(z - (cz + r)), dW = Math.abs(x - (cx - r));
    var m = Math.min(dN, dE, dS, dW);
    if (m === dN) return clamp(x - cx, -r, r) + r;
    if (m === dE) return 2 * r + clamp(z - cz, -r, r) + r;
    if (m === dS) return 4 * r + clamp(cx - x, -r, r) + r;
    return 6 * r + clamp(cz - z, -r, r) + r;
  }
  function sideOf(s) { s = ((s % LOOP_LEN) + LOOP_LEN) % LOOP_LEN; return Math.floor(s / (2 * LOOP_R)); }

  /* ---------- people ---------- */
  var list = [];
  var now = 0, lastVoice = -9, ambT = 4, nightK = 0;
  var wxRain = 0, wxStorm = false;   /* Living Sky weather state (setWeather) */

  function dress(p) {
    var r = Math.random(), kind, vk;
    if (r < 0.25) { kind = 'kid'; vk = 'kid'; }
    else if (r < 0.4) { kind = 'grandpa'; vk = Math.random() < 0.5 ? 'grandpa' : 'granny'; }
    else { kind = 'adult'; vk = Math.random() < 0.5 ? 'man' : 'woman'; }
    p.kind = kind;
    p.s = kind === 'kid' ? 0.62 + Math.random() * 0.1 : kind === 'grandpa' ? 0.9 + Math.random() * 0.08 : 0.95 + Math.random() * 0.13;
    p.hs = kind === 'kid' ? 1.3 : 1.05;
    p.walkSpeed = kind === 'kid' ? 1.45 + Math.random() * 0.2 : kind === 'grandpa' ? 0.8 + Math.random() * 0.15 : 1.15 + Math.random() * 0.35;
    p.runSpeed = kind === 'kid' ? 5.0 : kind === 'grandpa' ? 4.1 : 5.2 + Math.random() * 0.4;
    p.hunch = kind === 'grandpa' ? 0.12 : 0;
    p.name = pick(NAMES[vk]);
    p.voice = vk === 'kid' ? { kind: 'kid', pitch: 1.4 + Math.random() * 0.3, rate: 1.1 }
      : vk === 'man' ? { kind: 'man', pitch: 0.8 + Math.random() * 0.25, rate: 1 }
      : vk === 'woman' ? { kind: 'woman', pitch: 1.1 + Math.random() * 0.2, rate: 1.02 }
      : vk === 'grandpa' ? { kind: 'grandpa', pitch: 0.62 + Math.random() * 0.12, rate: 0.85 }
      : { kind: 'woman', pitch: 0.9, rate: 0.85 };
    if (Math.random() < 0.04) p.voice = { kind: 'robot', pitch: 1, rate: 0.95 };
    p.temper = Math.random();
    p.col.skin.set(pick(SKIN)); p.col.shirt.set(pick(SHIRT)); p.col.pants.set(pick(PANTS));
    p.col.hair.set(kind === 'grandpa' ? pick(GREY) : pick(HAIR)); p.col.hat.set(pick(HAT)); p.col.shoe.set(pick(SHOE));
    p.hasHat = Math.random() < (kind === 'grandpa' ? 0.6 : 0.4);
    p.tallHat = kind === 'grandpa' && Math.random() < 0.4;
    p.maxHp = 60; p.hp = 60; p.anger = 0;
    p.paintK[0] = p.paintK[1] = p.paintK[2] = 0;
    p.radius = 0.42 * p.s + 0.12;
    p.colorDirty = true;
  }

  function makePed(k) {
    var g = new T.Group(); g.name = 'ped' + k;
    if (scene) scene.add(g);
    var p = {
      id: 'ped' + k, idx: k, group: g, pos: g.position.clone(), center: new T.Vector3(), headPos: new T.Vector3(), bubblePos: new T.Vector3(),
      hp: 60, maxHp: 60, temper: 0, anger: 0, state: 'walk', name: '', voice: null, kind: 'adult', radius: 0.5,
      s: 1, hs: 1, walkSpeed: 1.3, runSpeed: 5, hunch: 0, hasHat: false, tallHat: false,
      umb: (k % 3) !== 0, coverX: 0, coverZ: 0, coverSet: false,   /* Living Sky: 2 in 3 peds own an umbrella; cover = storm shelter point */
      col: { skin: new T.Color(), shirt: new T.Color(), pants: new T.Color(), hair: new T.Color(), hat: new T.Color(), shoe: new T.Color() },
      paint: [new T.Color(), new T.Color(), new T.Color()], paintK: [0, 0, 0], paintT: 0, colorDirty: true,
      bi: 0, bj: 0, ls: 0, dir: 1, lane: 0, cross: false, cx: 0, cz: 0, offPath: false,
      heading: 0, rx: 0, rz: 0, piv: 0, phase: Math.random() * TAU, amp: 0, speedNow: 0,
      vel: new T.Vector3(), kb: new T.Vector3(), spinX: 0, spinZ: 0, bounces: 0, landDmg: 0, gentle: false, hop: false, floorY: 0,
      timer: 0, downTarget: -Math.PI / 2, chaseT: 0, punchT: 0, punchA: 0, squash: 0, lastHit: -99, sayT: -99, ko: false, dizzyT: 0, fleeX: 0, fleeZ: 0,
      spin: 0, partyMode: '',
      gx: 0, gy: 0, gz: 0, prevY: 0
    };
    dress(p);
    return p;
  }

  function spawnNear(p, x, z, minD) {
    var b = L.blockAt(x, z), best = -1;
    for (var t = 0; t < 8; t++) {
      var bi = clamp(b.i + Math.round((Math.random() - 0.5) * 4.2), 0, NB - 1);
      var bj = clamp(b.j + Math.round((Math.random() - 0.5) * 4.2), 0, NB - 1);
      var s = Math.random() * LOOP_LEN;
      loopPt(bi, bj, s, lp);
      var d = Math.hypot(lp.x - x, lp.z - z);
      p.bi = bi; p.bj = bj; p.ls = s;
      if (d >= minD) break;
      if (d > best) best = d;
    }
    p.dir = Math.random() < 0.5 ? 1 : -1;
    p.lane = (Math.random() - 0.5) * 2.6;
    loopPt(p.bi, p.bj, p.ls, lp);
    p.pos.set(lp.x - lp.dz * p.lane, groundY(lp.x, lp.z), lp.z + lp.dx * p.lane);
    p.heading = Math.atan2(lp.dx * p.dir, lp.dz * p.dir);
    p.state = 'walk'; p.cross = false; p.offPath = false; p.rx = 0; p.rz = 0; p.piv = 0; p.ko = false;
    p.vel.set(0, 0, 0); p.kb.set(0, 0, 0); p.chaseT = 0; p.dizzyT = 0; p.timer = 0;
    p.group.position.copy(p.pos); p.gx = p.pos.x; p.gy = p.pos.y; p.gz = p.pos.z;
  }

  var start = ppos();
  for (var k = 0; k < COUNT; k++) { var p0 = makePed(k); spawnNear(p0, start.x, start.z, 6); list.push(p0); }

  /* paint/hit targets for jadon-paint: center + radius, rebuilt never */
  var targets = list.map(function (p) { return { pos: p.center, radius: p.radius, kind: 'ped', ref: p }; });

  /* ---------- feedback ---------- */
  function distP(p) { var pp = ppos(); return Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z); }
  function sfx(name, p) { if (audio && audio.sfx) audio.sfx(name, { dist: p ? distP(p) : 0 }); }
  function say(p, arr, force) {
    if (!force && now - p.sayT < 2.2) return;
    p.sayT = now;
    var text = pick(arr), d = distP(p);
    if (d < 45 && ctx.hud && ctx.hud.bubble) ctx.hud.bubble(p.bubblePos, text, 1600 + text.length * 45);
    if (d < 18 && audio && audio.say && now - lastVoice > 1.3) { lastVoice = now; audio.say(text, p.voice); }
  }

  /* ---------- state changes ---------- */
  function rejoin(p) {
    var b = L.blockAt(p.pos.x, p.pos.z);
    p.bi = b.i; p.bj = b.j; p.ls = loopS(b.i, b.j, p.pos.x, p.pos.z); p.cross = false;
    if (Math.abs(p.lane) > 1.3) p.lane = clamp(p.lane, -1.3, 1.3);
  }
  function toWalk(p) { p.state = 'walk'; p.chaseT = 0; rejoin(p); }
  function startChase(p) { p.state = 'chase'; p.chaseT = 0; say(p, PED_LINES.chase, true); sfx('angry', p); }
  function startFlee(p, fx, fz) { p.state = 'flee'; p.timer = 4 + Math.random() * 2; p.fleeX = fx; p.fleeZ = fz; say(p, PED_LINES.flee, true); }
  function shouldChase(p) { return p.anger >= 1 || (p.temper > 0.6 && p.anger > 0.5); }
  function react(p, fx, fz) {
    if (p.temper < 0.3) startFlee(p, fx, fz);
    else if (shouldChase(p)) startChase(p);
    else { p.state = 'mad'; p.timer = 1.6; say(p, PED_LINES.mad, true); sfx('angry', p); }
  }
  /* the player is dancing or taunting nearby: calm people turn to watch,
     bounce along, and every third one spins. Taunts never make anyone mad. */
  function party(pos, radius, mode) {
    if (!pos) return 0;
    radius = radius || 8;
    var n = 0;
    for (var k = 0; k < list.length; k++) {
      var p = list[k];
      if (p.state !== 'walk' && p.state !== 'idle' && p.state !== 'talk' && p.state !== 'party') continue;
      if (p.anger > 0.3 || p.ko) continue;
      var d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z);
      if (d > radius) continue;
      p.state = 'party';
      p.timer = mode === 'dance' ? 2.6 + Math.random() * 1.6 : 1.4 + Math.random() * 0.8;
      p.spin = mode === 'dance' && p.idx % 3 === 0 ? 1 : 0;
      p.partyMode = mode;
      if (Math.random() < 0.3) say(p, mode === 'dance' ? PED_LINES.party : PED_LINES.taunt);
      n++;
    }
    return n;
  }

  function knockOut(p) {
    p.state = 'down'; p.ko = true; p.timer = 4; p.hp = 0; p.anger = 0;
    p.vel.set(0, 0, 0); p.floorY = p.pos.y; p.downTarget = -Math.PI / 2;
    say(p, PED_LINES.ko, true); sfx('ko', p);
  }

  function getHit(p, dmg, fromPos, kind) {
    if (!p) return;
    p.lastHit = now; p.squash = 1;
    if (p.state === 'down' || p.state === 'getup') { if (!p.ko) p.hp = Math.max(1, p.hp - dmg * 0.5); return; }
    p.hp -= dmg;
    p.anger = Math.min(1.2, p.anger + 0.25 + p.temper * 0.5);
    if (p.state === 'flying' || p.state === 'held') { if (p.hp <= 0) p.hp = 1; return; }
    var fx = fromPos ? fromPos.x : ppos().x, fz = fromPos ? fromPos.z : ppos().z;
    var dx = p.pos.x - fx, dz = p.pos.z - fz, d = Math.hypot(dx, dz) || 1;
    var push = kind === 'paint' ? 1.2 : 3;
    p.kb.set(dx / d * push, 0, dz / d * push);
    if (kind !== 'paint') sfx(kind === 'punch' ? 'punch' : 'slap', p);
    if (p.hp <= 0) { knockOut(p); return; }
    if (p.state === 'chase' || p.state === 'fight') { say(p, PED_LINES.chase); return; }
    if (p.state === 'flee') { p.timer = Math.max(p.timer, 3); p.fleeX = fx; p.fleeZ = fz; say(p, PED_LINES.hurt); return; }
    if (kind === 'paint') say(p, PED_LINES.paint, true);
    react(p, fx, fz);
  }
  function slap(p, fromPos) { getHit(p, 8, fromPos, 'slap'); }

  function paintHit(p, color, dmg, fromPos) {
    if (!p) return;
    var r = Math.random(), slot = r < 0.55 ? 0 : r < 0.85 ? 1 : 2;
    try { p.paint[slot].set(color == null ? 0xff3bd1 : color); } catch (e) { p.paint[slot].set(0xff3bd1); }
    p.paintK[slot] = Math.min(1, p.paintK[slot] + 0.6); p.paintT = now; p.colorDirty = true;
    sfx('splat', p);
    getHit(p, dmg == null ? 6 : dmg, fromPos, 'paint');
  }

  function grab(p) {
    if (!p || p.state === 'flying' || p.state === 'held') return false;
    p.state = 'held'; p.ko = false; p.vel.set(0, 0, 0); p.kb.set(0, 0, 0);
    p.anger = Math.min(1.2, p.anger + 0.2); p.lastHit = now;
    p.gx = p.group.position.x; p.gy = p.group.position.y; p.gz = p.group.position.z;
    say(p, PED_LINES.held, true); sfx('pickup', p);
    return true;
  }
  function launch(p, vx, vy, vz, dmg, gentle) {
    p.state = 'flying'; p.vel.set(vx, vy, vz); p.bounces = 0; p.landDmg = dmg; p.gentle = !!gentle; p.hop = false;
    p.spinX = gentle ? 0 : (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 5);
    p.spinZ = gentle ? 0 : (Math.random() - 0.5) * 5;
    p.prevY = p.pos.y; p.ko = false;
  }
  function throwPed(p, dir, power) {
    if (!p) return;
    power = power == null ? 14 : power;
    _v2.set(dir ? dir.x : 0, dir ? dir.y : 0, dir ? dir.z : 1);
    if (_v2.lengthSq() < 1e-6) _v2.set(Math.sin(p.heading), 0, Math.cos(p.heading));
    _v2.normalize().multiplyScalar(power);
    launch(p, _v2.x, _v2.y + power * 0.25 + 2, _v2.z, 15, false);
    p.anger = Math.min(1.2, p.anger + 0.3);
    say(p, PED_LINES.thrown, true); sfx('whoosh', p);
  }
  function release(p) {
    if (!p || p.state !== 'held') return;
    launch(p, 0, 0.5, 0, 0, true);
  }
  function shockwave(pos, radius, power) {
    if (!pos) return;
    radius = radius || 8; power = power == null ? 12 : power;
    for (var k = 0; k < list.length; k++) {
      var p = list[k];
      if (p.state === 'held') continue;
      var dx = p.pos.x - pos.x, dz = p.pos.z - pos.z, d = Math.hypot(dx, dz);
      if (d > radius) continue;
      var f = 1 - d / radius; if (d < 0.01) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dz); }
      launch(p, dx / d * power * f, power * 0.55 * f + 3, dz / d * power * f, Math.round(6 + 6 * f), false);
      p.anger = Math.min(1.2, p.anger + 0.2); p.lastHit = now;
      if (Math.random() < 0.5) say(p, PED_LINES.thrown);
    }
  }

  function nearest(pos, maxDist) {
    var best = null, bd = maxDist == null ? Infinity : maxDist;
    for (var k = 0; k < list.length; k++) {
      var p = list[k];
      if (p.state === 'held' || p.state === 'flying') continue;
      var d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) + Math.abs(p.pos.y - pos.y) * 0.5;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /* ---------- movement ---------- */
  function moveToward(p, tx, tz, speed, dt) {
    var dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
    if (d > 1e-4) {
      var st = Math.min(d, speed * dt);
      p.pos.x += dx / d * st; p.pos.z += dz / d * st;
      p.heading = lerpAng(p.heading, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
    }
    p.speedNow = d > 0.05 ? speed : 0;
    return d;
  }
  function face(p, tx, tz, dt) { p.heading = lerpAng(p.heading, Math.atan2(tx - p.pos.x, tz - p.pos.z), 1 - Math.exp(-8 * dt)); }
  function pushOut(p) {
    if (ctx.pushOut) ctx.pushOut(p.pos, 0.35);
    p.pos.x = clamp(p.pos.x, -BOUND, BOUND); p.pos.z = clamp(p.pos.z, -BOUND, BOUND);
  }
  function settleY(p, dt) { var gy = groundY(p.pos.x, p.pos.z); p.pos.y += (gy - p.pos.y) * (1 - Math.exp(-14 * dt)); }

  function tryCross(p, side) {
    var dx = [1, 0, -1, 0][side] * p.dir, dz = [0, 1, 0, -1][side] * p.dir;
    var ni = p.bi + dx, nj = p.bj + dz;
    if (ni < 0 || nj < 0 || ni >= NB || nj >= NB) return false;
    // the corner we just walked past, then straight across the road
    loopPt(p.bi, p.bj, (p.dir > 0 ? side + 1 : side) * 2 * LOOP_R, lp);
    var gap = PITCH - 2 * LOOP_R;
    p.cross = true; p.cx = lp.x + dx * gap; p.cz = lp.z + dz * gap;
    return true;
  }

  function stepWalk(p, dt) {
    var sp = p.walkSpeed;
    if (wxRain > 0.25 && !p.umb) sp *= 1.3;   /* Living Sky: no umbrella? hurry through the rain */
    if (p.cross) {
      var d = moveToward(p, p.cx, p.cz, sp * 1.15, dt);
      if (d < 0.3) rejoin(p);
      return;
    }
    loopPt(p.bi, p.bj, p.ls, lp);
    var tx = lp.x - lp.dz * p.lane, tz = lp.z + lp.dx * p.lane;
    var dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
    if (d > 1.5) { moveToward(p, tx, tz, sp * 1.2, dt); p.offPath = true; pushOut(p); return; }
    p.offPath = false;
    var before = sideOf(p.ls);
    p.ls += p.dir * sp * dt;
    var after = sideOf(p.ls);
    loopPt(p.bi, p.bj, p.ls, lp);
    tx = lp.x - lp.dz * p.lane; tz = lp.z + lp.dx * p.lane;
    var k = 1 - Math.exp(-6 * dt), ox = p.pos.x, oz = p.pos.z;
    p.pos.x += (tx - p.pos.x) * k; p.pos.z += (tz - p.pos.z) * k;
    var mx = p.pos.x - ox, mz = p.pos.z - oz;
    if (mx * mx + mz * mz > 1e-7) p.heading = lerpAng(p.heading, Math.atan2(mx, mz), 1 - Math.exp(-8 * dt));
    p.speedNow = sp;
    if (after !== before) {
      var r = Math.random();
      if (r < 0.22) tryCross(p, before);
      else if (r < 0.3) { p.state = 'idle'; p.timer = 2 + Math.random() * 3; }
    }
  }

  function stepFlying(p, dt) {
    p.prevY = p.pos.y;
    p.vel.y -= 20 * dt;
    p.pos.x += p.vel.x * dt; p.pos.y += p.vel.y * dt; p.pos.z += p.vel.z * dt;
    p.rx += p.spinX * dt; p.rz += p.spinZ * dt;
    var floor = groundY(p.pos.x, p.pos.z), S = ctx.solids, hitWall = false, r = 0.35 + 0.1 * p.s;
    if (S) {
      for (var k = 0; k < S.length; k++) {
        var o = S[k], dx = p.pos.x - o.x, dz = p.pos.z - o.z, ox = o.hw + r - Math.abs(dx), oz = o.hd + r - Math.abs(dz);
        if (ox <= 0 || oz <= 0) continue;
        var top = o.h == null ? 3 : o.h;
        if (p.prevY >= top - 0.15) { if (top > floor) floor = top; continue; }
        hitWall = true;
        if (ox < oz) { p.pos.x += ox * (dx < 0 ? -1 : 1); p.vel.x *= -0.35; }
        else { p.pos.z += oz * (dz < 0 ? -1 : 1); p.vel.z *= -0.35; }
      }
    } else if (ctx.pushOut && p.pos.y < 3) { hitWall = !!ctx.pushOut(p.pos, r); if (hitWall) { p.vel.x *= -0.35; p.vel.z *= -0.35; } }
    if (Math.abs(p.pos.x) > BOUND) { p.pos.x = clamp(p.pos.x, -BOUND, BOUND); p.vel.x *= -0.4; }
    if (Math.abs(p.pos.z) > BOUND) { p.pos.z = clamp(p.pos.z, -BOUND, BOUND); p.vel.z *= -0.4; }
    if (hitWall && Math.hypot(p.vel.x, p.vel.z) > 2.5 && !p.gentle) { sfx('thud', p); p.dizzyT = 1.5; }
    if (p.pos.y <= floor) {
      p.pos.y = floor;
      if (p.vel.y < -5 && p.bounces < 2 && !p.gentle) {
        p.vel.y *= -0.42; p.vel.x *= 0.6; p.vel.z *= 0.6; p.bounces++; sfx('bounce', p);
        return;
      }
      p.vel.set(0, 0, 0); p.floorY = floor;
      if (p.hop) { p.hop = false; p.rx = 0; p.rz = 0; toWalk(p); return; }
      sfx('thud', p);
      p.hp -= p.landDmg; p.landDmg = 0;
      p.rx = wrapAng(p.rx); p.rz = wrapAng(p.rz);
      p.downTarget = p.rx > 0.3 ? Math.PI / 2 : -Math.PI / 2;
      if (p.hp <= 0) { knockOut(p); p.floorY = floor; p.downTarget = p.rx > 0.3 ? Math.PI / 2 : -Math.PI / 2; }
      else { p.state = 'down'; p.ko = false; p.timer = p.gentle ? 0.5 : 1.2; }
    }
  }

  function thinkPed(p, dt, pp) {
    var dx = pp.x - p.pos.x, dz = pp.z - p.pos.z, dist = Math.hypot(dx, dz);
    var player = ctx.player || {};
    // knockback slide
    if (p.kb.x !== 0 || p.kb.z !== 0) {
      p.pos.x += p.kb.x * dt; p.pos.z += p.kb.z * dt;
      var kd = Math.exp(-7 * dt); p.kb.x *= kd; p.kb.z *= kd;
      if (Math.abs(p.kb.x) + Math.abs(p.kb.z) < 0.05) p.kb.set(0, 0, 0);
    }
    p.speedNow = 0;
    switch (p.state) {
      case 'walk':
        stepWalk(p, dt); settleY(p, dt);
        if (dist < 0.9 && !player.inCar) { var f = (0.9 - dist) / (dist || 1); p.pos.x -= dx * f; p.pos.z -= dz * f; }
        break;
      case 'idle':
        p.timer -= dt; settleY(p, dt);
        if (dist < 6) face(p, pp.x, pp.z, dt * 0.5);
        if (p.timer <= 0) toWalk(p);
        break;
      case 'cover':
        /* Living Sky: a thunderstorm sends walkers sprinting to the
           nearest doorway, where they huddle until it blows over. */
        if (!wxStorm) { toWalk(p); break; }
        var cd = moveToward(p, p.coverX, p.coverZ, p.runSpeed * 0.9, dt);
        settleY(p, dt);
        if (cd < 0.5) { p.speedNow = 0; if (dist < 14) face(p, pp.x, pp.z, dt * 0.5); }
        break;
      case 'talk':
        p.timer -= dt; settleY(p, dt); face(p, pp.x, pp.z, dt);
        if (p.timer <= 0) toWalk(p);
        break;
      case 'mad':
        p.timer -= dt; settleY(p, dt); face(p, pp.x, pp.z, dt);
        if (p.timer <= 0) { if (shouldChase(p)) startChase(p); else toWalk(p); }
        break;
      case 'chase':
        p.chaseT += dt;
        if (player.alive === false) { say(p, PED_LINES.win, true); p.anger = 0.3; toWalk(p); break; }
        if (p.chaseT > 25 || dist > 60 || (player.inCar && dist > 20 && p.chaseT > 6)) { say(p, PED_LINES.giveup, true); p.anger = 0.3; toWalk(p); break; }
        if (dist < 1.4) { p.state = 'fight'; p.punchT = 0.35; face(p, pp.x, pp.z, dt); break; }
        moveToward(p, pp.x, pp.z, p.runSpeed, dt); pushOut(p); settleY(p, dt);
        if (Math.random() < dt * 0.15) say(p, PED_LINES.chase);
        break;
      case 'fight':
        p.chaseT += dt; settleY(p, dt); face(p, pp.x, pp.z, dt * 2);
        if (player.alive === false) { say(p, PED_LINES.win, true); p.anger = 0.3; toWalk(p); break; }
        if (dist > 1.9) { p.state = 'chase'; break; }
        if (dist < 1.0 && dist > 1e-3) { p.pos.x -= dx / dist * (1.0 - dist) * 0.5; p.pos.z -= dz / dist * (1.0 - dist) * 0.5; }
        p.punchT -= dt;
        if (p.punchT <= 0) {
          p.punchT = 0.9 + Math.random() * 0.4;
          if (player.inCar) { say(p, PED_LINES.car); }
          else {
            p.punchA = 1; sfx('punch', p);
            if (ctx.onPlayerHit) ctx.onPlayerHit(5 + Math.floor(Math.random() * 4), p.pos);
            if (Math.random() < 0.35) say(p, PED_LINES.fight);
          }
        }
        if (p.chaseT > 25) { say(p, PED_LINES.giveup, true); p.anger = 0.3; toWalk(p); }
        break;
      case 'flee':
        p.timer -= dt;
        var fx = p.pos.x - p.fleeX, fz = p.pos.z - p.fleeZ, fd = Math.hypot(fx, fz) || 1;
        moveToward(p, p.pos.x + fx / fd * 5, p.pos.z + fz / fd * 5, p.runSpeed * 0.95, dt); pushOut(p); settleY(p, dt);
        if (p.timer <= 0) toWalk(p);
        break;
      case 'flying':
        stepFlying(p, dt);
        break;
      case 'down':
        p.timer -= dt; p.pos.y += (p.floorY - p.pos.y) * Math.min(1, dt * 10);
        if (p.timer <= 0) { p.state = 'getup'; p.timer = 0.8; }
        break;
      case 'getup':
        p.timer -= dt;
        if (p.timer <= 0) {
          p.rx = 0; p.rz = 0;
          var gyy = groundY(p.pos.x, p.pos.z);
          if (p.floorY > gyy + 1) { // landed on a roof or a car: hop back down to the sidewalk
            rejoin(p); loopPt(p.bi, p.bj, p.ls, lp);
            var hx = lp.x - p.pos.x, hz = lp.z - p.pos.z, hd = Math.hypot(hx, hz) || 1, tt = 1.2 + Math.min(1.5, hd / 10);
            launch(p, hx / tt, 5, hz / tt, 0, true); p.hop = true;
            if (p.ko) { p.ko = false; p.hp = p.maxHp; p.anger = 0; }
            say(p, PED_LINES.thrown); break;
          }
          if (p.ko) { p.ko = false; p.hp = p.maxHp; p.anger = 0; toWalk(p); say(p, PED_LINES.getup, true); }
          else { p.anger = Math.min(1.2, p.anger + 0.3); react(p, pp.x, pp.z); }
        }
        break;
      case 'party':
        p.timer -= dt; settleY(p, dt); face(p, pp.x, pp.z, dt);
        if (p.spin) p.heading += dt * 4.2;
        if (Math.random() < dt * 0.2) say(p, p.partyMode === 'dance' ? PED_LINES.party : PED_LINES.taunt);
        if (p.timer <= 0) { p.spin = 0; toWalk(p); }
        break;
      case 'held':
        var g = p.group.position;
        if (g.x !== p.gx || g.y !== p.gy || g.z !== p.gz) p.pos.copy(g);
        p.anger = Math.min(1.2, p.anger + dt * 0.05);
        if (Math.random() < dt * 0.2) say(p, PED_LINES.held);
        break;
    }
    // anger cools, health refills when calm
    if (p.state !== 'chase' && p.state !== 'fight' && p.state !== 'held' && p.anger > 0) p.anger = Math.max(0, p.anger - dt * (dist > 30 ? 0.06 : 0.02));
    if (CALM[p.state] && now - p.lastHit > 6 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + dt * 5);
    if (p.paintT && now - p.paintT > 45) { p.paintK[0] = p.paintK[1] = p.paintK[2] = 0; p.paintT = 0; p.colorDirty = true; }
    if (p.dizzyT > 0) p.dizzyT -= dt;
    if (p.punchA > 0) p.punchA = Math.max(0, p.punchA - dt * 3);
    if (p.squash > 0) p.squash = Math.max(0, p.squash - dt * 5);
  }

  /* ---------- drawing ---------- */
  function applyColors(p) {
    var k = p.idx;
    _c.copy(p.col.shirt).lerp(p.paint[0], p.paintK[0] * 0.85);
    I.torso.setColorAt(k, _c); I.arm.setColorAt(2 * k, _c); I.arm.setColorAt(2 * k + 1, _c);
    _c.copy(p.col.pants).lerp(p.paint[1], p.paintK[1] * 0.85);
    I.leg.setColorAt(2 * k, _c); I.leg.setColorAt(2 * k + 1, _c);
    _c.copy(p.col.skin).lerp(p.paint[2], p.paintK[2] * 0.6);
    I.head.setColorAt(k, _c);
    I.hand.setColorAt(2 * k, p.col.skin); I.hand.setColorAt(2 * k + 1, p.col.skin);
    _c.copy(p.col.hair).lerp(p.paint[2], p.paintK[2] * 0.8); I.hair.setColorAt(k, _c);
    _c.copy(p.col.hat).lerp(p.paint[2], p.paintK[2] * 0.8); I.hat.setColorAt(k, _c);
    I.umb.setColorAt(k, p.col.hat);   /* Living Sky: umbrella matches the hat */
    I.shoe.setColorAt(2 * k, p.col.shoe); I.shoe.setColorAt(2 * k + 1, p.col.shoe);
    p.colorDirty = false;
  }

  function drawPed(p, dt, t, camPos) {
    var k = p.idx, s = p.s, st = p.state;
    var moving = p.speedNow > 0.2, run = p.speedNow > 3;
    // rotation targets
    var kr = 1 - Math.exp(-10 * dt);
    if (st === 'flying') p.piv += (1 - p.piv) * kr;
    else {
      p.piv += (0 - p.piv) * kr;
      var tx = st === 'down' ? p.downTarget : st === 'held' ? 0.25 : run ? 0.2 : (st === 'fight' ? 0.08 : 0);
      var kk = st === 'getup' ? 1 - Math.exp(-5 * dt) : kr;
      p.rx += (tx - p.rx) * kk; p.rz += (0 - p.rz) * kk;
    }
    var ampT = moving ? (run ? 1.35 : 1) : (st === 'flying' || st === 'held' ? 1.2 : 0);
    p.amp += (ampT - p.amp) * kr;
    var rate = st === 'flying' || st === 'held' ? 16 : (moving ? p.speedNow * 4.2 / Math.max(0.6, s) : 3);
    if (moving || st === 'flying' || st === 'held') p.phase += dt * Math.min(rate, 18);
    var ph = p.phase, sw = Math.sin(ph) * p.amp;
    var lie = Math.abs(Math.sin(p.rx));
    var bob = moving ? Math.abs(Math.sin(ph)) * (run ? 0.07 : 0.035) * s : 0;
    if (st === 'mad' || st === 'fight') bob += Math.abs(Math.sin(t * 9)) * 0.03 * s;
    if (st === 'party') bob += Math.abs(Math.sin(t * 10 + p.idx * 1.7)) * 0.055 * s;

    // base matrix (feet origin, optional mid-body pivot while tumbling)
    var lean = (lie < 0.5 && st !== 'flying') ? p.hunch : 0;
    _e.set(p.rx + lean, p.heading, p.rz, 'YXZ'); _q.setFromEuler(_e);
    var H = 0.9 * s * p.piv;
    _v2.set(0, H, 0).applyQuaternion(_q);
    _v.set(p.pos.x - _v2.x, p.pos.y + H - _v2.y + lie * 0.17 * s + bob, p.pos.z - _v2.z);
    var sq = p.squash;
    _s.set(s * (1 + sq * 0.12), s * (1 - sq * 0.18), s * (1 + sq * 0.12));
    mBase.compose(_v, _q, _s);

    // limb angles
    var legL = sw * 0.6, legR = -sw * 0.6, legZ = 0;
    var armL = -sw * 0.5, armR = sw * 0.5, armZL = 0.08, armZR = -0.08, armFwd = 0;
    var eyeY = 1;
    if (st === 'idle') { armL = armR = 0.03 * Math.sin(t * 1.4); }
    else if (st === 'talk') { armR = -0.7 + Math.sin(t * 5) * 0.35; armZL = 0.25; armL = -0.2; }
    else if (st === 'mad') { armR = -2.7 + Math.sin(t * 22) * 0.3; armL = -0.3; armZL = 0.5; legL = legR = 0; if (Math.sin(t * 9) > 0.6) legL = -0.25; }
    else if (st === 'fight') {
      var pa = p.punchA; armL = -1.35 + Math.sin(t * 7) * 0.08; armR = -1.35 - pa * 0.25; armFwd = pa * 0.22;
      armZL = -0.25; armZR = 0.25; legL = 0.25; legR = -0.2;
    }
    else if (st === 'party') {
      var pw = Math.sin(t * 10 + p.idx * 1.7);
      if (p.partyMode === 'dance') { armL = -2.9 + pw * 0.5; armR = -2.9 - pw * 0.5; armZL = 0.35; armZR = -0.35; legL = pw * 0.4; legR = -pw * 0.4; }
      else { armL = -0.4; armR = -2.5 + Math.sin(t * 7 + p.idx) * 0.3; legL = legR = 0; }
    }
    else if (st === 'flee') { armL = -2.8 + Math.sin(t * 18) * 0.4; armR = -2.8 + Math.cos(t * 18) * 0.4; armZL = 0.3; armZR = -0.3; }
    else if (st === 'chase') { armL = -sw * 0.9 - 0.2; armR = sw * 0.9 - 0.2; }
    else if (st === 'flying' || st === 'held') {
      armL = -2.2 + Math.sin(t * 17) * 0.6; armR = -2.2 + Math.cos(t * 15) * 0.6; armZL = 0.9; armZR = -0.9;
      legL = Math.sin(t * 16) * 0.7; legR = -legL; legZ = 0.2;
    }
    else if (st === 'down' || st === 'getup') {
      var flail = st === 'down' && !p.ko ? Math.sin(t * 12) * 0.25 : 0;
      armL = -0.3; armR = -0.3; armZL = 1.3 + flail; armZR = -1.3 - flail; legL = legR = 0; legZ = 0.22;
      if (p.ko) eyeY = 0.15;
    }

    var hs = p.hs, headY = 1.5 + 0.19 * hs;
    localM(mL, 0, 1.14, 0, 0, 0, 0, 1, 1, 1); mA.multiplyMatrices(mBase, mL); I.torso.setMatrixAt(k, mA);
    localM(mL, 0, headY, 0, 0, 0, 0, hs, hs, hs); mA.multiplyMatrices(mBase, mL); I.head.setMatrixAt(k, mA);
    localM(mL, 0, headY + 0.02 * hs, -0.02 * hs, 0, 0, 0, hs, hs, hs); mA.multiplyMatrices(mBase, mL); I.hair.setMatrixAt(k, mA);
    if (p.hasHat) {
      var hy = p.tallHat ? 1.9 : 1, hh = p.tallHat ? 0.2 : 0.16;
      localM(mL, 0, headY + (0.13 + hh * hy * 0.5) * hs, 0, 0, 0, 0, hs, hs * hy, hs); mA.multiplyMatrices(mBase, mL); I.hat.setMatrixAt(k, mA);
    } else I.hat.setMatrixAt(k, ZERO);
    /* Living Sky: umbrella up whenever it's properly raining and the ped
       is upright and outdoors (not down / flying / held). */
    if (p.umb && wxRain > 0.25 && st !== 'down' && st !== 'getup' && st !== 'flying' && st !== 'held') {
      localM(mL, 0.04, headY + 0.52 * hs, 0.03, 0.1, 0, 0.07, hs, hs, hs); mA.multiplyMatrices(mBase, mL); I.umb.setMatrixAt(k, mA);
    } else I.umb.setMatrixAt(k, ZERO);
    for (var e = 0; e < 2; e++) {
      localM(mL, (e ? -0.068 : 0.068) * hs, headY + 0.025 * hs, 0.17 * hs, 0, 0, 0, hs, hs * eyeY, hs);
      mA.multiplyMatrices(mBase, mL); I.eye.setMatrixAt(2 * k + e, mA);
    }
    // arms + hands
    localM(mL, 0.27, 1.42, armFwd * 0.3, armL, 0, armZL, 1, 1, 1); mA.multiplyMatrices(mBase, mL); I.arm.setMatrixAt(2 * k, mA);
    mB.makeTranslation(0, -0.62, 0); mC.multiplyMatrices(mA, mB); I.hand.setMatrixAt(2 * k, mC);
    localM(mL, -0.27, 1.42, armFwd, armR, 0, armZR, 1, 1, 1); mA.multiplyMatrices(mBase, mL); I.arm.setMatrixAt(2 * k + 1, mA);
    mC.multiplyMatrices(mA, mB); I.hand.setMatrixAt(2 * k + 1, mC);
    // legs + shoes
    localM(mL, 0.1, 0.8, 0, legL, 0, legZ, 1, 1, 1); mA.multiplyMatrices(mBase, mL); I.leg.setMatrixAt(2 * k, mA);
    mB.makeTranslation(0, -0.8, 0); mC.multiplyMatrices(mA, mB); I.shoe.setMatrixAt(2 * k, mC);
    localM(mL, -0.1, 0.8, 0, legR, 0, -legZ, 1, 1, 1); mA.multiplyMatrices(mBase, mL); I.leg.setMatrixAt(2 * k + 1, mA);
    mC.multiplyMatrices(mA, mB); I.shoe.setMatrixAt(2 * k + 1, mC);

    // world anchors
    p.headPos.set(0, headY, 0).applyMatrix4(mBase);
    p.center.set(0, 1.0, 0).applyMatrix4(mBase);
    p.bubblePos.set(p.headPos.x, p.headPos.y + 0.55, p.headPos.z);

    // blob shadow
    var gy = st === 'flying' ? groundY(p.pos.x, p.pos.z) : (st === 'down' || st === 'getup' ? p.floorY : p.pos.y);
    var hgt = Math.max(0, p.center.y - gy - 0.9 * s), bs = s * Math.max(0.25, 1 - hgt * 0.08) * (1 + lie * 0.5);
    _v.set(p.center.x, gy + 0.03, p.center.z); _q.identity(); _s.set(bs, 1, bs);
    mA.compose(_v, _q, _s); I.blob.setMatrixAt(k, mA);

    // health bar
    var camD = camPos ? p.headPos.distanceTo(camPos) : 0;
    var showBar = camD < 55 && st !== 'held' && (p.hp < p.maxHp - 0.5 || p.anger > 0.35 || st === 'chase' || st === 'fight' || st === 'mad');
    if (showBar) {
      var frac = clamp(p.hp / p.maxHp, 0, 1);
      _v.set(p.headPos.x, p.headPos.y + 0.32 + 0.12 * s, p.headPos.z); _s.set(1, 1, 1);
      mA.compose(_v, camQ, _s); I.barBg.setMatrixAt(k, mA);
      _v.addScaledVector(camRight, -0.35).addScaledVector(camFwd, -0.015); _s.set(Math.max(0.001, frac), 1, 1);
      mA.compose(_v, camQ, _s); I.barFill.setMatrixAt(k, mA);
      _c2.setHSL(frac * 0.33, 0.95, 0.5); I.barFill.setColorAt(k, _c2);
    } else { I.barBg.setMatrixAt(k, ZERO); I.barFill.setMatrixAt(k, ZERO); }

    // KO / dizzy stars
    var stars = (st === 'down' && p.ko) || p.dizzyT > 0;
    for (var si = 0; si < 3; si++) {
      if (stars) {
        var a = t * 4 + si * TAU / 3;
        _v.set(p.headPos.x + Math.cos(a) * 0.34, p.headPos.y + 0.22 + Math.sin(t * 6 + si) * 0.04, p.headPos.z + Math.sin(a) * 0.34);
        _e.set(0, -a, 0, 'XYZ'); _q.setFromEuler(_e); _s.set(1, 1, 1);
        mA.compose(_v, _q, _s); I.star.setMatrixAt(3 * k + si, mA);
      } else I.star.setMatrixAt(3 * k + si, ZERO);
    }
    // angry steam puffs
    var angry = st === 'mad' || st === 'chase' || st === 'fight' || (p.anger > 0.5 && st !== 'down');
    for (var pi = 0; pi < 2; pi++) {
      if (angry) {
        var rise = (t * 1.3 + pi * 0.5 + p.idx * 0.137) % 1, sc = Math.sin(rise * Math.PI) * 1.1 + 0.05;
        _v.set(p.headPos.x + camRight.x * (pi ? -0.2 : 0.2), p.headPos.y + 0.18 + rise * 0.45, p.headPos.z + camRight.z * (pi ? -0.2 : 0.2));
        _q.identity(); _s.set(sc, sc, sc);
        mA.compose(_v, _q, _s); I.puff.setMatrixAt(2 * k + pi, mA);
      } else I.puff.setMatrixAt(2 * k + pi, ZERO);
    }

    // sync the anchor group (core can parent things to it / read it)
    p.group.position.copy(p.pos); p.group.rotation.y = p.heading;
    p.gx = p.pos.x; p.gy = p.pos.y; p.gz = p.pos.z;
    if (p.colorDirty) applyColors(p);
  }

  function separate(p) {
    for (var k = 0; k < list.length; k++) {
      var o = list[k];
      if (o === p || o.state === 'flying' || o.state === 'held') continue;
      var dx = p.pos.x - o.pos.x, dz = p.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < 0.49 && d2 > 1e-6) { var d = Math.sqrt(d2), f = (0.7 - d) * 0.5 / d; p.pos.x += dx * f; p.pos.z += dz * f; }
    }
  }

  function ambient(dt, pp) {
    ambT -= dt;
    if (ambT > 0) return;
    ambT = 5 + Math.random() * 7;
    var player = ctx.player || {};
    if (player.inCar) return;
    var best = null, bd = 10;
    for (var k = 0; k < list.length; k++) {
      var p = list[k];
      if (!(p.state === 'walk' || p.state === 'idle') || p.anger > 0.3) continue;
      var d = Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return;
    best.state = 'talk'; best.timer = 2.8;
    var high = pp.y - groundY(pp.x, pp.z) > 2;
    /* CONTENT2: ~45% of on-foot greetings are district-flavoured (the ped
       talks about the district they are standing in); the rest are the
       classic greet/weather banks. */
    var dLine = (!player.onDog && Math.random() < 0.45) ? districtLineAt(L, best.pos.x, best.pos.z) : null;
    say(best, player.onDog ? (high ? PED_LINES.flydog : PED_LINES.dog) : (dLine ? [dLine] : (Math.random() < 0.7 ? PED_LINES.greet : PED_LINES.weather)), true);
  }

  var colorMeshes = [I.torso, I.head, I.hair, I.hat, I.arm, I.hand, I.leg, I.shoe];
  for (var c0 = 0; c0 < list.length; c0++) applyColors(list[c0]);
  for (var b0 = 0; b0 < COUNT; b0++) { _c2.setHSL(0.33, 0.95, 0.5); I.barFill.setColorAt(b0, _c2); }

  function update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    now += dt;
    var t = ctx.time ? ctx.time() : now;
    var pp = ppos(), cam = ctx.camera, camPos = null;
    if (cam) { cam.getWorldQuaternion(camQ); camPos = cam.position; } else camQ.identity();
    camRight.set(1, 0, 0).applyQuaternion(camQ); camFwd.set(0, 0, -1).applyQuaternion(camQ);
    var budget = 3, anyColor = false;
    for (var k = 0; k < list.length; k++) {
      var p = list[k];
      if (budget > 0 && CALM[p.state] && p.anger < 0.2 && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) > RECYCLE) {
        budget--; dress(p); spawnNear(p, pp.x, pp.z, 55);
      }
      thinkPed(p, dt, pp);
      if (p.state === 'chase' || p.state === 'fight') separate(p);
      if (p.colorDirty) anyColor = true;
      drawPed(p, dt, t, camPos);
    }
    ambient(dt, pp);
    for (var m = 0; m < meshes.length; m++) meshes[m].instanceMatrix.needsUpdate = true;
    if (I.barFill.instanceColor) I.barFill.instanceColor.needsUpdate = true;
    if (anyColor) for (var c = 0; c < colorMeshes.length; c++) if (colorMeshes[c].instanceColor) colorMeshes[c].instanceColor.needsUpdate = true;
  }

  function setNight(k) {
    nightK = clamp(k || 0, 0, 1);
    M.body.emissive.setRGB(0.16 * nightK, 0.16 * nightK, 0.2 * nightK);
  }

  /* ---------- Living Sky weather behaviour ----------
     Rain: umbrella owners pop them up (drawPed), everyone else hurries.
     Storm: walkers sprint to the nearest doorway and huddle ('cover')
     until the sky module says it has blown over. Nobody is ever in
     danger — it's pure cartoon weather panic. */
  var WX_COVER_LINES = ['THUNDER?! I am brave. I am brave. I am— RUNNING!', 'My socks are getting wet!', 'Cover! Somebody hold my sandwich!', 'The sky is shouting again!', 'Umbrella status: NOT ENOUGH.'];
  function coverPoint(p) {
    var b = L.blockAt(p.pos.x, p.pos.z), best = null, bd = Infinity, i, d, dd;
    if (b && b.parcels) for (i = 0; i < b.parcels.length; i++) {
      d = b.parcels[i].door; if (!d) continue;
      dd = (d.x - p.pos.x) * (d.x - p.pos.x) + (d.z - p.pos.z) * (d.z - p.pos.z);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (best) { p.coverX = best.x; p.coverZ = best.z; }
    else if (b) { p.coverX = b.x; p.coverZ = b.z; }
    else { p.coverX = p.pos.x; p.coverZ = p.pos.z; }
    p.coverSet = true;
  }
  function setWeather(w) {
    wxRain = clamp((w && w.rain) || 0, 0, 1);
    var storm = !!(w && w.storm);
    if (storm && !wxStorm) {
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (p.state === 'walk' || p.state === 'idle' || p.state === 'talk') {
          if (!p.coverSet) coverPoint(p);
          p.state = 'cover';
          if (i % 4 === 0) say(p, WX_COVER_LINES, true);
        }
      }
    }
    wxStorm = storm;
  }

  function dispose() {
    for (var m = 0; m < meshes.length; m++) { if (meshes[m].parent) meshes[m].parent.remove(meshes[m]); if (meshes[m].dispose) meshes[m].dispose(); }
    for (var g in G) if (G[g]) G[g].dispose();
    for (var n in M) M[n].dispose();
    for (var k = 0; k < list.length; k++) if (list[k].group.parent) list[k].group.parent.remove(list[k].group);
    meshes.length = 0;
  }

  /* world2: put a ped somewhere specific and let him walk on from there
     (the traffic driver hopping out of a taken car). Rejoins the sidewalk
     loop from the new spot, calm, on his feet. */
  function placeAt(p, x, z) {
    if (!p) return;
    p.pos.set(x, groundY(x, z), z);
    p.group.position.copy(p.pos); p.gx = x; p.gy = p.pos.y; p.gz = z;
    p.vel.set(0, 0, 0); p.kb.set(0, 0, 0);
    p.ko = false; p.dizzyT = 0; p.anger = 0; p.chaseT = 0; p.timer = 0;
    p.state = 'walk'; rejoin(p);
  }

  return {
    update: update, list: list, nearest: nearest, slap: slap, grab: grab, throwPed: throwPed, release: release,
    paintHit: paintHit, shockwave: shockwave, getHit: getHit, party: party, count: COUNT, setNight: setNight, dispose: dispose,
    placeAt: placeAt,
    paintHit: paintHit, shockwave: shockwave, getHit: getHit, party: party, count: COUNT, setNight: setNight, setWeather: setWeather, dispose: dispose,
    targets: targets, meshes: I
  };
}
