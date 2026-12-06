/* Jadon's City: missions, quests, bad guys, the paint weapon rack, paint
   grenades and the new drivable vehicles (2026-12-05).
   Missions are the GTA-style spine of the city (a ★ giver, BRIEF -> CHASE ->
   STOP -> WRAP, a Silly-Star honour meter, soft failure) and quests are the
   little ! errands — but every bad guy is a cartoon goofball, every crime is
   a silly mess and every takedown is paint. Nobody gets hurt; bad guys get
   embarrassed, soaked and sorry. All paint, all PG-13.
   Architecture: same createX(ctx, opts) factory pattern as jadon-dog /
   jadon-chicken. The shipped crowd (jadon-peds) is an anonymous instanced
   pool with a closed state machine, so named givers and bad guys are bespoke
   actors built here from primitives, exactly like Rocket. They register as
   paint targets through the core's paintTargets() hook and hear hits through
   PAINT.onHit, so the core blaster, the rack and grenades all reach them.
   State persists under 'jcity.missions.v1' (the game's jcity.* convention)
   and is exposed in the RADIO-OUTFITS-SAVE shape via serialize()/restore()
   so the auto-save piece can fold it into jadons-city-save-v1. */
import * as THREE from 'three';
import { carGeometries, carMaterials, makeCar } from '../city/city-car.js';
import { vanGeometries, truckGeometries, makeVan, makeTruck, makeIceCreamTruck, applySkin, skinByName } from './jadon-props.js';

var T = THREE;
var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }
function wrapAng(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function lerpAng(a, b, k) { return a + wrapAng(b - a) * k; }
function d2(ax, az, bx, bz) { var x = ax - bx, z = az - bz; return Math.sqrt(x * x + z * z); }
function pick(a) { return a[(Math.random() * a.length) | 0]; }

/* ---------------- persistent state ---------------- */
var SAVE_KEY = 'jcity.missions.v1';
function blankState() {
  return {
    stars: 0,                       // Silly-Star meter (missions completed, first time only)
    missionsDone: {},               // id -> true
    questsDone: {},                 // id -> true
    weapons: ['blaster'],           // unlocked rack, in rack order
    weapon: 'blaster',
    grenades: 3, nade2: false,      // paint grenades + the Mk II upgrade flag
    outfits: [], badges: [],        // unlock records for the outfits piece
    tuned: {},                      // vehId/skinName -> true (Quest 4 tune)
    tunePending: false,
    rocketUp: false,                // Rocket's boost upgrade (Quest 3)
    grumbleFriendly: false,         // Quest 5 reward flag for the troll piece
    snackPass: false,               // Quest 1: Rosa's free snack afterwards
    statuePainted: false,           // Quest 2 persistent world change
    rainbowBeam: false,             // Quest 6 persistent world change
    bubbleDay: false                // Mission 6: fountain bubbles on dusk
  };
}
function loadState() {
  var s = blankState();
  try {
    var raw = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (raw && typeof raw === 'object') for (var k in s) if (raw[k] !== undefined) s[k] = raw[k];
  } catch (e) { /* fresh state */ }
  if (!Array.isArray(s.weapons) || s.weapons.indexOf('blaster') < 0) s.weapons = ['blaster'];
  return s;
}

/* ---------------- the paint weapon rack ----------------
   Fire behaviour is read by the core's fireBlaster() through P.wpn.
   Paint is one shared counter (clip + reserve) for every weapon. */
export var WEAPONS = {
  blaster: { name: 'Paint Blaster', cd: 0.13, balls: 1, spread: 0, clipUse: 1, color: null, size: 1 },
  cannon: { name: 'Splat Cannon', cd: 0.55, balls: 1, spread: 0, clipUse: 3, color: null, size: 2.6 },
  hose: { name: 'Foam Hose', cd: 0.09, balls: 3, spread: 0.055, clipUse: 1, color: '#E8FBFF', size: 0.8 },
  slapper: { name: 'Sticker Slapper', cd: 0.4, balls: 1, spread: 0, clipUse: 1, color: '#FFD21F', size: 1.2 },
  soaker: { name: 'Turbo Soaker 9000', cd: 0.08, balls: 2, spread: 0.03, clipUse: 1, color: '#7FE3FF', size: 1 },
  /* gear piece: the foam bat is a rack weapon with no projectiles — the
     core's attack path swings it through the melee chain instead. */
  bat: { name: 'Foam Bat', cd: 0.34, balls: 0, spread: 0, clipUse: 0, color: '#FFD21F', size: 1, melee: true },
  /* gear piece: the Nerf Uzi fires foam darts (own magazine, no paint);
     the core's fireBlaster routes darts:true weapons to jadon-gear. */
  uzi: { name: 'Nerf Uzi', cd: 0.07, balls: 1, spread: 0.045, clipUse: 0, color: '#FF7A1A', size: 0.55, darts: true }
};
var RACK = ['blaster', 'cannon', 'hose', 'slapper', 'soaker', 'bat', 'uzi'];

/* ---------------- the vehicle roster ----------------
   speed/handling are the spec's kid-scale 1-5, converted in vehSpec(). */
export var VEHICLES = [
  { id: 'comet', name: 'Comet GT', build: 'comet', speed: 5, handling: 3, turbo: true, boostMax: 200 },
  { id: 'bus', name: 'Bumble Bus', build: 'bus', speed: 2, handling: 2, turbo: false },
  { id: 'pickle', name: 'Pickle Pickup', build: 'pickle', speed: 3, handling: 3, turbo: 'quest4' },
  { id: 'waffle', name: 'Waffle Van', build: 'waffle', speed: 2, handling: 3, turbo: false },
  { id: 'trike', name: 'Tiny Turbo Trike', build: 'trike', speed: 4, handling: 5, turbo: true, boostMax: 80 },
  { id: 'ducky', name: 'Ducky Boat-Car', build: 'ducky', speed: 3, handling: 3, turbo: false },
  { id: 'cloud', name: 'Cloud Nine Convertible', build: 'cloud', speed: 4, handling: 4, turbo: false },
  { id: 'bounce', name: 'Sir Bouncealot', build: 'bounce', speed: 3, handling: 2, turbo: true, boostMax: 70, bounce: true }
];
function vehSpec(v) {
  return {
    maxF: 12 + v.speed * 4.2, maxR: 9, acc: 5 + v.speed * 1.1 + v.handling * 0.5,
    steerK: 0.7 + v.handling * 0.16, turbo: !!v.turbo && v.turbo !== 'quest4',
    boostMax: v.boostMax || 100
  };
}

export function createMissions(ctx, opts) {
  opts = opts || {};
  var scene = ctx.scene, P = ctx.player, L = ctx.layout, audio = ctx.audio;
  var PAINT = opts.paint || null, PEDS = opts.peds || null;
  var now = 0;
  var S = loadState();

  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
  function toast(msg, ms) { if (ctx.hud && ctx.hud.toast) ctx.hud.toast(msg, ms); }
  /* Adventure Log (SPEC-4 wiring): the blog writes itself from these events */
  var LOG_VILLAINS = { pete: 'Slippery Pete', mop: 'Mop, of the Muddle Twins', top: 'Top, of the Muddle Twins', confetti: 'Captain Confetti', dj: 'DJ Feedback', pickle: 'Picklepants the Cat', baron: 'Baron von Bubbles' };
  function logEvent(type, data) { try { if (typeof window !== 'undefined' && window.JadonLog) window.JadonLog.post(type, data); } catch (e) {} }
  function sfx(name, o) { if (audio && audio.sfx) try { audio.sfx(name, o || {}); } catch (e) {} }
  function say(pos, text, voice) {
    if (ctx.hud && ctx.hud.bubble) ctx.hud.bubble(pos, text, 1800 + text.length * 45);
    if (audio && audio.say) try { audio.say(text, voice || { kind: 'woman', pitch: 1.1, rate: 1 }); } catch (e) {}
  }
  function groundY(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }

  /* ---------------- locations (anchored to the real layout) ---------------- */
  var LM = {};
  L.landmarkList().forEach(function (lm) { LM[lm.kind + (lm.kind === 'gas' ? (lm.j === 1 ? 'N' : 'S') : '')] = lm; });
  var PARK = LM.park, TOWER = LM.tower, PIZZA = LM.pizza, TOYS = LM.toys, ARCADE = LM.arcade, GAS_N = LM.gasN, GAS_S = LM.gasS, IGLOO = LM.icecream;
  function doorOf(lm, out) { var d = lm.door || { x: lm.x, z: lm.z + 40 }; return { x: d.x + (out || 0), z: d.z }; }
  var LOC = {
    park: { x: PARK.x, z: PARK.z },
    fountain: { x: PARK.x, z: PARK.z, y: L.CURB_H + 0.6 },
    rosa: doorOf(PIZZA, 3), mayor: doorOf(TOWER, -4), ada: doorOf(TOWER, 5),
    mo: doorOf(GAS_S, 3), bea: { x: 41, z: -16 }, librarian: doorOf(TOYS, -3),
    grumble: { x: PARK.x, z: PARK.z + L.BLOCK_HALF + 6 },
    market: doorOf(GAS_N, 0),
    /* CONTENT2: Nina the mail carrier starts her route at the Igloo door;
       Stan the Night Noodler's house is a filler door NE of the tower. */
    nina: doorOf(IGLOO, 3),
    stanHome: { x: TOWER.x + 90 + 19, z: TOWER.z - 90 - 35.8 }
  };

  /* ---------------- shared materials / geometry ---------------- */
  function std(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.6 : rough, metalness: 0 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  var GEO = {
    torso: new T.CapsuleGeometry(0.21, 0.34, 3, 10).scale(1.05, 1, 0.68),
    head: new T.SphereGeometry(0.2, 14, 11),
    hair: new T.SphereGeometry(0.21, 12, 7, 0, TAU, 0, Math.PI * 0.45),
    arm: new T.CapsuleGeometry(0.06, 0.48, 2, 7).translate(0, -0.3, 0),
    leg: new T.CapsuleGeometry(0.085, 0.6, 2, 7).translate(0, -0.38, 0),
    cap: new T.CylinderGeometry(0.17, 0.21, 0.15, 12),
    star: null
  };
  (function () {
    var sh = new T.Shape();
    for (var k = 0; k < 10; k++) { var r = k % 2 ? 0.1 : 0.24, a = k / 10 * TAU + Math.PI / 2; if (k === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    GEO.star = new T.ShapeGeometry(sh);
  })();

  /* A cartoon person: group with pos = group.position (feet origin), simple
     limb pivots, a paint-target center that tracks the body. */
  function makeActor(def) {
    var g = new T.Group(); g.name = 'actor-' + def.id;
    var s = def.scale || 1;
    var mats = {
      shirt: std(def.shirt), pants: std(def.pants), skin: std(def.skin || '#F1C27D'),
      hair: std(def.hair || '#4A2C17'), accent: std(def.accent || def.shirt)
    };
    function add(geo, mat, x, y, z, parent) {
      var m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; (parent || g).add(m); return m;
    }
    var torso = add(GEO.torso, mats.shirt, 0, 1.14, 0); torso.scale.setScalar(1);
    var head = add(GEO.head, mats.skin, 0, 1.72, 0);
    add(GEO.hair, mats.hair, 0, 1.74, -0.02);
    var hat = null;
    if (def.hat === 'cap') { hat = add(GEO.cap, mats.accent, 0, 1.86, 0); }
    else if (def.hat === 'chef') { hat = add(new T.CylinderGeometry(0.16, 0.17, 0.3, 12), std('#FFFFFF'), 0, 1.95, 0); }
    else if (def.hat === 'crown') { hat = add(new T.CylinderGeometry(0.17, 0.19, 0.18, 8), std('#FFD21F', 0.3, { metalness: 0.7 }), 0, 1.9, 0); }
    else if (def.hat === 'helmet') { hat = add(new T.SphereGeometry(0.24, 14, 10, 0, TAU, 0, Math.PI * 0.55), std('#BFF4FF', 0.1, { transparent: true, opacity: 0.5 }), 0, 1.74, 0); }
    var armL = new T.Group(); armL.position.set(0.28, 1.42, 0); g.add(armL); add(GEO.arm, mats.shirt, 0, 0, 0, armL);
    var armR = new T.Group(); armR.position.set(-0.28, 1.42, 0); g.add(armR); add(GEO.arm, mats.shirt, 0, 0, 0, armR);
    var legL = new T.Group(); legL.position.set(0.11, 0.82, 0); g.add(legL); add(GEO.leg, mats.pants, 0, 0, 0, legL);
    var legR = new T.Group(); legR.position.set(-0.11, 0.82, 0); g.add(legR); add(GEO.leg, mats.pants, 0, 0, 0, legR);
    g.scale.setScalar(s);
    if (def.build) def.build(g, mats, add);
    scene.add(g);
    var a = {
      id: def.id, def: def, g: g, pos: g.position, heading: def.heading || 0, s: s,
      head: head, hat: hat, armL: armL, armR: armR, legL: legL, legR: legR,
      center: new T.Vector3(), bubblePos: new T.Vector3(),
      phase: Math.random() * TAU, speedNow: 0, moving: false, stuck: 0, spin: 0, lieDown: 0,
      voice: def.voice || { kind: 'man', pitch: 0.9, rate: 1 },
      setPos: function (x, z, y) { g.position.set(x, y != null ? y : groundY(x, z), z); },
      say: function (text) { say(a.bubblePos, text, Object.assign({}, a.voice, { char: def.id.replace(/^(giver|bad)-/, '') })); }   /* VOICE PIECE */
    };
    a.center.set(0, 1, 0);
    return a;
  }
  function animActor(a, dt, t) {
    var mv = a.speedNow > 0.15, ph = a.phase;
    if (mv) a.phase += dt * a.speedNow * 4.2;
    var sw = mv ? Math.sin(ph) * 0.6 : 0;
    a.legL.rotation.x = sw; a.legR.rotation.x = -sw;
    if (a.stuck > 0) { a.armL.rotation.x = -2.6 + Math.sin(t * 14) * 0.25; a.armR.rotation.x = -2.6 - Math.sin(t * 14) * 0.25; }
    else if (a.spin > 0) { a.g.rotation.y += dt * 9; a.armL.rotation.x = -2.8; a.armR.rotation.x = -2.8; }
    else if (a.wave) { a.armR.rotation.x = -2.7 + Math.sin(t * 7) * 0.35; a.armL.rotation.x = 0; }
    else { a.armL.rotation.x = -sw * 0.5; a.armR.rotation.x = sw * 0.5; }
    var lie = a.lieDown || 0;
    a.g.rotation.x = lie * -Math.PI / 2;
    var bob = mv ? Math.abs(Math.sin(ph)) * 0.05 : Math.sin(t * 1.6 + a.phase) * 0.015;
    a.head.position.y = 1.72 + bob;
    a.center.set(a.pos.x, a.pos.y + 1.0 * a.s, a.pos.z);
    a.bubblePos.set(a.pos.x, a.pos.y + (2.15 + bob) * a.s, a.pos.z);
    if (a.spin <= 0 && !a.lieDown) a.g.rotation.y = a.heading;
  }
  function moveActor(a, tx, tz, speed, dt) {
    var dx = tx - a.pos.x, dz = tz - a.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.05) {
      var st = Math.min(d, speed * dt);
      a.pos.x += dx / d * st; a.pos.z += dz / d * st;
      a.heading = lerpAng(a.heading, Math.atan2(dx, dz), Math.min(1, dt * 8));
      a.speedNow = speed;
    } else a.speedNow = 0;
    a.pos.y = groundY(a.pos.x, a.pos.z);
    return d;
  }
  function faceActor(a, tx, tz, dt) { a.heading = lerpAng(a.heading, Math.atan2(tx - a.pos.x, tz - a.pos.z), Math.min(1, (dt || 0.016) * 6)); }

  /* floating ★ / ! marker over a giver */
  function markerTexture(txt, color) {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g2 = c.getContext('2d');
    g2.font = '900 84px "Baloo 2", Arial'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.lineWidth = 14; g2.strokeStyle = '#0B1033'; g2.strokeText(txt, 64, 68);
    g2.fillStyle = color; g2.fillText(txt, 64, 68);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function makeMarker(txt, color) {
    var m = new T.Mesh(new T.PlaneGeometry(0.85, 0.85), new T.MeshBasicMaterial({ map: markerTexture(txt, color), transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
    m.renderOrder = 6; scene.add(m); return m;
  }

  /* light beam + star at the current objective (the GPS already draws the
     road ribbon; this is the world-space flag the kid runs toward) */
  var beam = new T.Mesh(new T.CylinderGeometry(1.4, 1.4, 60, 14, 1, true),
    new T.MeshBasicMaterial({ color: 0xFFD75E, transparent: true, opacity: 0.35, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false }));
  beam.renderOrder = 3; beam.visible = false; scene.add(beam);
  var beamStar = new T.Mesh(GEO.star, new T.MeshBasicMaterial({ color: 0xFFD75E, side: T.DoubleSide, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }));
  beamStar.scale.setScalar(3); beamStar.visible = false; scene.add(beamStar);
  function setBeam(x, z, y) {
    beam.position.set(x, (y || 0) + 30, z); beamStar.position.set(x, (y || 0) + 7, z);
    beam.visible = beamStar.visible = true;
  }
  function hideBeam() { beam.visible = beamStar.visible = false; }

  /* ---------------- HUD (module-owned, styled in city.css) ---------------- */
  var doc = document;
  function hudEl(id, cls, parent) {
    var el = doc.createElement('div'); el.id = id; el.className = cls; el.hidden = true;
    (parent || doc.body).appendChild(el); return el;
  }
  var objEl = hudEl('mqObj', 'mq-obj');
  var starsEl = hudEl('mqStars', 'mq-stars');
  var chipsEl = hudEl('mqChips', 'mq-chips');
  function renderStars() {
    var out = '';
    for (var i = 0; i < 5; i++) out += i < S.stars ? '★' : '☆';
    starsEl.textContent = out + ' Trouble-Stopper';
    starsEl.hidden = S.stars <= 0;
  }
  var chipsKey = '';
  function renderChips() {
    var key = (P.weapon || 'blaster') + '|' + S.grenades + '|' + S.nade2 + '|' + P.hasBlaster;
    if (key === chipsKey) return;   // update() calls this every frame; only rebuild on change
    chipsKey = key;
    var w = WEAPONS[P.weapon || 'blaster'];
    chipsEl.innerHTML = '';
    var a = doc.createElement('span'); a.className = 'mq-chip'; a.textContent = '🎨 ' + (w ? w.name : 'Paint Blaster');
    var b = doc.createElement('span'); b.className = 'mq-chip'; b.textContent = '💣 ' + S.grenades + (S.nade2 ? ' Mk II' : '');
    chipsEl.appendChild(a); chipsEl.appendChild(b);
    chipsEl.hidden = !P.hasBlaster;
  }
  function setObjective(text) {
    if (text) { objEl.textContent = text; objEl.hidden = false; }
    else objEl.hidden = true;
  }

  /* ---------------- givers ---------------- */
  var GIVERS = {};
  function addGiver(id, def, at) {
    var a = makeActor(Object.assign({ id: 'giver-' + id }, def));
    a.setPos(at.x, at.z); a.heading = def.heading || 0;
    a.marker = makeMarker(def.mission ? '★' : '!', def.mission ? '#FFD75E' : '#3AD7FF');
    GIVERS[id] = a; return a;
  }
  addGiver('rosa', { shirt: '#FF5A5A', pants: '#FFFFFF', hair: '#2B1B0E', hat: 'chef', voice: { kind: 'woman', pitch: 1.2, rate: 1.05 }, heading: Math.PI }, LOC.rosa);
  addGiver('mayor', { shirt: '#3A86FF', pants: '#22223B', hair: '#D8D8D8', hat: 'crown', scale: 1.05, voice: { kind: 'man', pitch: 0.85, rate: 0.95 } }, LOC.mayor);
  addGiver('ada', { shirt: '#7FE3FF', pants: '#2B4C7E', hair: '#B5522A', voice: { kind: 'woman', pitch: 1.05, rate: 0.95 } }, LOC.ada);
  addGiver('mo', { shirt: '#FF9F1C', pants: '#3D3D3D', hair: '#111111', hat: 'cap', accent: '#3D3D3D', voice: { kind: 'man', pitch: 0.8, rate: 1 } }, LOC.mo);
  addGiver('bea', { shirt: '#FFE14D', pants: '#2B4C7E', hair: '#8B5A2B', hat: 'cap', accent: '#FFD21F', voice: { kind: 'woman', pitch: 1.15, rate: 1 } }, LOC.bea);
  addGiver('librarian', { shirt: '#B25CFF', pants: '#5E548E', hair: '#D9B26F', voice: { kind: 'woman', pitch: 1.1, rate: 0.9 } }, LOC.librarian);
  addGiver('grumble', { shirt: '#5E8C31', pants: '#6B4F3A', hair: '#3A5A1E', scale: 1.25, voice: { kind: 'grandpa', pitch: 0.55, rate: 0.85 } }, LOC.grumble);
  /* CONTENT2: Nina the mail carrier — loses parcels the way other people lose socks. */
  addGiver('nina', { shirt: '#FF8A1F', pants: '#2B4C7E', hair: '#111111', hat: 'cap', accent: '#3A86FF', voice: { kind: 'woman', pitch: 1.25, rate: 1.12 } }, LOC.nina);

  /* ---------------- bad guys ---------------- */
  var BAD = {};
  function addBad(id, def, at, y) {
    var a = makeActor(Object.assign({ id: 'bad-' + id }, def));
    a.setPos(at.x, at.z, y); BAD[id] = a; return a;
  }
  addBad('pete', { shirt: '#9EF01A', pants: '#8338EC', hair: '#FF8A1F', hat: 'cap', accent: '#FF3B6B', scale: 0.92, voice: { kind: 'kid', pitch: 1.5, rate: 1.15 } }, { x: PARK.x + 13, z: PARK.z });
  addBad('mop', { shirt: '#2EC4B6', pants: '#FF5DA2', hair: '#111111', scale: 0.95, voice: { kind: 'man', pitch: 1.0, rate: 1.1 } }, { x: TOWER.x - 20, z: TOWER.z + 36 });
  addBad('top', { shirt: '#FF5DA2', pants: '#2EC4B6', hair: '#111111', scale: 0.95, voice: { kind: 'man', pitch: 1.1, rate: 1.12 } }, { x: TOWER.x - 17, z: TOWER.z + 36 });
  addBad('confetti', { shirt: '#FF5CE1', pants: '#FFE14D', hair: '#FFD21F', hat: 'crown', voice: { kind: 'man', pitch: 1.2, rate: 1.05 } }, { x: PARK.x, z: PARK.z }, L.CURB_H + 2.75);
  addBad('pickle', {
    shirt: '#4CBB17', pants: '#4CBB17', skin: '#FFE0BD', hair: '#2B4C1E', scale: 0.62,
    voice: { kind: 'kid', pitch: 1.6, rate: 1 },
    build: function (g, mats, add) { // cat ears + tail: she is a cat in a pickle costume
      var ear = new T.ConeGeometry(0.09, 0.2, 8);
      var e1 = new T.Mesh(ear, mats.accent); e1.position.set(0.12, 1.95, 0); g.add(e1);
      var e2 = new T.Mesh(ear, mats.accent); e2.position.set(-0.12, 1.95, 0); g.add(e2);
      var tail = new T.Mesh(new T.CapsuleGeometry(0.05, 0.4, 2, 6), mats.accent);
      tail.position.set(0, 0.9, -0.3); tail.rotation.x = 0.8; g.add(tail);
    }
  }, { x: PARK.x - 19, z: PARK.z - 19 });
  addBad('baron', { shirt: '#3DC8FF', pants: '#FFFFFF', hair: '#EEEEEE', hat: 'helmet', scale: 1.12, voice: { kind: 'grandpa', pitch: 0.7, rate: 0.9 } }, { x: PARK.x + 8, z: PARK.z + 8 });
  // DJ Feedback lives in his van; the actor steps out when the van stops
  addBad('dj', { shirt: '#8338EC', pants: '#22223B', hair: '#FF3B6B', hat: 'cap', accent: '#FFD21F', voice: { kind: 'man', pitch: 1.0, rate: 1.05 } }, { x: 132, z: 6 });
  BAD.dj.g.visible = false;
  /* CONTENT2: Bandit the Raccoon (picnic thief, mostly tail) and Stan the
     Night Noodler (sleepwalker, triangle enthusiast, means no harm). */
  addBad('bandit', {
    shirt: '#8A93A3', pants: '#5A6472', skin: '#D8D8D8', hair: '#3D3D3D', scale: 0.66,
    voice: { kind: 'kid', pitch: 1.35, rate: 1.1 },
    build: function (g, mats, add) { // mask stripe + ringed tail
      var mask = new T.Mesh(new T.BoxGeometry(0.34, 0.1, 0.05), mats.hair);
      mask.position.set(0, 1.76, 0.17); g.add(mask);
      var ear = new T.ConeGeometry(0.08, 0.18, 8);
      var e1 = new T.Mesh(ear, mats.hair); e1.position.set(0.13, 1.93, 0); g.add(e1);
      var e2 = new T.Mesh(ear, mats.hair); e2.position.set(-0.13, 1.93, 0); g.add(e2);
      var tail = new T.Mesh(new T.CapsuleGeometry(0.09, 0.42, 2, 8), mats.shirt);
      tail.position.set(0, 0.95, -0.32); tail.rotation.x = 0.7; g.add(tail);
      var ring = new T.Mesh(new T.TorusGeometry(0.1, 0.035, 6, 12), mats.hair);
      ring.position.set(0, 1.12, -0.44); ring.rotation.x = 0.7; g.add(ring);
    }
  }, { x: PARK.x - 26, z: PARK.z + 24 });
  addBad('noodler', { shirt: '#7FE3FF', pants: '#B25CFF', hair: '#D8D8D8', hat: 'cap', accent: '#FF9EC6', scale: 0.98, voice: { kind: 'grandpa', pitch: 0.8, rate: 0.7 } }, { x: PARK.x + 24, z: PARK.z + 14 });

  /* ---------------- props ---------------- */
  function prop(geo, mat, x, z, y) {
    var m = new T.Mesh(geo, mat); m.castShadow = true;
    m.position.set(x, y != null ? y : groundY(x, z), z); scene.add(m); return m;
  }
  var peelGeo = new T.SphereGeometry(0.22, 10, 6, 0, TAU, 0, Math.PI / 2);
  var peelMat = std('#FFE14D', 0.5);
  var peels = [];   // {m, x, z, live}
  function dropPeel(x, z) {
    var live = peels.filter(function (p) { return p.live; });
    var p = live.length >= 14 ? live[0] : null;
    if (!p) { p = { m: prop(peelGeo, peelMat, x, z), live: false }; peels.push(p); }
    p.m.position.set(x, groundY(x, z) + 0.05, z); p.m.visible = true; p.live = true; p.x = x; p.z = z;
  }
  var crateM = prop(new T.BoxGeometry(0.9, 0.9, 0.9), std('#B5722F', 0.8), PARK.x + 16, PARK.z + 10); // Pete's peel crate
  var cartM = prop(new T.BoxGeometry(1.4, 1.0, 0.9), std('#8A93A3', 0.5, { metalness: 0.4 }), TOWER.x - 14, TOWER.z + 34); // the Twins' sign cart
  var signPosts = [], droppedSigns = [];
  [[-34, 34], [34, 34], [-34, -34], [34, -34]].forEach(function (o, i) {
    var post = prop(new T.CylinderGeometry(0.06, 0.06, 2.2, 8), std('#5A6472', 0.5, { metalness: 0.5 }), TOWER.x + o[0], TOWER.z + o[1]);
    post.position.y = groundY(post.position.x, post.position.z) + 1.1;
    var board = prop(new T.BoxGeometry(0.9, 0.6, 0.06), std('#3A86FF', 0.4), TOWER.x + o[0], TOWER.z + o[1]);
    board.position.y = post.position.y + 0.7; board.visible = false;
    signPosts.push({ x: TOWER.x + o[0], z: TOWER.z + o[1], board: board, filled: false });
  });
  var signGeo = new T.BoxGeometry(0.8, 0.5, 0.05);
  function dropSign(x, z) {
    var m = prop(signGeo, std(pick(['#FF5252', '#FFD21F', '#4CD964', '#3A86FF']), 0.4), x, z);
    m.position.y = groundY(x, z) + 0.3; m.rotation.y = Math.random() * TAU;
    droppedSigns.push({ m: m, x: x, z: z, taken: false });
  }
  var piles = [];   // Captain Confetti's confetti piles on the fountain rim
  [0.4, 2.5, 4.6].forEach(function (a) {
    var x = PARK.x + Math.sin(a) * 5.2, z = PARK.z + Math.cos(a) * 5.2;
    var m = prop(new T.ConeGeometry(0.85, 0.8, 12), std(pick(['#FF5CE1', '#FFD21F', '#3AD7FF']), 0.9), x, z, L.CURB_H + 0.85);
    piles.push({ m: m, ang: a, r: 5.2, done: false });
  });
  piles.forEach(function (p) { p.m.visible = false; });
  // DJ Feedback's boombox van (a parked-style van the module drives itself)
  var djVan = (function () {
    var mats = carMaterials(new T.Color('#8338EC').getHex(), false);
    var g = makeVan(vanGeometries(), mats, { kind: 'van' });
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    var spk = std('#14141C', 0.4);
    [[0.95, 2.2], [-0.95, 2.2], [0.95, -2.2], [-0.95, -2.2]].forEach(function (o) {
      var b = new T.Mesh(new T.BoxGeometry(0.18, 0.7, 0.7), spk); b.position.set(o[0], 1.5, o[1]); g.add(b);
    });
    g.position.set(135, 0, 6); g.rotation.y = Math.PI; scene.add(g);
    return { g: g, x: 135, z: 6, h: Math.PI, speed: 0, route: null, ri: 0, speakers: [true, true, true, true], centers: [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()] };
  })();
  BAD.dj.van = djVan;
  // Baron von Bubbles' bubble machine + the Mayor's bubble (Mission 6)
  var machineM = prop(new T.BoxGeometry(1.3, 1.1, 1.3), std('#7A5CFF', 0.4), PARK.x - 6.5, PARK.z);
  var machineDome = prop(new T.SphereGeometry(0.55, 14, 10), std('#BFF4FF', 0.1, { transparent: true, opacity: 0.55 }), PARK.x - 6.5, PARK.z, L.CURB_H + 1.35);
  machineM.visible = machineDome.visible = false;
  var mayorBubble = prop(new T.SphereGeometry(1.15, 18, 14), std('#BFF4FF', 0.05, { transparent: true, opacity: 0.35 }), LOC.mayor.x, LOC.mayor.z, 1.15);
  mayorBubble.castShadow = false; mayorBubble.visible = false;
  /* ---------------- CONTENT2 props (missions 7-12) ---------------- */
  // Rocket's scent trail (Mission 7): three sniff-stars Rocket's nose lights up
  var scentSpots = [
    { x: PARK.x + 18, z: PARK.z - 8 }, { x: PIZZA.x + 14, z: PIZZA.z + 30 }, { x: PARK.x - 26, z: PARK.z + 24 }
  ];
  var scentStars = scentSpots.map(function (sp) {
    var sm = new T.Mesh(GEO.star, new T.MeshBasicMaterial({ color: 0x3DFF8B, side: T.DoubleSide, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }));
    sm.position.set(sp.x, groundY(sp.x, sp.z) + 1.1, sp.z); sm.visible = false; scene.add(sm); return sm;
  });
  var trashM = prop(new T.CylinderGeometry(0.55, 0.45, 1.1, 12), std('#5A6472', 0.5, { metalness: 0.5 }), PARK.x - 26, PARK.z + 25.5); // Bandit's buffet
  // Nina's lost parcels (Mission 9): five glowing boxes across five districts
  var parcelSpots = [
    { x: TOWER.x + 6, z: TOWER.z + 40, where: 'the Plaza' },
    { x: GAS_N.x - 4, z: GAS_N.z + 38, where: 'Market Row' },
    { x: TOWER.x + 109, z: TOWER.z - 125.8, where: 'the Schoolyard Blocks' },
    { x: TOWER.x - 4, z: TOWER.z + 125.8, where: 'Harbour Point' },
    { x: ARCADE.x - 6, z: ARCADE.z + 40, where: 'the Fairground Flats' }
  ];
  var parcelMs = parcelSpots.map(function (sp, i) {
    var m = prop(new T.BoxGeometry(0.62, 0.5, 0.62), std('#B5722F', 0.7), sp.x, sp.z);
    m.position.y = groundY(sp.x, sp.z) + 0.35;
    var bow = new T.Mesh(new T.TorusGeometry(0.2, 0.045, 6, 14), std(['#FF3B6B', '#FFD21F', '#3DFF8B', '#3DC8FF', '#FF5CE1'][i], 0.4));
    bow.position.y = 0.36; m.add(bow);
    m.visible = false; return m;
  });
  // Biscuit the kitten (Mission 12): a very small, very smug cat for the tower roof
  var kittenM = (function () {
    var g = new T.Group(); g.name = 'biscuit-the-kitten';
    var fur = std('#FF9F1C', 0.8), cream = std('#FFF3D6', 0.8);
    var body = new T.Mesh(new T.SphereGeometry(0.22, 12, 10), fur); body.scale.set(1.25, 0.8, 0.9); body.position.y = 0.2; body.castShadow = true; g.add(body);
    var head = new T.Mesh(new T.SphereGeometry(0.16, 12, 10), fur); head.position.set(0.24, 0.38, 0); head.castShadow = true; g.add(head);
    var earG = new T.ConeGeometry(0.06, 0.13, 8);
    var k1 = new T.Mesh(earG, fur); k1.position.set(0.18, 0.52, 0.09); g.add(k1);
    var k2 = new T.Mesh(earG, fur); k2.position.set(0.18, 0.52, -0.09); g.add(k2);
    var tail = new T.Mesh(new T.CapsuleGeometry(0.045, 0.3, 2, 8), cream); tail.position.set(-0.28, 0.34, 0); tail.rotation.z = 0.9; g.add(tail);
    g.visible = false; scene.add(g); return g;
  })();
  // The parade float (Mission 8): Bea's spare van in a party hat, module-driven
  var paradeFloat = (function () {
    var mats = carMaterials(new T.Color('#FF5DA2').getHex(), false);
    var g = makeVan(vanGeometries(), mats, { kind: 'van' });
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    var bunt = std('#FFD21F', 0.5);
    for (var bi2 = 0; bi2 < 5; bi2++) {
      var tri = new T.Mesh(new T.ConeGeometry(0.28, 0.6, 4), std(['#FF3B6B', '#3DFF8B', '#3DC8FF', '#FFE14D', '#FF5CE1'][bi2], 0.6));
      tri.position.set(-1.05, 1.6, -1.8 + bi2 * 0.9); tri.rotation.x = Math.PI; g.add(tri);
      var tri2 = tri.clone(); tri2.position.x = 1.05; g.add(tri2);
    }
    var drum = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 0.5, 14), std('#3A86FF', 0.5));
    drum.rotation.z = Math.PI / 2; drum.position.set(0, 2.35, 0.4); g.add(drum);
    g.visible = false; scene.add(g);
    return { g: g, x: 0, z: 0, h: 0, speed: 0, corner: 0, pauseT: 0 };
  })();
  // peel piles blocking the parade route (Mission 8 step 2 targets)
  var paradePiles = [];
  [[-117, -153], [-27, -99], [-63, -27], [-153, -81]].forEach(function (p) {
    var m = prop(peelGeo, peelMat, p[0], p[1]); m.scale.setScalar(2.6); m.visible = false;
    paradePiles.push({ m: m, x: p[0], z: p[1], live: false });
  });
  // Baron von Bubbles' bubble-mobile (Mission 10) + the one checkpoint ring
  var baronCar = (function () {
    var mats = carMaterials(new T.Color('#3DC8FF').getHex(), true);
    var g = makeCar(carGeometries(), mats);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    var dome = new T.Mesh(new T.SphereGeometry(0.95, 16, 12), std('#BFF4FF', 0.08, { transparent: true, opacity: 0.45 }));
    dome.position.set(0, 1.15, 0); dome.castShadow = false; g.add(dome);
    g.visible = false; scene.add(g);
    return { g: g, x: 0, z: 0, h: 0, speed: 0, cp: 0 };
  })();
  var raceRing = new T.Mesh(new T.TorusGeometry(3.4, 0.22, 10, 28), new T.MeshBasicMaterial({ color: 0xFFD75E, toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false }));
  raceRing.rotation.x = Math.PI / 2; raceRing.visible = false; scene.add(raceRing);
  var RACE_CPS = [
    { x: PARK.x, z: PARK.z + 63, name: 'the park gate' },
    { x: GAS_S.x, z: GAS_S.z - 45, name: 'Zoom Gas South' },
    { x: TOWER.x + 45, z: TOWER.z + 45, name: 'the tower corner' },
    { x: ARCADE.x + 45, z: ARCADE.z - 45, name: 'the Arcade' },
    { x: GAS_N.x - 45, z: GAS_N.z - 45, name: 'Zoom Gas North' },
    { x: PARK.x, z: PARK.z + 63, name: 'the finish at the park gate' }
  ];
  // quest props
  var nuggetCrate = prop(new T.BoxGeometry(0.8, 0.6, 0.8), std('#FFD21F', 0.6), LOC.market.x + 2, LOC.market.z + 2);
  var cakeM = prop(new T.CylinderGeometry(0.42, 0.42, 0.3, 14), std('#FF9EC6', 0.5), LOC.rosa.x - 2, LOC.rosa.z, groundY(LOC.rosa.x - 2, LOC.rosa.z) + 0.9);
  var basketM = prop(new T.BoxGeometry(0.6, 0.4, 0.45), std('#B5722F', 0.8), LOC.ada.x + 1.5, LOC.ada.z + 1, groundY(LOC.ada.x + 1.5, LOC.ada.z + 1) + 0.8);
  var collarM = prop(new T.TorusGeometry(0.3, 0.07, 8, 18), std('#FF5CE1', 0.3, { emissive: new T.Color(0xFF5CE1), emissiveIntensity: 0.7 }), 0, -50, 0);
  collarM.visible = false;
  var sparkles = [];
  for (var si = 0; si < 10; si++) {
    var sm = new T.Mesh(GEO.star, new T.MeshBasicMaterial({ color: 0xFF5CE1, side: T.DoubleSide, toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false }));
    sm.visible = false; scene.add(sm); sparkles.push(sm);
  }
  // carried-item prop (crate / cake / basket ride along over Jadon's head)
  var carryM = prop(new T.BoxGeometry(0.55, 0.4, 0.55), std('#FFD21F', 0.6), 0, -50, 0);
  carryM.visible = false;
  // persistent world changes: painted statue splats + rainbow tower beam + fountain bubbles
  var statueSplats = new T.Group(); statueSplats.visible = false; scene.add(statueSplats);
  (function () {
    var cols = [0xFF3B6B, 0xFF9F1C, 0xFFE14D, 0x3DFF8B, 0x3DC8FF, 0x9B5CFF, 0xFF5CE1];
    for (var i = 0; i < 16; i++) {
      var a = i / 16 * TAU, r = 0.55 + (i % 3) * 0.12;
      var q = new T.Mesh(new T.CircleGeometry(0.32 + (i % 4) * 0.07, 10), new T.MeshBasicMaterial({ color: cols[i % 7], toneMapped: false }));
      var onBone = i >= 10;
      q.position.set(PARK.x + Math.cos(a) * (onBone ? 1.4 : r), L.CURB_H + (onBone ? 4.2 : 1.6 + (i % 5) * 0.35), PARK.z + Math.sin(a) * (onBone ? 0.4 : r));
      q.lookAt(PARK.x + Math.cos(a) * 4, q.position.y, PARK.z + Math.sin(a) * 4);
      statueSplats.add(q);
    }
  })();
  var rainbowBeamM = new T.Mesh(new T.ConeGeometry(3.2, 26, 18, 1, true),
    new T.MeshBasicMaterial({ color: 0xFF9FF3, transparent: true, opacity: 0.3, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false }));
  rainbowBeamM.visible = false; scene.add(rainbowBeamM);
  var bubbles = [];
  for (var bi = 0; bi < 12; bi++) {
    var bm2 = new T.Mesh(new T.SphereGeometry(0.16 + (bi % 4) * 0.07, 10, 8), new T.MeshBasicMaterial({ color: 0xDFF6FF, transparent: true, opacity: 0.5, depthWrite: false }));
    bm2.visible = false; scene.add(bm2); bubbles.push({ m: bm2, ph: bi * 0.7 });
  }

  /* ---------------- vehicles ---------------- */
  var CAR_GEO = null;
  function wheelSet(list, r, mats, big) {
    var wheels = [];
    list.forEach(function (p) {
      var w = new T.Group(); w.position.set(p[0], r, p[1]);
      var spin = new T.Group(); w.add(spin);
      var tire = new T.Mesh(new T.CylinderGeometry(r, r, big ? 0.5 : 0.27, 20), mats.tire); tire.rotation.z = Math.PI / 2; tire.castShadow = true; spin.add(tire);
      var rim = new T.Mesh(new T.CylinderGeometry(r * 0.62, r * 0.62, 0.06, 12), mats.rim); rim.rotation.z = Math.PI / 2; rim.position.x = Math.sign(p[0]) * (big ? 0.26 : 0.13); spin.add(rim);
      w.userData = { front: !!p[2], spin: spin };
      wheels.push(w);
    });
    return wheels;
  }
  function buildVehicle(v) {
    var mats, g, body;
    function finish(kindName, wheelR) {
      g.userData.kind = kindName;
      g.userData.skin = { name: v.name };
      g.userData.vehId = v.id;
      g.userData.spec = vehSpec(v);
      if (v.id === 'pickle' && !S.questsDone.quest4) g.userData.spec.turbo = false;
      if (S.tuned[v.id]) { g.userData.spec.maxF *= 1.15; g.userData.spec.acc *= 1.1; }
      g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      scene.add(g);
      return g;
    }
    switch (v.build) {
      case 'comet':
        CAR_GEO = CAR_GEO || carGeometries();
        mats = carMaterials(new T.Color('#5A2DFF').getHex(), true);
        g = makeCar(CAR_GEO, mats);
        try { applySkin(g, skinByName('Galaxy')); } catch (e) {}
        body = g.userData.body;
        var spoiler = new T.Mesh(new T.BoxGeometry(1.5, 0.07, 0.4), std('#FFD21F', 0.3, { metalness: 0.6 }));
        spoiler.position.set(0, 1.12, -2.1); body.add(spoiler);
        var stripe = new T.Mesh(new T.BoxGeometry(0.5, 0.02, 4.4), std('#FFD21F', 0.3, { metalness: 0.6 }));
        stripe.position.set(0, 1.03, 0); body.add(stripe);
        return finish('car');
      case 'bus':
        mats = carMaterials(new T.Color('#FFD21F').getHex(), false);
        g = makeVan(vanGeometries(), mats, { kind: 'van' });
        body = g.userData.body;
        [-1.2, -0.2, 0.8].forEach(function (z) {
          var st = new T.Mesh(new T.BoxGeometry(2.0, 0.34, 0.5), std('#14141C', 0.6));
          st.position.set(0, 1.35, z); body.add(st);
        });
        var smile = new T.Mesh(new T.TorusGeometry(0.3, 0.06, 8, 16, Math.PI), std('#14141C', 0.5));
        smile.position.set(0, 0.62, 2.56); smile.rotation.z = Math.PI; body.add(smile);
        return finish('van');
      case 'waffle':
        mats = carMaterials(new T.Color('#FFF3D6').getHex(), false);
        g = makeIceCreamTruck(mats);
        return finish('van');
      case 'pickle': case 'bounce': {
        var isBounce = v.build === 'bounce';
        mats = carMaterials(new T.Color(isBounce ? '#B23A48' : '#4CBB17').getHex(), false);
        g = new T.Group(); body = new T.Group(); g.add(body);
        var cab = new T.Mesh(new T.BoxGeometry(1.9, 1.05, 1.7), mats.paint); cab.position.set(0, 0.95, 1.55); cab.castShadow = true; body.add(cab);
        var nose = new T.Mesh(new T.BoxGeometry(1.9, 0.55, 0.9), mats.paint); nose.position.set(0, 0.68, 2.7); body.add(nose);
        var glass = new T.Mesh(new T.BoxGeometry(1.7, 0.5, 0.1), mats.glass); glass.position.set(0, 1.18, 2.42); body.add(glass);
        if (isBounce) {
          var bed = new T.Mesh(new T.BoxGeometry(2.1, 1.2, 3.4), mats.paint); bed.position.set(0, 1.25, -1.1); bed.castShadow = true; body.add(bed);
          var plume = new T.Mesh(new T.ConeGeometry(0.22, 0.9, 10), std('#FFD21F', 0.5)); plume.position.set(0, 2.3, 2.2); body.add(plume);
          var wr = 0.78;
          var ws = wheelSet([[1.05, 1.9, 1], [-1.05, 1.9, 1], [1.05, -1.9, 0], [-1.05, -1.9, 0]], wr, mats, true);
          ws.forEach(function (w) { g.add(w); });
          body.position.y = 0.42;
          g.userData = { wheels: ws, body: body, mats: mats, wheelR: wr };
        } else {
          var bedW = new T.Mesh(new T.BoxGeometry(2.0, 0.5, 2.6), mats.paint); bedW.position.set(0, 0.85, -0.9); bedW.castShadow = true; body.add(bedW);
          var rack = new T.Mesh(new T.BoxGeometry(1.8, 0.08, 1.4), mats.rim); rack.position.set(0, 1.62, 1.5); body.add(rack);
          var ws2 = wheelSet([[0.95, 1.9, 1], [-0.95, 1.9, 1], [0.95, -1.7, 0], [-0.95, -1.7, 0]], 0.4, mats, false);
          ws2.forEach(function (w) { g.add(w); });
          g.userData = { wheels: ws2, body: body, mats: mats, wheelR: 0.4 };
        }
        return finish('truck');
      }
      case 'trike': {
        mats = carMaterials(new T.Color('#FF3B6B').getHex(), true);
        g = new T.Group(); body = new T.Group(); g.add(body);
        var tb = new T.Mesh(new T.BoxGeometry(0.8, 0.4, 1.7), mats.paint); tb.position.set(0, 0.55, 0); tb.castShadow = true; body.add(tb);
        var seat = new T.Mesh(new T.BoxGeometry(0.6, 0.35, 0.6), mats.under); seat.position.set(0, 0.85, -0.4); body.add(seat);
        var flag = new T.Mesh(new T.BoxGeometry(0.04, 0.7, 0.04), mats.rim); flag.position.set(0, 1.2, -0.85); body.add(flag);
        var flagT = new T.Mesh(new T.BoxGeometry(0.5, 0.3, 0.02), std('#FFD21F', 0.5)); flagT.position.set(0.26, 1.45, -0.85); body.add(flagT);
        var ws3 = wheelSet([[0, 0.95, 1], [0.62, -0.75, 0], [-0.62, -0.75, 0]], 0.42, mats, false);
        // the single front wheel steers from the center; back wheels are oversized
        ws3[1].children[0].scale.setScalar(1.35); ws3[2].children[0].scale.setScalar(1.35);
        ws3.forEach(function (w) { g.add(w); });
        g.userData = { wheels: ws3, body: body, mats: mats, wheelR: 0.42 };
        return finish('car');
      }
      case 'ducky': {
        CAR_GEO = CAR_GEO || carGeometries();
        mats = carMaterials(new T.Color('#FFD21F').getHex(), false);
        g = makeCar(CAR_GEO, mats);
        body = g.userData.body;
        var beak = new T.Mesh(new T.ConeGeometry(0.28, 0.7, 12), std('#FF8A1F', 0.5));
        beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.72, 2.6); body.add(beak);
        [[0.45], [-0.45]].forEach(function (o) {
          var eye = new T.Mesh(new T.SphereGeometry(0.09, 10, 8), std('#14141C', 0.3));
          eye.position.set(o[0], 1.3, 1.15); body.add(eye);
        });
        var tail = new T.Mesh(new T.ConeGeometry(0.3, 0.8, 10), std('#FFE14D', 0.6));
        tail.rotation.x = -Math.PI / 3; tail.position.set(0, 1.05, -2.4); body.add(tail);
        return finish('car');
      }
      case 'cloud': {
        CAR_GEO = CAR_GEO || carGeometries();
        mats = carMaterials(new T.Color('#7FE3FF').getHex(), true);
        g = makeCar(CAR_GEO, mats);
        body = g.userData.body;
        body.children.forEach(function (m) { if (m.material === mats.glass) { m.material = std('#FFFFFF', 0.5); m.scale.y = 0.45; m.position.y = 0.45; } });
        var trim = new T.Mesh(new T.TorusGeometry(0.5, 0.09, 8, 18), std('#FFFFFF', 0.6));
        trim.position.set(0.95, 0.75, -0.6); trim.rotation.y = Math.PI / 2; body.add(trim);
        var trim2 = trim.clone(); trim2.position.x = -0.95; body.add(trim2);
        return finish('car');
      }
    }
    return null;
  }
  /* spawn spots (the roster's homes) + the Car Swap Meet cars */
  var SPAWNS = {
    comet: { x: -64, z: -45, h: Math.PI / 2 }, bus: { x: 45, z: -20, h: 0 },
    pickle: { x: 135, z: -172, h: 0 }, waffle: { x: -135, z: -82, h: Math.PI },
    trike: { x: 52, z: 38, h: -Math.PI / 2 }, ducky: { x: PARK.x, z: PARK.z - 32, h: 0 },
    cloud: { x: 10, z: 45, h: Math.PI / 2 }, bounce: { x: 135, z: 8, h: Math.PI }
  };
  var myVehicles = {};   // vehId -> group
  VEHICLES.forEach(function (v) {
    var g = buildVehicle(v); if (!g) return;
    var sp = SPAWNS[v.id];
    g.position.set(sp.x, groundY(sp.x, sp.z), sp.z); g.rotation.y = sp.h;
    myVehicles[v.id] = g;
    if (opts.park) opts.park({ x: sp.x, z: sp.z, h: sp.h, g: g });
  });
  var swapCars = {};
  [['red', '#FF3B3B', -45, -82, 0], ['blue', '#3A86FF', -135, 98, Math.PI], ['yellow', '#FFD21F', -82, 135, -Math.PI / 2]].forEach(function (d) {
    CAR_GEO = CAR_GEO || carGeometries();
    var g = makeCar(CAR_GEO, carMaterials(new T.Color(d[1]).getHex(), false));
    g.userData.kind = 'car'; g.userData.skin = { name: d[0] + ' car' }; g.userData.vehId = 'swap-' + d[0];
    g.userData.spec = { maxF: 24, maxR: 9, acc: 8.5, steerK: 1, turbo: false, boostMax: 0 };
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    g.position.set(d[2], groundY(d[2], d[3]), d[3]); g.rotation.y = d[4];
    scene.add(g); swapCars[d[0]] = g;
    if (opts.park) opts.park({ x: d[2], z: d[3], h: d[4], g: g });
  });
  /* Car Swap Meet houses: three parcels, each with a coloured ground ring */
  var swapHouses = {};
  (function () {
    var plan = L.plan();
    var want = { red: [4, 1], blue: [1, 3], yellow: [5, 4] };
    Object.keys(want).forEach(function (col) {
      var b = plan.blocks.filter(function (bb) { return bb.i === want[col][0] && bb.j === want[col][1]; })[0];
      if (!b || !b.parcels.length) return;
      var p = b.parcels[0];
      var ring = new T.Mesh(new T.RingGeometry(2.6, 3.4, 26).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ color: new T.Color(col === 'red' ? '#FF3B3B' : col === 'blue' ? '#3A86FF' : '#FFD21F'), transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }));
      ring.position.set(p.x, groundY(p.x, p.z) + 0.12, p.z); ring.visible = false; scene.add(ring);
      swapHouses[col] = { x: p.x, z: p.z, ring: ring, done: false };
    });
  })();

  /* ---------------- weapon + grenade state on the player ---------------- */
  function syncWeapon() {
    if (S.weapons.indexOf(S.weapon) < 0) S.weapon = 'blaster';
    P.weapon = S.weapon;
    P.wpn = WEAPONS[S.weapon];
    P.grenades = S.grenades;
    renderChips();
  }
  function addWeapon(id, quiet) {
    if (S.weapons.indexOf(id) >= 0) return;
    S.weapons.push(id);
    S.weapons.sort(function (a, b) { return RACK.indexOf(a) - RACK.indexOf(b); });
    save();
    if (!quiet) { toast('NEW WEAPON: ' + WEAPONS[id].name + '! Swap weapons with the item wheel while the blaster is out', 4200); sfx('win'); }
  }
  function cycleWeapon(dir) {
    if (!P.hasBlaster || P.slot !== 2) return false;
    var avail = RACK.filter(function (id) { return S.weapons.indexOf(id) >= 0; });
    if (avail.length < 2) return false;
    var i = avail.indexOf(S.weapon);
    S.weapon = avail[(i + (dir || 1) + avail.length) % avail.length];
    save(); syncWeapon();
    toast(WEAPONS[S.weapon].name, 1100); sfx('ui', { vol: 0.4 });
    return true;
  }
  /* paint grenades: lobbed paint balloons (LB / middle-click feeds
     inp.grenade in the core; the system itself lives here) */
  var balloons = [], flashM = null, flashT = 0;
  var balloonMat = std('#FF3B6B', 0.35);
  var camDir = new T.Vector3();
  function throwGrenade() {
    if (P.mode !== 'walk' || P.ko > 0) return;
    if (S.grenades <= 0) { toast('Out of paint grenades!'); sfx('empty'); return; }
    S.grenades--; save(); syncWeapon();
    ctx.camera.getWorldDirection(camDir);
    var m = new T.Mesh(new T.SphereGeometry(0.17, 12, 10), S.nade2 ? std(pick(['#FF3B6B', '#FFD21F', '#3DFF8B', '#3DC8FF']), 0.3) : balloonMat);
    m.position.set(P.pos.x + camDir.x * 0.5, P.pos.y + 1.35, P.pos.z + camDir.z * 0.5);
    scene.add(m);
    balloons.push({ m: m, vx: camDir.x * 15, vy: camDir.y * 15 + 6.5, vz: camDir.z * 15, t: 0, bounces: 0 });
    sfx('whoosh', { vol: 0.5 });
  }
  function burstGrenade(x, y, z) {
    sfx('boom', { vol: 0.7 }); sfx('splat', { vol: 0.9 });
    if (!flashM) { flashM = new T.Mesh(new T.SphereGeometry(1, 16, 12), new T.MeshBasicMaterial({ color: 0xFF5CE1, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false })); scene.add(flashM); }
    flashM.position.set(x, y, z); flashM.visible = true; flashM.scale.setScalar(0.5); flashT = 0.35;
    if (PAINT) for (var i = 0; i < 10; i++) {
      var a = i / 10 * TAU;
      PAINT.fire(new T.Vector3(x, y + 0.4, z), new T.Vector3(Math.cos(a), -0.55, Math.sin(a)), null, 'me');
    }
    areaHit(new T.Vector3(x, y, z), S.nade2 ? 5 : 4.2, true);
  }
  function stepBalloons(dt) {
    for (var i = balloons.length - 1; i >= 0; i--) {
      var b = balloons[i]; b.t += dt;
      b.vy -= 13 * dt;
      b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt;
      var gy = groundY(b.m.position.x, b.m.position.z) + 0.17;
      if (b.m.position.y <= gy) {
        b.m.position.y = gy;
        if (b.bounces >= 1 || b.t > 2.2) { burstGrenade(b.m.position.x, b.m.position.y + 0.25, b.m.position.z); scene.remove(b.m); balloons.splice(i, 1); continue; }
        b.bounces++; b.vy = Math.abs(b.vy) * 0.35; b.vx *= 0.7; b.vz *= 0.7;
      }
    }
    if (flashM && flashT > 0) { flashT -= dt; flashM.scale.setScalar(0.5 + (0.35 - Math.max(0, flashT)) * 9); flashM.material.opacity = Math.max(0, flashT); if (flashT <= 0) flashM.visible = false; }
  }

  /* ---------------- the objective engine ---------------- */
  var active = null;      // {kind, id, def, step, data, rematch, timer}
  var currentPrompt = null;
  var routeAt = -9;
  function rewardPaint(n) {
    if (!P.hasBlaster) { P.hasBlaster = true; P.clip = 30; P.slot = 2; }
    P.ammo = Math.min(999, (P.ammo || 0) + n);
    if (ctx.hud && ctx.hud.floatText) ctx.hud.floatText(P.pos, '+' + n + ' paint!', '#B25CFF');
  }
  function rewardGrenades(n) { S.grenades = Math.min(9, S.grenades + n); save(); syncWeapon(); }
  function giveBadge(id, label) { if (S.badges.indexOf(id) < 0) { S.badges.push(id); save(); toast('Badge earned: ' + label + '!', 3200); } }
  function giveOutfit(id, label) { if (S.outfits.indexOf(id) < 0) { S.outfits.push(id); save(); toast('Outfit unlocked: ' + label + '!', 3200); logEvent('outfit_unlocked', { outfit: label, how: 'on a mission or quest' }); } }

  function stepTarget(step) {
    if (!step) return null;
    if (step.actor) { var a = BAD[step.actor] || GIVERS[step.actor]; return a ? { x: a.pos.x, z: a.pos.z, y: a.pos.y } : null; }
    if (step.giver) { var g = GIVERS[step.giver]; return g ? { x: g.pos.x, z: g.pos.z, y: g.pos.y } : null; }
    if (step.x != null) return { x: step.x, z: step.z, y: step.y || 0 };
    return null;
  }
  function startStep() {
    var st = active.def.steps[active.step];
    active.data.pts = 0; active.data.lastHitAt = 0;
    active.timer = st.timeLimit || 0;
    if (st.start) st.start(api);
    var tg = stepTarget(st);
    if (tg && st.route !== false && opts.setRoute) {
      opts.setRoute({ name: active.def.title, entrance: { x: tg.x, z: tg.z }, color: active.kind === 'mission' ? '#FFD75E' : '#3AD7FF' });
    }
    renderObjective();
  }
  function renderObjective() {
    if (!active) { setObjective(null); hideBeam(); return; }
    var st = active.def.steps[active.step];
    var txt = (active.kind === 'mission' ? '★ ' : '! ') + active.def.title + ' — ' + st.label;
    if (st.t === 'paint' || st.t === 'hits') txt += ' (' + Math.floor(active.data.pts || 0) + '/' + st.n + ')';
    if (active.timer > 0) txt += ' · ' + Math.ceil(active.timer) + 's';
    setObjective(txt);
  }
  function accept(def, kind, rematch) {
    active = { kind: kind, id: def.id, def: def, step: 0, data: {}, rematch: !!rematch };
    var g = GIVERS[def.giver];
    /* CUTSCENES: a mission intro film delivers the brief as captions and
       holds the first step until it ends (the resume callback). If the
       cutscene hook is absent or declines, the classic bubble brief runs. */
    var cineTook = false;
    if (kind === 'mission' && !rematch && opts.cine && opts.cine.intro) {
      try { cineTook = !!opts.cine.intro(def, api, function () { if (active && active.def === def) startStep(); }); } catch (e) { cineTook = false; }
    }
    if (!cineTook && g && def.brief) { g.say(def.brief[0]); if (def.brief[1]) sayQueue.push({ at: now + 2.4, actor: g, text: def.brief[1] }); }
    if (def.lend) {
      if (S.weapons.indexOf(def.lend) < 0) { addWeapon(def.lend, true); active.data.lent = def.lend; toast(WEAPONS[def.lend].name + ' lent to you for this job!', 3000); }
    }
    if (def.begin) def.begin(active);
    sfx('ding');
    if (!cineTook) startStep();
  }
  function finishActive() {
    var def = active.def, kind = active.kind, rematch = active.rematch;
    var scale = rematch ? 0.5 : 1;
    if (kind === 'mission' && !rematch) {
      S.missionsDone[def.id] = true;
      if (S.stars < 5) {
        S.stars++;
        sfx('jingle', { vol: 0.8 });   /* SOUND piece: Silly-Star gain sparkle (pack jingle, previously uncalled) */
        if (S.stars === 3) giveOutfit('stopper', 'Trouble Stopper');
        if (S.stars === 5) toast('Silly-Star meter FULL! The Golden Blaster Skin is yours (closet)', 4000);
      }
    }
    if (kind === 'quest') S.questsDone[def.id] = true;
    save(); renderStars();
    if (def.onFinish) def.onFinish(api);
    /* CUTSCENES: a mission outro film delivers the wrap line as a caption
       (rewards still land underneath it). If it declines, bubble/toast as
       before. */
    var cineOut = false;
    if (kind === 'mission' && !rematch && opts.cine && opts.cine.outro) {
      try { cineOut = !!opts.cine.outro(def, api); } catch (e) { cineOut = false; }
    }
    if (!cineOut) {
      if (def.wrapActor) { var ba = BAD[def.wrapActor]; if (ba && def.wrap) ba.say(def.wrap); }
      else if (def.wrap) toast(def.wrap, 3400);
    }
    if (def.reward) def.reward(api, scale);
    if (kind === 'mission' && !rematch) logEvent('mission_complete', { mission: def.title, villain: LOG_VILLAINS[def.wrapActor] || '' });
    else if (kind === 'quest' && !rematch) logEvent('quest_done', { quest: def.title, giver: nameOf(def.giver) });
    sfx('win');
    active = null;
    if (opts.clearRoute) opts.clearRoute();
    setObjective(null); hideBeam();
  }
  function softFail() {
    var def = active.def;
    sfx('lose', { vol: 0.55 });   /* SOUND piece: a soft-fail was silent */
    toast(pick(['He got away this time — try again!', 'The mess wins this round. Retake it any time!', 'So close! The job is still there when you are ready.']), 3400);
    if (def.fail) def.fail(api);
    if (active.data.lent && S.weapons.indexOf(active.data.lent) >= 0 && !def.keepLent) {
      // a lent weapon goes back if the job is abandoned mid-way
      var li = S.weapons.indexOf(active.data.lent);
      var doneBefore = def.lendDoneBefore;
      if (!doneBefore) { S.weapons.splice(li, 1); if (S.weapon === active.data.lent) S.weapon = 'blaster'; save(); syncWeapon(); }
    }
    active = null;
    if (opts.clearRoute) opts.clearRoute();
    setObjective(null); hideBeam();
  }
  var sayQueue = [];

  /* hit routing: actors + mission objects + area counting */
  function areaHit(point, radius, isGrenade) {
    Object.keys(BAD).forEach(function (id) {
      var a = BAD[id];
      if (a.g.visible && d2(point.x, point.z, a.pos.x, a.pos.z) < radius && Math.abs(point.y - (a.pos.y + 1)) < 3) actorHit(a, { grenade: !!isGrenade, point: point });
    });
    if (active) {
      var st = active.def.steps[active.step];
      if (st && st.grenadeOk && point.distanceTo(new T.Vector3(st.x, st.y || 0, st.z)) < radius + 1.5) { active.data.grenadeHit = true; }
    }
  }
  function actorHit(a, h) {
    if (!active) { if (Math.random() < 0.3) a.say(pick(['Hey!', 'Splat! Not cool!', 'My shirt!', 'Oof!'])); return; }
    var st = active.def.steps[active.step];
    if (st && st.t === 'hits' && BAD[st.who] === a) {
      var pts = 1;
      if (st.pts) pts = st.pts[P.weapon] != null ? st.pts[P.weapon] : (st.pts.any || 1);
      if (st.weaponCd) { if (now - (active.data.lastHitAt || -9) < st.weaponCd) return; active.data.lastHitAt = now; }
      active.data.pts = (active.data.pts || 0) + pts;
      if (active.def.onActorHit) active.def.onActorHit(active, a, h, pts);
      renderObjective();
    } else if (active.def.onActorHit) active.def.onActorHit(active, a, h, 0);
  }
  function mobjHit(ref, h) {
    if (!active || !active.def.onObjHit) return;
    active.def.onObjHit(active, ref, h);
  }
  function stepPaintCheck(point) {
    if (!active) return;
    var st = active.def.steps[active.step];
    if (!st || st.t !== 'paint') return;
    var dx = point.x - st.x, dy = point.y - (st.y || 0), dz = point.z - st.z;
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) <= (st.r || 4)) {
      var pts = 1;
      if (st.pts) pts = st.pts[P.weapon] != null ? st.pts[P.weapon] : (st.pts.any || 1);
      active.data.pts = (active.data.pts || 0) + pts;
      if (st.onPaint) st.onPaint(api, active.data.pts);
      renderObjective();
    }
  }
  if (PAINT && PAINT.onHit) PAINT.onHit(function (h) {
    if (!h || h.owner !== 'me') return;
    if (h.target && h.target.kind === 'actor') actorHit(h.target.ref, h);
    else if (h.target && h.target.kind === 'mobj') mobjHit(h.target.ref, h);
    if (h.point) stepPaintCheck(h.point);
  });

  /* paint targets the core should test against (called every frame) */
  var myTargets = [];
  function rebuildTargets() {
    myTargets.length = 0;
    Object.keys(BAD).forEach(function (id) {
      var a = BAD[id];
      if (a.g.visible) myTargets.push({ pos: a.center, radius: 0.62 * a.s + 0.25, kind: 'actor', ref: a });
    });
    if (machineM.visible) myTargets.push({ pos: machineDome.position, radius: 0.85, kind: 'mobj', ref: { obj: 'machine' } });
    if (djVan.g.visible) for (var i = 0; i < 4; i++) if (djVan.speakers[i]) myTargets.push({ pos: djVan.centers[i], radius: 0.62, kind: 'mobj', ref: { obj: 'speaker', i: i } });
    piles.forEach(function (p, i2) { if (p.m.visible && !p.done) myTargets.push({ pos: p.m.position, radius: 0.8, kind: 'mobj', ref: { obj: 'pile', i: i2 } }); });
    /* CONTENT2: parade-route peel piles are paint targets during Mission 8 */
    if (active && active.id === 'mission8' && active.step === 1) paradePiles.forEach(function (p, i3) { if (p.live) myTargets.push({ pos: p.m.position, radius: 1.4, kind: 'mobj', ref: { obj: 'paradePile', i: i3 } }); });
    myTargets.push({ pos: crateM.position, radius: 0.8, kind: 'mobj', ref: { obj: 'crate' } });
    myTargets.push({ pos: cartM.position, radius: 0.9, kind: 'mobj', ref: { obj: 'cart' } });
  }
  function paintTargets(arr) { for (var i = 0; i < myTargets.length; i++) arr.push(myTargets[i]); }

  /* ---------------- mission + quest definitions ---------------- */
  var api = { toast: toast, sfx: sfx, S: S, P: P, BAD: BAD, GIVERS: GIVERS };
  function towerRoof() {
    if (!opts.places) return null;
    var pl = opts.places(); if (!pl) return null;
    for (var i = 0; i < pl.length; i++) if (pl[i].kind === 'tower') return pl[i].roof;
    return null;
  }
  function carState() { return opts.carState ? opts.carState() : null; }

  var peteBoard = prop(new T.BoxGeometry(0.7, 0.08, 0.28), std('#FF3B6B', 0.4), PARK.x + 13, PARK.z);
  peteBoard.visible = false;

  var MISSIONS = [
    {
      id: 'mission1', title: 'Peel Out!', giver: 'rosa', wrapActor: 'pete',
      brief: ['Pete peeled the whole plaza! Everybody is doing the banana dance and NOT on purpose!', 'Splat him five times to slow him down, then burst his peel crate!'],
      wrap: 'I have been... banana\'d by my own bananas.',
      steps: [
        { t: 'hits', who: 'pete', n: 5, weaponCd: 0.25, timeLimit: 180, label: 'Splat Slippery Pete 5 times to slow him down', actor: 'pete' },
        { t: 'custom', label: 'Burst the peel crate with a paint grenade (or splat it 3 times)', grenadeOk: true, x: PARK.x + 16, z: PARK.z + 10, y: 0.6,
          check: function (a) { return a.data.grenadeHit || (a.data.cratePts || 0) >= 3; } }
      ],
      choreo: function (a, dt) {
        var pete = BAD.pete, st = a.def.steps[a.step];
        peteBoard.visible = true;
        var slowed = a.step > 0 || (st.t === 'hits' && (a.data.pts || 0) >= 5);
        var ang = (a.data.ang = (a.data.ang || 0) + dt * (slowed ? 0.16 : 0.42));
        var x = PARK.x + Math.cos(ang) * 13, z = PARK.z + Math.sin(ang) * 13;
        pete.pos.set(x, L.CURB_H, z);
        pete.heading = Math.atan2(Math.cos(ang), -Math.sin(ang)) + Math.PI;
        pete.speedNow = slowed ? 2 : 5;
        peteBoard.position.set(x, L.CURB_H + 0.12, z); peteBoard.rotation.y = pete.heading;
        if (a.step === 0) {
          a.data.peelT = (a.data.peelT || 0) - dt;
          if (a.data.peelT <= 0) { a.data.peelT = 2.2; dropPeel(x, z); }
        }
      },
      onObjHit: function (a, ref) { if (ref.obj === 'crate' && a.step === 1) { a.data.cratePts = (a.data.cratePts || 0) + 1; renderObjective(); } },
      onFinish: function () { peteBoard.visible = false; BAD.pete.setPos(PARK.x + 15, PARK.z + 9); BAD.pete.lieDown = 0.5; setTimeout(function () { BAD.pete.lieDown = 0; }, 4000); },
      fail: function () { peteBoard.visible = false; },
      reward: function (a, scale) { rewardPaint(Math.round(100 * scale)); }
    },
    {
      id: 'mission2', title: 'Sign Language', giver: 'bea', wrapActor: 'mop',
      brief: ['The twins swapped every sign by the school! The bus stop says "MOON."', 'Splat them to drop the signs, carry the signs home, then soak their cart!'],
      wrap: 'Sorry! ...We said it to the wrong person, didn\'t we.',
      steps: [
        { t: 'custom', label: 'Splat the Muddle Twins to drop their signs', actor: 'mop', timeLimit: 300,
          check: function (a) { return (a.data.signs || 0) >= 4; } },
        { t: 'custom', label: 'Carry the signs back to their posts', x: TOWER.x, z: TOWER.z + 34,
          check: function (a) { return (a.data.returned || 0) >= 4; } },
        { t: 'paint', x: TOWER.x - 14, z: TOWER.z + 34, y: 0.8, r: 3.2, n: 3, label: 'Splat the Twins\' sign cart' }
      ],
      begin: function () { signPosts.forEach(function (p) { p.filled = false; p.board.visible = false; }); },
      choreo: function (a, dt) {
        a.data.s = (a.data.s || 0);
        a.data.argue = (a.data.argue || 0) - dt;
        a.data.argueCycle = (a.data.argueCycle || 9) - dt;
        if (a.data.argueCycle <= 0) { a.data.argue = 2; a.data.argueCycle = 9; if (Math.random() < 0.7) BAD.mop.say(pick(['It said MOON when I got here!', 'You turned it, Mop!', 'No, YOU turned it, Top!'])); }
        var run = a.data.argue <= 0;
        if (run) a.data.s += dt * 26;
        [BAD.mop, BAD.top].forEach(function (tw, i) {
          var pt = L.sidewalkPoint(3, 3, a.data.s - i * 7);
          if (run) { tw.pos.set(pt.x, groundY(pt.x, pt.z), pt.z); tw.heading = Math.atan2(pt.dx, pt.dz); tw.speedNow = 4.2; }
          else { tw.speedNow = 0; faceActor(tw, i ? BAD.mop.pos.x : BAD.top.pos.x, i ? BAD.mop.pos.z : BAD.top.pos.z, dt); tw.wave = true; }
          if (run) tw.wave = false;
        });
        // sign pickups + returns
        droppedSigns.forEach(function (sg) {
          if (sg.taken) return;
          if (d2(P.pos.x, P.pos.z, sg.x, sg.z) < 1.7 && (a.data.carrying || 0) < 4) {
            sg.taken = true; sg.m.visible = false; a.data.carrying = (a.data.carrying || 0) + 1; sfx('pickup');
            toast('Sign picked up! Carry it to an empty post (' + a.data.carrying + ' carried)', 1800);
          }
        });
        if ((a.data.carrying || 0) > 0) signPosts.forEach(function (p) {
          if (!p.filled && d2(P.pos.x, P.pos.z, p.x, p.z) < 2.8) {
            p.filled = true; p.board.visible = true; a.data.carrying--; a.data.returned = (a.data.returned || 0) + 1; sfx('ding');
            toast('Sign home! ' + a.data.returned + '/4', 1600); renderObjective();
          }
        });
      },
      onActorHit: function (a, actor) {
        if (a.step !== 0) return;
        var key = 'hitCd-' + actor.id;
        if (now - (a.data[key] || -9) < 1.2) return;
        a.data[key] = now;
        dropSign(actor.pos.x, actor.pos.z);
        a.data.signs = (a.data.signs || 0) + 1;
        actor.say(pick(['Our sign!', 'Hey! That was load-bearing confetti— wait, wrong job.', 'Dropped one!']));
        renderObjective();
      },
      reward: function (a, scale) { addWeapon('cannon'); rewardPaint(Math.round(100 * scale)); }
    },
    {
      id: 'mission3', title: 'Confetti Emergency', giver: 'mayor', wrapActor: 'confetti', lend: 'hose',
      brief: ['He confetti\'d my car, my statue, and — somehow — the inside of my hat.', 'Mo\'s Foam Hose will push those piles right off the fountain. Then hose the Captain!'],
      wrap: 'TOO CLEAN. I yield!',
      steps: [
        { t: 'custom', label: 'Push the confetti piles off the fountain with the Foam Hose', x: PARK.x, z: PARK.z,
          check: function (a) { return (a.data.piles || 0) >= 3; } },
        { t: 'hits', who: 'confetti', n: 6, pts: { hose: 2, any: 1 }, label: 'Hose Captain Confetti down!', actor: 'confetti' }
      ],
      begin: function () { piles.forEach(function (p) { p.r = 5.2; p.done = false; p.m.visible = true; placePile(p); }); },
      onObjHit: function (a, ref, h) {
        if (ref.obj !== 'pile' || a.step !== 0) return;
        var p = piles[ref.i]; if (!p || p.done) return;
        p.r += P.weapon === 'hose' ? 0.95 : 0.3;
        if (p.r >= 7.4) { p.done = true; p.m.visible = false; a.data.piles = (a.data.piles || 0) + 1; sfx('splat'); BAD.confetti.say('My beautiful mess!'); }
        else placePile(p);
        renderObjective();
      },
      onActorHit: function (a, actor) { if (a.step === 1 && (a.data.pts || 0) >= 6) BAD.confetti.spin = 3; },
      fail: function () { piles.forEach(function (p) { if (!p.done) p.m.visible = false; }); },
      reward: function (a, scale) { rewardPaint(Math.round(150 * scale)); }
    },
    {
      id: 'mission4', title: 'Turn It DOWN', giver: 'ada', wrapActor: 'dj',
      brief: ['His one kazoo note is bending the lighthouse light. THE LIGHT, Jadon.', 'Ride alongside his van and splat all four speakers!'],
      wrap: 'Time to rethink the setlist.',
      steps: [
        { t: 'custom', label: 'Splat the boombox van\'s four speakers', actor: 'dj', timeLimit: 360,
          check: function (a) { return (a.data.spk || 0) >= 4; } }
      ],
      begin: function () { djVan.driving = true; djVan.speed = 0; djVan.corner = 0; djVan.x = 135; djVan.z = -135; BAD.dj.g.visible = false; },
      choreo: function (a, dt) { driveDjVan(dt, a.step === 0); },
      onObjHit: function (a, ref) {
        if (ref.obj !== 'speaker' || a.step !== 0) return;
        djVan.speakers[ref.i] = false;
        a.data.spk = (a.data.spk || 0) + 1;
        sfx('pop');
        say(djVan.g.position, pick(['The kazoo is quieter...', 'One speaker down!', 'Was that one the kazoo??', 'SILENCE. Beautiful silence.']), { kind: 'woman', pitch: 1.05, rate: 0.95 });
        renderObjective();
      },
      onFinish: function () {
        djVan.driving = false; djVan.leaving = true;
        BAD.dj.setPos(djVan.x + 2.5, djVan.z + 1); BAD.dj.g.visible = true;
        toast('DJ Feedback becomes a radio DJ — CITY TALK 101 gets his (mercifully quiet) traffic reports', 4200);
      },
      fail: function () { djVan.driving = false; },
      reward: function (a, scale) {
        if (!S.nade2) { S.nade2 = true; save(); toast('Paint Grenade Mk II unlocked! Bigger bursts + rainbow trail', 3600); }
        rewardGrenades(3); rewardPaint(Math.round(150 * scale));
      }
    },
    {
      id: 'mission5', title: 'The Pickle Cat Burglar', giver: 'mo', wrapActor: 'pickle', lend: 'slapper',
      brief: ['She stole every hubcap on the street and she\'s SITTING on them. All of them. In a pile. Like a dragon.', 'Corner her, then sticker her pickle costume. Three stickers!'],
      wrap: '...Defeated by embarrassment. (She is already asleep on the hubcaps.)',
      steps: [
        { t: 'hits', who: 'pickle', n: 3, pts: { slapper: 1, any: 0 }, weaponCd: 0.3, label: 'Corner Picklepants and sticker her 3 times!', actor: 'pickle' }
      ],
      begin: function (a) { a.data.mode = 'pause'; a.data.t = 2; a.data.idx = 0; },
      choreo: function (a, dt) {
        var pk = BAD.pickle;
        var pts = [[PARK.x - 19, PARK.z - 19], [PARK.x + 7, PARK.z + 2], [PARK.x + 19, PARK.z - 19], [PARK.x, PARK.z + 30]];
        if (a.data.mode === 'pause') {
          pk.speedNow = 0;
          var near = d2(P.pos.x, P.pos.z, pk.pos.x, pk.pos.z) < 4.5;
          if (near && !a.data.cornered) { a.data.cornered = true; a.data.t += 2.5; pk.say('...Cornered?! Preposterous.'); }
          a.data.t -= dt;
          if (a.data.t <= 0) {
            a.data.mode = 'hop'; a.data.t = 0; a.data.cornered = false;
            a.data.from = { x: pk.pos.x, z: pk.pos.z };
            a.data.idx = ((a.data.idx || 0) + 1) % pts.length;
            a.data.to = { x: pts[a.data.idx][0], z: pts[a.data.idx][1] };
          }
        } else {
          a.data.t += dt;
          var k = Math.min(1, a.data.t / 1.1);
          pk.pos.x = lerp(a.data.from.x, a.data.to.x, k);
          pk.pos.z = lerp(a.data.from.z, a.data.to.z, k);
          pk.pos.y = groundY(pk.pos.x, pk.pos.z) + Math.sin(k * Math.PI) * 2.2;
          pk.speedNow = 3;
          if (k >= 1) { a.data.mode = 'pause'; a.data.t = 3; }
        }
        if (pk.stuck > 0) pk.stuck -= dt;
      },
      onActorHit: function (a, actor, h, pts) {
        if (pts > 0) { actor.stuck = 5; actor.say(pick(['A sticker?! On my FACE?!', 'The indignity!', 'Hisssss— oh no, a sticker.'])); }
        else if (a.data.mode === 'pause') { a.data.t = Math.min(a.data.t, 0.15); actor.say('Too slow, biped.'); }
      },
      onFinish: function () { BAD.pickle.lieDown = 1; BAD.pickle.stuck = 0; },
      reward: function (a, scale) { rewardPaint(Math.round(200 * scale)); }
    },
    {
      id: 'mission6', title: 'Bubble Trouble', giver: 'mayor', wrapActor: 'baron', lend: 'soaker',
      brief: ['...Jadon. The fountain. Again.', 'Pop the bubble machine\'s shield, then wash the Baron down with Ada\'s Turbo Soaker!'],
      wrap: 'UNTIL NEXT BATH TIIIME!',
      steps: [
        { t: 'paint', x: PARK.x - 6.5, z: PARK.z, y: L.CURB_H + 0.9, r: 3.4, n: 6, pts: { cannon: 2, any: 1 }, label: 'Pop the bubble machine shield (the Splat Cannon pops it faster)',
          start: function () { machineM.visible = machineDome.visible = true; } },
        { t: 'hits', who: 'baron', n: 8, pts: { soaker: 2, any: 1 }, timeLimit: 300, label: 'Wash Baron von Bubbles down!', actor: 'baron' }
      ],
      begin: function () {
        var mayor = GIVERS.mayor;
        mayor.setPos(PARK.x + 10, PARK.z + 4);
        mayorBubble.position.set(PARK.x + 10, 1.15, PARK.z + 4); mayorBubble.visible = true;
      },
      onFinish: function () {
        machineM.visible = machineDome.visible = false;
        mayorBubble.visible = false;
        GIVERS.mayor.setPos(LOC.mayor.x, LOC.mayor.z);
        S.bubbleDay = true; save();
        floatBaron = 7;
      },
      fail: function () {
        machineM.visible = machineDome.visible = false;
        mayorBubble.visible = false;
        GIVERS.mayor.setPos(LOC.mayor.x, LOC.mayor.z);
      },
      reward: function (a, scale) { rewardPaint(Math.round(250 * scale)); }
    },
    /* ================= CONTENT2: missions 7-12 ================= */
    {
      id: 'mission7', title: 'Rocket\'s Super Sniffer', giver: 'bea', wrapActor: 'bandit',
      brief: ['Rocket smells something WEIRD in the park. Something has been munching every picnic in town!', 'Follow his nose to the scent spots, then wash the picnic thief clean!'],
      wrap: 'Okay! OKAY! I confess! The sandwiches called to me! They said "Bandit... eat us..."',
      steps: [
        { t: 'custom', label: 'Follow Rocket\'s nose — sniff out the scent spots', route: false,
          check: function (a) { return (a.data.scents || 0) >= 3; } },
        { t: 'hits', who: 'bandit', n: 6, pts: { hose: 2, soaker: 2, any: 1 }, label: 'Wash Bandit the Raccoon clean — water works best!', actor: 'bandit' }
      ],
      begin: function (a) { a.data.scents = 0; scentStars[0].visible = true; },
      choreo: function (a, dt) {
        scentStars.forEach(function (sm, i) {
          if (!sm.visible) return;
          sm.rotation.y += dt * 2.4;
          sm.position.y = groundY(sm.position.x, sm.position.z) + 1.1 + Math.sin(now * 3 + i) * 0.15;
        });
        if (a.step === 0) {
          var cur = scentSpots[a.data.scents || 0];
          if (cur && d2(P.pos.x, P.pos.z, cur.x, cur.z) < 4.5) {
            scentStars[a.data.scents].visible = false;
            a.data.scents++; sfx('ding');
            toast(a.data.scents >= 3 ? 'The trail ends at the trash cans... something is IN there.' : 'Rocket found a scent! ' + a.data.scents + '/3', 2200);
            if (a.data.scents < 3) scentStars[a.data.scents].visible = true;
            renderObjective();
          }
        } else if (a.step === 1) {
          var b = BAD.bandit;
          a.data.hopT = (a.data.hopT || 0) - dt;
          if (a.data.hopT <= 0 && b.stuck <= 0) {
            a.data.hopT = 1.6 + Math.random();
            a.data.bx = PARK.x - 26 + (Math.random() * 14 - 7); a.data.bz = PARK.z + 24 + (Math.random() * 10 - 5);
          }
          if (b.stuck > 0) { b.stuck -= dt; b.speedNow = 0; }
          else moveActor(b, a.data.bx || b.pos.x, a.data.bz || b.pos.z, 3.2, dt);
        }
      },
      onActorHit: function (a, actor, h, pts) { if (pts > 0) { actor.stuck = 4; actor.say(pick(['I\'m not even sticky!', 'The hose! My nemesis!', 'Fine! I\'ll use a napkin!'])); } },
      onFinish: function () { BAD.bandit.lieDown = 0.6; setTimeout(function () { BAD.bandit.lieDown = 0; BAD.bandit.setPos(PARK.x - 26, PARK.z + 24); }, 3500); },
      fail: function () { scentStars.forEach(function (sm) { sm.visible = false; }); },
      reward: function (a, scale) { giveBadge('super-sniffer', 'Super Sniffer'); rewardPaint(Math.round(150 * scale)); }
    },
    {
      id: 'mission8', title: 'Parade Day Panic!', giver: 'mayor', wrapActor: 'confetti',
      brief: ['Parade day! The float is polished, the drum is tuned, and Slippery Pete has decorated the route. With peels.', 'Stay with the float, splat the peel piles off the road, and get this parade home!'],
      wrap: 'BEST. PARADE. EVER. The peels were ART and nobody can tell me otherwise!',
      steps: [
        { t: 'goto', x: PARK.x - 63, z: PARK.z + 63, r: 10, label: 'Meet the parade float at the park\'s south-west corner' },
        { t: 'custom', label: 'Escort the float — splat the peel piles blocking the route!', timeLimit: 420,
          check: function (a) { return a.data.loopDone && (a.data.piles || 0) >= 4; } }
      ],
      begin: function (a) {
        var f = paradeFloat;
        f.x = PARK.x - 63; f.z = PARK.z + 63; f.corner = 1; f.speed = 0; f.pauseT = 0;
        f.g.visible = true; f.g.position.set(f.x, groundY(f.x, f.z), f.z);
        paradePiles.forEach(function (p) { p.live = true; p.m.visible = true; });
        a.data.piles = 0; a.data.loopDone = false; a.data.corners = 0;
      },
      choreo: function (a, dt) {
        var f = paradeFloat;
        var corners = [[PARK.x - 63, PARK.z + 63], [PARK.x + 63, PARK.z + 63], [PARK.x + 63, PARK.z - 63], [PARK.x - 63, PARK.z - 63]];
        var tgt = corners[f.corner];
        var dx = tgt[0] - f.x, dz = tgt[1] - f.z, dd = Math.hypot(dx, dz);
        var blocked = paradePiles.some(function (p) { return p.live && d2(f.x, f.z, p.x, p.z) < 9; });
        var heroNear = d2(P.pos.x, P.pos.z, f.x, f.z) < 48;
        if (f.pauseT > 0) f.pauseT -= dt;
        if (blocked || !heroNear) {
          f.speed = Math.max(0, f.speed - dt * 8);
          if (blocked && Math.random() < dt * 0.3) BAD.confetti.say(pick(['A PEEL. In the ROAD. The disrespect!', 'The parade is being PEEL-BLOCKED!', 'Honk! HONK! (That means move the peel.)']));
        } else f.speed = Math.min(5, f.speed + dt * 3);
        if (dd < 2.5 && f.speed > 0.5) {
          f.corner = (f.corner + 1) % 4; a.data.corners++;
          if (a.data.corners >= 4) a.data.loopDone = true;
        }
        if (f.speed > 0.1 && dd > 0.1) {
          f.h = lerpAng(f.h, Math.atan2(dx, dz), Math.min(1, dt * 3));
          f.x += Math.sin(f.h) * f.speed * dt; f.z += Math.cos(f.h) * f.speed * dt;
        }
        f.g.position.set(f.x, groundY(f.x, f.z), f.z); f.g.rotation.y = f.h;
        var cf = BAD.confetti;
        cf.pos.set(f.x, groundY(f.x, f.z) + 2.3, f.z); cf.heading = f.h; cf.speedNow = 0; cf.wave = true;
      },
      onObjHit: function (a, ref) {
        if (ref.obj !== 'paradePile' || a.step !== 1) return;
        var p = paradePiles[ref.i]; if (!p || !p.live) return;
        p.live = false; p.m.visible = false; a.data.piles = (a.data.piles || 0) + 1;
        sfx('splat'); BAD.confetti.say('The route is clearing! The parade LIVES!');
        renderObjective();
      },
      onFinish: function () { paradeFloat.g.visible = false; BAD.confetti.setPos(PARK.x, PARK.z, L.CURB_H + 2.75); BAD.confetti.wave = false; },
      fail: function () { paradeFloat.g.visible = false; paradePiles.forEach(function (p) { p.live = false; p.m.visible = false; }); BAD.confetti.setPos(PARK.x, PARK.z, L.CURB_H + 2.75); },
      reward: function (a, scale) { giveOutfit('parade-marshal', 'Parade Marshal'); rewardPaint(Math.round(200 * scale)); }
    },
    {
      id: 'mission9', title: 'The Great Lost-and-Found', giver: 'nina', wrapActor: 'mop',
      brief: ['I deliver every parcel in this city and today I have lost FIVE. Five, Jadon. The twins were "helping."', 'They sparkle where they landed — find all five parcels and bring them back to me!'],
      wrap: 'We delivered them to the concept of your house. You are welcome.',
      steps: [
        { t: 'custom', label: 'Find Nina\'s five lost parcels across town', route: false,
          check: function (a) { return (a.data.found || 0) >= 5; } },
        { t: 'deliver', giver: 'nina', carry: 'parcel', label: 'Bring the parcels back to Mail Carrier Nina' }
      ],
      begin: function (a) { a.data.found = 0; parcelMs.forEach(function (m) { m.visible = true; }); },
      choreo: function (a, dt) {
        if (a.step !== 0) return;
        parcelMs.forEach(function (m, i) {
          if (!m.visible) return;
          m.rotation.y += dt * 1.6;
          m.position.y = groundY(m.position.x, m.position.z) + 0.35 + Math.sin(now * 2.6 + i * 1.3) * 0.08;
          if (d2(P.pos.x, P.pos.z, m.position.x, m.position.z) < 2.8) {
            m.visible = false; a.data.found++; sfx('pickup');
            if (!a.carry) a.carry = 'parcel';
            toast('Parcel ' + a.data.found + '/5 found — it was in ' + parcelSpots[i].where + '!', 2200);
            renderObjective();
          }
        });
      },
      onFinish: function () { parcelMs.forEach(function (m) { m.visible = false; }); },
      fail: function () { parcelMs.forEach(function (m) { m.visible = false; }); },
      reward: function (a, scale) { rewardGrenades(3); rewardPaint(Math.round(150 * scale)); }
    },
    {
      id: 'mission10', title: 'Bubble Grand Prix', giver: 'mo', wrapActor: 'baron', gate: function () { return !!S.missionsDone.mission6; },
      brief: ['The Baron says bubbles are faster than cars. I say he is full of soap. Prove it.', 'Beat Baron von Bubbles through all six checkpoints. Any ride, any route — just get there first!'],
      wrap: 'Beaten... by a land vehicle... with WHEELS. The bubble community will hear about this.',
      steps: [
        { t: 'goto', x: PARK.x, z: PARK.z + 63, r: 10, label: 'Get to the start line at the park gate' },
        { t: 'custom', label: 'RACE! Beat the Baron through the checkpoints!', timeLimit: 300,
          check: function (a) { return (a.data.cp || 0) >= 6; } }
      ],
      begin: function (a) {
        a.data.cp = 0; a.data.failArmed = false;
        baronCar.cp = 0; baronCar.speed = 0;
        baronCar.x = RACE_CPS[0].x + 4; baronCar.z = RACE_CPS[0].z; baronCar.h = Math.PI / 2;
        baronCar.g.visible = true; baronCar.g.position.set(baronCar.x, groundY(baronCar.x, baronCar.z), baronCar.z);
        raceRing.position.set(RACE_CPS[0].x, groundY(RACE_CPS[0].x, RACE_CPS[0].z) + 1.6, RACE_CPS[0].z);
        raceRing.visible = true;
      },
      choreo: function (a, dt) {
        if (a.step !== 1) return;
        raceRing.rotation.z += dt * 1.2;
        // the Baron's run: rubber-banded so the race stays a race
        var bc = baronCar, bt = RACE_CPS[Math.min(5, bc.cp)];
        var bdx = bt.x - bc.x, bdz = bt.z - bc.z, bd = Math.hypot(bdx, bdz);
        var bSpeed = bc.cp < (a.data.cp || 0) ? 14 : bc.cp > (a.data.cp || 0) ? 9.5 : 11.5;
        bc.speed = Math.min(bSpeed, bc.speed + dt * 6);
        if (bd > 0.5) {
          bc.h = lerpAng(bc.h, Math.atan2(bdx, bdz), Math.min(1, dt * 2.5));
          bc.x += Math.sin(bc.h) * bc.speed * dt; bc.z += Math.cos(bc.h) * bc.speed * dt;
        }
        bc.g.position.set(bc.x, groundY(bc.x, bc.z), bc.z); bc.g.rotation.y = bc.h;
        BAD.baron.pos.set(bc.x, groundY(bc.x, bc.z) + 1.25, bc.z); BAD.baron.heading = bc.h; BAD.baron.speedNow = 0;
        if (bd < 7 && bc.cp < 6) bc.cp++;
        // Jadon's run
        var cp = RACE_CPS[a.data.cp || 0];
        if (cp && d2(P.pos.x, P.pos.z, cp.x, cp.z) < 6.5) {
          a.data.cp++; sfx('ding');
          if (a.data.cp < 6) {
            var nx = RACE_CPS[a.data.cp];
            raceRing.position.set(nx.x, groundY(nx.x, nx.z) + 1.6, nx.z);
            toast('Checkpoint ' + a.data.cp + '/6! Next: ' + nx.name, 2000);
          } else toast('FINISH! You beat the Baron!', 2600);
          renderObjective();
        }
        if (bc.cp >= 6 && (a.data.cp || 0) < 6 && !a.data.failArmed) {
          a.data.failArmed = true; a.timer = 1.2;
          toast('The Baron popped across the finish first — rematch any time!', 3200);
        }
      },
      onFinish: function () { baronCar.g.visible = false; raceRing.visible = false; BAD.baron.setPos(PARK.x + 8, PARK.z + 8); },
      fail: function () { baronCar.g.visible = false; raceRing.visible = false; BAD.baron.setPos(PARK.x + 8, PARK.z + 8); },
      reward: function (a, scale) {
        if (!S.tuned.comet) {
          S.tuned.comet = true; save();
          var cg = myVehicles.comet;
          if (cg) { cg.userData.spec.maxF *= 1.15; cg.userData.spec.acc *= 1.1; }
          toast('Mo tuned the Comet GT: +top speed, forever!', 3200);
        }
        giveBadge('grand-prix', 'Grand Prix Champion'); rewardPaint(Math.round(300 * scale));
      }
    },
    {
      id: 'mission11', title: 'Night Shift', giver: 'ada', wrapActor: 'noodler',
      brief: ['Stan the Night Noodler is sleepwalking again — playing his triangle all over town.', 'Set the city to night, then walk him home by lamplight. Stay close: sleepwalkers follow the light.'],
      wrap: '...ding... oh. Home? I was having the loveliest dream about soup.',
      steps: [
        { t: 'night', label: 'Set the time of day to night (T key / the Day button)', route: false, x: PARK.x + 24, z: PARK.z + 14 },
        { t: 'custom', label: 'Stay close to Stan and guide him home', route: false,
          check: function (a) { return !!a.data.home; } },
        { t: 'talk', giver: 'ada', label: 'Tell Keeper Ada that Stan is home safe' }
      ],
      begin: function (a) {
        a.data.wp = 0; a.data.darkT = 0;
        BAD.noodler.setPos(PARK.x + 24, PARK.z + 14); BAD.noodler.lieDown = 0;
      },
      choreo: function (a, dt) {
        if (a.step !== 1) return;
        var st = BAD.noodler;
        var path = [{ x: PARK.x + 24, z: PARK.z + 14 }, { x: -27, z: -63 }, { x: 45, z: -108 }, { x: LOC.stanHome.x - 8, z: LOC.stanHome.z + 10 }, { x: LOC.stanHome.x, z: LOC.stanHome.z }];
        var tgt = path[Math.min(path.length - 1, (a.data.wp || 0) + 1)];
        var lit = d2(P.pos.x, P.pos.z, st.pos.x, st.pos.z) < 9 || (P.mode === 'drive' && d2(P.pos.x, P.pos.z, st.pos.x, st.pos.z) < 20);
        if (lit) {
          a.data.darkT = 0;
          var d = moveActor(st, tgt.x, tgt.z, 1.7, dt);
          if (d < 1.2) {
            a.data.wp++;
            if (a.data.wp >= path.length - 1) { a.data.home = true; st.lieDown = 1; st.say('...ding... home...'); renderObjective(); }
          }
        } else {
          st.speedNow = 0;
          a.data.darkT = (a.data.darkT || 0) + dt;
          if (a.data.darkT > 3 && Math.random() < dt * 0.25) st.say(pick(['Zzz... ding...', '(sleepy triangle noises)', 'Zzz... five more minutes...']));
        }
      },
      onFinish: function () { BAD.noodler.lieDown = 1; },
      fail: function () { BAD.noodler.lieDown = 0; BAD.noodler.setPos(PARK.x + 24, PARK.z + 14); },
      reward: function (a, scale) { giveOutfit('night-owl', 'Night Owl'); rewardPaint(Math.round(175 * scale)); }
    },
    {
      id: 'mission12', title: 'Rooftop Rescue', giver: 'librarian',
      brief: ['My kitten Biscuit has climbed Jadon\'s Tower. All the way. She does NOT know how towers work.', 'Get to the roof — elevator, webs, jetpack, any way up — and bring my Biscuit down!'],
      wrap: 'Biscuit is safe! She says thank you. She also says she will do it again tomorrow.',
      steps: [
        { t: 'goto', x: TOWER.x, z: TOWER.z, r: 14, label: 'Go to Jadon\'s Tower' },
        { t: 'custom', label: 'Reach the tower roof — elevator, webs, jetpack, any way up!', route: false,
          check: function () { var r = towerRoof(); return !!r && P.pos.y > r.y - 3; } },
        { t: 'prompt', prop: 'kitten', r: 4, label: 'Pick up Biscuit the kitten', promptText: 'Rescue Biscuit', carry: 'kitten' },
        { t: 'deliver', giver: 'librarian', carry: 'kitten', label: 'Bring Biscuit back to the Librarian' }
      ],
      begin: function () {
        var r = towerRoof();
        if (r) { kittenM.position.set(r.x + 2.5, r.y, r.z + 2.5); kittenM.visible = true; }
      },
      choreo: function (a, dt) {
        if (kittenM.visible && !a.carry) { kittenM.rotation.y = Math.sin(now * 0.8) * 0.6; }
      },
      onFinish: function () { kittenM.visible = false; },
      fail: function () { kittenM.visible = false; },
      reward: function (a, scale) { giveBadge('roof-hero', 'Roof Hero'); giveOutfit('rescuer', 'Rooftop Rescuer'); rewardPaint(Math.round(200 * scale)); }
    }
  ];
  function placePile(p) {
    p.m.position.set(PARK.x + Math.sin(p.ang) * p.r, L.CURB_H + 0.85, PARK.z + Math.cos(p.ang) * p.r);
  }
  var DJ_CORNERS = [[135, -135], [225, -135], [225, 45], [135, 45]];
  function driveDjVan(dt, active4) {
    var v = djVan;
    var tgt = DJ_CORNERS[v.corner || 0];
    var dx = tgt[0] - v.x, dz = tgt[1] - v.z, d = Math.hypot(dx, dz);
    if (d < 3) { v.corner = ((v.corner || 0) + 1) % DJ_CORNERS.length; return; }
    v.speed = Math.min(7.5, (v.speed || 0) + dt * 5);
    v.h = lerpAng(v.h, Math.atan2(dx, dz), Math.min(1, dt * 3));
    v.x += Math.sin(v.h) * v.speed * dt; v.z += Math.cos(v.h) * v.speed * dt;
    v.g.position.set(v.x, groundY(v.x, v.z), v.z); v.g.rotation.y = v.h;
    var wl = v.g.userData.wheels; if (wl) wl.forEach(function (w) { if (w.userData.spin) w.userData.spin.rotation.x += v.speed * dt / 0.37; });
    updateSpeakerCenters();
    if (active4 && Math.random() < dt * 0.25) say(v.g.position, '🎵🎵 ONE KAZOO NOTE 🎵🎵', { kind: 'man', pitch: 1, rate: 1 });
  }
  function updateSpeakerCenters() {
    var v = djVan, fx = Math.sin(v.h), fz = Math.cos(v.h), rx = Math.cos(v.h), rz = -Math.sin(v.h);
    [[0.95, 2.2], [-0.95, 2.2], [0.95, -2.2], [-0.95, -2.2]].forEach(function (o, i) {
      v.centers[i].set(v.x + rx * o[0] + fx * o[1], (v.g.position.y || 0) + 1.5, v.z + rz * o[0] + fz * o[1]);
    });
  }
  var floatBaron = 0;

  /* ---------------- quests ---------------- */
  var glowDots = new T.Group(); scene.add(glowDots);
  for (var gi = 0; gi < 10; gi++) {
    var gd = new T.Mesh(new T.SphereGeometry(0.14, 10, 8), new T.MeshBasicMaterial({ color: 0xB6FF5C, toneMapped: false }));
    var ga = (gi / 10 - 0.5) * 1.6;
    gd.position.set(LOC.ada.x + Math.sin(ga) * 3.4, 0.35, LOC.ada.z + Math.cos(ga) * 3.4);
    gd.visible = false; glowDots.add(gd);
  }
  var QUESTS = [
    {
      id: 'quest1', title: 'The Great Nugget Run', giver: 'rosa',
      brief: ['The lunch rush ate everything. Jadon, hero — fetch me the golden nugget crate from the market before the pigeons form a government!'],
      wrap: 'The lunch rush is SAVED!',
      steps: [
        { t: 'goto', x: LOC.market.x, z: LOC.market.z, r: 7, label: 'Go to the market at Zoom Gas North' },
        { t: 'prompt', prop: 'crate', r: 3, label: 'Pick up the golden nugget crate', promptText: 'Grab the nugget crate', carry: 'crate' },
        { t: 'deliver', giver: 'rosa', carry: 'crate', label: 'Deliver the crate to Chef Rosa' }
      ],
      reward: function () {
        rewardPaint(50);
        if (!S.snackPass) { S.snackPass = true; save(); toast('Chef Rosa\'s snack pass! Visit her any time for a free snack (+40 health)', 3800); }
      }
    },
    {
      id: 'quest2', title: 'Paint the Town (Literally)', giver: 'mayor',
      brief: ['Our statue is the saddest grey in the world. Fix it, artist!'],
      wrap: 'A MASTERPIECE! The pigeons are jealous.',
      steps: [
        { t: 'paint', x: PARK.x, z: PARK.z, y: L.CURB_H + 4.2, r: 6.5, n: 25, label: 'Paint the bone statue — 25 splats!' },
        { t: 'paint', x: PARK.x + Math.sin(Math.PI / 8) * 11, z: PARK.z + Math.cos(Math.PI / 8) * 11, y: L.CURB_H + 0.5, r: 3.5, n: 5, label: 'Paint the first bench — 5 splats' },
        { t: 'paint', x: PARK.x + Math.sin(Math.PI / 8 + Math.PI / 4) * 11, z: PARK.z + Math.cos(Math.PI / 8 + Math.PI / 4) * 11, y: L.CURB_H + 0.5, r: 3.5, n: 5, label: 'Paint the second bench — 5 splats' },
        { t: 'talk', giver: 'mayor', label: 'Show the Mayor your masterpiece' }
      ],
      onFinish: function () { S.statuePainted = true; save(); statueSplats.visible = true; },
      reward: function () { giveOutfit('paintpro', 'Paint Pro'); rewardGrenades(3); }
    },
    {
      id: 'quest3', title: 'Rocket\'s Lost Collar', giver: 'rocket',
      brief: ['(Rocket whines — a thought bubble shows a sparkly collar, lost somewhere high up.)'],
      wrap: 'Rocket zooms a happy loop-the-loop!',
      steps: [
        { t: 'dog', label: 'Ride Rocket and follow the sparkle trail!', route: false,
          start: function () {
            var roof = towerRoof(); if (!roof) return;
            collarM.position.set(roof.x + 2, roof.y + 0.5, roof.z + 2); collarM.visible = true;
            sparkles.forEach(function (sm, i) {
              var k = i / (sparkles.length - 1);
              sm.position.set(lerp(PARK.x, roof.x, k), lerp(6, roof.y + 3, k * k), lerp(PARK.z, roof.z, k));
              sm.visible = true;
            });
          },
          check: function () {
            var roof = towerRoof(); if (!roof) return false;
            return P.mode === 'dog' && d2(P.pos.x, P.pos.z, collarM.position.x, collarM.position.z) < 7 && P.pos.y > roof.y - 5;
          } },
        { t: 'prompt', prop: 'collar', r: 4.5, label: 'Grab the sparkly collar', promptText: 'Grab the collar', carry: 'collar' },
        { t: 'prompt', prop: 'rocket', r: 4.5, label: 'Bring the collar back to Rocket', promptText: 'Give Rocket his collar', carry: null, consume: true }
      ],
      onFinish: function () { sparkles.forEach(function (sm) { sm.visible = false; }); collarM.visible = false; },
      fail: function () { sparkles.forEach(function (sm) { sm.visible = false; }); collarM.visible = false; },
      reward: function () {
        S.rocketUp = true; P.rocketUp = true; save();
        giveBadge('sky-buddy', 'Sky Buddy'); giveOutfit('skybuddy', 'Sky Buddy'); rewardPaint(75);
        toast('Rocket\'s boost got stronger!', 3000);
      }
    },
    {
      id: 'quest4', title: 'The Great Car Swap Meet', giver: 'mo',
      brief: ['Three neighbours, three cars, everybody parked in everybody else\'s spot. Untangle my day, kid.'],
      wrap: 'A perfect swap! Not a single car in a tree.',
      steps: [
        { t: 'custom', label: 'Drive each car to the house with the matching colour ring', route: false,
          check: function (a) { return a.data.red && a.data.blue && a.data.yellow; } }
      ],
      begin: function () { Object.keys(swapHouses).forEach(function (c) { swapHouses[c].ring.visible = true; swapHouses[c].done = false; }); },
      choreo: function (a) {
        if (P.mode !== 'drive') return;
        var cs = carState(); if (!cs || !cs.vehId) return;
        Object.keys(swapHouses).forEach(function (col) {
          var h = swapHouses[col];
          if (h.done || cs.vehId !== 'swap-' + col) return;
          if (d2(cs.x, cs.z, h.x, h.z) < 4.5 && Math.abs(cs.speed) < 2) {
            h.done = true; a.data[col] = true; sfx('ding');
            toast('The ' + col + ' car is home!', 2200); renderObjective();
          }
        });
      },
      onFinish: function () {
        Object.keys(swapHouses).forEach(function (c) { swapHouses[c].ring.visible = false; });
        S.tunePending = true; save();
        var pk = myVehicles.pickle;
        if (pk) pk.userData.spec.turbo = true;
        toast('Mo unlocks the Pickle Pickup\'s Turbo Button — and he\'ll tune the next car you drive, forever!', 4200);
      },
      fail: function () { Object.keys(swapHouses).forEach(function (c) { swapHouses[c].ring.visible = false; }); },
      reward: function () { giveOutfit('racer', 'Racer Fit'); }
    },
    {
      id: 'quest5', title: 'Grumble\'s Apology Tour', giver: 'grumble',
      brief: ['I bonked half the town this week. Help me say sorry proper.'],
      wrap: 'Sorry proper. ...Cake helps.',
      gate: function () { return !!S.missionsDone.mission5 || trollMet(); },
      steps: [
        { t: 'prompt', prop: 'cake', r: 3, label: 'Pick up the sorry-cake at the Pizza Palace', promptText: 'Grab the sorry-cake', carry: 'cake' },
        { t: 'deliver', giver: 'librarian', carry: 'cake', keepCarry: true, label: 'Give a slice to the librarian', line: 'Well... the cake IS very sorry. Forgiven.' },
        { t: 'deliver', giver: 'bea', carry: 'cake', keepCarry: true, label: 'Give a slice to Bus Driver Bea', line: 'He bonked my bus TWICE. ...Okay. Forgiven.' },
        { t: 'deliver', giver: 'rosa', carry: 'cake', label: 'Give the last slice to Chef Rosa', line: 'Tell Grumble the cake was delicious. And to knock first.' }
      ],
      reward: function () {
        giveBadge('grumble-friend', 'Grumble\'s Friendship');
        S.grumbleFriendly = true; save(); rewardPaint(100);
      }
    },
    {
      id: 'quest6', title: 'The Midnight Lighthouse Picnic', giver: 'ada',
      brief: ['Picnic\'s packed but I can\'t leave the light. Bring it up at sunset — and bring the glow paint, the tower steps are shy in the dark.'],
      wrap: 'Best. Picnic. Ever. The beam looks GORGEOUS.',
      steps: [
        { t: 'prompt', prop: 'basket', r: 3, label: 'Pick up the picnic basket', promptText: 'Grab the picnic basket', carry: 'basket' },
        { t: 'night', label: 'Set the time of day to night (T key / the Day button)', route: false, x: TOWER.x, z: TOWER.z },
        { t: 'paint', x: LOC.ada.x, z: LOC.ada.z, y: 0.4, r: 4.5, n: 10, label: 'Paint the tower steps with glow paint — 10 splats',
          onPaint: function (a, count) { var d = glowDots.children[Math.min(9, count - 1)]; if (d) d.visible = true; } },
        { t: 'prompt', prop: 'roof', r: 5, label: 'Deliver the basket to the top of the tower', promptText: 'Set out the picnic', carry: null, consume: true }
      ],
      onFinish: function () {
        S.rainbowBeam = true; save();
        var roof = towerRoof();
        if (roof) { rainbowBeamM.position.set(roof.x, roof.y + 12, roof.z); }
      },
      reward: function () { giveBadge('starlight', 'Starlight'); giveOutfit('starlight', 'Starlight PJs'); rewardPaint(150); }
    }
  ];
  function trollMet() { try { return !!JSON.parse(localStorage.getItem('jcity.troll.met')); } catch (e) { return false; } }

  /* ---------------- prompts + interact (core hooks) ---------------- */
  function dogPos() {
    if (!opts.dogPos) return null;
    return opts.dogPos();
  }
  function promptTargetPos(st) {
    if (st.prop === 'crate') return nuggetCrate.position;
    if (st.prop === 'cake') return cakeM.position;
    if (st.prop === 'basket') return basketM.position;
    if (st.prop === 'collar') return collarM.position;
    if (st.prop === 'kitten') return kittenM.position;   /* CONTENT2 */
    if (st.prop === 'roof') { var r = towerRoof(); return r ? { x: r.x, y: r.y, z: r.z } : null; }
    if (st.prop === 'rocket') return dogPos();
    return null;
  }
  function offerFor(giverId) {
    /* CONTENT2: with several missions per giver now, offer the first
       not-yet-done one whose gate passes; fall back to the first (Rematch!). */
    var ms = MISSIONS.filter(function (d) { return d.giver === giverId && (!d.gate || d.gate()); });
    var m = ms.filter(function (d) { return !S.missionsDone[d.id]; })[0] || ms[0];
    if (m) return { def: m, kind: 'mission' };
    var q = QUESTS.filter(function (d) { return d.giver === giverId && !S.questsDone[d.id]; })[0];
    if (q && (!q.gate || q.gate())) return { def: q, kind: 'quest' };
    return null;
  }
  function nearPrompt(pos) {
    currentPrompt = null;
    if (P.mode !== 'walk' || P.ko > 0) return null;
    if (active) {
      var st = active.def.steps[active.step];
      if (st.t === 'prompt') {
        var tp = promptTargetPos(st);
        if (tp && d2(pos.x, pos.z, tp.x, tp.z) < (st.r || 3) && (tp.y == null || Math.abs(pos.y - tp.y) < 3.5)) {
          currentPrompt = { text: st.promptText || 'Use', run: function () {
            if (st.consume) { active.carry = null; carryM.visible = false; }
            if (st.carry) { active.carry = st.carry; carryM.visible = true; carryM.material.color.set(st.carry === 'crate' ? '#FFD21F' : st.carry === 'cake' ? '#FF9EC6' : st.carry === 'collar' ? '#FF5CE1' : st.carry === 'kitten' ? '#FF9F1C' : '#B5722F'); }
            if (st.prop === 'crate') nuggetCrate.visible = false;
            if (st.prop === 'collar') collarM.visible = false;
            sfx('pickup'); advanceStep();
          } };
        }
      } else if (st.t === 'deliver' || st.t === 'talk') {
        var g = GIVERS[st.giver];
        if (g && d2(pos.x, pos.z, g.pos.x, g.pos.z) < 3.4) {
          currentPrompt = { text: st.t === 'talk' ? 'Talk to ' + nameOf(st.giver) : 'Give to ' + nameOf(st.giver), run: function () {
            if (st.t === 'deliver') {
              if (active.carry !== st.carry) { toast('You need the ' + st.carry + ' first!'); return; }
              if (!st.keepCarry) { active.carry = null; carryM.visible = false; }
              if (st.line) g.say(st.line);
            }
            advanceStep();
          } };
        }
      }
      if (currentPrompt) return { kind: 'mission', text: currentPrompt.text };
      return null;
    }
    // offers (nothing active)
    var ids = Object.keys(GIVERS);
    for (var i = 0; i < ids.length; i++) {
      var gv = GIVERS[ids[i]];
      if (d2(pos.x, pos.z, gv.pos.x, gv.pos.z) < 3.4) {
        var off = offerFor(ids[i]);
        if (off) {
          (function (o, gid) {
            currentPrompt = { text: (o.kind === 'mission' ? '★ ' : '! ') + o.def.title + (S.missionsDone[o.def.id] || S.questsDone[o.def.id] ? ' (Rematch!)' : ''), run: function () { accept(o.def, o.kind, !!(S.missionsDone[o.def.id] || S.questsDone[o.def.id])); } };
          })(off, ids[i]);
          return { kind: 'mission', text: currentPrompt.text };
        }
        if (ids[i] === 'rosa' && S.snackPass && P.hp < P.maxHp) {
          currentPrompt = { text: 'Grab a free snack (+40)', run: function () { P.hp = Math.min(P.maxHp, P.hp + 40); sfx('eat'); toast('Snack from Rosa! +40 health'); } };
          return { kind: 'mission', text: currentPrompt.text };
        }
      }
    }
    var dp = dogPos();
    if (dp && d2(pos.x, pos.z, dp.x, dp.z) < 3.5) {
      var q3 = QUESTS.filter(function (d) { return d.id === 'quest3' && !S.questsDone[d.id]; })[0];
      if (q3) {
        currentPrompt = { text: '! ' + q3.title, run: function () { accept(q3, 'quest', false); } };
        return { kind: 'mission', text: currentPrompt.text };
      }
    }
    return null;
  }
  function nameOf(id) { return { rosa: 'Chef Rosa', mayor: 'Mayor Marbles', ada: 'Keeper Ada', mo: 'Mechanic Mo', bea: 'Bus Driver Bea', librarian: 'the Librarian', grumble: 'Grumble', nina: 'Mail Carrier Nina' }[id] || id; }
  /* CONTENT2: display names for wrap actors (cutscene cast + Adventure Log) */
  function badNameOf(id) { return { pete: 'Slippery Pete', mop: 'the Muddle Twins', top: 'the Muddle Twins', confetti: 'Captain Confetti', pickle: 'Picklepants the Cat', dj: 'DJ Feedback', baron: 'Baron von Bubbles', bandit: 'Bandit the Raccoon', noodler: 'Stan the Night Noodler' }[id] || id; }
  function interact() { if (currentPrompt) { var r = currentPrompt.run; currentPrompt = null; r(); } }
  function advanceStep() {
    if (!active) return;
    active.step++;
    if (active.step >= active.def.steps.length) finishActive();
    else startStep();
  }

  /* ---------------- per-frame update ---------------- */
  function stepCheck(dt) {
    if (!active) return;
    var st = active.def.steps[active.step];
    var done = false;
    if (st.t === 'goto') { var tg = stepTarget(st); if (tg && d2(P.pos.x, P.pos.z, tg.x, tg.z) < (st.r || 6)) done = true; }
    else if (st.t === 'paint' || st.t === 'hits') done = (active.data.pts || 0) >= st.n;
    else if (st.t === 'night') done = opts.todName && opts.todName() === 'night';
    else if (st.t === 'custom' || st.t === 'dog') done = !!(st.check && st.check(active));
    if (active.timer > 0) {
      active.timer -= dt;
      if (Math.ceil(active.timer) !== Math.ceil(active.timer + dt)) renderObjective();
      if (active.timer <= 0) { softFail(); return; }
    }
    if (done) advanceStep();
  }
  var slipCd = 0, markerQ = new T.Quaternion();
  function update(dt) {
    now += dt;
    var t = now;
    // queued second brief lines
    for (var qi = sayQueue.length - 1; qi >= 0; qi--) if (t >= sayQueue[qi].at) { sayQueue[qi].actor.say(sayQueue[qi].text); sayQueue.splice(qi, 1); }
    if (active && active.def.choreo) active.def.choreo(active, dt);
    stepCheck(dt);
    stepBalloons(dt);
    rebuildTargets();
    // givers idle + markers
    if (ctx.camera) markerQ.copy(ctx.camera.quaternion);
    Object.keys(GIVERS).forEach(function (id) {
      var g = GIVERS[id];
      var near = d2(P.pos.x, P.pos.z, g.pos.x, g.pos.z) < 5;
      g.wave = near && !active;
      animActor(g, dt, t);
      var off = !active ? offerFor(id) : null;
      var show = !!off;
      g.marker.visible = show;
      if (show) {
        g.marker.position.set(g.pos.x, g.pos.y + 2.9 + Math.sin(t * 2.4) * 0.12, g.pos.z);
        g.marker.quaternion.copy(markerQ);
      }
    });
    // bad guys ambient life when their mission is not running
    if (!active || active.id !== 'mission1') { BAD.pete.wave = d2(P.pos.x, P.pos.z, BAD.pete.pos.x, BAD.pete.pos.z) < 5; }
    if (!active || active.id !== 'mission2') {
      BAD.mop.wave = Math.sin(t * 1.3) > 0; BAD.top.wave = !BAD.mop.wave;
      if (Math.random() < dt * 0.05) BAD.mop.say(pick(['It said MOON when I got here!', 'You turned it!', 'No, YOU turned it!']));
    }
    if (!active || active.id !== 'mission5') { BAD.pickle.lieDown = S.missionsDone.mission5 ? 1 : 0; }
    Object.keys(BAD).forEach(function (id) { if (id !== 'dj') animActor(BAD[id], dt, t); });
    // the Baron's post-mission float-away
    if (floatBaron > 0) {
      floatBaron -= dt;
      var b = BAD.baron;
      b.pos.y += dt * 2.2; b.pos.x += (PARK.x - b.pos.x) * dt * 0.4; b.pos.z += (PARK.z - b.pos.z) * dt * 0.4;
      b.wave = true;
      if (floatBaron <= 0) { b.setPos(PARK.x + 8, PARK.z + 8); b.wave = false; }
    }
    // DJ van parked life + speaker centers stay fresh for paint targets
    if (!djVan.driving && !djVan.leaving) updateSpeakerCenters();
    if (djVan.leaving) {
      djVan.x += Math.sin(djVan.h) * 12 * dt; djVan.z += Math.cos(djVan.h) * 12 * dt;
      djVan.g.position.set(djVan.x, groundY(djVan.x, djVan.z), djVan.z);
      if (Math.abs(djVan.x) > 360 || Math.abs(djVan.z) > 360) {
        djVan.leaving = false; djVan.x = 135; djVan.z = 6; djVan.h = Math.PI;
        djVan.g.position.set(135, 0, 6); djVan.g.rotation.y = Math.PI;
        djVan.speakers = [true, true, true, true];
        BAD.dj.g.visible = false;
      }
    }
    // objective beam follows actor targets
    if (active) {
      var st2 = active.def.steps[active.step];
      var tg2 = stepTarget(st2);
      if (tg2) setBeam(tg2.x, tg2.z, tg2.y || 0);
      beamStar.rotation.y += dt * 1.5;
      beam.material.opacity = 0.3 + 0.15 * Math.sin(t * 3);
    }
    // carried item rides along
    if (active && active.carry) {
      carryM.visible = true;
      carryM.position.set(P.pos.x, P.pos.y + 2.35 + Math.sin(t * 3) * 0.06, P.pos.z);
      carryM.rotation.y += dt * 1.2;
    } else carryM.visible = false;
    // banana-peel slips (collectable comedy, no damage)
    if (slipCd > 0) slipCd -= dt;
    if (P.mode === 'walk' && P.onGround && slipCd <= 0) {
      for (var pi = 0; pi < peels.length; pi++) {
        var pl = peels[pi];
        if (pl.live && d2(P.pos.x, P.pos.z, pl.x, pl.z) < 0.85) {
          pl.live = false; pl.m.visible = false; slipCd = 2.5;
          P.flip = 0.62; P.flipDir = Math.random() < 0.5 ? 1 : -1;
          P.vel.y = 4.5; P.onGround = false;
          sfx('bounce'); toast('Banana peel! Classic.', 1500);
          break;
        }
      }
    }
    // persistent world dressing
    if (S.bubbleDay) {
      var dusk = opts.todName && opts.todName() === 'dusk';
      bubbles.forEach(function (bb, i) {
        bb.m.visible = !!dusk;
        if (dusk) {
          var ph = (t * 0.35 + bb.ph) % 1;
          bb.m.position.set(PARK.x + Math.sin(bb.ph * 7) * 4.4, L.CURB_H + 0.8 + ph * 3.4, PARK.z + Math.cos(bb.ph * 5) * 4.4);
        }
      });
    }
    if (S.rainbowBeam) {
      var isNight = opts.todName && opts.todName() === 'night';
      rainbowBeamM.visible = !!isNight;
      if (isNight) { rainbowBeamM.rotation.y += dt * 0.7; rainbowBeamM.material.color.setHSL((t * 0.05) % 1, 0.85, 0.7); }
    }
    // Quest 4 tune: the next car driven after the Swap Meet gets tuned forever
    if (S.tunePending && P.mode === 'drive') {
      var cs2 = carState();
      if (cs2 && cs2.vehId && !S.tuned[cs2.vehId]) {
        S.tuned[cs2.vehId] = true; S.tunePending = false; save();
        var cg = opts.currentCar && opts.currentCar();
        if (cg && cg.userData.spec) { cg.userData.spec.maxF *= 1.15; cg.userData.spec.acc *= 1.1; }
        toast('Mo tuned this ride: +top speed, forever!', 3200); sfx('win');
      }
    }
    renderChips();
  }

  /* ---------------- boot + API ---------------- */
  P.rocketUp = !!S.rocketUp;
  if (S.tuned.pickle || S.questsDone.quest4) { var pk2 = myVehicles.pickle; if (pk2) pk2.userData.spec.turbo = true; }
  statueSplats.visible = !!S.statuePainted;
  if (S.rainbowBeam) { var roof0 = towerRoof(); if (roof0) rainbowBeamM.position.set(roof0.x, roof0.y + 12, roof0.z); }
  if (S.missionsDone.mission5) BAD.pickle.lieDown = 1;
  updateSpeakerCenters();
  syncWeapon();
  renderStars();

  return {
    GIVERS: GIVERS, BAD: BAD,   /* CUTSCENES: the cast maps, exposed so the cutscene engine can frame the actors */
    activeKind: function () { return active ? active.kind : null; },   // integrator: troll quest-suppression reads this
    update: update,
    paintTargets: paintTargets,
    nearPrompt: nearPrompt,
    interact: interact,
    throwGrenade: throwGrenade,
    cycleWeapon: cycleWeapon,
    addWeapon: addWeapon,          // gear piece: bat/uzi unlocks land on the rack
    state: S,
    /* RESCUE PIECE seams: Bolt polls activeId() for his mission-start
       smack talk; Dad's rescue bonks mission bad guys through
       rescueBonkAt() — the actors' own lieDown cartoon knockdown,
       timed and restored exactly the way mission scripts already do it
       (Pete's skateboard wipeout). Returns how many bad guys went dizzy. */
    activeId: function () { return active ? active.kind + ':' + active.id : null; },
    rescueBonkAt: function (x, z, r) {
      var n = 0; r = r || 3.2;
      Object.keys(BAD).forEach(function (id) {
        var a = BAD[id];
        if (!a.g.visible || a.lieDown) return;   /* already down (or Pickle's permanent post-mission nap) */
        if (d2(x, z, a.pos.x, a.pos.z) < r) {
          a.lieDown = 1; a._rescueDown = true;
          if (Math.random() < 0.6) a.say(pick(['Dizzyyy…', 'Who put the floor there?', 'Stars! Pretty ones…', 'I see three Dads!']));
          setTimeout(function () { if (a._rescueDown) { a._rescueDown = false; a.lieDown = 0; } }, 2600);
          n++;
        }
      });
      return n;
    },
    /* CONTENT2: cast + defs surface — the cutscene engine's cast glue and
       the living-town routines read these; tests validate against them. */
    GIVERS: GIVERS, BAD: BAD,
    defs: { missions: MISSIONS, quests: QUESTS },
    activeInfo: function () {
      if (!active) return null;
      return { id: active.id, kind: active.kind, giver: active.def.giver, wrapActor: active.def.wrapActor || null, step: active.step };
    },
    /* CONTENT2: world anchors for headless tests (positions only, no state) */
    debug: { scentSpots: scentSpots, parcelSpots: parcelSpots, raceCps: RACE_CPS, kitten: kittenM, stanHome: LOC.stanHome },
    serialize: function () {
      return {
        missions: { done: S.missionsDone, stars: S.stars },
        quests: { done: S.questsDone },
        weapons: S.weapons.slice(), weapon: S.weapon, grenades: S.grenades, nade2: S.nade2,
        outfits: S.outfits.slice(), badges: S.badges.slice(),
        tuned: Object.assign({}, S.tuned), rocketUp: S.rocketUp,
        grumbleFriendly: S.grumbleFriendly, snackPass: S.snackPass,
        world: { statuePainted: S.statuePainted, rainbowBeam: S.rainbowBeam, bubbleDay: S.bubbleDay }
      };
    },
    restore: function (data) {
      if (!data) return;
      var d = blankState();
      if (data.missions) { d.missionsDone = data.missions.done || {}; d.stars = data.missions.stars || 0; }
      if (data.quests) d.questsDone = data.quests.done || {};
      if (data.weapons) d.weapons = data.weapons;
      if (data.weapon) d.weapon = data.weapon;
      if (data.grenades != null) d.grenades = data.grenades;
      d.nade2 = !!data.nade2; d.outfits = data.outfits || []; d.badges = data.badges || [];
      d.tuned = data.tuned || {}; d.rocketUp = !!data.rocketUp;
      d.grumbleFriendly = !!data.grumbleFriendly; d.snackPass = !!data.snackPass;
      if (data.world) { d.statuePainted = !!data.world.statuePainted; d.rainbowBeam = !!data.world.rainbowBeam; d.bubbleDay = !!data.world.bubbleDay; }
      // mutate in place: the returned API exposes `state: S`, so S must keep its identity
      Object.keys(d).forEach(function (k) { S[k] = d[k]; });
      save(); syncWeapon(); renderStars();
      P.rocketUp = !!S.rocketUp;
      statueSplats.visible = !!S.statuePainted;
    }
  };
}
