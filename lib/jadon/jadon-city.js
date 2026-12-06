/* Jadon's City (2026-12-02). A kid's open-world cartoon city: walk, sprint,
   crouch, slide, jump, double jump (backflip when you double jump backwards),
   ride Rocket the flying dog, drive any car, slap grumpy people (they chase you
   and fight back), throw them, paintball blaster with aim mode, chicken nuggets
   and fruit punch to heal, weather, day/night, talking people, Xbox controller
   + keyboard/mouse + touch, and free friend-code multiplayer paint matches.
   It is just a game: no real data, no accounts, no backend.
   Modules: jadon-layout (plan/routing), jadon-world (city geometry),
   jadon-props (car skins, vans, gas stations, pickups), jadon-peds, jadon-dog,
   jadon-paint, jadon-weather, jadon-audio, jadon-input, jadon-net,
   jadon-calldad (Call Dad button + voice chat on the friend-code session),
   jadon-maker (Jadon's Maker panel: build requests to Muse's desk inbox). */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { Sky } from '../city/vendor/objects/Sky.js';
import { RGBELoader } from '../city/vendor/loaders/RGBELoader.js';
import { EffectComposer } from '../city/vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../city/vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../city/vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../city/vendor/postprocessing/OutputPass.js';
import { makeTextures } from '../city/city-tex.js';
import { carGeometries, carMaterials, makeCar, stepCar } from '../city/city-car.js';
import { buildWorld, signalState } from './jadon-world.js';
import { carSkins, applySkin, vanGeometries, makeVan, makePickupModel } from './jadon-props.js';
import { createAudio } from './jadon-audio.js';
import { buildScreens } from './jadon-screens.js';
import { createSfxPack } from './jadon-sfxpack.js';
import { createSfx2 } from './jadon-sfx2.js';   /* SOUND piece: pack 2 (cheer/gasp) */
import { createPeds } from './jadon-peds.js';
import { createDog } from './jadon-dog.js';
import { createPaint, GRENADE_GRAVITY } from './jadon-paint.js';
import { createWeather } from './jadon-weather.js';
import { createAmbience } from './jadon-ambience.js';   /* SUPER wave 2 graphics */
import { createSky } from './jadon-sky.js';   /* LIVING SKY */
import { createRides, RIDE_KINDS } from './jadon-rides.js';
import { createInput } from './jadon-input.js';
import { createChickens } from './jadon-chicken.js';
import { createTroll } from './jadon-troll.js';
import { createToys } from './jadon-toys.js';   /* SUPER wave 2 toys */
import { createTrollFamily } from './jadon-trollfam.js';   /* WORLD3: Grumble + cousins */
import { createWorld3 } from './jadon-world3.js';   /* WORLD3: annex/airport/forest/track/rink/interiors */
import { createMelee } from './jadon-melee.js';
import { createCutscenes } from './jadon-cutscene.js';
import { MISSION_SCENES, MOMENT_DEFS } from './jadon-cutscene-scenes.js';
import { createTraversal } from './jadon-traversal.js';   /* TRAVERSAL PIECE */
import { buildCharacter } from './jadon-characters.js';   /* CHARACTERS PIECE: procedural realistic people */
import { createGear, GEAR_STATS } from './jadon-gear.js';   /* GEAR PIECE */
import { createOwner } from './jadon-owner.js';
import { createSave } from './jadon-save.js';
import { createRadio } from './jadon-radio.js';
import { OUTFITS, outfitById, outfitColors, isUnlocked, applyOutfit, REACTIONS } from './jadon-outfits.js';
import { createCallDad } from './jadon-calldad.js';
import { createChallenges } from './jadon-challenges.js';   /* SUPER wave 3 */
import { createCollect } from './jadon-collect.js';   /* SUPER wave 3 */
import { detectTier, TIERS, createGovernor } from './jadon-graphics.js';
import { createMissions } from './jadon-missions.js';
import { createDad } from './jadon-dad.js';   /* DAD PIECE */
import { createMaker } from './jadon-maker.js';
import { createRescue } from './jadon-rescue.js';   /* RESCUE PIECE: Bolt + Dad Rescue */
import { createDadSummon } from './jadon-dadsummon.js';   /* DADSUMMON PIECE: the secret Dad Summon */
import { createLeague } from './jadon-league.js';   /* DADSUMMON PIECE: Jadon Street League */
import { createLiving } from './jadon-living.js';   /* CONTENT2: living town */
/* Super Builder wave 1: game feel, first-minute onboarding, photo mode */
import { createFeel } from './jadon-feel.js';
import { createOnboard } from './jadon-onboard.js';
import { createPhoto } from './jadon-photo.js';

var T = THREE, W = window, doc = document;
var JL = W.JadonLayout;
function mq(q) { try { return W.matchMedia(q).matches; } catch (e) { return false; } }
var COARSE = mq('(pointer: coarse)');
var REDUCED = mq('(prefers-reduced-motion: reduce)');
var qp = (location.search.match(/[?&]q=(low|medium|high)/) || [])[1];
var QUALITY = qp || detectTier(COARSE);
var DPR_CAP = TIERS[QUALITY].dprCap;
var BASE = (function () { var s = doc.querySelector('script[data-base]'); return s ? s.getAttribute('data-base') : ''; })();

function $(id) { return doc.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }
function angLerp(a, b, k) { var d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * k; }
function ssGet(k, d) { try { var v = JSON.parse(sessionStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function ssSet(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function lsGet(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function showErr(title, text) {
  var e = $('err'); e.innerHTML = '<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p>';
  e.hidden = false; $('loader').classList.add('done');
}

/* ================= three.js core ================= */
var renderer, scene, camera, sun, hemi, sky, composer, bloom, envTex = null, nightBg = null, loader, clock = new T.Clock();
var TEX, WORLD, AUDIO, PEDS, DOG, PAINT, WEATHER, INPUT, NET = null, TROLL = null, SCREENS = null, CALLDAD = null, MELEE = null, RIDES = null, DAD = null, MAKER = null;
var TEX, WORLD, AUDIO, PEDS, DOG, PAINT, WEATHER, INPUT, NET = null, TROLL = null, SCREENS = null, CALLDAD = null, TRAVERSAL = null;   /* TRAVERSAL PIECE: TRAVERSAL */
var TEX, WORLD, AUDIO, PEDS, DOG, PAINT, WEATHER, INPUT, NET = null, TROLL = null, SCREENS = null, CALLDAD = null, RIDES = null, DAD = null, RESCUE = null, SUMMON = null, LEAGUE = null;   /* DADSUMMON PIECE: SUMMON + LEAGUE */
var TEX, WORLD, AUDIO, PEDS, DOG, PAINT, WEATHER, INPUT, NET = null, TROLL = null, SCREENS = null, CALLDAD = null, MELEE = null, RIDES = null, DAD = null;
var SKY = null;   /* LIVING SKY: continuous day cycle + weather director (jadon-sky.js) */
var WORLD3 = null;   /* WORLD3: annex/airport/forest/track/rink/interiors */
var SAVE = null, RADIO = null;   // Piece 7/11: auto-save + station radio
var CHAL = null, COLLECT = null, FRAME_INP = null;   // SUPER wave 3: challenges + lunchboxes
var FEEL = null, ONBOARD = null, PHOTO = null;   // Super Builder wave 1
var TEX, WORLD, AUDIO, PEDS, DOG, PAINT, WEATHER, INPUT, NET = null, TROLL = null, SCREENS = null, CALLDAD = null, MAKER = null;
var SAVE = null, RADIO = null;   // Piece 7/11: auto-save + station radio
var MUSIC_VOL = 1, SFX_VOL = 0.8;   // Final touches: Music + SFX bus levels (save settings, Settings sliders)
var LAYOUT, PLACES = [], SOLIDS = [], LM = {};
var running = false, raf = 0, elapsed = 0, frameAvg = 16, dpr = 1, lastDprCheck = 0;
var GOV = null, govNoBloom = false, govDprMul = 1, govLevel = 0;   // runtime graphics governor (jadon-graphics.js); govLevel mirrors the ladder for the sky module

function initRenderer() {
  var GT = TIERS[QUALITY];
  renderer = new T.WebGLRenderer({ antialias: GT.antialias, powerPreference: 'high-performance' });
  dpr = Math.min(DPR_CAP, W.devicePixelRatio || 1);
  renderer.setPixelRatio(dpr);
  renderer.setSize(W.innerWidth, W.innerHeight);
  lastRW = W.innerWidth; lastRH = W.innerHeight;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = GT.shadows;
  renderer.shadowMap.type = GT.soft ? T.PCFSoftShadowMap : T.PCFShadowMap;
  renderer.domElement.setAttribute('aria-label', "Jadon's City 3D game");
  renderer.domElement.tabIndex = 0;
  $('stage').appendChild(renderer.domElement);
  scene = new T.Scene();
  scene.fog = new T.FogExp2(0xc8d6e6, 0.0015);
  camera = new T.PerspectiveCamera(64, W.innerWidth / W.innerHeight, 0.15, 1800);
  hemi = new T.HemisphereLight(0xcfe0ff, 0x6a5a40, 0.65); scene.add(hemi);
  sun = new T.DirectionalLight(0xfff1dc, 2.8);
  sun.castShadow = renderer.shadowMap.enabled;
  var S = GT.shadowHalf;
  sun.shadow.mapSize.set(GT.shadowMap, GT.shadowMap);
  Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 420 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);
  sky = new Sky(); sky.scale.setScalar(1200); scene.add(sky);
  var u = sky.material.uniforms; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
  loader = new GLTFLoader();
  if (GT.bloom) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new T.Vector2(W.innerWidth, W.innerHeight), 0.5, 0.5, 0.84);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }
  W.addEventListener('resize', onResize);
}
var rszTimer = null, lastRW = 0, lastRH = 0;
function onResize() {
  if (rszTimer) return;
  rszTimer = setTimeout(function () {
    rszTimer = null;
    if (!renderer) return;
    var w = W.innerWidth, h = W.innerHeight;
    // Mobile piece: phone URL bars show/hide during play and fire height-only
    // resizes — rebuilding the drawing buffer for a few dozen px just hitches
    // the frame, so small height-only changes on touch devices are ignored.
    // Width changes (rotation) always apply.
    if (COARSE && w === lastRW && Math.abs(h - lastRH) < 90) return;
    lastRW = w; lastRH = h;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
  }, 100);
}
function loadEnv() {
  if (QUALITY === 'low') return; // mobile piece: skip the 1.4 MB HDR + PMREM cost on low tier — hemisphere/sun lighting carries the scene
  new RGBELoader().load(BASE + 'assets/city/hdr/pedestrian_overpass_1k.hdr', function (hdr) {
    var pm = new T.PMREMGenerator(renderer);
    envTex = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
    applyTod(TOD_NAME, true);
  }, undefined, function () {});
}

/* ================= time of day ================= */
var TODS = {
  day: { elev: 48, azim: 210, sun: 0xfff1dc, sunI: 2.8, sky: 0xcfe0ff, gnd: 0x6a5a40, hemiI: 0.7, exp: 0.92, fog: 0xc8d6e6, fogD: 0.0014, turb: 4, ray: 1.3, night: 0, bloom: 0.12, label: 'Day' },
  dusk: { elev: 6, azim: 245, sun: 0xffa66a, sunI: 1.9, sky: 0xb09ad0, gnd: 0x3a2c32, hemiI: 0.5, exp: 0.86, fog: 0xd0a890, fogD: 0.0018, turb: 9, ray: 2.6, night: 0.6, bloom: 0.4, label: 'Sunset' },
  night: { elev: 38, azim: 140, sun: 0xa9c0ff, sunI: 0.8, sky: 0x5a70b0, gnd: 0x22252f, hemiI: 0.9, exp: 1.2, fog: 0x0e1528, fogD: 0.0020, turb: 2, ray: 0.5, night: 1, bloom: 0.8, label: 'Night' }
};
var TOD_NAME = (function () { var s = ssGet('jcity.tod', null); if (s && TODS[s]) return s; var h = new Date().getHours(); return h >= 7 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night'; })();
var SUN_DIR = new T.Vector3();
function applyTod(name, quiet) {
  /* LIVING SKY: the sky module owns the look now — a "snap" becomes a
     smooth fast-forward of its clock, and a quiet call (the HDR env
     arriving) is a no-op because the module re-reads envTex every frame. */
  if (SKY) { if (!quiet) SKY.jumpTo(name); return; }
  TOD_NAME = name; var p = TODS[name]; ssSet('jcity.tod', name);
  var phi = T.MathUtils.degToRad(90 - p.elev), th = T.MathUtils.degToRad(p.azim);
  SUN_DIR.setFromSphericalCoords(1, phi, th);
  sun.color.setHex(p.sun);
  hemi.color.setHex(p.sky); hemi.groundColor.setHex(p.gnd);
  renderer.toneMappingExposure = p.exp;
  scene.fog.color.setHex(p.fog);
  if (name === 'night') { sky.visible = false; scene.background = nightBg || (nightBg = makeNightSky()); scene.environment = null; }
  else {
    sky.visible = true; scene.background = null; scene.environment = envTex;
    var u = sky.material.uniforms; u.turbidity.value = p.turb; u.rayleigh.value = p.ray; u.sunPosition.value.copy(SUN_DIR);
  }
  if (bloom) bloom.strength = p.bloom * TIERS[QUALITY].bloomScale;
  if (WORLD) WORLD.setNight(p.night);
  if (SCREENS) SCREENS.setNight(p.night);
  if (PEDS && PEDS.setNight) PEDS.setNight(p.night);
  if (DAD && DAD.setNight) DAD.setNight(p.night);   /* DAD PIECE */
  if (CAR) { CAR.userData.mats.head.emissiveIntensity = 0.6 + p.night * 3; headLight.intensity = p.night * 60; }
  if (!quiet) toast(p.label);
  var b = $('todBtn'); if (b) b.textContent = p.label;
}
function makeNightSky() {
  var c = doc.createElement('canvas'); c.width = 512; c.height = 512; var g = c.getContext('2d');
  var gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#040818'); gr.addColorStop(0.55, '#0e1838'); gr.addColorStop(1, '#243660');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  var r = JL.rng(5); for (var i = 0; i < 320; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.25 + r() * 0.75) + ')'; g.fillRect(r() * 512, r() * 300, r() < 0.12 ? 2 : 1, r() < 0.12 ? 2 : 1); }
  g.fillStyle = '#fff8d8'; g.beginPath(); g.arc(400, 90, 18, 0, 6.3); g.fill();
  var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
function cycleTod() { if (SKY) { SKY.cyclePhase(); if (AUDIO) AUDIO.sfx('whoosh', { vol: 0.3 }); return; } var order = ['day', 'dusk', 'night']; applyTod(order[(order.indexOf(TOD_NAME) + 1) % 3]); if (AUDIO) AUDIO.sfx('whoosh', { vol: 0.3 }); }

/* ================= player state ================= */
var GRAV = 24, WALK_SP = 4.4, SPRINT_SP = 7.8, CROUCH_SP = 2.3;
var P = {
  pos: new T.Vector3(), vel: new T.Vector3(), heading: 0, hp: 100, maxHp: 100, inCar: false, onDog: false, alive: true, id: 'me',
  mode: 'walk', onGround: true, jumps: 0, crouch: false, slide: 0, flip: 0, flipDir: 1, emote: 0, sprint: false, moving: false, phase: 0,
  rideKind: null, rideLean: 0, ridePhase: 0, ridePush: 0,
  attack: 0, attackArm: 1, kick: 0, throwT: 0, hurt: 0, ko: 0, sitT: 0, flyT: 0, slot: 0, hasBlaster: false, ammo: 0, clip: 30, reload: 0, fireCd: 0,
  attack: 0, attackArm: 1, throwT: 0, hurt: 0, ko: 0, sitT: 0, flyT: 0, travT: 0, hasWebs: false, hasJetpack: false, slot: 0, hasBlaster: false, ammo: 0, clip: 30, reload: 0, fireCd: 0,   /* TRAVERSAL PIECE: travT/hasWebs/hasJetpack */
  grenades: 0, grenadesMax: 3, boost: 100,
  coins: 0, gems: 0, str: 0, spd: 0, bonk: 0, bonkScore: 0, anim: 'idle', col: '#3D8BFF', outfit: 'classic', nick: 'Jadon', stepAt: 0, airTime: 0,
  act: null, actHalf: false, partyAt: 0,
  boss: false, infinite: false, combo: 0, comboT: -9, pound: false
};
var AV = null, AVP = null, AV_BASE = 0, AV_SCALE = 1, BLASTER = null, HELD = null, CHK = null, CHUCKER = null, OWNER = null, TOYS = null;   /* SUPER wave 2 toys */
// controls2: MELEE is the melee2 piece's system (createMelee). It is assigned
// in boot when that piece is merged; until then it stays null and every use
// below is guarded, falling back to the base game's own grab/throw.
var MELEE = null;
// controls2 settings (persisted in SAVE.data.settings, wired in the help panel)
var LEFT_FIRE = false, TAP_SPRINT = true, AIM_ASSIST = true, DOG_OUT = false;
var DOG_HOLD_T = 0, DOG_HOLD_FIRED = false, HITMARK_T = 0, FIGHT_T = 0;
function holdingGun() { return (P.slot === 2 && P.hasBlaster) || (P.slot === 3 && P.boss); }
var CAM = { yaw: 0.4, pitch: 0.28, dist: 6.4, aim: 0, shake: 0 };
var SPAWN = { x: 0, z: 48, h: 0 };

function initPlayer() {
  var tower = LM.tower;
  if (tower && tower.door) { SPAWN.x = tower.door.x; SPAWN.z = tower.door.z + (tower.door.face === 'N' ? -10 : 10); SPAWN.h = tower.door.face === 'N' ? Math.PI : 0; }
  var back = ssGet('jcity.pos', null);
  if (back && isFinite(back.x) && Math.abs(back.x) < 400 && Math.abs(back.z) < 400) { P.pos.set(back.x, 0, back.z); P.heading = back.h || 0; }
  else { P.pos.set(SPAWN.x, 0, SPAWN.z); P.heading = SPAWN.h; }
  P.pos.y = groundAt(P.pos.x, P.pos.z, 99);
  CAM.yaw = P.heading;
  P.coins = lsGet('jcity.coins', 0) | 0; P.gems = lsGet('jcity.gems', 0) | 0;
  var avatar = new T.Group(); scene.add(avatar); AV = avatar;
  var blob = new T.Mesh(new T.CircleGeometry(0.36, 20).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false })); blob.position.y = 0.02; avatar.add(blob); avatar.userData.blob = blob;
  var inner = new T.Group(); avatar.add(inner); avatar.userData.inner = inner;
  /* CHARACTERS PIECE (train #3): the hero is the procedural realistic build
     (same pivot rig as jadon.glb, so poseAvatar drives it unchanged; outfit
     retints classify its named clothing meshes). The GLB stays as fallback. */
  var heroBuilt = false;
  try {
    var hero = buildCharacter('jadon');
    var hb = new T.Box3().setFromObject(hero), hh = hb.max.y - hb.min.y;
    AV_SCALE = hh > 0.05 ? 1.42 / hh : 1; hero.scale.setScalar(AV_SCALE);
    hb.setFromObject(hero); AV_BASE = -hb.min.y; hero.position.y = AV_BASE;
    hero.traverse(function (o) { if (o.isMesh) { o.castShadow = true; } });
    inner.add(hero); AVP = { model: hero, p: findPivots(hero) };
    heroBuilt = true; attachBlaster(); attachGear(); applyCurrentOutfit();
  } catch (e) { heroBuilt = false; }
  if (!heroBuilt) loader.load(BASE + 'assets/models/jadon.glb', function (g) {
    var m = g.scene, bb = new T.Box3().setFromObject(m), h = bb.max.y - bb.min.y;
    AV_SCALE = h > 0.05 ? 1.42 / h : 1; m.scale.setScalar(AV_SCALE);
    bb.setFromObject(m); AV_BASE = -bb.min.y; m.position.y = AV_BASE;
    m.traverse(function (o) { if (o.isMesh) { o.castShadow = true; } });
    inner.add(m); AVP = { model: m, p: findPivots(m) };
    attachBlaster(); attachGear(); applyCurrentOutfit();
  }, undefined, function () {
    var cap = new T.Mesh(new T.CapsuleGeometry(0.26, 0.85, 6, 12), new T.MeshStandardMaterial({ color: 0x3D8BFF, roughness: 0.4 }));
    cap.name = 'shirt';   // so the outfit system can tint the fallback body
    cap.position.y = 0.7; cap.castShadow = true; inner.add(cap); attachBlaster(); attachGear(); applyCurrentOutfit();
  });
}
function findPivots(model) {
  var p = {}; ['hips', 'spine', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'thighL', 'kneeL', 'thighR', 'kneeR', 'handR', 'handL'].forEach(function (n) { p[n] = model.getObjectByName(n) || null; });
  return p;
}
function saveDirty() { if (SAVE) SAVE.markDirty(); }
var GRENADE_MAX = 3;

/* ================= outfits (Piece 7) ================= */
var OUTFIT_HOLDERS = {};
function outfitCtx() {
  if (!AV) return null;
  return {
    THREE: T, avatar: AV, inner: AV.userData.inner,
    pivotFor: function (name) {
      if (!AVP || !AVP.p) return null;
      var piv = name === 'head' ? AVP.p.head : name === 'hips' ? AVP.p.hips : AVP.p.spine;
      if (!piv) return null;
      if (!OUTFIT_HOLDERS[name]) {
        var h = new T.Group();
        h.scale.setScalar(1 / (AV_SCALE * worldScaleOf(piv)));   // same counter-scale trick as the blaster holder
        piv.add(h); OUTFIT_HOLDERS[name] = h;
      }
      return OUTFIT_HOLDERS[name];
    }
  };
}
function applyCurrentOutfit() {
  var ctx = outfitCtx(); if (!ctx) return;
  try { applyOutfit(ctx, outfitById(P.outfit)); } catch (e) {}
  if (NET && NET.setOutfit) NET.setOutfit(P.outfit);
  if (NET && NET.setColor) NET.setColor(outfitById(P.outfit).top);
}
function wearOutfit(id) {
  P.outfit = id;
  applyCurrentOutfit(); saveDirty(); renderOutfits();
  AUDIO.sfx('ding');
  var d = SAVE ? SAVE.data : null;
  if (d && d.world.reactedOutfits.indexOf(id) < 0) {
    d.world.reactedOutfits.push(id); saveDirty();
    var line = REACTIONS[id];
    if (line) {
      var ped = (PEDS && PEDS.nearest) ? PEDS.nearest(P.pos, 14) : null;
      if (ped && ped.pos) bubble(ped.pos, line, 2400);
      else { var dp = (DOG && (DOG.pos || (DOG.group && DOG.group.position))) || P.pos; bubble(dp, line, 2400); AUDIO.sfx('woof', { vol: 0.5 }); }
    }
  }
}
function openOutfits() { $('help').hidden = true; renderOutfits(); $('outfits').hidden = false; INPUT.unlockPointer(); if (AUDIO) AUDIO.sfx('page', { vol: 0.7 }); }
function closeOutfits() { $('outfits').hidden = true; if (AUDIO) AUDIO.sfx('page', { vol: 0.4, pitch: 0.8 }); }
function openMaker() { $('help').hidden = true; $('maker').hidden = false; INPUT.unlockPointer(); if (MAKER) MAKER.open(); }
function closeMaker() { $('maker').hidden = true; }
function renderOutfits() {
  var grid = $('outfitGrid'); if (!grid) return;
  grid.innerHTML = '';
  OUTFITS.forEach(function (o) {
    var un = isUnlocked(o, SAVE ? SAVE.data : null);
    var card = doc.createElement('button'); card.type = 'button';
    card.className = 'outfit-card' + (un ? '' : ' locked') + (P.outfit === o.id ? ' on' : '');
    card.innerHTML = '<span class="outfit-card__sw"><i style="background:' + o.top + '"></i><i style="background:' + o.bottom + '"></i></span>' +
      '<b>' + esc(o.name) + '</b><small>' + esc(un ? (P.outfit === o.id ? 'Wearing it!' : o.hint) : (o.unlock.label || 'Locked')) + '</small>';
    if (un) card.addEventListener('click', function () { wearOutfit(o.id); });
    else card.addEventListener('click', function () { if (AUDIO) AUDIO.sfx('denied', { vol: 0.7 }); });   /* SOUND piece: locked cards answer too */
    grid.appendChild(card);
  });
}

/* ================= auto-save glue (Piece 11) ================= */
function collectSave(d) {
  if (!P) return;
  d.player.coins = P.coins | 0; d.player.gems = P.gems | 0;
  d.player.bonkBest = Math.max(d.player.bonkBest | 0, lsGet('jcity.bonk', 0) | 0);
  d.player.paint = P.ammo | 0; d.player.clip = P.clip | 0;
  d.player.hasBlaster = !!P.hasBlaster; d.player.boss = !!P.boss;
  d.player.webs = !!P.hasWebs; d.player.jetpack = !!P.hasJetpack;   /* TRAVERSAL PIECE */
  d.player.outfit = P.outfit || 'classic';
  d.player.cape = D.cape | 0;
  if (P.nick) d.player.nick = P.nick;
  if (P.mode === 'walk' && P.pos) d.player.pos = { x: Math.round(P.pos.x * 10) / 10, z: Math.round(P.pos.z * 10) / 10, h: P.heading };
  if (CAR) d.world.favCar = { x: Math.round(C.x * 10) / 10, z: Math.round(C.z * 10) / 10, h: C.heading, skin: CAR.userData.skin ? CAR.userData.skin.name : null };
  d.world.tod = TOD_NAME;
  if (WEATHER) d.world.wx = WEATHER.kind;
  if (RADIO) { var rs = RADIO.savedState(); d.radio.station = rs.station; d.radio.track = rs.track; d.settings.radioVolume = rs.volume; }
  /* SPEC-3 bridge: missions progress flows into the unified save, which is
     what jadon-outfits' isUnlocked() reads (canonical outfit ids). */
  if (MISSIONS && MISSIONS.state) {
    var ms = MISSIONS.state;
    (ms.outfits || []).forEach(function (id) { if (d.player.unlockedOutfits.indexOf(id) < 0) d.player.unlockedOutfits.push(id); });
    var QREF = { quest2: 'paint-the-town', quest3: 'rockets-lost-collar', quest4: 'car-swap-meet', quest5: 'grumbles-apology-tour', quest6: 'midnight-lighthouse-picnic' };
    for (var qid in (ms.questsDone || {})) { if (QREF[qid]) d.quests[QREF[qid]] = { state: 'done' }; }
    d.missions.stopped = Object.assign({}, ms.missionsDone || {});
    d.missions.sillyStars = ms.stars || 0;
  }
  d.settings.musicVol = MUSIC_VOL; d.settings.sfxVol = SFX_VOL;
  d.settings.sens = SENS; d.settings.invert = !!INVERT; d.settings.voices = !!lsGet('jcity.voices', true);
  d.settings.quality = SET.quality; d.settings.viewDist = SET.viewDist; d.settings.hudMode = SET.hudMode;
  d.settings.fov = SET.fov; d.settings.sfxVol = SET.sfxVol; d.settings.shake = !!SET.shake;
  d.settings.reduceMotion = !!SET.reduceMotion; d.settings.aimAssist = !!SET.aimAssist;
  d.settings.leftFire = !!LEFT_FIRE; d.settings.tapSprint = !!TAP_SPRINT; d.settings.aimAssist = !!AIM_ASSIST; d.settings.dogOut = !!DOG_OUT;
  d.settings.skyMode = SET.skyMode; d.settings.dayLength = SET.dayLength; d.settings.winter = !!SET.winter;
  if (SKY) { d.world.skyHour = SKY.hours(); d.world.wx = SKY.weatherKind(); }
}
/* The unified save is authoritative; the old jcity.* keys become mirrors
   that the existing restore code (initPlayer / initCars / weather) reads. */
function seedLegacyKeysFromSave() {
  if (!SAVE) return; var d = SAVE.data;
  lsSet('jcity.coins', d.player.coins | 0); lsSet('jcity.gems', d.player.gems | 0);
  lsSet('jcity.cape', d.player.cape | 0); lsSet('jcity.bonk', d.player.bonkBest | 0);
  if (d.player.nick) lsSet('jcity.nick', d.player.nick);
  if (d.player.pos) ssSet('jcity.pos', d.player.pos);
  if (d.world.favCar) ssSet('jcity.car', d.world.favCar);
  if (d.world.wx) ssSet('jcity.wx', d.world.wx);
  P.outfit = outfitById(d.player.outfit).id;
}
var SAVE_FLASH_T = 0;
function flashSaved() {
  if (AUDIO) AUDIO.sfx('ui', { vol: 0.12 });   /* SOUND piece: the Saved! pulse gets a whisper tick */
  var el = $('saveDrop'); if (!el) return;
  el.hidden = false; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
  clearTimeout(SAVE_FLASH_T); SAVE_FLASH_T = setTimeout(function () { el.hidden = true; }, 1150);
}
function attachBlaster() {
  if (!PAINT || BLASTER) return;
  BLASTER = PAINT.blasterModel ? PAINT.blasterModel() : makePickupModel('blaster');
  BLASTER.visible = false;
  var hand = AVP && (AVP.p.handR || AVP.p.elbowR);
  if (hand) {
    var holder = new T.Group(); hand.add(holder);
    holder.scale.setScalar(1 / (AV_SCALE * worldScaleOf(hand)));
    holder.add(BLASTER); BLASTER.rotation.set(0, 0, 0); BLASTER.position.set(0, -0.08, 0.12);
    BLASTER.userData.holder = holder;
  } else { AV.userData.inner.add(BLASTER); BLASTER.position.set(0.25, 0.85, 0.3); }
}
/* gear piece: parent the gear module's models (bat + uzi to the hand,
   vest to the spine, shield bubble to the avatar root) — the same
   holder pattern as attachBlaster. Idempotent; called from the avatar
   loader callbacks and again right after GEAR is created. */
var gearAttached = false;
function attachGear() {
  if (!GEAR || gearAttached || !AV) return;
  gearAttached = true;
  var m = GEAR.models();
  var hand = AVP && (AVP.p.handR || AVP.p.elbowR);
  [m.bat, m.uzi].forEach(function (g) {
    if (hand) {
      var holder = new T.Group(); hand.add(holder);
      holder.scale.setScalar(1 / (AV_SCALE * worldScaleOf(hand)));
      holder.add(g); g.rotation.set(0, 0, 0); g.position.set(0, -0.08, 0.12);
    } else { AV.userData.inner.add(g); g.position.set(0.25, 0.85, 0.3); }
  });
  /* DADSUMMON PIECE: the second gift Uzi rides the LEFT hand (gear only
     drives its visibility — it appears while Dad's dual-wield gift runs) */
  if (m.uzi2) {
    var handL = AVP && (AVP.p.handL || AVP.p.elbowL);
    if (handL) {
      var holderL = new T.Group(); handL.add(holderL);
      holderL.scale.setScalar(1 / (AV_SCALE * worldScaleOf(handL)));
      holderL.add(m.uzi2); m.uzi2.rotation.set(0, 0, 0); m.uzi2.position.set(0, -0.08, 0.12);
    } else { AV.userData.inner.add(m.uzi2); m.uzi2.position.set(-0.25, 0.85, 0.3); }
  }
  var spine = AVP && (AVP.p.spine || AVP.p.hips);
  if (spine) {
    var vh = new T.Group(); spine.add(vh);
    vh.scale.setScalar(1 / (AV_SCALE * worldScaleOf(spine)));
    vh.add(m.vest); m.vest.position.set(0, 0.02, 0);
  } else { AV.userData.inner.add(m.vest); m.vest.position.set(0, 0.82, 0); }
  AV.add(m.bubble); m.bubble.position.set(0, 1.02, 0);
}
/* gear piece: pickup spots, anchored to the real landmarks */
function gearSpots() {
  var out = { bat: [], vest: [], hideout: null };
  var park = LM.park, toys = LM.toys;
  if (toys && toys.door) out.bat.push({ x: toys.door.x + 3, z: toys.door.z + 2 });
  if (park) {
    out.bat.push({ x: park.x - 14, z: park.z + 10 });            // Puppy Park, skate end
    out.hideout = { x: park.x + 16, z: park.z - 18 };            // the Baron's stash corner
    out.vest.push({ x: park.x + 6, z: park.z + 6 });
  }
  for (var i = 0; i < PLACES.length; i++) if (PLACES[i].kind === 'tower' && PLACES[i].roof) { out.vest.push({ x: PLACES[i].roof.x, y: PLACES[i].roof.y, z: PLACES[i].roof.z }); break; }
  return out;
}
/* gear piece: one foam dart connected — resolve the reaction here, where
   PEDS / NET / PAINT all live. Peds get the peds module's own paint
   reaction at dart strength; mission actors + objects hear it through
   PAINT.onHit via one real paint ball fired from just short of the
   surface (its splat is the dart's stick-on mark). */
function gearDartHit(t, point, dir) {
  if (t && t.kind === 'ped') {
    PEDS.paintHit(t.ref, 0xFF7A1A, GEAR_STATS.uzi.dmg, P.pos);
    if (P.bonk > 0) { P.bonkScore++; renderBonk(); }
    return;
  }
  if (t && t.kind === 'remote' && NET) { NET.reportHit(t.ref, GEAR_STATS.uzi.remoteDmg); return; }
  tmpV.set(dir.x, dir.y, dir.z);
  tmpV2.set(point.x - dir.x * 0.35, point.y - dir.y * 0.35, point.z - dir.z * 0.35);
  PAINT.fire(tmpV2, tmpV, '#FF7A1A', 'me', GEAR_STATS.uzi.size || 0.55);
}
/* gear piece: combo chip for the fallback bat swing (the melee module
   brings its own copy when it is the one running the chain) */
function gearSetCombo(n) {
  var el = $('combo'); if (!el) return;
  if (n > 0) { var b = $('comboN'); if (b) b.textContent = n; el.hidden = false; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  else el.hidden = true;
}
function attachChucker() {
  if (!CHK || CHUCKER) return;
  CHUCKER = CHK.launcherModel(); CHUCKER.visible = false;
  var hand = AVP && (AVP.p.handR || AVP.p.elbowR);
  if (hand) {
    var holder = new T.Group(); hand.add(holder);
    holder.scale.setScalar(1 / (AV_SCALE * worldScaleOf(hand)));
    holder.add(CHUCKER); CHUCKER.position.set(0, -0.08, 0.1);
  } else { AV.userData.inner.add(CHUCKER); CHUCKER.position.set(0.25, 0.85, 0.3); }
}
function worldScaleOf(o) { var s = 1, n = o.parent; while (n && n !== AVP.model) { s *= n.scale.x; n = n.parent; } return s; }

/* animation of the jadon.glb rig: a speed-matched procedural gait.
   Phase advances with the distance actually travelled (PI per step, and the
   stride length grows with speed) so the feet plant instead of skating.
   The thigh swing is soft-saturated, so each foot dwells a beat at the front
   and back of its stride; knees lift through the swing and are straight at
   the plant, with a whisper of bend in the stance leg as the weight passes
   over it. Arms counter-swing and the elbows pump harder the faster he goes.
   The spine leans with speed and acceleration, the body banks into turns,
   and gait.amt blends the whole cycle in and out so starts, stops and
   landings never pop. Overrides (aim, carry, attack, throw, dance, KO,
   riding, sliding, air) keep their poses and win over the gait. */
var gait = { amt: 0, lean: 0, bank: 0, accel: 0, prevSpd: 0, prevHead: 0, headInit: false };
function angWrap(a) { a = a % (Math.PI * 2); if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; }
function dwell(s) { return Math.tanh(1.35 * s) / 0.8742; }   // soft-saturated sine: flat at the ends, quick through the middle
function poseAvatar(dt, t) {
  var inner = AV.userData.inner;
  /* ---- gait state ---- */
  var spd = Math.hypot(P.vel.x, P.vel.z);
  var sn = clamp(spd / SPRINT_SP, 0, 1);                                    // 0 standing, 1 at full sprint
  var grounded = P.onGround && P.mode === 'walk' && P.ko <= 0;
  var want = grounded && P.slide <= 0 && (P.moving || spd > 0.3) ? clamp(0.3 + spd / WALK_SP, 0, 1) : 0;
  gait.amt = lerp(gait.amt, want, Math.min(1, dt * 7));
  var g = gait.amt;
  if (grounded && g > 0.02 && P.slide <= 0) {
    var strideLen = clamp(0.55 + spd * 0.16, 0.85, 1.8);                    // metres per step, longer as he speeds up
    P.phase += dt * Math.PI * Math.max(spd, g * 1.4) / strideLen;
  }
  var accel = dt > 0.001 ? clamp((spd - gait.prevSpd) / dt, -14, 14) : 0; gait.prevSpd = spd;
  gait.accel = lerp(gait.accel, accel, Math.min(1, dt * 6));
  var headRate = 0;
  if (gait.headInit && dt > 0.001) headRate = clamp(angWrap(P.heading - gait.prevHead) / dt, -6, 6);
  gait.prevHead = P.heading; gait.headInit = true;
  gait.bank = lerp(gait.bank, clamp(headRate * 0.05, -0.3, 0.3) * g, Math.min(1, dt * 7));   // lean into the turn
  gait.lean = lerp(gait.lean, (0.05 + 0.16 * sn) * g + clamp(gait.accel * 0.011, -0.07, 0.13), Math.min(1, dt * 6));
  var ph = P.phase;
  /* ---- root: flips, slides, crouch, dance, KO, turn bank, hip sway ---- */
  if (P.flip > 0) { P.flip = Math.max(0, P.flip - dt); var k = 1 - P.flip / 0.62; inner.rotation.x = -P.flipDir * k * Math.PI * 2; inner.position.y = 0.7 * Math.sin(k * Math.PI) * 0; }
  else inner.rotation.x = lerp(inner.rotation.x, P.slide > 0 ? -0.9 : 0, 0.3);
  inner.position.y = P.slide > 0 ? -0.35 : (P.mode === 'ride' && (P.rideKind === 'bike' || P.rideKind === 'superbike') ? -0.3 : 0);
  inner.position.x = Math.sin(ph) * 0.035 * g;                              // weight shifts from foot to foot
  var act = P.act, actK = act ? 1 - act.t / act.dur : 0;   // emote progress 0..1
  if (act && act.id === 'spin') inner.rotation.y = actK * Math.PI * 4;
  else inner.rotation.y = lerp(inner.rotation.y, 0, 0.3);
  if (P.ko > 0) { inner.rotation.z = lerp(inner.rotation.z, Math.PI / 2, 0.2); } else inner.rotation.z = lerp(inner.rotation.z, P.mode === 'ride' ? -(P.rideLean || 0) * 0.55 : gait.bank, 0.25);
  if (P.sitT > 0) { inner.rotation.x = lerp(inner.rotation.x, -1.05, 0.3); inner.position.y = -0.42; return; }   // sat down hard by Grumble's mallet
  inner.position.x = Math.sin(ph) * 0.035 * g;                              // weight shifts from foot to foot
  if (!AVP) return;
  var p = AVP.p, air = !P.onGround && P.mode === 'walk', ride = P.mode === 'dog';
  var crouchK = P.crouch ? 0.7 : 0;
  /* ---- legs ---- */
  var amp = (0.38 + 0.55 * sn) * g;
  var swL = dwell(Math.sin(ph)) * amp, swR = dwell(Math.sin(ph + Math.PI)) * amp;
  var kneeAmp = (0.55 + 0.8 * sn) * g;
  var liftL = Math.pow(Math.max(0, Math.cos(ph)), 1.25), liftR = Math.pow(Math.max(0, -Math.cos(ph)), 1.25);
  var thL, thR, knL, knR;
  if (ride) { thL = thR = -1.3; knL = knR = 1.4; }
  else if (P.slide > 0) { thL = -1.15; thR = 0.75; knL = 0.15; knR = 1.5; }   // front leg stretched out, back leg tucked
  else if (air) { thL = -0.9; thR = -0.5; knL = 1.3; knR = 0.8; }
  else {
    thL = swL - crouchK; thR = swR - crouchK;
    knL = liftL * kneeAmp + Math.max(0, -Math.cos(ph)) * 0.06 * g + crouchK * 1.6;
    knR = liftR * kneeAmp + Math.max(0, Math.cos(ph)) * 0.06 * g + crouchK * 1.6;
  }
  set(p.thighL, 'x', thL, 0.4); set(p.thighR, 'x', thR, 0.4);
  set(p.kneeL, 'x', knL, 0.45); set(p.kneeR, 'x', knR, 0.45);
  /* ---- arms: counter-swing, elbows pump with speed ---- */
  var aimArm = holdingGun() ? (CAM.aim > 0.5 ? -1.45 : -0.9) : null;
  var held = !!HELD, atk = P.attack > 0 ? Math.sin((1 - P.attack / 0.3) * Math.PI) : 0;
  var armK = (0.55 + 0.45 * sn) * g, idleSway = 0.03 * Math.sin(t * 1.3) * (1 - g);
  var shL = held ? -2.8 : air ? -2.2 : swR * armK + idleSway;
  var shR = held ? -2.8 : aimArm != null ? aimArm : air ? -2.2 : swL * armK + idleSway;
  if (atk) { if (P.attackArm > 0) shR = -1.5 * atk - 0.1; else shL = -1.5 * atk - 0.1; }
  if (P.kick > 0) { var kk = Math.sin((1 - P.kick / 0.3) * Math.PI); set(p.thighR, 'x', -2.1 * kk, 0.6); set(p.kneeR, 'x', 0.45 * kk, 0.6); set(p.spine, 'z', 0.25 * kk, 0.4); }
  if (P.throwT > 0) shR = shL = -2.6 + (1 - P.throwT / 0.35) * 3.2;
  if (act) {
    var b1 = Math.sin(t * 10), b2 = Math.sin(t * 10 + Math.PI), snap = Math.round(Math.sin(t * 6));
    if (act.id === 'point') { shR = -1.5 + Math.sin(t * 14) * 0.08; shL = -0.2; }        // point at them, shaking with laughter
    else if (act.id === 'catch') { shL = -1.9 + b1 * 0.35; shR = -1.9 + b2 * 0.35; }      // beckoning "come and get me"
    else if (act.id === 'chicken') { shL = -0.5; shR = -0.5; }                            // wings come from the elbows below
    else if (act.id === 'raspberry') { shL = -2.9; shR = -2.9; }                          // hands up by the ears
    else if (act.id === 'robot') { shL = -1.2 + snap * 0.7; shR = -1.2 - snap * 0.7; }    // stiff, snapping angles
    else if (act.id === 'swing') { shL = -1.1 + b1 * 0.9; shR = -1.1 + b1 * 0.9; }        // both arms swing side to side
    else if (act.id === 'spin') { shL = -2.6 + Math.sin(t * 12) * 0.6; shR = -2.6 - Math.sin(t * 12) * 0.6; }
    else if (act.id === 'moonwalk') { shL = 0.25 * Math.sin(t * 3.2); shR = -0.25 * Math.sin(t * 3.2); }
  }
  if (P.ko > 0) { shL = shR = -1.6; }
  set(p.shoulderL, 'x', shL, 0.45); set(p.shoulderR, 'x', shR, 0.45);
  var elb = 0.18 + (0.3 + 0.75 * sn) * g;                                   // relaxed forearms walking, pumped up at a sprint
  set(p.elbowL, 'x', held ? -0.4 : -elb, 0.4);
  set(p.elbowR, 'x', aimArm != null ? -0.2 : held ? -0.4 : -elb, 0.4);
  if (act) {
    // emote-only joints: flapping elbows, shoulder sway, legwork, head tricks
    if (act.id === 'chicken') {
      set(p.elbowL, 'x', -1.9 + Math.sin(t * 16) * 0.5, 0.6); set(p.elbowR, 'x', -1.9 - Math.sin(t * 16) * 0.5, 0.6);
      set(p.shoulderL, 'z', 0.9 + Math.sin(t * 16) * 0.35, 0.5); set(p.shoulderR, 'z', -0.9 - Math.sin(t * 16) * 0.35, 0.5);
      set(p.kneeL, 'x', 0.9 + Math.sin(t * 16) * 0.25, 0.5); set(p.kneeR, 'x', 0.9 - Math.sin(t * 16) * 0.25, 0.5);
    } else if (act.id === 'robot') {
      set(p.elbowL, 'x', Math.round(Math.sin(t * 6 + 1)) * -0.9, 0.9); set(p.elbowR, 'x', Math.round(Math.cos(t * 6)) * -0.9, 0.9);
      var rk = Math.round(Math.sin(t * 6)) * 0.3;
      set(p.thighL, 'x', rk, 0.5); set(p.thighR, 'x', -rk, 0.5);
    } else if (act.id === 'swing') {
      set(p.shoulderL, 'z', 0.55 * Math.sin(t * 10), 0.5); set(p.shoulderR, 'z', 0.55 * Math.sin(t * 10), 0.5);
      var sk = Math.sin(t * 10) * 0.3;
      set(p.thighL, 'x', sk, 0.5); set(p.thighR, 'x', -sk, 0.5); set(p.kneeL, 'x', Math.abs(sk) * 0.8, 0.5); set(p.kneeR, 'x', Math.abs(sk) * 0.8, 0.5);
    } else if (act.id === 'moonwalk') {
      var mw = Math.sin(t * 3.2);
      set(p.thighL, 'x', mw * 0.45, 0.4); set(p.thighR, 'x', -mw * 0.45, 0.4);
      set(p.kneeL, 'x', Math.max(0, -mw) * 0.7, 0.4); set(p.kneeR, 'x', Math.max(0, mw) * 0.7, 0.4);
    } else if (act.id === 'catch') {
      set(p.kneeL, 'x', 0.35 + Math.sin(t * 10) * 0.15, 0.5); set(p.kneeR, 'x', 0.35 - Math.sin(t * 10) * 0.15, 0.5);
    } else if (act.id === 'raspberry') { set(p.elbowL, 'x', -0.5, 0.5); set(p.elbowR, 'x', -0.5, 0.5); }
  } else { set(p.shoulderL, 'z', 0, 0.25); set(p.shoulderR, 'z', 0, 0.25); }
  /* ---- spine + head: speed/accel lean, a share of the bank, breathing ---- */
  set(p.spine, 'x', gait.lean + crouchK * 0.35 + 0.012 * Math.sin(t * 1.3), 0.3);
  set(p.spine, 'z', gait.bank * 0.55, 0.3);
  /* rides expansion: per-ride poses (applied last so they win the lerp) */
  if (P.mode === 'ride') {
    var rp2 = P.ridePhase || 0, rkind = P.rideKind;
    if (rkind === 'bike') {
      set(p.thighL, 'x', -1.25 + Math.sin(rp2) * 0.32, 0.5); set(p.thighR, 'x', -1.25 - Math.sin(rp2) * 0.32, 0.5);
      set(p.kneeL, 'x', 1.25 - Math.sin(rp2) * 0.3, 0.5); set(p.kneeR, 'x', 1.25 + Math.sin(rp2) * 0.3, 0.5);
      set(p.shoulderL, 'x', -0.55, 0.4); set(p.shoulderR, 'x', -0.55, 0.4);
      set(p.elbowL, 'x', -0.5, 0.4); set(p.elbowR, 'x', -0.5, 0.4);
    } else if (rkind === 'blades') {
      var sc2 = Math.sin(rp2) * 0.55;
      set(p.thighL, 'x', sc2 - 0.08, 0.45); set(p.thighR, 'x', -sc2 - 0.08, 0.45);
      set(p.kneeL, 'x', 0.35 + Math.max(0, -sc2) * 0.5, 0.45); set(p.kneeR, 'x', 0.35 + Math.max(0, sc2) * 0.5, 0.45);
      set(p.shoulderL, 'x', -sc2 * 0.7, 0.4); set(p.shoulderR, 'x', sc2 * 0.7, 0.4);
    } else {
      var pushPose = (P.ridePush || 0) > 0;
      set(p.thighL, 'x', -0.18, 0.45); set(p.thighR, 'x', pushPose ? 0.95 : 0.3, 0.45);
      set(p.kneeL, 'x', 0.5, 0.45); set(p.kneeR, 'x', pushPose ? 0.15 : 0.55, 0.45);
      set(p.shoulderL, 'x', pushPose ? 0.5 : 0.1, 0.4); set(p.shoulderR, 'x', pushPose ? -0.4 : -0.1, 0.4);
    }
  }
  if (p.head) p.head.rotation.y = (P.moving && g > 0.3) || aimArm != null ? 0 : 0.15 * Math.sin(t * 0.4);
  if (act && p.head) {
    if (act.id === 'raspberry') p.head.rotation.y = Math.sin(t * 18) * 0.4;
    else if (act.id === 'point') p.head.rotation.x = Math.sin(t * 14) * 0.12;
    else if (act.id === 'robot') p.head.rotation.y = Math.round(Math.sin(t * 3)) * 0.5;
  }
  var actBob = act ? (act.id === 'spin' || act.id === 'swing' || act.id === 'catch' || act.id === 'chicken' ? Math.abs(Math.sin(t * 10)) * 0.06 : 0) : 0;
  AVP.model.position.y = AV_BASE + Math.abs(Math.sin(ph)) * (0.03 + 0.05 * sn) * g + actBob;}
function set(o, ax, v, k) { if (o) o.rotation[ax] = lerp(o.rotation[ax], v, k); }

/* ================= ground + collision ================= */
function groundY(x, z) {
  /* WORLD3 interiors: the room lot under the city has its own floor. */
  if (WORLD3) { var w3g = WORLD3.groundOverride(x, z); if (w3g != null) return w3g; }
  /* Rolled curb (rides expansion): the old rule popped a full 0.15 m step
     the instant you crossed a block edge — that was the jitter/step feel on
     foot, on rides and in cars. The curb now blends over 1.1 m centred on
     the edge, and the outskirts terrain height joins the same rule. */
  var i = clamp(Math.round(x / JL.PITCH + (JL.N - 1) / 2), 0, JL.N - 1), j = clamp(Math.round(z / JL.PITCH + (JL.N - 1) / 2), 0, JL.N - 1);
  var dx = Math.abs(x - JL.blockCenter(i)), dz = Math.abs(z - JL.blockCenter(j));
  var edge = Math.min(JL.BLOCK_HALF - dx, JL.BLOCK_HALF - dz);   // >0 inside the block, <0 on the road
  var curb = JL.CURB_H * clamp((edge + 0.55) / 1.1, 0, 1);
  return Math.max(curb, JL.terrainHeight(x, z));
}
/* standing height at (x,z) for something whose feet are at y: roofs count when you're above them */
function groundAt(x, z, y) {
  var g = groundY(x, z);
  for (var k = 0; k < nearSolids.length; k++) {
    var s = nearSolids[k];
    if (Math.abs(x - s.x) < s.hw && Math.abs(z - s.z) < s.hd && y >= s.h - 0.45 && s.h > g) g = s.h;
  }
  // skate ramp surfaces (rides expansion): rideable curves above the pad
  var F = JL.skateParkFeatures();
  for (var ri = 0; ri < F.ramps.length; ri++) {
    var rh = JL.rampHeightAt(F.ramps[ri], x, z);
    if (rh >= 0) { var ry = F.padH + rh; if (y >= ry - 0.5 && ry > g) g = ry; }
  }
  return g;
}
function pushOut(o, r, list, y) {
  var hit = false; list = list || nearSolids;
  for (var k = 0; k < list.length; k++) {
    var s = list[k]; if (y != null && y >= s.h - 0.4) continue;
    /* WORLD3: underground (inside a room) only the room's own walls collide */
    if (y != null && y < -40 && (!s.id || s.id.indexOf('in:') !== 0)) continue;
    var dx = o.x - s.x, dz = o.z - s.z, ox = s.hw + r - Math.abs(dx), oz = s.hd + r - Math.abs(dz);
    if (ox > 0 && oz > 0) { hit = true; if (ox < oz) o.x += ox * (dx < 0 ? -1 : 1); else o.z += oz * (dz < 0 ? -1 : 1); }
  }
  var B = JL.PLAY_BOUND || (JL.HALF + 78); o.x = clamp(o.x, -B, B); o.z = clamp(o.z, -B, B);   // ring road + hills are play space now (rides expansion); WORLD3 widens the bound for the airport/forest/track
  return hit;
}
var nearSolids = [], nearAt = -9, nearX = 1e9, nearZ = 1e9;
function refreshNear(x, z) { nearX = x; nearZ = z; nearSolids = SOLIDS.filter(function (s) { return Math.abs(s.x - x) < s.hw + 40 && Math.abs(s.z - z) < s.hd + 40; }); }
function maybeRefresh(x, z) { if (elapsed - nearAt > 0.4 || Math.abs(x - nearX) > 12 || Math.abs(z - nearZ) > 12) { refreshNear(x, z); nearAt = elapsed; } }

/* ================= cars ================= */
var CAR = null, C = { x: 0, z: 0, heading: 0, speed: 0, steer: 0, wheelRot: 0, thr: 0, brk: false, lightsOn: true }, headLight, SKINS = [];
var CAR_OTHERS = [];   // QA2 FIX-3: reusable scratch slots for driveStep car-vs-car checks (no per-frame allocation)
var TRAFFIC = [], PARKED = [];
var CAR_GEO = null, VAN_GEO = null;
function newCar(kind, skin, player) {
  var g, mats = carMaterials(new T.Color(skin && skin.base || '#ff5a5a').getHex(), !!player);
  if (kind === 'van' && makeVan) { VAN_GEO = VAN_GEO || vanGeometries(); g = makeVan(VAN_GEO, mats); }
  else { CAR_GEO = CAR_GEO || carGeometries(); g = makeCar(CAR_GEO, mats); }
  if (skin) try { applySkin(g, skin); } catch (e) {}
  g.traverse(function (o) { if (o.isMesh) o.castShadow = QUALITY !== 'low'; });
  g.userData.kind = kind; g.userData.skin = skin;
  return g;
}
function initCars() {
  SKINS = carSkins();
  var mine = SKINS.filter(function (s) { return /flame/i.test(s.name); })[0] || SKINS[0];
  CAR = newCar('car', mine, true); scene.add(CAR);
  var parked = ssGet('jcity.car', null);
  if (parked && isFinite(parked.x) && Math.abs(parked.x) < 400) { C.x = parked.x; C.z = parked.z; C.heading = parked.h; }
  else { C.x = 7; C.z = JL.roadCoord(4) - 5.9; C.heading = -Math.PI / 2; }
  addHeadlight(CAR);
  // traffic: every car a different skin
  var n = QUALITY === 'high' ? 14 : QUALITY === 'medium' ? 10 : 7, r = JL.rng(2024);
  for (var i = 0; i < n; i++) {
    var a = JL.nodeId(1 + Math.floor(r() * (JL.N - 1)), 1 + Math.floor(r() * (JL.N - 1))), nb = JL.neighbors(a), b = nb[Math.floor(r() * nb.length)];
    var skin = SKINS[(i + 1) % SKINS.length], kind = i % 4 === 3 ? 'van' : 'car';
    var g = newCar(kind, skin, false); scene.add(g);
    TRAFFIC.push({ a: a, b: b, t: 14 + r() * 55, speed: 6, max: 9 + r() * 4, turn: null, x: 0, z: 0, h: 0, bump: 0, g: g, wheelRot: 0 });
  }
}
function addHeadlight(g) {
  if (headLight) { headLight.parent && headLight.parent.remove(headLight); headLight.target.parent && headLight.target.parent.remove(headLight.target); }
  headLight = new T.SpotLight(0xfff4dd, (SKY ? SKY.nightK() : TODS[TOD_NAME].night) * 60, 70, 0.5, 0.5, 1.3); headLight.position.set(0, 0.8, 2.2); g.add(headLight);
  var tgt = new T.Object3D(); tgt.position.set(0, 0, 14); g.add(tgt); headLight.target = tgt;
  applyLights();
}
function applyLights() {
  if (headLight) headLight.intensity = C.lightsOn ? (SKY ? SKY.nightK() : TODS[TOD_NAME].night) * 60 : 0;
  if (CAR && CAR.userData.mats && CAR.userData.mats.head) CAR.userData.mats.head.emissiveIntensity = C.lightsOn ? 0.5 + TODS[TOD_NAME].night * 2.5 : 0.05;
}
function toggleLights() {
  C.lightsOn = !C.lightsOn;
  applyLights();
  AUDIO.sfx('ui', { vol: 0.3 });
  toast(C.lightsOn ? 'Headlights on' : 'Headlights off');
}
function seg(a, b) { var A = JL.nodePos(a), B = JL.nodePos(b), dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z); return { A: A, B: B, dx: dx, dz: dz, rx: -dz, rz: dx }; }
function trafficStep(dt) {
  var R = JL.ROAD_W / 2, LO = JL.LANE_OFF, PITCH = JL.PITCH;
  for (var i = 0; i < TRAFFIC.length; i++) {
    var c = TRAFFIC[i];
    /* world2: a claimed car is pulling over for Jadon. The take itself is
       deferred to the frame loop (TAKE_PENDING) so TRAFFIC is never spliced
       mid-step; walking away, getting in something else, or 8 s on the clock
       cancels it and the driver just drives on. */
    if (c.claim) {
      c.claimT = (c.claimT || 0) + dt;
      if (P.mode !== 'walk' || Math.hypot(P.pos.x - c.x, P.pos.z - c.z) > 10 || c.claimT > 8) c.claim = false;
      else if (c.speed < 0.3 && !c.turn) { c.claim = false; TAKE_PENDING = c; }
    }
    if (c.turn) {
      var tu = c.turn; tu.u += c.speed * dt / tu.len;
      if (tu.u >= 1) { c.a = tu.b; c.b = tu.c; c.t = R + 1.5; c.turn = null; }
      else {
        var u = tu.u, v = 1 - u;
        c.x = v * v * tu.p0.x + 2 * v * u * tu.p1.x + u * u * tu.p2.x; c.z = v * v * tu.p0.z + 2 * v * u * tu.p1.z + u * u * tu.p2.z;
        var dxu = 2 * v * (tu.p1.x - tu.p0.x) + 2 * u * (tu.p2.x - tu.p1.x), dzu = 2 * v * (tu.p1.z - tu.p0.z) + 2 * u * (tu.p2.z - tu.p1.z);
        c.h = Math.atan2(dxu, dzu); c.speed = Math.min(c.speed, 7);
      }
    }
    if (!c.turn) {
      var s = seg(c.a, c.b), target = c.max, stopAt = PITCH - (R + 4.6), dist = stopAt - c.t;
      var st = signalState(elapsed, s.dx === 0 ? 'ns' : 'ew');
      if (dist > -0.5 && dist < 40 && (st === 'r' || (st === 'y' && dist > 7))) target = Math.min(target, Math.max(0, dist - 0.4) * 0.8);
      for (var k = 0; k < TRAFFIC.length; k++) {
        var o = TRAFFIC[k]; if (o === c) continue;
        var gap = Infinity;
        if (!o.turn && o.a === c.a && o.b === c.b && o.t > c.t) gap = o.t - c.t - 5.6;
        else if (o.turn && o.turn.a === c.a && o.turn.b === c.b) gap = (PITCH - R - 1.5) - c.t + o.turn.u * o.turn.len - 5.6;
        if (gap < 30) target = Math.min(target, Math.max(0, gap - 1) * 0.9);
      }
      var obs = [[C.x, C.z, 5.4], [P.mode !== 'drive' && P.pos.y < 3 ? P.pos.x : 1e9, P.pos.z, 3.2]];
      for (var q = 0; q < PARKED.length; q++) obs.push([PARKED[q].x, PARKED[q].z, 5.4]);
      for (var ob = 0; ob < obs.length; ob++) {
        var rx = obs[ob][0] - c.x, rz = obs[ob][1] - c.z, fwd = rx * s.dx + rz * s.dz, lat = rx * s.rx + rz * s.rz;
        if (fwd > 0 && fwd < 18 && Math.abs(lat) < 2.6) target = Math.min(target, Math.max(0, fwd - obs[ob][2]) * 0.9);
      }
      if (c.claim) target = 0;   // world2: claimed cars brake to a stop, wherever they are
      if (c.bump > 0) { c.bump -= dt; target = 0; }
      c.speed += clamp(target - c.speed, -16 * dt, 3.2 * dt); if (c.speed < 0) c.speed = 0;
      c.t += c.speed * dt;
      c.x = s.A.x + s.dx * c.t + s.rx * LO; c.z = s.A.z + s.dz * c.t + s.rz * LO; c.h = Math.atan2(s.dx, s.dz);
      if (c.t >= PITCH - (R + 1.5)) {
        var nb = JL.neighbors(c.b).filter(function (n) { return n !== c.a; }), rr = Math.random();
        var straight = nb.filter(function (n) { var q2 = seg(c.b, n); return q2.dx === s.dx && q2.dz === s.dz; });
        var next = straight.length && rr < 0.55 ? straight[0] : nb[Math.floor(Math.random() * nb.length)];
        if (next == null) next = c.a;
        var s2 = seg(c.b, next);
        var p0 = { x: c.x, z: c.z }, p2 = { x: s2.A.x + s2.dx * (R + 1.5) + s2.rx * LO, z: s2.A.z + s2.dz * (R + 1.5) + s2.rz * LO };
        var p1 = (s.dx === s2.dx && s.dz === s2.dz) ? { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 } : (s.dx !== 0 ? { x: p2.x, z: p0.z } : { x: p0.x, z: p2.z });
        if (s.dx === -s2.dx && s.dz === -s2.dz) p1 = { x: s.B.x + s.dx * 4, z: s.B.z + s.dz * 4 };
        var len = (Math.hypot(p1.x - p0.x, p1.z - p0.z) + Math.hypot(p2.x - p1.x, p2.z - p1.z)) * 0.85 + 0.5;
        c.turn = { a: c.a, b: c.b, c: next, p0: p0, p1: p1, p2: p2, u: 0, len: len };
      }
    }
    c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.h;
    c.wheelRot += c.speed * dt / 0.34;
    var wl = c.g.userData.wheels; if (wl) for (var w = 0; w < wl.length; w++) if (wl[w].userData.spin) wl[w].userData.spin.rotation.x = c.wheelRot;
    var m = c.g.userData.mats; if (m) { var nk2 = SKY ? SKY.nightK() : TODS[TOD_NAME].night; if (m.tail) m.tail.emissiveIntensity = 0.6 + nk2 * 1.2; if (m.head) m.head.emissiveIntensity = 0.5 + nk2 * 2.5; }
    // cars bump people out of the road (cartoon boing)
    if (c.speed > 3 && PEDS && elapsed - (c.pedAt || 0) > 0.4) {
      var pd = PEDS.nearest(c.g.position, 2.4); if (pd && pd.state !== 'flying') { c.pedAt = elapsed; PEDS.shockwave(c.g.position, 2.6, 0.5); }
    }
  }
}
function carBoxes(x, z, h) { var side = Math.abs(Math.sin(h)) > 0.7; return { x: x, z: z, hw: side ? 2.3 : 0.95, hd: side ? 0.95 : 2.3, h: 1.45 }; }
var CAR_HIT_AT = -9;
var DRIVE_SPEC = { maxF: null, maxR: null, acc: null, steerK: null, turbo: null, boostMax: null, grip: 1 };   /* LIVING SKY: scratch spec so grip reaches stepCar with zero per-frame allocation */
function driveStep(dt, inp) {
  var thr = clamp(inp.moveY, -1, 1), st = clamp(-inp.moveX, -1, 1), brk = inp.crouchHeld || inp.aimHeld;
  if (inp.fireHeld) thr = Math.max(thr, 1);
  if (LEAGUE && LEAGUE.locksInput()) { thr = 0; st = 0; brk = true; }   /* DADSUMMON PIECE: league countdown holds every car on the grid */
  // turbo (turbo cars only): drains the boost meter, which refills while you drive
  var turboCar = !!(CAR && CAR.userData.skin && CAR.userData.skin.turbo);
  var boosting = !!(inp.boost && turboCar && thr > 0 && P.boost > 1);
  if (boosting && !driveStep.wasBoost) AUDIO.sfx('turbo', { vol: 0.5 });   /* SOUND piece: boost engage pass-by */
  driveStep.wasBoost = boosting;
  if (inp.handbrakeHeld && Math.abs(C.speed) > 8) { driveStep.skidT = (driveStep.skidT || 0) - dt; if (driveStep.skidT <= 0) { driveStep.skidT = 0.45; AUDIO.sfx('skid', { vol: 0.35 }); } }   /* SOUND piece: handbrake drift */
  if (boosting) P.boost = Math.max(0, P.boost - 26 * dt);
  else P.boost = Math.min(100, P.boost + (Math.abs(C.speed) > 2 ? 7 : 3.5) * dt);
  if (boosting && !CINE_BOOST_WAS && CINE) CINE.moment('turboLaunch');   // CUTSCENES: first-ever turbo launch gets a film
  CINE_BOOST_WAS = boosting;
  var vspec = CAR.userData.spec || null;   // missions piece: per-vehicle physics + turbo
  /* LIVING SKY grip: on wet/snowy streets the vehicle spec is copied
     into the scratch DRIVE_SPEC with grip attached; dry streets pass
     the original spec through untouched (identical handling). */
  var grip = SKY ? SKY.gripFactor() : 1, dspec = vspec;
  if (grip < 1) {
    DRIVE_SPEC.maxF = vspec ? vspec.maxF : null; DRIVE_SPEC.maxR = vspec ? vspec.maxR : null;
    DRIVE_SPEC.acc = vspec ? vspec.acc : null; DRIVE_SPEC.steerK = vspec ? vspec.steerK : null;
    DRIVE_SPEC.turbo = vspec ? vspec.turbo : null; DRIVE_SPEC.boostMax = vspec ? vspec.boostMax : null;
    DRIVE_SPEC.grip = grip; dspec = DRIVE_SPEC;
  }
  stepCar(C, { throttle: thr, steer: st, brake: brk, boost: boosting, handbrake: !!inp.handbrakeHeld, turbo: !!inp.sprint }, dt, dspec);
  if (vspec && vspec.bounce) {             // Bouncealot: hop on the jump button
    if (inp.jump && !(C.hopY > 0)) C.hopV = 7;
    if (C.hopV || C.hopY > 0) { C.hopV = (C.hopV || 0) - 22 * dt; C.hopY = Math.max(0, (C.hopY || 0) + (C.hopV || 0) * dt); if (C.hopY <= 0) C.hopV = 0; }
  }
  if (CAR.userData.vehId === 'ducky' && LM.park) {   // Ducky Boat-Car floats on the park fountain pool
    var fdx = C.x - LM.park.x, fdz = C.z - LM.park.z;
    C.floatBob = (fdx * fdx + fdz * fdz) < 49;
    if (C.floatBob) C.speed *= Math.pow(0.35, dt);
  } else C.floatBob = false;
  maybeRefresh(C.x, C.z);
  var fx = Math.sin(C.heading), fz = Math.cos(C.heading), hit = false;
  for (var oi = -1; oi <= 1; oi++) {
    var off = oi * 1.4, c = { x: C.x + fx * off, z: C.z + fz * off };
    if (pushOut(c, 1.0, nearSolids)) { hit = true; C.x += c.x - (C.x + fx * off); C.z += c.z - (C.z + fz * off); }
  }
  /* QA2 FIX-3: stepCar runs every frame while driving — reuse scratch
     slots/vectors instead of map/concat + fresh Vector3 allocations. */
  var nOthers = 0;
  for (var ti = 0; ti < TRAFFIC.length; ti++) { var ts = CAR_OTHERS[nOthers] || (CAR_OTHERS[nOthers] = {}); ts.x = TRAFFIC[ti].x; ts.z = TRAFFIC[ti].z; ts.t = TRAFFIC[ti]; nOthers++; }
  for (var pi = 0; pi < PARKED.length; pi++) { var ps = CAR_OTHERS[nOthers] || (CAR_OTHERS[nOthers] = {}); ps.x = PARKED[pi].x; ps.z = PARKED[pi].z; ps.t = null; nOthers++; }
  for (var k = 0; k < nOthers; k++) {
    var o = CAR_OTHERS[k], dx = C.x - o.x, dz = C.z - o.z, d = Math.hypot(dx, dz);
    if (d < 4.2 && d > 0.01) { hit = true; var kk = (4.2 - d) / d; C.x += dx * kk * 0.7; C.z += dz * kk * 0.7; if (o.t) o.t.bump = 1.2; }
  }
  if (hit) { if (Math.abs(C.speed) > 4 && elapsed - CAR_HIT_AT > 0.5) { CAR_HIT_AT = elapsed; if (Math.abs(C.speed) > 9) CAM.shake = Math.min(0.8, Math.abs(C.speed) / 26); AUDIO.sfx('crash', { vol: Math.min(1, Math.abs(C.speed) / 15) }); INPUT.rumble(0.8, 0.5, 220); if (FEEL) FEEL.impact(Math.min(0.85, Math.abs(C.speed) / 22)); } C.speed *= -0.16; }
  if (Math.abs(C.speed) > 4 && PEDS) { tmpV.set(C.x, 0, C.z); var pd = PEDS.nearest(tmpV, 2.6); if (pd && pd.state !== 'flying') { tmpV2.set(C.x - fx * 2, 0, C.z - fz * 2); PEDS.shockwave(tmpV2, 3, Math.min(1.5, Math.abs(C.speed) / 12)); } }
  if (inp.horn) AUDIO.horn();
  C.thr = thr; C.brk = brk || (thr < 0 && C.speed > 0.5);
  P.pos.set(C.x, 0.4, C.z);
}
function syncCar() {
  /* rides expansion: cars follow the real ground now (rolled curbs + hills)
     with a gentle body pitch/roll from the slope, instead of the old flat
     60%-of-curb fudge */
  var cy = groundY(C.x, C.z);
  if (C.floatBob) cy = JL.CURB_H + 0.5 + Math.sin(elapsed * 2.2) * 0.06;   // Ducky floating (missions piece)
  CAR.position.set(C.x, cy + (C.hopY || 0), C.z); CAR.rotation.order = 'YXZ'; CAR.rotation.y = C.heading;
  if (C.floatBob) { CAR.rotation.x = 0; CAR.rotation.z = 0; }
  else {
    var fx2 = Math.sin(C.heading), fz2 = Math.cos(C.heading);
    var gF = groundY(C.x + fx2 * 2, C.z + fz2 * 2), gR = groundY(C.x - fz2, C.z + fx2), gL = groundY(C.x + fz2, C.z - fx2);
    CAR.rotation.x = clamp(Math.atan2(cy - gF, 2), -0.3, 0.3);
    CAR.rotation.z = clamp(Math.atan2(gL - gR, 2), -0.3, 0.3);
  }
  var ud = CAR.userData;
  ud.wheels.forEach(function (w) { if (w.userData.spin) w.userData.spin.rotation.x = C.wheelRot; if (w.userData.front) w.rotation.y = C.steer; });
  if (ud.body) {
    ud.body.rotation.x = lerp(ud.body.rotation.x, clamp(-(C.thr || 0) * 0.012 + (C.brk ? 0.02 : 0), -0.03, 0.03), 0.1);
    ud.body.rotation.z = lerp(ud.body.rotation.z, clamp(C.steer * C.speed * 0.0025, -0.04, 0.04), 0.1);
  }
  if (ud.mats && ud.mats.tail) ud.mats.tail.emissiveIntensity = (C.brk ? 2.6 : 1.0) + TODS[TOD_NAME].night * 0.8;
}
function nearestCar(x, z, r) {
  var best = null, bd = r;
  var dm = Math.hypot(x - C.x, z - C.z); if (dm < bd) { bd = dm; best = { kind: 'mine' }; }
  /* world2: EVERY car is takeable — traffic cars no longer need to be stopped
     first (a moving one gets claimed and its driver pulls over, see
     claimTrafficCar), and the world's street-parked cars are real cars too */
  TRAFFIC.forEach(function (t) { var d = Math.hypot(x - t.x, z - t.z); if (d < bd) { bd = d; best = { kind: 'traffic', t: t }; } });
  PARKED.forEach(function (p) { var d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; best = { kind: 'parked', p: p }; } });
  var sp = WORLD && WORLD.parkedCars && WORLD.parkedCars.spots;
  if (sp) for (var i = 0; i < sp.length; i++) { var s = sp[i]; if (s.taken) continue; var dx = x - s.x, dz = z - s.z; if (Math.abs(dx) > bd || Math.abs(dz) > bd) continue; var d2 = Math.sqrt(dx * dx + dz * dz); if (d2 < bd) { bd = d2; best = { kind: 'street', s: s, i: i }; } }
  return best;
}
/* world2: taking a MOVING traffic car — Jadon flags it down, the driver
   pulls over (trafficStep brakes it), hops out with a line, and the take
   completes. Borrowing, never stealing: it's a joke, the driver is fine. */
var CLAIM_LINES = ['Okay okay, stopping!', 'Whoa! You want THIS car?', 'Pulling over, pulling over!', 'A kid? Flagging me down? Okay!'];
var DRIVER_LINES = ['Hey! …okay, it IS a cool car.', 'Wait, that is my— oh, fine. I love walking.', 'You have great taste in cars. It was MY taste first, but okay.', 'Okay! But she likes the fancy gas. Premium. Only premium.', 'Take good care of her! I will just jog. I love jogging now.'];
var TAKE_PENDING = null, TAKE_RESPAWN = [];
function claimTrafficCar(t) {
  if (t.claim) return;
  t.claim = true; t.claimT = 0;
  if (AUDIO.horn) AUDIO.horn();
  bubble(new T.Vector3(t.x, 1.9, t.z), CLAIM_LINES[(Math.random() * CLAIM_LINES.length) | 0], 1700);
  toast('The driver is pulling over…');
}
function driverOut(src) {
  AUDIO.sfx('door');
  var line = DRIVER_LINES[(Math.random() * DRIVER_LINES.length) | 0];
  var dx = src.x + Math.cos(src.h) * 1.7, dz = src.z - Math.sin(src.h) * 1.7;   // driver-side door (same side exitCar uses)
  var ped = (PEDS && PEDS.nearest) ? PEDS.nearest(new T.Vector3(src.x, 0, src.z), 14) : null;
  if (ped && PEDS.placeAt) { PEDS.placeAt(ped, dx, dz); bubble(new T.Vector3(dx, 1.75, dz), line, 2800); }
  else bubble(new T.Vector3(src.x, 1.9, src.z), line, 2800);
}
/* world2: a street-parked car becomes a real drivable group: hide its
   instanced stand-in, free its collision box (the real group brings its
   own via PARKED/CAR), and build it with its street colour. */
function skinForHex(hex) {
  var want = ('#' + ('000000' + (hex >>> 0).toString(16)).slice(-6)).toLowerCase();
  for (var i = 0; i < SKINS.length; i++) { if ((SKINS[i].base || '').toLowerCase() === want) return SKINS[i]; }
  return { name: 'Shiny', base: want };   // reads right in the take toast: "Hopped in the Shiny car!"
}
function buildStreetCarSrc(which) {
  var s = which.s;
  s.taken = true;
  if (WORLD.parkedCars) WORLD.parkedCars.hide(which.i);
  for (var i = SOLIDS.length - 1; i >= 0; i--) { var so = SOLIDS[i]; if (so.id === 'car' && Math.abs(so.x - s.x) < 0.01 && Math.abs(so.z - s.z) < 0.01) { SOLIDS.splice(i, 1); break; } }
  refreshNear(P.pos.x, P.pos.z);
  var g = newCar('car', skinForHex(s.color), false);
  scene.add(g);
  g.position.set(s.x, groundY(s.x, s.z) * 0.6, s.z); g.rotation.y = s.h;
  return { g: g, x: s.x, z: s.z, h: s.h };
}
/* world2: a taken traffic car is replaced a little later, far away, so the
   streets never empty out */
function spawnTrafficCar() {
  for (var tries = 0; tries < 8; tries++) {
    var a = JL.nodeId(1 + Math.floor(Math.random() * (JL.N - 1)), 1 + Math.floor(Math.random() * (JL.N - 1))), nb = JL.neighbors(a), b = nb[Math.floor(Math.random() * nb.length)];
    var g = newCar(TRAFFIC.length % 4 === 3 ? 'van' : 'car', SKINS[(TRAFFIC.length + ((Math.random() * SKINS.length) | 0)) % SKINS.length], false);
    scene.add(g);
    var car = { a: a, b: b, t: 14 + Math.random() * 55, speed: 6, max: 9 + Math.random() * 4, turn: null, x: 0, z: 0, h: 0, bump: 0, g: g, wheelRot: 0 };
    var s = seg(a, b);
    car.x = s.A.x + s.dx * car.t + s.rx * JL.LANE_OFF; car.z = s.A.z + s.dz * car.t + s.rz * JL.LANE_OFF; car.h = Math.atan2(s.dx, s.dz);
    if (Math.hypot(car.x - P.pos.x, car.z - P.pos.z) < 90) { scene.remove(g); continue; }
    g.position.set(car.x, 0, car.z); g.rotation.y = car.h;
    TRAFFIC.push(car);
    return true;
  }
  return false;
}
function enterCar(which) {
  // world2: a moving traffic car is claimed first — the take completes when it stops
  if (which && which.kind === 'traffic' && which.t.speed >= 0.4) { claimTrafficCar(which.t); return; }
  if (which && which.kind === 'street' && !which.src) which.src = buildStreetCarSrc(which);
  if (which && which.kind !== 'mine') {
    // swap: your old car parks where it is, you take this one
    PARKED.push({ x: C.x, z: C.z, h: C.heading, g: CAR });
    var src = which.kind === 'traffic' ? which.t : which.kind === 'street' ? which.src : which.p;
    CAR = src.g; C.x = src.x; C.z = src.z; C.heading = src.h; C.speed = 0;
    if (which.kind === 'traffic') { driverOut(src); TRAFFIC.splice(TRAFFIC.indexOf(src), 1); TAKE_RESPAWN.push(elapsed + 25); }
    else if (which.kind === 'parked') PARKED.splice(PARKED.indexOf(src), 1);
    addHeadlight(CAR);
    if (CAR.userData.skin) toast('Hopped in the ' + CAR.userData.skin.name + ' ' + (CAR.userData.kind === 'van' ? 'van' : 'car') + '!');
  }
  C.vehId = CAR.userData.vehId || null;   // missions piece: per-vehicle identity for quests/tunes
  if (CAR.userData.spec && CAR.userData.spec.boostMax != null) C.boost = CAR.userData.spec.boostMax;
  C.hopY = 0; C.hopV = 0; C.floatBob = false;
  dropHeld();
  P.mode = 'drive'; P.inCar = true; AV.visible = false; CAM.yaw = C.heading;
  AUDIO.sfx('door'); AUDIO.play(); $('drive').hidden = false; doc.body.classList.add('driving');
  INPUT.setMode('drive');
  toast('Jadon FM: ' + AUDIO.state().track.title);
}
/* Grumble's cousin's car: the Comet GT turbo car, parked at the troll landing
   zones (specs/QUESTS-VEHICLES.md #1). Uses the shared car model + the purple
   skin until the vehicles piece ships its bespoke model; it is a normal PARKED
   car, so enterCar / collision / prompts all work on it as-is. */
function spawnTurboCar(x, z, h) {
  var skin = null;
  for (var i = 0; i < SKINS.length; i++) { if (/purple|comet/i.test(SKINS[i].name)) { skin = SKINS[i]; break; } }
  var g = newCar('car', skin || { name: 'Comet GT', base: '#7A3CFF' }, false);
  g.userData.turbo = true;
  scene.add(g);
  g.position.set(x, groundY(x, z) * 0.6, z); g.rotation.y = h;
  PARKED.push({ x: x, z: z, h: h, g: g });
  return g;
}
function exitCar() {
  var outSpeed = C.speed;   // SPEC-6: capture before zeroing (was read undeclared after C.speed = 0 — every exit threw)
  var lx = Math.cos(C.heading), lz = -Math.sin(C.heading);
  var spot = { x: C.x + lx * 2.1, z: C.z + lz * 2.1 };
  refreshNear(spot.x, spot.z); pushOut(spot, 0.4, nearSolids);
  P.pos.set(spot.x, groundY(spot.x, spot.z), spot.z); P.heading = C.heading; P.mode = 'walk'; P.inCar = false; AV.visible = true; C.speed = 0; C.vehId = null; C.hopY = 0; C.hopV = 0; C.floatBob = false; P.vel.set(0, 0, 0);
  if (Math.abs(outSpeed) > 3) {
    // bail out at speed: hop out with the car's momentum and land in a slide (cartoon roll, no damage)
    P.vel.set(Math.sin(C.heading) * outSpeed * 0.55 + lx * 1.2, 2.2, Math.cos(C.heading) * outSpeed * 0.55 + lz * 1.2);
    P.onGround = false; P.slide = 0.6;
  }
  AUDIO.sfx('door'); $('drive').hidden = true; doc.body.classList.remove('driving');
  INPUT.setMode('walk');
  ssSet('jcity.car', { x: C.x, z: C.z, h: C.heading });
}

/* ================= Rocket the flying dog ================= */
var D = { pos: new T.Vector3(), vel: new T.Vector3(), heading: 0, fly: 0, bank: 0, pitch: 0, speed: 0, treat: 0, cape: 0, stayX: 0, stayZ: 0 };
var CAPES = ['#E8382F', '#3D8BFF', '#FFD23F', '#2ED47A', '#B25CFF', '#FF7AC6', '#FF8A00'];
/* world2: Rocket's with-you state, on controls2's persisted toggle
   (SAVE settings.dogOut — collectSave writes it, boot reads it). The meaning
   grows up: dogOut no longer makes him vanish — he STAYS at his spot,
   visible, sniffing around, marked on the map. dogOut=false = with you
   (following). A fresh save starts STAYING (the Boss's new default). */
var DOG_OUT = true, DOG_COMING = false, DOG_COME_GREET = false, DOG_HOLD_T = 0, DOG_HOLD_FIRED = false;
var DOG_BYE = ['Rocket will wait right here. He is a very good boy.', 'Rocket is staying put. Sniffing duty!', 'Rocket parked himself. He will guard this spot with his life. And naps.'];
var DOG_HI = ['Rocket is HERE! He missed you. And your snacks.', 'Rocket zoomed over! He only tripped a little.', 'Rocket returns! He brought a stick. It is huge.'];
function initDog() {
  DOG = createDog(CTX);
  scene.add(DOG.group);
  D.cape = lsGet('jcity.cape', 0) | 0; DOG.setCape(CAPES[D.cape % CAPES.length]);
  D.pos.set(P.pos.x + 2, groundY(P.pos.x + 2, P.pos.z), P.pos.z - 2);
  if (DOG.pos) DOG.pos.copy(D.pos);
  DOG.group.position.copy(D.pos);
  if (DOG_OUT) DOG.group.visible = false;   // controls2: the persisted "Rocket is away" choice survives sessions
  D.stayX = D.pos.x; D.stayZ = D.pos.z;   // his first waiting spot, if he starts out staying
}
var DOG_BYE = ['Poof! Rocket went to chase a squirrel in another dimension.', 'Rocket has left to supervise the moon.', 'Rocket dug a hole to Narnia. He will be back.', 'Rocket is on a top-secret snack mission.'];
var DOG_HI = ['Rocket is BACK! He missed you. And your snacks.', 'Poof! Rocket returns, covered in glitter. Do not ask.', 'Rocket zoomed back! He brought a stick. It is huge.'];
/* Send Rocket to stay / (via callDog) bring him back. Staying anchors him
   where he stands; the anchor is what the map marker points at. */
function setDogOut(out) {
  if (!DOG) { DOG_OUT = !!out; return; }
  out = !!out;
  if (out === DOG_OUT && !DOG_COMING) return;
  if (out) {
    if (P.mode === 'dog') dismountDog();
    DOG_COMING = false;
    var dpos = DOG.pos || DOG.group.position;
    D.stayX = dpos.x; D.stayZ = dpos.z;
    DOG_OUT = true;
    bubble(new T.Vector3(dpos.x, dpos.y + 1.6, dpos.z), 'Woof! (I will wait right here)', 1800);
    AUDIO.sfx('woof', { vol: 0.5 });
    toast(DOG_BYE[(Math.random() * DOG_BYE.length) | 0]);
  } else {
    DOG_OUT = false;
    DOG_COMING = true;   // no teleport: he RUNS over (the dog module's 'come' mode)
    DOG_COME_GREET = true;
    DOG.bark(); AUDIO.sfx('woof');
    toast('Rocket is coming!');
  }
  saveDirty();
  if (typeof renderDogBtn === 'function') renderDogBtn();   // controls2's settings button, when merged
}
function callDog() {
  if (DOG_OUT) { setDogOut(false); return; }   // the dog button always brings him back
  if (P.mode === 'dog') { dismountDog(); return; }
  if (P.mode === 'drive') { toast('Get out of the car first'); return; }
  if (P.mode === 'ride') { toast('Hop off your ride first'); return; }
  if (DOG_OUT) { setDogOut(false); return; }   // whistle: Rocket runs over from his spot
  var dpos = DOG.pos || DOG.group.position;
  var d = dpos.distanceTo(P.pos);
  if (d < 4.5) { mountDog(); return; }
  // already with you but far behind: whistle him into a full-speed catch-up run
  if (!DOG_COMING) { DOG_COMING = true; DOG_COME_GREET = false; DOG.bark(); AUDIO.sfx('woof'); toast('Rocket is coming!'); }
}
function mountDog() {
  dropHeld();
  if (DOG_OUT || DOG_COMING) { DOG_OUT = false; DOG_COMING = false; saveDirty(); }   // riding him = he's with you
  P.mode = 'dog'; P.onDog = true; D.pos.copy(DOG.pos || DOG.group.position); D.heading = DOG.heading != null ? DOG.heading : P.heading; D.vel.set(0, 0, 0);
  CAM.yaw = D.heading; DOG.bark(); AUDIO.sfx('bark'); INPUT.setMode('fly');
  doc.body.classList.add('onrocket');
  toast('Up with jump, down with crouch. Fire = big bark!');
}
function dismountDog() {
  P.mode = 'walk'; P.onDog = false; INPUT.setMode('walk');
  doc.body.classList.remove('onrocket');
  P.pos.copy(D.pos); P.pos.x += Math.cos(D.heading) * 1.4; P.pos.z -= Math.sin(D.heading) * 1.4; P.vel.set(0, 0, 0);
  refreshNear(P.pos.x, P.pos.z); pushOut(P.pos, 0.35, nearSolids, P.pos.y);
  D.fly = 0;
}
var tmpV = new T.Vector3(), tmpV2 = new T.Vector3(), tmpV3 = new T.Vector3();
function dogRideStep(dt, inp) {
  var boost = inp.sprint || P.spd > 0;
  var fx = Math.sin(CAM.yaw), fz = Math.cos(CAM.yaw), rx = -Math.cos(CAM.yaw), rz = Math.sin(CAM.yaw);
  var mx = fx * inp.moveY + rx * inp.moveX, mz = fz * inp.moveY + rz * inp.moveX, ml = Math.hypot(mx, mz);
  var up = (inp.jumpHeld ? 1 : 0) - (inp.crouchHeld ? 1 : 0);
  var g = groundAt(D.pos.x, D.pos.z, D.pos.y);
  var max = boost ? (P.rocketUp ? 31 : 26) : 15;   // missions piece: Quest 3 collar upgrade
  if (ml > 0.05) { D.vel.x = lerp(D.vel.x, mx / Math.max(1, ml) * max * Math.min(1, ml), Math.min(1, dt * 2.5)); D.vel.z = lerp(D.vel.z, mz / Math.max(1, ml) * max * Math.min(1, ml), Math.min(1, dt * 2.5)); }
  else { D.vel.x *= Math.pow(0.15, dt); D.vel.z *= Math.pow(0.15, dt); }
  var flying = D.pos.y > g + 0.3 || up > 0;
  if (flying) { D.vel.y = lerp(D.vel.y, up * 9 + (ml > 0.05 ? Math.sin(-CAM.pitch + 0.25) * 0 : 0), Math.min(1, dt * 3)); }
  else { D.vel.y = 0; }
  D.pos.addScaledVector(D.vel, dt);
  if (D.pos.y > 170) { D.pos.y = 170; D.vel.y = Math.min(0, D.vel.y); }
  maybeRefresh(D.pos.x, D.pos.z);
  pushOut(D.pos, 0.9, nearSolids, D.pos.y);
  g = groundAt(D.pos.x, D.pos.z, D.pos.y);
  if (D.pos.y < g) { D.pos.y = g; D.vel.y = 0; }
  var sp = Math.hypot(D.vel.x, D.vel.z); D.speed = sp;
  if (sp > 0.6) D.heading = angLerp(D.heading, Math.atan2(D.vel.x, D.vel.z), Math.min(1, dt * 5));
  D.fly = lerp(D.fly, D.pos.y > g + 0.4 ? 1 : 0, Math.min(1, dt * 4));
  D.bank = lerp(D.bank, clamp(-inp.moveX * 0.5, -0.5, 0.5), Math.min(1, dt * 4));
  D.pitch = lerp(D.pitch, clamp(-D.vel.y * 0.05, -0.4, 0.4), Math.min(1, dt * 4));
  if (DOG.pos) DOG.pos.copy(D.pos);
  DOG.heading = D.heading;
  DOG.group.position.copy(D.pos); DOG.group.rotation.set(0, D.heading, 0);
  if (D.fly > 0.5 && Math.random() < dt * 0.6) AUDIO.sfx('wingflap', { vol: 0.4 });
  // rider
  var saddle = DOG.saddle;
  if (saddle) { saddle.getWorldPosition(tmpV); P.pos.copy(tmpV); P.pos.y -= 0.05; }
  else { P.pos.set(D.pos.x, D.pos.y + 1.0, D.pos.z); }
  P.heading = D.heading;
  // big bark = shockwave in front
  if (inp.fire) {
    DOG.bark(); AUDIO.sfx('woof'); INPUT.rumble(0.6, 0.3, 160);
    tmpV2.set(D.pos.x + Math.sin(D.heading) * 4, D.pos.y, D.pos.z + Math.cos(D.heading) * 4);
    if (D.pos.y - groundY(D.pos.x, D.pos.z) < 6) PEDS.shockwave(tmpV2, 6, 1.1);
    CAM.shake = 0.35;
  }
}

/* ================= pickups, coins, gems ================= */
var PICKS = [], COINS = null, COIN_SPOTS = [], GEMS = [];
function addPick(kind, x, z, y, respawn) {
  var m = makePickupModel(kind); m.position.set(x, (y != null ? y : groundY(x, z)) + 0.55, z); scene.add(m);
  PICKS.push({ kind: kind, m: m, x: x, z: z, y: m.position.y, base: m.position.y, gone: 0, respawn: respawn || 30 });
}
function initPickups() {
  var lms = LAYOUT.landmarks;
  lms.forEach(function (lm) {
    var e = lm.entrance || lm.door; if (!e) return;
    if (lm.kind === 'gas') {
      var c = lm.counter || e;
      addPick('nuggets', c.x + 2.2, c.z, null, 15); addPick('punch', c.x - 2.2, c.z, null, 15);
      addPick('nuggets', e.x + 6, e.z + (lm.door && lm.door.face === 'N' ? -4 : 4), null, 20);
      addPick('punch', e.x - 6, e.z + (lm.door && lm.door.face === 'N' ? -4 : 4), null, 20);
      addPick('paint', e.x + 9, e.z, null, 25);
    }
    if (lm.kind === 'arcade' || lm.kind === 'toys') addPick('blaster', e.x + 4, e.z + (lm.door && lm.door.face === 'N' ? -3 : 3), null, 20);
    if (lm.kind === 'pizza') addPick('nuggets', e.x - 4, e.z + (lm.door && lm.door.face === 'N' ? -3 : 3), null, 25);
    if (lm.kind === 'park') { addPick('blaster', lm.x + 10, lm.z + 10, null, 20); addPick('treat', lm.x - 10, lm.z + 10, null, 20); addPick('punch', lm.x + 10, lm.z - 10, null, 20); }
    if (lm.kind === 'tower') { addPick('blaster', SPAWN.x + 4, SPAWN.z - 3, null, 15); addPick('paint', SPAWN.x - 4, SPAWN.z - 3, null, 15); }
  });
  // street snacks + ammo scattered on sidewalks
  var r = JL.rng(77);
  for (var i = 0; i < 18; i++) {
    var bi = 1 + Math.floor(r() * (JL.N - 2)), bj = 1 + Math.floor(r() * (JL.N - 2)), sp = JL.sidewalkPoint(bi, bj, r() * JL.LOOP_LEN);
    addPick(['nuggets', 'punch', 'paint', 'nuggets', 'punch', 'blaster'][i % 6], sp.x, sp.z, null, 40);
  }
  // coins: one instanced mesh
  COIN_SPOTS = JL.coinSpots().map(function (c) { return { x: c.x, z: c.z, y: (c.y != null ? c.y : groundY(c.x, c.z)) + 0.9, gone: 0 }; });
  var cg = new T.CylinderGeometry(0.32, 0.32, 0.07, 22).rotateX(Math.PI / 2);
  var cm = new T.MeshStandardMaterial({ color: 0xffd23f, metalness: 0.9, roughness: 0.25, emissive: 0x6a4a00, emissiveIntensity: 0.5 });
  COINS = new T.InstancedMesh(cg, cm, COIN_SPOTS.length); COINS.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(COINS);
  // gems on rooftops: reach them on Rocket
  var roofs = SOLIDS.filter(function (s) { return s.roof && s.h > 12 && s.h < 90 && s.hw > 3; });
  var rr = JL.rng(9);
  for (var g = 0; g < Math.min(14, roofs.length); g++) {
    var s = roofs[Math.floor(rr() * roofs.length)];
    var gm = makePickupModel('gem'); gm.position.set(s.x, s.h + 0.9, s.z); scene.add(gm);
    GEMS.push({ m: gm, x: s.x, z: s.z, y: s.h + 0.9, gone: 0 });
  }
  if (LM.tower && LM.tower.roof) { var tr = LM.tower.roof; [[3, 3], [-3, 3], [3, -3], [-3, -3]].forEach(function (o) { var gm = makePickupModel('gem'); gm.position.set(tr.x + o[0], tr.y + 0.9, tr.z + o[1]); scene.add(gm); GEMS.push({ m: gm, x: tr.x + o[0], z: tr.z + o[1], y: tr.y + 0.9, gone: 0 }); }); }
}
var CM = new T.Matrix4(), CQ = new T.Quaternion(), CE = new T.Euler(), CS = new T.Vector3(1, 1, 1), CP = new T.Vector3(), ZERO_S = new T.Vector3(0, 0, 0);
function pickupStep(dt) {
  var px = P.pos.x, py = P.pos.y, pz = P.pos.z, rad = P.mode === 'dog' ? 2.6 : P.mode === 'drive' ? 2.8 : 1.3;
  for (var i = 0; i < PICKS.length; i++) {
    var k = PICKS[i];
    if (k.gone > 0) { k.gone -= dt; if (k.gone <= 0) k.m.visible = true; continue; }
    k.m.rotation.y += dt * 1.6; k.m.position.y = k.base + Math.sin(elapsed * 2.2 + i) * 0.12;
    if (Math.abs(px - k.x) < rad && Math.abs(pz - k.z) < rad && Math.abs(py + 0.6 - k.m.position.y) < 2.2) {
      if (collect(k.kind)) { k.gone = k.respawn; k.m.visible = false; }
    }
  }
  CE.set(0, elapsed * 2.4, 0); CQ.setFromEuler(CE);
  for (var c = 0; c < COIN_SPOTS.length; c++) {
    var s = COIN_SPOTS[c];
    if (s.gone > 0) { s.gone -= dt; CM.compose(CP.set(s.x, -50, s.z), CQ, ZERO_S); COINS.setMatrixAt(c, CM); continue; }
    if (Math.abs(px - s.x) < rad && Math.abs(pz - s.z) < rad && Math.abs(py + 0.8 - s.y) < 2.2) { s.gone = 60; P.coins++; AUDIO.sfx('coin'); renderStats(); lsSet('jcity.coins', P.coins); }
    CM.compose(CP.set(s.x, s.y + Math.sin(elapsed * 2 + c) * 0.1, s.z), CQ, CS); COINS.setMatrixAt(c, CM);
  }
  COINS.instanceMatrix.needsUpdate = true;
  for (var g = 0; g < GEMS.length; g++) {
    var gm = GEMS[g];
    if (gm.gone > 0) { gm.gone -= dt; if (gm.gone <= 0) gm.m.visible = true; continue; }
    gm.m.rotation.y += dt * 2;
    if (Math.abs(px - gm.x) < rad + 0.4 && Math.abs(pz - gm.z) < rad + 0.4 && Math.abs(py + 0.6 - gm.y) < 2.5) { gm.gone = 120; gm.m.visible = false; P.gems++; AUDIO.sfx('gem'); floatText(gm.m.position, '+1 gem!', '#7CF7FF'); renderStats(); lsSet('jcity.gems', P.gems); }
  }
}
function collect(kind) {
  if (kind === 'nuggets') { if (P.hp >= P.maxHp) return false; heal(25); AUDIO.sfx('eat'); floatText(P.pos, 'Nuggets! +25', '#FFD23F'); return true; }
  if (kind === 'punch') { if (P.hp >= P.maxHp) return false; heal(15); AUDIO.sfx('drink'); floatText(P.pos, 'Fruit punch! +15', '#FF5A7A'); return true; }
  if (kind === 'blaster') {
    var had = P.hasBlaster; P.hasBlaster = true; P.ammo = Math.max(P.ammo, 60); P.clip = 30; P.slot = 2; AUDIO.sfx('pickup');
    toast(had ? 'More paint!' : (COARSE ? 'Paint blaster! Hold Aim, tap Fire' : 'Paint blaster! Right click / LT to aim, left click / RT to fire'), 3600);
    renderStats(); return true;
  }
  if (kind === 'paint') { if (!P.hasBlaster) return false; P.ammo = Math.min(240, P.ammo + 60); AUDIO.sfx('reload'); floatText(P.pos, '+60 paint', '#B25CFF'); renderStats(); return true; }
  if (kind === 'treat') { D.treat = 6; DOG.bark && DOG.bark(); AUDIO.sfx('bark'); toast('Rocket loves the treat! Super fast flying for a bit'); P.spd = Math.max(P.spd, 20); return true; }
  if (kind === 'gem') { P.gems++; renderStats(); return true; }
  return false;
}
function heal(n) { P.hp = Math.min(P.maxHp, P.hp + n); AUDIO.sfx('heal'); renderStats(); }

/* ================= combat ================= */
function onPlayerHit(dmg, fromPos) {
  if (P.ko > 0 || !P.alive) return;
  // gear piece: a charged Shield Vest bubble eats one big bonk whole
  // (small hits still land — the bubble is saved for real trouble)
  if (dmg >= GEAR_STATS.shield.minDmg && GEAR && GEAR.tryBlock('bonk')) return;
  if (P.mode === 'drive') dmg *= 0.25;
  P.hp = Math.max(0, P.hp - dmg); P.hurt = 0.35;
  AUDIO.sfx('hurt'); INPUT.rumble(0.7, 0.4, 180); CAM.shake = Math.max(CAM.shake, 0.25);
  if (fromPos && P.mode === 'walk') { tmpV.subVectors(P.pos, fromPos); tmpV.y = 0; tmpV.normalize(); P.vel.x += tmpV.x * 4; P.vel.z += tmpV.z * 4; P.vel.y = Math.max(P.vel.y, 3); P.onGround = false; }
  $('hurtFx').classList.remove('on'); void $('hurtFx').offsetWidth; $('hurtFx').classList.add('on');
  if (NET && NET.state === 'match' && NET.match && NET.match.hp && NET.match.hp[NET.myId] !== undefined) {
    P.hp = clamp(NET.match.hp[NET.myId], 0, P.maxHp); renderStats(); return;   // the match decides knockouts
  }
  renderStats();
  if (P.hp <= 0) knockOut();
}
function knockOut() {
  // gear piece: the shield bubble can still save a knockout from any
  // other source (a fall, a drain) — it pops instead of Jadon going down
  if (GEAR && GEAR.tryBlock('ko')) { P.hp = Math.max(P.hp, 1); renderStats(); return; }
  P.ko = 2.6; dropHeld(); AUDIO.sfx('ko');
  if (P.mode === 'drive') exitCar();
  if (P.mode === 'dog') dismountDog();
  if (P.mode === 'ride' && RIDES) RIDES.dismount();
  toast('Bonk! You got knocked out. Back to Jadon\'s Tower...', 2600);
}
function matchKnockOut() {
  P.ko = 3; P.matchKo = true; dropHeld(); AUDIO.sfx('ko');
  if (P.mode === 'drive') exitCar();
  if (P.mode === 'dog') dismountDog();
  if (P.mode === 'ride' && RIDES) RIDES.dismount();
}
function respawn() {
  P.hp = P.maxHp; P.ko = 0; P.pos.set(SPAWN.x, groundY(SPAWN.x, SPAWN.z), SPAWN.z); P.vel.set(0, 0, 0); P.heading = SPAWN.h; CAM.yaw = SPAWN.h;
  refreshNear(P.pos.x, P.pos.z); renderStats(); toast('All better! Grab nuggets and fruit punch at Zoom Gas to heal');
}
function facing() { return tmpV3.set(Math.sin(P.heading), 0, Math.cos(P.heading)); }
function pedInFront(range) {
  var best = null, bd = range, f = facing();
  PEDS.list.forEach(function (p) {
    if (p.state === 'flying' || p.state === 'held') return;
    var dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d > bd || Math.abs(p.pos.y - P.pos.y) > 1.6) return;
    if (d > 0.6 && (dx * f.x + dz * f.z) / d < 0.25) return;
    bd = d; best = p;
  });
  return best;
}
// Melee combos live in jadon-melee.js (punch/punch/KICK/punch/SPIN-KICK chain).
// This fallback keeps the original 3-hit SUPER BONK if the module failed to load.
var POPS = ['POW!', 'WHAP!', 'BONK!', 'BOP!', 'ZONK!', 'BAM!'];
function renderCombo() {
  var c = $('combo'); if (!c) return;
  if (P.combo >= 2) {
    $('comboN').textContent = P.combo;
    c.hidden = false;
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');   // restart the pop animation
  } else c.hidden = true;
}
function attack() {
  if (DAD && DAD.duelActive()) { DAD.duelSwing(); return; }   // DAD PIECE: mid-duel swings are duel swings, ahead of the melee delegation
  if (MELEE) { MELEE.strike(false); return; }
  // gear piece: with the Foam Bat in hand, Hands attacks swing the bat.
  // (Fallback path — when jadon-melee is loaded it runs the same
  // GEAR_STATS bat table through its own chain via hooks.batEquipped.)
  if (GEAR && GEAR.batOut()) { GEAR.swingBat(); return; }
  P.combo = (elapsed - P.comboT < 0.9) ? P.combo + 1 : 1; P.comboT = elapsed;
  renderCombo();
  var big = P.combo >= 3; if (big) { P.combo = 0; renderCombo(); }
  P.attack = big ? 0.42 : 0.3; P.attackArm = -P.attackArm; AUDIO.sfx('whoosh', { vol: big ? 0.8 : 0.5 });
  /* DAD PIECE: mid-duel, swings are duel swings; otherwise Dad no-sells melee */
  if (DAD && DAD.duelActive()) { DAD.duelSwing(); return; }
  if (DAD && DAD.meleeCheck()) return;
  var p = pedInFront(P.str > 0 || big ? 2.4 : 1.9);
  if (p) {
    PEDS.slap(p, P.pos);
    if (P.str > 0 || big) { tmpV2.set(Math.sin(P.heading), big ? 0.75 : 0.5, Math.cos(P.heading)); PEDS.throwPed(p, tmpV2, big ? 15 : 12); }
    AUDIO.sfx('pop', { vol: big ? 1 : 0.6 });
    floatText(p.pos, big ? 'SUPER BONK!' : POPS[(Math.random() * POPS.length) | 0], big ? '#FFD23F' : '#FFFFFF');
    if (big) { CAM.shake = Math.max(CAM.shake, 0.22); INPUT.rumble(0.9, 1, 160); } else INPUT.rumble(0.4, 0.6, 90);
    if (P.bonk > 0) { P.bonkScore += big ? 2 : 1; renderBonk(); }
    return;
  }
  // remote friends in a paint match can be bonked too
  if (NET && NET.state === 'match') {
    NET.remoteTargets().forEach(function (t) { if (t.pos.distanceTo(P.pos) < 1.9) { NET.reportHit(t.ref, big ? 18 : 10); AUDIO.sfx('punch'); floatText(t.pos, big ? 'SUPER BONK!' : 'POW!', '#FFD23F'); } });
  }
}
/* melee hooks: combo chip (the HUD piece styles #combo; markup lives in city/index.html) */
function meleeSetCombo(n) {
  var el = $('combo'); if (!el) return;
  if (n > 0) { var b = $('comboN'); if (b) b.textContent = n; el.hidden = false; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  else el.hidden = true;
}
function meleeRemoteBonk(move) {
  if (NET && NET.state === 'match') {
    var big = move.kind === 'finisher';
    NET.remoteTargets().forEach(function (t) { if (t.pos.distanceTo(P.pos) < move.range + 0.4) { NET.reportHit(t.ref, move.dmg * 1.2 | 0); AUDIO.sfx('punch'); floatText(t.pos, big ? 'SPIN KICK!' : 'POW!', '#FFD23F'); } });
  }
}
function meleeCars() {
  var out = [];
  for (var i = 0; i < PARKED.length; i++) out.push({ x: PARKED[i].x, z: PARKED[i].z, g: PARKED[i].g });
  for (var j = 0; j < TRAFFIC.length; j++) out.push({ x: TRAFFIC[j].x, z: TRAFFIC[j].z, g: TRAFFIC[j].g });
  return out;
}
// ground pound: jump, then crouch in the air to slam down. Everyone nearby goes flying.
function groundPound() {
  P.pound = false;
  if (MELEE) MELEE.shockAt(P.pos);
  PEDS.shockwave(P.pos, 5.5, 13);
  if (DAD) DAD.shockCheck();   /* DAD PIECE: ground pounds do not move Dad */
  floatText(P.pos, 'BOOM!', '#FF9F1C'); AUDIO.sfx('boom');
  CAM.shake = Math.max(CAM.shake, 0.45); INPUT.rumble(1, 1, 260);
  if (FEEL) { FEEL.impact(0.7); FEEL.burst(P.pos, { colors: [0xd8cdb4, 0xbfb294], count: 16, speed: 2.6, up: 0.7, life: 0.7, grav: 1.6 }); }
  if (P.bonk > 0) { P.bonkScore += 2; renderBonk(); }
  if (NET && NET.state === 'match') NET.remoteTargets().forEach(function (t) { if (t.pos.distanceTo(P.pos) < 4.5) NET.reportHit(t.ref, 14); });
}
function grabOrThrow() {
  if (HELD) {
    var dir = new T.Vector3();
    camera.getWorldDirection(dir); dir.y = Math.max(dir.y, 0) + 0.45; dir.normalize();
    P.throwT = 0.35; AUDIO.sfx('whoosh');
    PEDS.throwPed(HELD, dir, P.str > 0 ? 24 : 15);
    if (P.bonk > 0) { P.bonkScore += 2; renderBonk(); }
    HELD = null; return;
  }
  if (DAD && DAD.grabCheck()) return;   /* DAD PIECE: nobody lifts Dad */
  var p = pedInFront(1.9);
  if (p && PEDS.grab(p)) { HELD = p; AUDIO.sfx('pickup'); P.slot = 1; }
  else { P.attack = 0.2; AUDIO.sfx('whoosh', { vol: 0.3 }); }
}
function dropHeld() { if (HELD) { PEDS.release(HELD); HELD = null; } }
// controls2: the double-tap grab entry. When the melee2 piece is merged, its
// MELEE system owns grabs (its createMelee hooks already receive pedInFront /
// held / clearHeld); until then this routes into the base game's PEDS.grab —
// the same call grabOrThrow uses — so the gesture works either way.
function tryGrab() {
  if (HELD) return false;
  var p = pedInFront(2.3);
  if (p && PEDS.grab(p)) {
    HELD = p; AUDIO.sfx('pickup'); P.slot = 1; renderStats();
    floatText(p.pos, 'GOTCHA!', '#FFD23F');
    return true;
  }
  return false;
}
// controls2: rapid taps while holding someone = punch/kick strikes. The combo
// counter ticks like attack()'s (0.9 s window). kickWanted: true = the KICK
// button, false = the PUNCH button, null = FIRE (alternates by combo parity).
// A held ped is slap-proof (PEDS floors held hp, no state change) — but the
// 5th rapid hit is too much wiggle: they pop loose.
function heldStrike(kickWanted) {
  if (!HELD) return;
  P.combo = (elapsed - P.comboT < 0.9) ? P.combo + 1 : 1; P.comboT = elapsed;
  P.attack = 0.24; P.attackArm = -P.attackArm;
  var kick = kickWanted == null ? (P.combo % 2 === 0) : !!kickWanted;
  if (P.combo >= 5) {
    var fx = Math.sin(P.heading), fz = Math.cos(P.heading), gone = HELD;
    HELD = null; P.combo = 0;
    PEDS.launch(gone, fx * 6.5, 3.2, fz * 6.5, 10, false);
    floatText(gone.pos, 'TOO WIGGLY!', '#FF9F1C');
    AUDIO.sfx('pop', { vol: 0.9 }); CAM.shake = Math.max(CAM.shake, 0.15); INPUT.rumble(0.6, 0.8, 120);
    return;
  }
  PEDS.slap(HELD, P.pos);
  AUDIO.sfx(kick ? 'thud' : 'pop', { vol: 0.55, pitch: 1 + P.combo * 0.06 });
  floatText(HELD.pos, (kick ? 'KICK x' : 'POW x') + P.combo, '#FFFFFF');
  INPUT.rumble(0.3, 0.5, 70);
  if (P.bonk > 0) { P.bonkScore += 1; renderBonk(); }
}
var aimDir = new T.Vector3(), muzzle = new T.Vector3(), aimTgt = new T.Vector3();
function fireBlaster() {
  if (!P.hasBlaster) return;
  if (P.reload > 0 || P.fireCd > 0) return;
  // missions piece: the paint weapon rack (P.wpn, set by jadon-missions) drives
  // cadence, ball count, spread, clip cost, colour and splat size; defaults = the original blaster
  var wpn = P.wpn || { cd: 0.13, balls: 1, spread: 0, clipUse: 1, color: null, size: 1 };
  // gear piece: a melee rack weapon (Foam Bat) swings instead of firing
  if (wpn.melee) { P.fireCd = wpn.cd; attack(); return; }
  /* DADSUMMON PIECE: while Dad's dual-Uzi gift runs, Fire shoots BOTH
     gift Uzis — darts through jadon-gear (gift ammo, double rate),
     whatever rack weapon is selected. No paint spent, no net 'shot'. */
  if (GEAR && GEAR.dualActive()) {
    camera.getWorldDirection(aimDir);
    aimTgt.copy(camera.position).addScaledVector(aimDir, 60);
    if (BLASTER && BLASTER.visible) BLASTER.getWorldPosition(muzzle); else muzzle.set(P.pos.x, P.pos.y + 1.05, P.pos.z);
    muzzle.addScaledVector(aimDir, 0.35);
    tmpV.subVectors(aimTgt, muzzle).normalize();
    if (GEAR.fireDart(muzzle, tmpV)) { P.fireCd = 0.045; INPUT.rumble(0.1, 0.25, 40); }
    return;
  }
  if (P.clip < wpn.clipUse && !P.infinite) { if (P.ammo > 0) startReload(); else { AUDIO.sfx('empty'); toast('Out of paint! Find a paint jar'); } return; }
  if (!P.infinite) P.clip -= wpn.clipUse; P.fireCd = (DAD && DAD.state.superBB) ? 0.055 : wpn.cd;   /* DAD PIECE: Super BB = full auto */
  camera.getWorldDirection(aimDir);
  aimTgt.copy(camera.position).addScaledVector(aimDir, 60);
  if (BLASTER && BLASTER.visible) BLASTER.getWorldPosition(muzzle); else muzzle.set(P.pos.x, P.pos.y + 1.05, P.pos.z);
  muzzle.addScaledVector(aimDir, 0.35);
  tmpV.subVectors(aimTgt, muzzle).normalize();
  // --- controls2 shooting feel (CoD Mobile) ---
  var ads = CAM.aim > 0.5;
  // aim assist: gently bend the shot toward the closest paint target inside a
  // small cone around the crosshair (wider cone on pad/touch than on mouse)
  if (AIM_ASSIST && PAINT_TARGETS.length) {
    var thresh = (INPUT.lastDevice === 'kbm') ? 0.05 : 0.10, bestA = thresh, bestT = null;
    for (var ti = 0; ti < PAINT_TARGETS.length; ti++) {
      var tg = PAINT_TARGETS[ti];
      if (!tg || !tg.pos || (tg.kind !== 'ped' && tg.kind !== 'remote' && tg.kind !== 'troll')) continue;
      tmpV3.copy(tg.pos); tmpV3.y += 1.0; tmpV3.sub(muzzle).normalize();
      var ang = tmpV.angleTo(tmpV3);
      if (ang < bestA) { bestA = ang; bestT = tg; }
    }
    if (bestT) {
      tmpV3.copy(bestT.pos); tmpV3.y += 1.0; tmpV3.sub(muzzle).normalize();
      tmpV.lerp(tmpV3, 0.55 * (1 - bestA / thresh)).normalize();
    }
  }
  // hip-fire spread: tight in ADS, loose from the hip, looser on the move
  var spread = ads ? 0.004 : 0.026 + (P.moving ? 0.014 : 0) + (!P.onGround ? 0.02 : 0) + (P.sprint ? 0.012 : 0);
  tmpV.x += (Math.random() * 2 - 1) * spread; tmpV.y += (Math.random() * 2 - 1) * spread; tmpV.z += (Math.random() * 2 - 1) * spread; tmpV.normalize();
  // recoil: the camera kicks up a touch per shot (decays in cameraStep) and
  // the crosshair blooms so the spread is visible
  CAM.recoil = Math.min(0.05, (CAM.recoil || 0) + (ads ? 0.008 : 0.013));
  CAM.bloom = Math.min(1, (CAM.bloom || 0) + 0.25);
  var col = wpn.color || RAINBOW[(SHOT++) % RAINBOW.length];
  // gear piece: foam-dart weapons (Nerf Uzi) fire pooled darts from
  // jadon-gear with their own magazine — no paint spent, no net 'shot'
  // (darts are local-only, like the emote wheel and the traversal gear)
  if (wpn.darts && GEAR) { GEAR.fireDart(muzzle, tmpV); INPUT.rumble(0.1, 0.25, 40); renderStats(); return; }
  if (NET && NET.state !== 'off') NET.send('shot', { o: [muzzle.x, muzzle.y, muzzle.z], d: [tmpV.x, tmpV.y, tmpV.z], col: col });
  for (var bi = 0; bi < wpn.balls; bi++) {
    if (wpn.spread) {
      tmpV.subVectors(aimTgt, muzzle).normalize();
      tmpV.x += (Math.random() - 0.5) * 2 * wpn.spread; tmpV.y += (Math.random() - 0.5) * 2 * wpn.spread; tmpV.z += (Math.random() - 0.5) * 2 * wpn.spread;
      tmpV.normalize();
    }
    PAINT.fire(muzzle, tmpV, col, 'me', wpn.size);
  }
  INPUT.rumble(0.15, 0.3, 50);
  renderStats();
}
var RAINBOW = ['#FF3B6B', '#FF9F1C', '#FFE14D', '#3DFF8B', '#3DC8FF', '#9B5CFF', '#FF5CE1'], SHOT = 0;
/* Aim assist (options piece): gentle, kid-friendly magnetism. If a paint
   target's chest sits within ASSIST_CONE radians (~4.3°) of the crosshair,
   the shot bends ASSIST_BEND (55%) of the way toward it. Anything further
   off-axis is left completely alone — it never aims for you, it just forgives
   near misses. Blaster only; grenades and the Chucker stay pure skill. */
var ASSIST_CONE = 0.075, ASSIST_BEND = 0.55, ASSIST_RANGE = 70;
var assistV = new T.Vector3();
function assistAim(dir, from) {
  var ts = paintTargets(), best = ASSIST_CONE, bt = null;
  for (var i = 0; i < ts.length; i++) {
    var t = ts[i];
    if (!t.ref || !t.ref.pos || typeof t.ref.pos.distanceTo !== 'function') continue;
    assistV.copy(t.ref.pos); assistV.y += 1.0; assistV.subVectors(assistV, camera.position);
    var d = assistV.length();
    if (d < 2 || d > ASSIST_RANGE) continue;
    assistV.normalize();
    var ang = Math.acos(clamp(assistV.dot(dir), -1, 1));
    if (ang < best) { best = ang; bt = t; }
  }
  if (bt) {
    assistV.copy(bt.ref.pos); assistV.y += 1.0;
    assistV.subVectors(assistV, from).normalize();
    dir.lerp(assistV, ASSIST_BEND).normalize();
  }
}
function startReload() { if (P.infinite) return; if (P.reload > 0 || P.clip >= 30 || P.ammo <= 0) return; P.reload = 1.1; AUDIO.sfx('reload'); renderStats(); }
var chkDir = new T.Vector3(), chkFrom = new T.Vector3();
var GRN_PTS = 14, grnAiming = false;
var grnFrom = new T.Vector3(), grnVel = new T.Vector3(), grnP = new T.Vector3(), grnArc = null;
function grenadeOrigin(out) {
  camera.getWorldDirection(aimDir);
  out.set(P.pos.x, P.pos.y + 1.3, P.pos.z).addScaledVector(aimDir, 0.5);
  return out;
}
function grenadeVelocity(out) {
  camera.getWorldDirection(aimDir);
  var sp = CAM.aim > 0.5 ? 25 : 18;   // aiming down sights throws flatter and farther
  out.copy(aimDir).multiplyScalar(sp);
  out.y += 6.5;
  return out;
}
function throwGrenade() {
  if (!P.hasBlaster) { toast('Find a paint blaster first — the paint grenades come with it!'); return; }
  if (!P.infinite && P.grenades <= 0) { AUDIO.sfx('empty'); toast('No paint grenades left! Paint jars refill them'); return; }
  if (P.reload > 0) return;
  if (!P.infinite) P.grenades--;
  grenadeOrigin(grnFrom); grenadeVelocity(grnVel);
  var col = RAINBOW[(SHOT++) % RAINBOW.length];
  PAINT.lob(grnFrom, grnVel, col, 'me');
  AUDIO.sfx('whoosh', { vol: 0.5 }); INPUT.rumble(0.25, 0.2, 70);
  renderStats();
}
function initGrenadeArc() {
  var g = new T.BufferGeometry();
  var pos = new Float32Array(GRN_PTS * 3), col = new Float32Array(GRN_PTS * 3), c = new T.Color();
  for (var i = 0; i < GRN_PTS; i++) { c.set(RAINBOW[i % RAINBOW.length]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  grnArc = new T.Points(g, new T.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }));
  grnArc.visible = false; grnArc.frustumCulled = false;
  scene.add(grnArc);
}
function updateGrenadeArc(show) {
  if (!grnArc) return;
  grnArc.visible = !!show;
  if (!show) return;
  grenadeOrigin(grnFrom); grenadeVelocity(grnVel);
  var pos = grnArc.geometry.attributes.position, dt = 0.09;
  grnP.copy(grnFrom);
  var vx = grnVel.x, vy = grnVel.y, vz = grnVel.z;
  for (var i = 0; i < GRN_PTS; i++) {
    pos.setXYZ(i, grnP.x, Math.max(grnP.y, groundY(grnP.x, grnP.z) + 0.06), grnP.z);
    vy -= GRENADE_GRAVITY * dt;
    grnP.x += vx * dt; grnP.y += vy * dt; grnP.z += vz * dt;
  }
  pos.needsUpdate = true;
}
function fireChicken() {
  if (!P.boss || !CHK || P.fireCd > 0) return;
  P.fireCd = 0.32;
  camera.getWorldDirection(chkDir);
  if (CHUCKER && CHUCKER.visible) CHUCKER.getWorldPosition(chkFrom); else chkFrom.set(P.pos.x, P.pos.y + 1.1, P.pos.z);
  chkFrom.addScaledVector(chkDir, 0.6);
  CHK.fire(chkFrom, chkDir, 'me');
  CAM.shake = Math.max(CAM.shake, 0.08); INPUT.rumble(0.5, 0.8, 90);
  if (NET && NET.owner && NET.state !== 'off') NET.send('chk', { o: [chkFrom.x, chkFrom.y, chkFrom.z], d: [chkDir.x, chkDir.y, chkDir.z] });
}
function onChickenHit(t, c) {
  if (t.kind === 'dad') { if (DAD) DAD.noSell('catch'); }   /* DAD PIECE: he catches it one-handed */
  else if (t.kind === 'ped') {
    tmpV.copy(c.vel); tmpV.y = 0; if (tmpV.lengthSq() < 0.01) tmpV.set(0, 0, 1); tmpV.normalize(); tmpV.y = 0.7;
    PEDS.throwPed(t.ref, tmpV, 17);
    floatText(t.ref.pos, 'BAWK!', '#FFD23F');
    if (c.owner === 'me' && P.bonk > 0) { P.bonkScore += 2; renderBonk(); }
  } else if (t.kind === 'troll') { if (TROLL) TROLL.onGiggle(); }   // chickens just make Grumble giggle, even at the choice point
  else if (t.kind === 'remote' && c.owner === 'me' && NET) { NET.reportHit(t.ref, 30); floatText(t.pos, 'BAWK!', '#FFD23F'); }
}
function onPaintHit(h) {
  if (!h) return;
  var t = h.target;
  /* DAD PIECE: Dad no-sells paint; range targets score in the dad module */
  if (t && t.kind === 'dad') { if (DAD) DAD.noSell('paint', h); return; }
  if (t && t.kind === 'dadTarget') { if (h.owner === 'me' && DAD) DAD.rangeHit(t.ref, h); return; }
  if (h.owner === 'me') {
    // controls2: hit marker + hit tick on any scored target (gold for grenade bursts)
    if (t && (t.kind === 'ped' || t.kind === 'remote' || t.kind === 'troll') && elapsed - HITMARK_T > 0.04) {
      HITMARK_T = elapsed;
      var hm = $('hitmark');
      if (hm) { hm.hidden = false; hm.classList.toggle('gold', !!h.big); hm.classList.remove('on'); void hm.offsetWidth; hm.classList.add('on'); }
      AUDIO.sfx('pop', { vol: 0.3, pitch: 1.7 });
    }
    if (t && t.kind === 'ped') { PEDS.paintHit(t.ref, h.color, (DAD && DAD.state.superBB) ? 10 : 6, P.pos); if (P.bonk > 0) { P.bonkScore++; renderBonk(); } }
    else if (t && t.kind === 'troll') { if (TROLL) TROLL.onPaint(h); }   // QA2 FIX-1: route paint to Grumble
    else if (t && t.kind === 'remote' && NET) NET.reportHit(t.ref, 12);
    if (h.big && TROLL) TROLL.onBlast(h.point.x, h.point.z, 2.6);   // QA2 FIX-1b: grenade AoE arms the troll GROW branch
  }
  if (t && t.kind === 'player' && h.owner !== 'me' && !(NET && NET.state === 'match')) { /* friends outside a match: paint only */ }
}
var PAINT_TARGETS = [];
function paintTargets() {
  PAINT_TARGETS.length = 0;
  var pt = PEDS.targets || [];
  for (var i = 0; i < pt.length; i++) { var t = pt[i]; if (t.ref.state !== 'held' && t.ref.pos.distanceTo(P.pos) < 90) PAINT_TARGETS.push(t); }
  if (NET && NET.state !== 'off') NET.remoteTargets().forEach(function (t) { PAINT_TARGETS.push(t); });
  if (TROLL && TROLL.target) PAINT_TARGETS.push(TROLL.target);
  if (MISSIONS) MISSIONS.paintTargets(PAINT_TARGETS);
  /* DAD PIECE: Dad himself is a paint target (he no-sells it) + his range targets */
  if (DAD) { if (P.pos.distanceTo(DAD.pos) < 90) PAINT_TARGETS.push(DAD.target); DAD.appendTargets(PAINT_TARGETS); }
  return PAINT_TARGETS;
}

/* ================= walking: Fortnite-style movement ================= */
function walkStep(dt, inp) {
  if (P.ko > 0) { P.pound = false; P.act = null; P.ko -= dt; if (P.ko <= 0) { if (P.matchKo) { P.matchKo = false; P.hp = P.maxHp; renderStats(); } else respawn(); } P.moving = false; AV.position.copy(P.pos); return; }
  // Grumble the Troll drives the player during his throw flight (jadon-troll.js)
  if (P.flyT > 0) { P.moving = false; AV.position.copy(P.pos); AV.rotation.y = P.heading; return; }
  // The traversal gear drives the player while swinging / jetpacking (jadon-traversal.js)
  if (P.travT > 0) { P.moving = false; AV.position.copy(P.pos); AV.rotation.y = P.heading; return; }
  // ...and Jadon sits dazed (no damage, no respawn) after the mallet bonk
  if (P.sitT > 0) {
    P.sitT -= dt; P.moving = false; P.vel.x = 0; P.vel.z = 0;
    var sg = groundAt(P.pos.x, P.pos.z, P.pos.y);
    if (P.pos.y > sg) { P.vel.y -= GRAV * dt; P.pos.y = Math.max(sg, P.pos.y + P.vel.y * dt); }
    else { P.pos.y = sg; P.vel.y = 0; P.onGround = true; }
    AV.position.copy(P.pos); AV.rotation.y = P.heading; return;
  }
  var f = inp.moveY, s = inp.moveX, l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; l = 1; }
  if (P.act && (l > 0.3 || inp.jump)) P.act = null;   // moving or jumping cancels a taunt/dance
  if (inp.crouch && !P.onGround) { if (!P.pound && P.pos.y - groundAt(P.pos.x, P.pos.z, P.pos.y) > 0.9) { P.pound = true; P.vel.set(P.vel.x * 0.2, -26, P.vel.z * 0.2); P.flip = 0; AUDIO.sfx('whoosh', { vol: 0.8 }); } }
  else if (inp.crouch) {
    if (P.sprint && P.moving && P.slide <= 0) { P.slide = 0.75; AUDIO.sfx('skid', { vol: 0.5 }); }
    else P.crouch = !P.crouch;
  }
  if (inp.sprint && P.crouch && P.slide <= 0) P.crouch = false;
  P.sprint = !!inp.sprint && f > 0.2 && !P.crouch && CAM.aim < 0.5 && !HELD;
  var aiming = CAM.aim > 0.5;
  var sp = (P.slide > 0 ? 0 : P.crouch ? CROUCH_SP : P.sprint ? SPRINT_SP : WALK_SP) * (P.spd > 0 ? 1.6 : 1) * (aiming ? 0.6 : 1) * (HELD ? 0.8 : 1);
  P.moving = l > 0.08 || P.slide > 0;
  if (P.act) {   // taunts + dances plant your feet; the moonwalk glides backwards instead
    sp = 0; P.moving = false; P.sprint = false; P.crouch = false;
    if (P.act.id === 'moonwalk') { P.vel.x = lerp(P.vel.x, -Math.sin(P.heading) * 1.7, Math.min(1, dt * 8)); P.vel.z = lerp(P.vel.z, -Math.cos(P.heading) * 1.7, Math.min(1, dt * 8)); }
    else { P.vel.x = lerp(P.vel.x, 0, Math.min(1, dt * 10)); P.vel.z = lerp(P.vel.z, 0, Math.min(1, dt * 10)); }
  }
  var fx = Math.sin(CAM.yaw), fz = Math.cos(CAM.yaw), rx = -Math.cos(CAM.yaw), rz = Math.sin(CAM.yaw);
  var vx = fx * f + rx * s, vz = fz * f + rz * s;
  /* Super Builder wave 1 (feel): weightier movement — snappier starts,
     a touch of slide on stops and turns, a little more air control.
     Slide mode above overrides velocity wholesale, so it is untouched. */
  var curSp = Math.hypot(P.vel.x, P.vel.z), tgtSp = l * sp;
  var accel = P.onGround ? (tgtSp > curSp ? 17 : 11) : 5.5;
  if (P.slide > 0) {
    P.slide -= dt; var ss = 10.5 * Math.max(0.3, P.slide / 0.75);
    P.vel.x = Math.sin(P.heading) * ss; P.vel.z = Math.cos(P.heading) * ss;
    if (P.slide <= 0) P.crouch = true;
  } else {
    P.vel.x = lerp(P.vel.x, vx * sp, Math.min(1, dt * accel));
    P.vel.z = lerp(P.vel.z, vz * sp, Math.min(1, dt * accel));
  }
  if (aiming) P.heading = angLerp(P.heading, CAM.yaw, Math.min(1, dt * 18));
  else if (l > 0.08 && P.slide <= 0 && P.flip <= 0) P.heading = angLerp(P.heading, Math.atan2(vx, vz), Math.min(1, dt * 12));
  // jump / double jump / backflip
  if (inp.jump) {
    if (P.onGround || P.airTime < 0.12) { P.vel.y = 7.6; P.onGround = false; P.jumps = 1; P.crouch = false; AUDIO.sfx('jump'); if (P.slide > 0) { P.slide = 0; P.vel.x *= 1.15; P.vel.z *= 1.15; } }
    else if (P.jumps < 2) {
      P.jumps = 2; P.vel.y = 7.0; AUDIO.sfx('doublejump');
      var backwards = f < -0.3 || inp.back;
      if (backwards) { P.flip = 0.62; P.flipDir = 1; AUDIO.sfx('flip'); P.vel.x -= Math.sin(P.heading) * 1.5; P.vel.z -= Math.cos(P.heading) * 1.5; floatText(P.pos, 'Backflip!', '#FFD23F'); }
      else if (l > 0.3) { P.flip = 0.62; P.flipDir = -1; }
    }
  }
  P.vel.y -= GRAV * dt;
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.pos.y += P.vel.y * dt;
  maybeRefresh(P.pos.x, P.pos.z);
  pushOut(P.pos, 0.33, nearSolids, P.pos.y);
  // cars are solid when you walk
  var cb = carBoxes(C.x, C.z, C.heading); if (P.pos.y < cb.h) pushOut(P.pos, 0.3, [cb]);
  for (var t = 0; t < TRAFFIC.length; t++) {
    var tc = TRAFFIC[t]; if (Math.abs(tc.x - P.pos.x) > 4 || Math.abs(tc.z - P.pos.z) > 4) continue;
    if (P.pos.y < 1.4 && pushOut(P.pos, 0.3, [carBoxes(tc.x, tc.z, tc.h)]) && tc.speed > 4 && P.hurt <= 0) onPlayerHit(4, tc.g.position);
  }
  PARKED.forEach(function (pk) { if (P.pos.y < 1.4) pushOut(P.pos, 0.3, [carBoxes(pk.x, pk.z, pk.h)]); });
  var g = groundAt(P.pos.x, P.pos.z, P.pos.y);
  if (P.pos.y <= g) {
    if (P.pound) groundPound();
    else if (!P.onGround && P.vel.y < -6) { AUDIO.sfx('land', { vol: Math.min(1, -P.vel.y / 16) }); if (P.vel.y < -14) CAM.shake = 0.2; }
    P.pos.y = g; P.vel.y = 0; P.onGround = true; P.jumps = 0; P.airTime = 0;
  } else { P.onGround = P.pos.y - g < 0.05; P.airTime += dt; }
  // trampolines in Puppy Park
  if (WORLD.tramps) WORLD.tramps.forEach(function (tp) {
    if (Math.hypot(P.pos.x - tp.x, P.pos.z - tp.z) < tp.r && P.pos.y < groundY(tp.x, tp.z) + 0.8 && P.vel.y <= 0) {
      P.vel.y = 17; P.onGround = false; P.jumps = 1; AUDIO.sfx('bounce'); if (tp.mesh) tp.squash = 0.3;
    }
  });
  if (P.pos.y < -20 && !(WORLD3 && WORLD3.inside())) respawn();   /* WORLD3: the interior lot sits at y=-120 */
  // footsteps
  if (P.onGround && P.moving && !P.crouch) { var stepK = Math.floor(P.phase / Math.PI); if (stepK !== P.stepAt) { P.stepAt = stepK; AUDIO.sfx('step', { vol: P.sprint ? 0.5 : 0.3 }); } }
  AV.position.copy(P.pos); AV.rotation.y = P.heading;
  if (HELD) { HELD.pos.set(P.pos.x, P.pos.y + 1.75, P.pos.z); if (HELD.group) { HELD.group.position.copy(HELD.pos); HELD.group.rotation.y = P.heading + Math.PI / 2; } }
}

/* rides expansion: the module owns propulsion/physics; here we add the same
   world interactions walking gets (solid cars, traffic bonks, trampolines) */
function rideStep(dt, inp) {
  RIDES.step(dt, inp);
  var cb = carBoxes(C.x, C.z, C.heading); if (P.pos.y < cb.h) pushOut(P.pos, 0.3, [cb]);
  for (var t = 0; t < TRAFFIC.length; t++) {
    var tc = TRAFFIC[t]; if (Math.abs(tc.x - P.pos.x) > 4 || Math.abs(tc.z - P.pos.z) > 4) continue;
    if (P.pos.y < 1.4 && pushOut(P.pos, 0.3, [carBoxes(tc.x, tc.z, tc.h)]) && tc.speed > 4 && P.hurt <= 0) onPlayerHit(4, tc.g.position);
  }
  PARKED.forEach(function (pk) { if (P.pos.y < 1.4) pushOut(P.pos, 0.3, [carBoxes(pk.x, pk.z, pk.h)]); });
  if (WORLD.tramps) WORLD.tramps.forEach(function (tp) {
    if (Math.hypot(P.pos.x - tp.x, P.pos.z - tp.z) < tp.r && P.pos.y < groundY(tp.x, tp.z) + 0.8 && P.vel.y <= 0) { RIDES.bounce(17); if (tp.mesh) tp.squash = 0.3; }
  });
  if (P.pos.y < -20 && !(WORLD3 && WORLD3.inside())) respawn();   /* WORLD3: the interior lot sits at y=-120 */
  AV.position.copy(P.pos); AV.position.y += RIDES.lift();
  AV.rotation.y = P.heading + RIDES.spinY();
}

/* ================= camera (third person, aim over shoulder) ================= */
var camPos = new T.Vector3(), camLook = new T.Vector3(), camInit = false, camWant = new T.Vector3();
var SENS = lsGet('jcity.sens', 1), INVERT = lsGet('jcity.invert', false);

/* ================= options menu settings (controls/options piece) =================
   SET mirrors SAVE.data.settings (defaults live in jadon-save.js). bindHud()
   wires the pause-menu controls to it, applySettings() pushes every value
   into the live game (no reload), and collectSave() writes it all back, so
   the unified save stays the single source of truth. */
var SET = {
  quality: 'auto',   // 'auto' follows the boot-time device pick (QUALITY)
  viewDist: 620,     // metres, 250..1200 — fog falloff + camera far (floored, see applySettings)
  hudMode: 'show',   // 'show' | 'auto' (fade after 4 s idle) | 'hide' | 'clean' (100% hidden — Maker request)
  fov: 64,           // base field of view, degrees, 55..80
  sfxVol: 0.8,       // SFX bus 0..1 (music volume is the radio volume)
  shake: true, reduceMotion: false, aimAssist: true,
  skyMode: 'cycle',  // Living Sky: 'cycle' | 'day' | 'golden' | 'night'
  dayLength: 12,     // minutes per full day cycle (5 | 12 | 25)
  winter: false      // winter mode: precipitation falls as snow
};
var lastInputAt = 0;
function motionCalm() { return REDUCED || SET.reduceMotion; }
function qualityTier() {
  if (SET.quality === 'low' || SET.quality === 'medium' || SET.quality === 'high' || SET.quality === 'ultra') return SET.quality;
  return QUALITY === 'high' ? 'high' : 'low';
}
function applySettings() {
  var t = qualityTier();
  // Per-tier pixel-ratio caps; adaptDpr() keeps chasing the cap every 2.5 s.
  //   low 1.0 · medium 1.25 · high 1.75 · ultra 2.0 (boot 'high' was 2, 'low' 1.5)
  DPR_CAP = t === 'low' ? 1 : t === 'medium' ? 1.25 : t === 'high' ? 1.75 : 2;
  if (renderer) {
    var sh = t !== 'low';
    var shType = (t === 'high' || t === 'ultra') ? T.PCFSoftShadowMap : T.PCFShadowMap;
    if (renderer.shadowMap.enabled !== sh || renderer.shadowMap.type !== shType) {
      renderer.shadowMap.enabled = sh;
      renderer.shadowMap.type = shType;
      if (sun) sun.castShadow = sh;
      if (scene) scene.traverse(function (o) { if (o.material) o.material.needsUpdate = true; });
    }
    if (dpr > DPR_CAP) { dpr = DPR_CAP; renderer.setPixelRatio(dpr); if (composer) composer.setPixelRatio(dpr); }
  }
  // View distance: the far plane is floored at 1300 m so the sky dome (scale
  // 1200) and the skyline ring are never clipped; the slider's visible work
  // is done by the fog falloff scaled in frame() (620 / viewDist).
  if (camera) { camera.far = Math.max(SET.viewDist, 1300); camera.updateProjectionMatrix(); }
  if (AUDIO && AUDIO.setSfxVolume) AUDIO.setSfxVolume(SET.sfxVol);
}
function loadSettingsFromSave() {
  if (!SAVE) return;
  var st = SAVE.data.settings || {};
  if (st.quality) SET.quality = st.quality;
  if (typeof st.viewDist === 'number') SET.viewDist = clamp(st.viewDist, 250, 1200);
  if (['show', 'auto', 'hide', 'clean'].indexOf(st.hudMode) >= 0) SET.hudMode = st.hudMode;
  if (typeof st.fov === 'number') SET.fov = clamp(st.fov, 55, 80);
  if (typeof st.sfxVol === 'number') SET.sfxVol = clamp(st.sfxVol, 0, 1);
  SET.shake = st.shake !== false;
  SET.reduceMotion = !!st.reduceMotion;
  SET.aimAssist = st.aimAssist !== false;
  if (st.skyMode) SET.skyMode = st.skyMode;
  if (typeof st.dayLength === 'number') SET.dayLength = clamp(st.dayLength, 3, 60);
  SET.winter = !!st.winter;
  if (typeof st.sens === 'number' && st.sens > 0) SENS = st.sens;
  INVERT = !!st.invert;
  applySettings();
}
/* HUD visibility: 'hide' and the idle 'auto' fade share one CSS switch
   (city.css: body.hud-off / body.hud-faded). The eye button, transient
   prompts, toasts, the crosshair and the touch controls always stay in
   'hide' mode — hiding those would make the game unplayable, not clean.
   'clean' is the 100% mode (Maker request Fm6ToRIUyfTdPthbm_EHT3Kwdi2VEiLc):
   city.css body.hud-clean hides every #app child except the .panel
   dialogs, so the pause menu stays reachable as the way back — Esc opens
   it, and U or a quick triple-tap on the touch screen restores the HUD. */
function applyHudMode() {
  doc.body.classList.toggle('hud-off', SET.hudMode === 'hide');
  doc.body.classList.toggle('hud-clean', SET.hudMode === 'clean');
  if (SET.hudMode !== 'auto') doc.body.classList.remove('hud-faded');
  lastInputAt = elapsed;
  var b = $('hudBtn');
  if (b) b.setAttribute('aria-pressed', (SET.hudMode === 'hide' || SET.hudMode === 'clean') ? 'true' : 'false');
}
function toggleHud() {
  /* U key / eye button / L3+R3: the quick toggle. From 'hide' or 'clean' it
     ALWAYS restores the full HUD; from anywhere else it hides the panels
     (the classic 'hide' mode — the eye button stays as the way back there).
     In 'clean' the eye button itself is hidden, so U, the triple-tap and
     Esc (pause menu) are the only ways back — all three are wired. */
  var wasClean = SET.hudMode === 'clean';
  SET.hudMode = (SET.hudMode === 'hide' || SET.hudMode === 'clean') ? 'show' : 'hide';
  var sel = $('setHud'); if (sel) sel.value = SET.hudMode;
  applyHudMode(); saveDirty();
  toast(SET.hudMode === 'hide' ? 'HUD hidden — the eye button, U key or L3+R3 brings it back' : (wasClean ? 'HUD is back — clean view off (U, triple-tap or Esc brings it back any time)' : 'HUD is back'));
}
/* Clean-HUD restore: quick triple-tap on the touch screen. Only counts in
   'clean' mode, only touch pointers, only taps close together in time and
   place — a look-drag (one long press) or taps in different corners never
   trip it, and firing can't either (the FIRE button is hidden in clean
   mode, so screen taps do nothing but look). Desktop players use U / Esc. */
var cleanTaps = [];
function cleanTapRestore(e) {
  if (SET.hudMode !== 'clean' || !e || e.pointerType !== 'touch') return;
  var now = Date.now();
  cleanTaps.push({ t: now, x: e.clientX || 0, y: e.clientY || 0 });
  while (cleanTaps.length && now - cleanTaps[0].t > 900) cleanTaps.shift();
  if (cleanTaps.length < 3) return;
  var a = cleanTaps[cleanTaps.length - 3], b2 = cleanTaps[cleanTaps.length - 1];
  if (b2.t - a.t > 900) return;
  if (Math.abs(b2.x - a.x) > 80 || Math.abs(b2.y - a.y) > 80) { cleanTaps = []; return; }
  cleanTaps = [];
  SET.hudMode = 'show';
  var sel = $('setHud'); if (sel) sel.value = 'show';
  applyHudMode(); saveDirty();
  toast('HUD is back — clean view off');
}
function cameraStep(dt, inp) {
  var aimWant = (P.mode === 'walk' && holdingGun() && inp.aimHeld && P.ko <= 0) ? 1 : 0;
  if (aimWant && CAM.aim < 0.5 && inp.aim) AUDIO.sfx('ui', { vol: 0.3 });
  if (!SET.shake || motionCalm()) CAM.shake = 0;   // options: shake off / reduce motion drains any queued shake
  CAM.aim = lerp(CAM.aim, aimWant, Math.min(1, dt * 17));   // controls2: ADS snap (was dt*12)
  var lk = CAM.aim > 0.5 ? 0.6 : 1;
  CAM.yaw -= inp.lookX * SENS * lk;
  // generous vertical look, but never over the top (controls2 headline)
  CAM.pitch = clamp(CAM.pitch + inp.lookY * SENS * lk * (INVERT ? -1 : 1), -0.9, 1.45);
  if (CAM.recoil) CAM.recoil = Math.max(0, CAM.recoil - dt * 0.09);   // recoil recovery
  if (CAM.bloom) CAM.bloom = Math.max(0, CAM.bloom - dt * 3.2);       // crosshair bloom recovery
  var tx = P.pos.x, tz = P.pos.z, ty, dist, side = 0;
  if (P.mode === 'drive') {
    var behind = C.heading + (C.speed < -1 ? Math.PI : 0);
    if (Math.abs(inp.lookX) < 0.0005) CAM.driveIdle = (CAM.driveIdle || 0) + dt; else CAM.driveIdle = 0;
    if (CAM.driveIdle > 1.4) CAM.yaw = angLerp(CAM.yaw, behind, Math.min(1, dt * 2.6));
    tx = C.x; tz = C.z; ty = 1.8; dist = 8.4 + Math.abs(C.speed) * 0.07;
  } else if (P.mode === 'dog') { ty = P.pos.y + 1.2; dist = 9 + D.speed * 0.08; }
  else { ty = P.pos.y + (P.crouch || P.slide > 0 ? 1.1 : 1.5); dist = lerp(CAM.dist, 2.4, CAM.aim); side = lerp(0, 0.75, CAM.aim); }
  var pitch = P.mode === 'drive' ? clamp(CAM.pitch, 0.05, 0.9) * 0.55 + 0.1 : CAM.pitch + (CAM.recoil || 0);   // recoil kicks the view up
  var dx = Math.sin(CAM.yaw), dz = Math.cos(CAM.yaw), rx = -Math.cos(CAM.yaw), rz = Math.sin(CAM.yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  tx += rx * side; tz += rz * side;
  var d = dist;
  for (var s2 = 0.6; s2 <= dist; s2 += 0.5) {
    var x = tx - dx * cp * s2, z = tz - dz * cp * s2, y = ty + sp * s2, blocked = false;
    for (var k = 0; k < nearSolids.length; k++) { var o = nearSolids[k]; if (Math.abs(x - o.x) < o.hw + 0.3 && Math.abs(z - o.z) < o.hd + 0.3 && y < o.h + 0.2) { blocked = true; break; } }
    if (blocked) { d = Math.max(1.0, s2 - 0.5); break; }
  }
  camWant.set(tx - dx * cp * d, Math.max(ty + sp * d, groundY(tx - dx * cp * d, tz - dz * cp * d) + 0.3), tz - dz * cp * d);
  if (!camInit) { camPos.copy(camWant); camInit = true; }
  camPos.lerp(camWant, Math.min(1, dt * (P.mode === 'drive' ? 7 : CAM.aim > 0.3 ? 22 : 14)));
  camera.position.copy(camPos);
  if (CAM.shake > 0) { camera.position.x += (Math.random() - 0.5) * CAM.shake * 0.5; camera.position.y += (Math.random() - 0.5) * CAM.shake * 0.3; CAM.shake = Math.max(0, CAM.shake - dt * 2.5); }
  // look along the camera direction (so aim = screen centre)
  camLook.set(camera.position.x + dx * cp * 20, camera.position.y - sp * 20 + (ty - (camPos.y - sp * d)) * 0, camera.position.z + dz * cp * 20);
  if (P.mode === 'drive' || P.mode === 'dog' || CAM.aim < 0.5) camLook.set(tx, ty - 0.05, tz);
  camera.lookAt(camLook);
  var kick = motionCalm() ? 0 : 1;   // reduce motion also calms the speed FOV kicks
  var fovT = P.mode === 'drive' ? SET.fov + kick * Math.min(14, Math.abs(C.speed) * 0.45) : P.mode === 'ride' ? SET.fov + kick * Math.min(12, Math.abs(RIDES ? RIDES.speed() : 0) * 0.55) : P.mode === 'dog' ? SET.fov + 2 + kick * Math.min(12, D.speed * 0.4) : lerp(P.sprint ? SET.fov + 6 * kick : SET.fov, Math.round(SET.fov * 0.75), CAM.aim);
  if (Math.abs(camera.fov - fovT) > 0.1) { camera.fov = lerp(camera.fov, fovT, Math.min(1, dt * 5)); camera.updateProjectionMatrix(); }
  $('crosshair').hidden = !(holdingGun() && P.mode === 'walk');
  $('crosshair').classList.toggle('aim', CAM.aim > 0.5);
  // controls2: JS owns the crosshair scale now — tight in ADS, blooming with spread
  $('crosshair').style.transform = 'scale(' + ((CAM.aim > 0.5 ? 0.65 : 1) * (1 + (CAM.bloom || 0) * 0.9)).toFixed(3) + ')';
}

/* ================= places, perks, prompts ================= */
var NEAR = null, PROMPT_AT = 0, W3P = null;   /* W3P: world3 prompt scratch (no per-frame allocation) */
function updatePrompt() {
  NEAR = null; var txt = '';
  if (P.ko > 0) { $('prompt').hidden = true; return; }
  if (P.mode === 'drive') { if (Math.abs(C.speed) < 2.5) { NEAR = { kind: 'exitCar' }; txt = 'Get out'; } }
  else if (P.mode === 'dog') { NEAR = { kind: 'dismount' }; txt = 'Hop off Rocket'; }
  else if (P.mode === 'ride') { NEAR = { kind: 'dismountRide' }; txt = 'Hop off'; }
  else {
    var roof = LM.tower && LM.tower.roof;
    if (TROLL && TROLL.wantsPrompt()) { NEAR = { kind: 'trollHelp' }; txt = 'Help ' + (TROLL.promptName ? TROLL.promptName() : 'Grumble') + ' up?'; }
    else if (WORLD3 && (W3P = WORLD3.nearPrompt())) { NEAR = { kind: 'w3' }; txt = W3P.text; }
    else if (roof && Math.abs(P.pos.y - roof.y) < 1.5 && Math.hypot(P.pos.x - roof.x, P.pos.z - roof.z) < 4) { NEAR = { kind: 'elevatorDown' }; txt = 'Elevator down'; }
    else {
      var car = nearestCar(P.pos.x, P.pos.z, 4.2);
      var dpos = DOG.pos || DOG.group.position;
      var rack = null, racks = JL.rideRacks();
      for (var ri = 0; ri < racks.length; ri++) { if (Math.hypot(P.pos.x - racks[ri].x, P.pos.z - racks[ri].z) < 3.4 && P.pos.y < 4) { rack = racks[ri]; break; } }
      var pk = RIDES ? RIDES.parkedAt() : null;
      if (dpos.distanceTo(P.pos) < 3.8) { NEAR = { kind: 'dog' }; txt = 'Ride Rocket'; }
      else if (rack) { NEAR = { kind: 'rack' }; txt = 'Grab a ride (tap again to swap)'; }
      else if (car && P.pos.y < 2) {
        NEAR = { kind: 'car', car: car };
        if (car.kind === 'mine') txt = 'Get in your car';
        else if (car.kind === 'traffic' && car.t.claim) txt = 'Driver is pulling over…';
        else if (car.kind === 'traffic' && car.t.speed >= 2.5) txt = 'Stop this ' + (car.t.g.userData.kind === 'van' ? 'van' : 'car') + '!';
        else if (car.kind === 'street') txt = 'Hop in this car';
        else txt = 'Hop in this ' + ((car.t && car.t.g.userData.kind === 'van') || (car.p && car.p.g.userData.kind === 'van') ? 'van' : 'car');
      }
      else if (pk && Math.hypot(P.pos.x - pk.x, P.pos.z - pk.z) < 2.2) { NEAR = { kind: 'ridePickup' }; txt = 'Hop on your ' + RIDE_KINDS[pk.kind].name.toLowerCase(); }
      else if (DAD && DAD.nearPlayer(3.4) && DAD.promptText()) { NEAR = { kind: 'dad' }; txt = DAD.promptText(); }   /* DAD PIECE */
      else {
        var mp = MISSIONS ? MISSIONS.nearPrompt(P.pos) : null;
        if (mp) { NEAR = { kind: 'mission' }; txt = mp.text; }
        else {
          var best = null, bd = 5.2;
          PLACES.forEach(function (p) { var d = Math.hypot(P.pos.x - p.entrance.x, P.pos.z - p.entrance.z); if (d < bd && P.pos.y < 3) { bd = d; best = p; } });
          if (best) { NEAR = { kind: 'place', place: best }; txt = best.fun || best.name; }
        if (best && best.kind === 'pizza' && CHAL && CHAL.promptVisible()) txt = 'Start the DELIVERY DASH!';   /* SUPER wave 3 */
        }
      }
    }
  }
  var el = $('prompt'), btn = $('tUse');
  if (txt) { el.innerHTML = (INPUT.lastDevice === 'pad' ? '<kbd class="pad">X</kbd> ' : INPUT.lastDevice === 'touch' ? '' : '<kbd>E</kbd> ') + esc(txt); el.hidden = false; if (btn) btn.classList.add('ready'); }
  else { el.hidden = true; if (btn) btn.classList.remove('ready'); }
}
function interact() {
  AUDIO.ensure();
  if (!NEAR) return;
  if (NEAR.kind === 'car') enterCar(NEAR.car);
  else if (NEAR.kind === 'trollHelp') { if (TROLL) TROLL.helpUp(); }
  else if (NEAR.kind === 'w3') { if (WORLD3) WORLD3.interact(); }
  else if (NEAR.kind === 'exitCar') exitCar();
  else if (NEAR.kind === 'dog') mountDog();
  else if (NEAR.kind === 'dismount') dismountDog();
  else if (NEAR.kind === 'elevatorDown') { var e = LM.tower.door; P.pos.set(e.x, groundY(e.x, e.z + 3), e.z + (e.face === 'N' ? -3 : 3)); P.vel.set(0, 0, 0); AUDIO.sfx('ding'); refreshNear(P.pos.x, P.pos.z); camInit = false; }
  else if (NEAR.kind === 'rack') { var rk = RIDES.cycleRack(); toast(RIDE_KINDS[rk].name + '! ' + RIDE_KINDS[rk].hint, 3800); }
  else if (NEAR.kind === 'dismountRide') RIDES.dismount();
  else if (NEAR.kind === 'ridePickup') { var pk2 = RIDES.mountParked(); if (pk2) toast(RIDE_KINDS[pk2].name + '! ' + RIDE_KINDS[pk2].hint, 3800); }
  else if (NEAR.kind === 'dad') { if (DAD) DAD.interact(); }   /* DAD PIECE */
  else if (NEAR.kind === 'place') { if (!(NEAR.place.kind === 'pizza' && CHAL && CHAL.promptVisible())) usePlace(NEAR.place); }   /* SUPER wave 3 C5 */
  else if (NEAR.kind === 'mission') { if (MISSIONS) MISSIONS.interact(); }
}
var PERK_CD = {};
function usePlace(pl) {
  AUDIO.sfx('ding');
  if (pl.kind === 'tower' && LM.tower.roof) { var r = LM.tower.roof; P.pos.set(r.x, r.y, r.z + 2); P.vel.set(0, 0, 0); refreshNear(r.x, r.z); camInit = false; toast("Top of Jadon's Tower! Grab the gems, or call Rocket and fly"); return; }
  if (pl.kind === 'toys') { D.cape = (D.cape + 1) % CAPES.length; DOG.setCape(CAPES[D.cape]); lsSet('jcity.cape', D.cape); toast('Rocket got a new cape!'); return; }
  if (pl.kind === 'arcade') { startBonk(); return; }
  if (pl.kind === 'pizza') { P.str = 30; heal(10); AUDIO.sfx('eat'); toast('Pizza power! Super strength for 30 seconds'); renderStats(); return; }
  if (pl.kind === 'icecream') { P.spd = 30; AUDIO.sfx('eat'); toast('Brain freeze! Super speed for 30 seconds'); renderStats(); return; }
  if (pl.kind === 'park') { D.treat = 6; AUDIO.sfx('bark'); toast('Rocket got a treat and is so happy!'); return; }
  if (pl.kind === 'gas') {
    if ((PERK_CD[pl.id] || 0) > elapsed) { toast('The nugget fryer needs a few seconds...'); return; }
    PERK_CD[pl.id] = elapsed + 8;
    if (P.hp >= P.maxHp) { toast('You\'re already full health! Nuggets are here when you need them'); return; }
    heal(25 + 15); AUDIO.sfx('eat'); setTimeout(function () { AUDIO.sfx('drink'); }, 400);
    floatText(P.pos, 'Nuggets + fruit punch! +40', '#FFD23F'); return;
  }
  toast(pl.name);
}
function startBonk() {
  if (P.bonk > 0) { toast('Bonk Challenge already going!'); return; }
  P.bonk = 60; P.bonkScore = 0; $('bonk').hidden = false; renderBonk(); AUDIO.sfx('win', { vol: 0.5 });
  toast('Bonk Challenge! Slap, throw and paint as many people as you can in 60 seconds', 3800);
}
function renderBonk() { $('bonkScore').textContent = P.bonkScore; $('bonkTime').textContent = Math.ceil(P.bonk); }
/* Adventure Log (SPEC-4 wiring): a dance that pulls in 5+ dancers is news */
function logParty(count) {
  if (!count || count < 5) return;
  var place = 'the city', bd = 1e9;
  for (var i = 0; i < PLACES.length; i++) { var pl = PLACES[i], dd = Math.hypot(pl.x - P.pos.x, pl.z - P.pos.z); if (dd < bd) { bd = dd; place = pl.name; } }
  var song = '';
  try { if (RADIO) { var rs = RADIO.state(); if (rs && rs.playing && rs.track) song = rs.track.title || ''; } } catch (e) {}
  try { if (window.JadonLog) window.JadonLog.post('dance_party', { place: place, count: count, song: song }); } catch (e) {}
}
function endBonk() {
  $('bonk').hidden = true; var best = lsGet('jcity.bonk', 0);
  if (P.bonkScore > best) { lsSet('jcity.bonk', P.bonkScore); AUDIO.sfx('win'); toast('New record: ' + P.bonkScore + ' bonks!', 4000); try { if (window.JadonLog) window.JadonLog.post('new_record', { record: 'Bonk Challenge', value: P.bonkScore + ' bonks', place: 'the city' }); } catch (e) {} }
  else toast('Bonk Challenge over: ' + P.bonkScore + ' bonks (best ' + best + ')', 4000);
}

/* ================= HUD: toast, bubbles, floating text ================= */
var TOAST_T = 0;
function toast(msg, ms) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(TOAST_T); TOAST_T = setTimeout(function () { t.hidden = true; }, ms || 2600); }
var BANNER_T = 0;
function showRescueBanner(msg, ms) { var b = $('rescueBanner'); if (!b) { toast(msg, ms); return; } b.textContent = msg; b.hidden = false; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); clearTimeout(BANNER_T); BANNER_T = setTimeout(function () { b.hidden = true; b.classList.remove('on'); }, ms || 2300); }   /* RESCUE PIECE */
var BUBBLES = [], FLOATS = [], projV = new T.Vector3();
function bubble(pos, text, ms) {
  var b = BUBBLES.filter(function (x) { return x.until < elapsed; })[0];
  if (!b) { if (BUBBLES.length >= 8) b = BUBBLES.sort(function (a, c) { return a.until - c.until; })[0]; else { var el = doc.createElement('div'); el.className = 'bubble'; $('overlay').appendChild(el); b = { el: el }; BUBBLES.push(b); } }
  b.pos = pos; b.text = text; b.until = elapsed + (ms || 2600) / 1000; b.el.textContent = text; b.el.style.display = '';
}
function floatText(pos, text, color) {
  var f = FLOATS.filter(function (x) { return x.until < elapsed; })[0];
  if (!f) { var el = doc.createElement('div'); el.className = 'floaty'; $('overlay').appendChild(el); f = { el: el, p: new T.Vector3() }; FLOATS.push(f); }
  f.p.copy(pos); f.p.y += 2; f.t0 = elapsed; f.until = elapsed + 1.3; f.el.textContent = text; f.el.style.color = color || '#fff'; f.el.style.display = '';
}
function overlayStep() {
  var w = W.innerWidth, h = W.innerHeight;
  BUBBLES.forEach(function (b) {
    if (b.until < elapsed || !b.pos) { b.el.style.display = 'none'; return; }
    projV.copy(b.pos); projV.y += 2.3; projV.project(camera);
    var far = camera.position.distanceTo(b.pos) > 40;
    if (projV.z > 1 || far) { b.el.style.display = 'none'; return; }
    b.el.style.display = ''; b.el.style.transform = 'translate(' + ((projV.x + 1) / 2 * w) + 'px,' + ((1 - projV.y) / 2 * h) + 'px) translate(-50%,-100%)';
  });
  FLOATS.forEach(function (f) {
    if (f.until < elapsed) { f.el.style.display = 'none'; return; }
    var k = (elapsed - f.t0) / 1.3; projV.copy(f.p); projV.y += k * 1.2; projV.project(camera);
    if (projV.z > 1) { f.el.style.display = 'none'; return; }
    f.el.style.display = ''; f.el.style.opacity = String(1 - k * k);
    f.el.style.transform = 'translate(' + ((projV.x + 1) / 2 * w) + 'px,' + ((1 - projV.y) / 2 * h) + 'px) translate(-50%,-50%) scale(' + (1 + (1 - k) * 0.2) + ')';
  });
}
function renderStats() {
  if (MISSIONS && MISSIONS.state) MISSIONS.state.grenades = P.grenades;   // one grenade stock: core owns it, missions mirrors it
  var k = P.hp / P.maxHp;
  $('hpFill').style.width = (k * 100) + '%';
  $('hpFill').style.background = k > 0.6 ? 'linear-gradient(90deg,#2ED47A,#7CFF8A)' : k > 0.3 ? 'linear-gradient(90deg,#FFB02E,#FFD23F)' : 'linear-gradient(90deg,#FF3B5C,#FF7A7A)';
  var gh = $('hpGhost'); if (gh) gh.style.width = (k * 100) + '%';   // drains slowly behind the real bar (CSS transition delay)
  var hpEl = $('hpFill').parentNode.parentNode; if (hpEl && hpEl.classList) hpEl.classList.toggle('low', k <= 0.3);
  $('hpText').textContent = Math.ceil(P.hp);
  $('coins').textContent = P.coins; $('gems').textContent = P.gems;
  var slots = doc.querySelectorAll('#slots .slot');
  for (var i = 0; i < slots.length; i++) { slots[i].classList.toggle('on', i === P.slot); slots[i].classList.toggle('locked', i === 2 && !P.hasBlaster); }
  $('slotBoss').hidden = !P.boss;
  $('ammo').hidden = !(P.slot === 2 && P.hasBlaster);
  $('ammoClip').textContent = P.infinite ? '∞' : P.reload > 0 ? '...' : P.clip; $('ammoRes').textContent = P.infinite ? '∞' : P.ammo;
  var gc = $('grenadeCount'); if (gc) gc.textContent = P.infinite ? '∞' : P.grenades;   // SPEC-2: POP! count label is live
  var perks = []; if (P.str > 0) perks.push('💪 ' + Math.ceil(P.str)); if (P.spd > 0) perks.push('⚡ ' + Math.ceil(P.spd));
  $('perks').textContent = perks.join('   '); $('perks').hidden = !perks.length;
}
var WHERE_AT = 0;
function renderWhere() {
  var txt = JL.nearestStreetName(P.pos.x, P.pos.z);
  var best = null, bd = 60; PLACES.forEach(function (p) { var d = Math.hypot(P.pos.x - p.x, P.pos.z - p.z); if (d < bd) { bd = d; best = p; } });
  if (best) txt += ' · ' + best.name;
  if (P.mode === 'dog' && P.pos.y > 4) txt = 'Flying ' + Math.round(P.pos.y) + ' m up · ' + txt;
  $('where').textContent = txt;
  if (P.mode === 'drive') $('speed').textContent = Math.round(Math.abs(C.speed) * 2.23694);
}
var RADIO_CHIP_T = 0, lastTalk = '';
function renderRadio(rst, talkLine) {
  if (talkLine) lastTalk = talkLine;
  var st = rst || (RADIO ? RADIO.state() : null);
  if (st) {
    $('radioStation').textContent = st.stationId === 'off' ? 'Radio off' : st.stationName + (st.stationSub ? ' · ' + st.stationSub : '');
    $('radioTitle').textContent = st.stationId === 'talk' ? (lastTalk || st.title) : (st.track ? st.track.title : st.title);
    $('radioPlay').textContent = st.playing ? 'Pause' : 'Play';
    var npS = $('npStation'), npT = $('npTitle');
    if (npS) npS.textContent = st.stationId === 'off' ? 'Radio off' : st.stationName + (st.stationSub ? ' · ' + st.stationSub : '');
    if (npT) npT.textContent = st.stationId === 'off' ? 'Pick a station!' : st.stationId === 'talk' ? (lastTalk || 'Town announcements') : (st.track ? st.track.title + ' — by 3000 Studios' : 'Station ident…');
    var bar = doc.querySelector('.radio');
    if (bar) {
      bar.classList.add('radio--big');
      clearTimeout(RADIO_CHIP_T);
      RADIO_CHIP_T = setTimeout(function () { bar.classList.remove('radio--big'); }, 3000);
    }
  }
  if (AUDIO) $('radioMute').textContent = AUDIO.isMuted() ? 'Sound off' : 'Sound on';
}
/* ================= GPS + maps ================= */
var ROUTE = null, ROUTE_MESH = null, DEST_BEAM = null, ROUTE_AT = -9, CHEV = null, lastTurnKey = '';
function makeBeam(color, r, h) {
  var m = new T.Mesh(new T.CylinderGeometry(r, r, h, 16, 1, true), new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.5, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false }));
  m.position.y = h / 2; m.renderOrder = 3; return m;
}
function setRoute(place) {
  ROUTE = { place: place, r: null }; ROUTE_AT = -9; lastTurnKey = '';
  if (DEST_BEAM) scene.remove(DEST_BEAM);
  DEST_BEAM = makeBeam(new T.Color(place.color || '#FFD75E').getHex(), 1.8, 220); DEST_BEAM.position.set(place.entrance.x, 0, place.entrance.z); scene.add(DEST_BEAM);
  updateRoute(); closeMap();
  toast('Going to ' + place.name + ' · ' + JL.fmtDist(ROUTE.r ? ROUTE.r.length : 0));
  AUDIO.chime();
}
function clearRoute() {
  ROUTE = null; if (ROUTE_MESH) { scene.remove(ROUTE_MESH); ROUTE_MESH.geometry.dispose(); ROUTE_MESH = null; }

/* SUPER wave 3: modules route to raw coordinates; wrap them as a place. */
function deliveryRoutePlace(target, label) {
  return {
    id: target.id || '', kind: target.kind || '', name: label || target.name || 'Delivery',
    color: target.color || '#FFA24A', fun: '', x: target.x, z: target.z,
    entrance: { x: target.x, z: target.z }, route: { x: target.x, z: target.z }
  };
}
  if (DEST_BEAM) { scene.remove(DEST_BEAM); DEST_BEAM = null; }
  $('turn').hidden = true;
}
function chevTex() {
  var c = doc.createElement('canvas'); c.width = 64; c.height = 64; var g = c.getContext('2d');
  g.fillStyle = 'rgba(255,215,94,0.55)'; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#fff6d0'; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(12, 44); g.lineTo(32, 20); g.lineTo(52, 44); g.stroke();
  var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; return t;
}
function laneLine(src, off) {
  var n = src.length; if (n < 2) return src.slice();
  function rightOf(a, b) { var dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: -dz / l, z: dx / l }; }
  var out = [];
  for (var i = 0; i < n; i++) {
    var ra = i > 0 ? rightOf(src[i - 1], src[i]) : null, rb = i < n - 1 ? rightOf(src[i], src[i + 1]) : null, mx, mz, k;
    if (!ra) { mx = rb.x * off; mz = rb.z * off; }
    else if (!rb) { mx = ra.x * off; mz = ra.z * off; }
    else { var sx = ra.x + rb.x, sz = ra.z + rb.z, sl = Math.hypot(sx, sz); if (sl < 0.2) { mx = ra.x * off; mz = ra.z * off; } else { sx /= sl; sz /= sl; k = off / Math.max(0.35, sx * ra.x + sz * ra.z); mx = sx * k; mz = sz * k; } }
    out.push({ x: src[i].x + mx, z: src[i].z + mz });
  }
  var a0 = out[0], b0 = out[1], dx = b0.x - a0.x, dz = b0.z - a0.z, L2 = dx * dx + dz * dz || 1;
  var t = clamp(((P.pos.x - a0.x) * dx + (P.pos.z - a0.z) * dz) / L2, 0, 0.98);
  out[0] = { x: a0.x + dx * t, z: a0.z + dz * t };
  return out;
}
function updateRoute() {
  if (!ROUTE) return;
  var tgt = ROUTE.place.route || ROUTE.place.entrance;
  if (P.mode === 'dog') {
    // flying: straight line, no road ribbon
    if (ROUTE_MESH) ROUTE_MESH.visible = false;
    var dd = Math.hypot(P.pos.x - tgt.x, P.pos.z - tgt.z);
    $('turnArrow').textContent = '➤'; $('turnText').textContent = 'Fly to ' + ROUTE.place.name; $('turnDist').textContent = JL.fmtDist(dd) + ' to go'; $('turn').hidden = false;
    if (dd < 12) { var pl0 = ROUTE.place; clearRoute(); AUDIO.chime(); toast('You made it to ' + pl0.name + '!'); }
    return;
  }
  var r = JL.route(P.pos.x, P.pos.z, tgt.x, tgt.z); ROUTE.r = r; if (!r) return;
  var pos = [], uv = [], idx = [], acc = 0, w = 1.3, y = 0.06, pts = laneLine(r.points, JL.LANE_OFF);
  for (var i = 1; i < pts.length; i++) {
    var a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); if (l < 0.3) continue;
    var nx = dz / l * w, nz = -dx / l * w, base = pos.length / 3;
    pos.push(a.x - nx, y, a.z - nz, b.x - nx, y, b.z - nz, b.x + nx, y, b.z + nz, a.x + nx, y, a.z + nz);
    uv.push(0, acc / 3, 0, (acc + l) / 3, 1, (acc + l) / 3, 1, acc / 3);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3); acc += l;
  }
  var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  if (!ROUTE_MESH) {
    CHEV = CHEV || chevTex();
    ROUTE_MESH = new T.Mesh(g, new T.MeshBasicMaterial({ map: CHEV, transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }));
    ROUTE_MESH.renderOrder = 2; scene.add(ROUTE_MESH);
  } else { ROUTE_MESH.geometry.dispose(); ROUTE_MESH.geometry = g; ROUTE_MESH.visible = true; }
  var nt = JL.nextTurn(r), total = r.length + Math.hypot(P.pos.x - r.points[0].x, P.pos.z - r.points[0].z);
  var arrow = { left: '↰', right: '↱', uturn: '↶', arrive: '◎' }[nt.kind] || '↑';
  var text = nt.kind === 'arrive' ? (nt.dist < 25 ? 'Almost at ' + ROUTE.place.name : ROUTE.place.name + ' on ' + nt.onto + ' in ' + JL.fmtDist(nt.dist)) : 'Turn ' + nt.kind + ' onto ' + nt.onto + ' in ' + JL.fmtDist(nt.dist);
  if (nt.kind === 'uturn') text = 'Turn around in ' + JL.fmtDist(nt.dist);
  $('turnArrow').textContent = arrow; $('turnText').textContent = text; $('turnDist').textContent = JL.fmtDist(total) + ' to go';
  $('turn').hidden = false;
  var key = nt.kind + nt.onto; if (key !== lastTurnKey && nt.dist < 60 && nt.kind !== 'arrive') { lastTurnKey = key; AUDIO.chime(); }
  var de = Math.hypot(P.pos.x - ROUTE.place.entrance.x, P.pos.z - ROUTE.place.entrance.z), dr = Math.hypot(P.pos.x - tgt.x, P.pos.z - tgt.z);
  if ((P.mode === 'drive' && dr < 16) || de < 7) { var pl = ROUTE.place; clearRoute(); AUDIO.chime(); toast('You made it to ' + pl.name + '! ' + (P.mode === 'drive' ? 'Hop out and walk to the door.' : '')); }
}
var MAPC = null;
function buildMapImage() {
  var S = Math.ceil((JL.HALF + 90) * 2), c = doc.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d'), o = S / 2;
  g.fillStyle = '#2f6a3a'; g.fillRect(0, 0, S, S);   // outskirts grass (rides expansion: the map covers the hills now)
  g.strokeStyle = '#2b2f37'; g.lineWidth = JL.RING_W; g.beginPath(); g.arc(o, o, JL.RING_R, 0, 6.3); g.stroke();
  LAYOUT.blocks.forEach(function (b) { g.fillStyle = b.special && b.special.kind === 'park' ? '#2f6a3a' : '#454b56'; g.fillRect(o + b.x - JL.BLOCK_HALF, o + b.z - JL.BLOCK_HALF, JL.BLOCK_HALF * 2, JL.BLOCK_HALF * 2); });
  g.fillStyle = '#8f9aa8'; g.fillRect(o + JL.PARK.x - JL.PARK.hw, o + JL.PARK.z - JL.PARK.hd, JL.PARK.hw * 2, JL.PARK.hd * 2);
  g.fillStyle = '#0b0d12'; g.font = '800 13px "Space Grotesk", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('SKATE PARK', o + JL.PARK.x, o + JL.PARK.z);
  LAYOUT.fillers.forEach(function (p) { var s = JL.fillerSpec(p); g.fillStyle = '#5c6472'; g.fillRect(o + p.x - s.w, o + p.z - s.d, s.w * 2, s.d * 2); });
  PLACES.forEach(function (p) { if (p.kind === 'park') return; g.fillStyle = p.color || '#FFD75E'; g.fillRect(o + p.x - 20, o + p.z - 20, 40, 40); });
  g.fillStyle = '#0b0d12'; g.font = '800 13px "Space Grotesk", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  PLACES.forEach(function (p) { var lbl = { tower: 'JADON', toys: 'TOYS', arcade: 'ARCADE', pizza: 'PIZZA', icecream: 'ICE CREAM', gas: 'GAS', park: '' }[p.kind]; if (lbl) { g.fillStyle = p.kind === 'park' ? '#fff' : '#0b0d12'; g.fillText(lbl, o + p.x, o + p.z); } });
  MAPC = c;
}
function drawMapOverlay(g, toPx, scale, t) {
  if (ROUTE && ROUTE.r && P.mode !== 'dog') {
    g.strokeStyle = '#FFD75E'; g.lineWidth = Math.max(2.5, 4 * scale); g.lineJoin = 'round'; g.beginPath();
    var p0 = toPx(P.pos.x, P.pos.z); g.moveTo(p0[0], p0[1]);
    ROUTE.r.points.forEach(function (p) { var q = toPx(p.x, p.z); g.lineTo(q[0], q[1]); }); g.stroke();
  }
  if (ROUTE) { var d = toPx(ROUTE.place.entrance.x, ROUTE.place.entrance.z); g.fillStyle = '#FFD75E'; g.beginPath(); g.arc(d[0], d[1], 6 + Math.sin(t * 5) * 1.5, 0, 6.3); g.fill(); }
  var c = toPx(C.x, C.z); g.fillStyle = '#3DD7FF'; g.fillRect(c[0] - 3, c[1] - 3, 6, 6);
  var dp = DOG.pos || DOG.group.position, dq = toPx(dp.x, dp.z);
  if (P.mode !== 'dog') {
    g.fillStyle = '#FFB36B'; g.beginPath(); g.arc(dq[0], dq[1], 4, 0, 6.3); g.fill();
    if (DOG_OUT) {
      // world2: a waiting Rocket gets a labelled, gently pulsing marker so Jadon can always find him again
      g.strokeStyle = '#FFB36B'; g.lineWidth = 2; g.beginPath(); g.arc(dq[0], dq[1], 7 + Math.sin(t * 3) * 1.5, 0, 6.3); g.stroke();
      if (scale > 0.7) { g.fillStyle = '#FFB36B'; g.font = '800 11px "Space Grotesk", Arial'; g.textAlign = 'center'; g.fillText('Rocket', dq[0], dq[1] - 12); }
    }
  }
  if (NET && NET.state !== 'off') NET.remoteTargets().forEach(function (r) { var q = toPx(r.pos.x, r.pos.z); g.fillStyle = '#FF5CE1'; g.beginPath(); g.arc(q[0], q[1], 4.5, 0, 6.3); g.fill(); });
  var me = toPx(P.pos.x, P.pos.z), h = P.mode === 'drive' ? C.heading : P.heading;
  g.save(); g.translate(me[0], me[1]); g.rotate(-h + Math.PI); g.fillStyle = '#ffffff'; g.strokeStyle = '#0b0d12'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
}
function drawMini(t) {
  var cv = $('mini'); if (!MAPC || !cv.offsetWidth) return;
  var dprm = Math.min(2, W.devicePixelRatio || 1), Sz = cv.offsetWidth;
  if (cv.width !== Math.round(Sz * dprm)) { cv.width = cv.height = Math.round(Sz * dprm); }
  var g = cv.getContext('2d'); g.setTransform(dprm, 0, 0, dprm, 0, 0);
  var R = 140, k = Sz / (R * 2), o = MAPC.width / 2, px = P.pos.x, pz = P.pos.z;
  g.clearRect(0, 0, Sz, Sz); g.save(); g.beginPath(); g.arc(Sz / 2, Sz / 2, Sz / 2, 0, 6.3); g.clip();
  g.fillStyle = '#1b1e24'; g.fillRect(0, 0, Sz, Sz);
  g.drawImage(MAPC, o + px - R, o + pz - R, R * 2, R * 2, 0, 0, Sz, Sz);
  drawMapOverlay(g, function (x, z) { return [(x - px) * k + Sz / 2, (z - pz) * k + Sz / 2]; }, 0.6, t);
  g.restore();
}
function openMap() {
  var m = $('bigmap'); m.hidden = false; if (INPUT) INPUT.unlockPointer();
  if (AUDIO) AUDIO.sfx('page', { vol: 0.7 });
  var list = $('mapList'); list.innerHTML = '';
  if (DOG_OUT && DOG) {
    // world2: a waiting Rocket is a destination too — tap to get the route line to him
    var rb = doc.createElement('button'); rb.className = 'dest';
    rb.innerHTML = '<i></i><span>Rocket</span><em>Waiting right here — good boy</em><b>' + esc(JL.fmtDist(Math.hypot(P.pos.x - D.stayX, P.pos.z - D.stayZ))) + '</b>';
    rb.firstChild.style.setProperty('--c', '#FFB36B');
    rb.addEventListener('click', function () { setRoute({ name: 'Rocket', color: '#FFB36B', entrance: { x: D.stayX, z: D.stayZ } }); });
    list.appendChild(rb);
  }
  PLACES.slice().sort(function (a, b) { return Math.hypot(P.pos.x - a.entrance.x, P.pos.z - a.entrance.z) - Math.hypot(P.pos.x - b.entrance.x, P.pos.z - b.entrance.z); }).forEach(function (p) {
    var b = doc.createElement('button'); b.className = 'dest';
    b.innerHTML = '<i></i><span>' + esc(p.name) + '</span><em>' + esc(p.fun || '') + '</em><b>' + esc(JL.fmtDist(Math.hypot(P.pos.x - p.entrance.x, P.pos.z - p.entrance.z))) + '</b>';
    b.firstChild.style.setProperty('--c', p.color || '#FFD75E');
    b.addEventListener('click', function () { setRoute(p); });
    list.appendChild(b);
  });
  drawBig();
}
function drawBig() {
  var cv = $('bigCanvas'); var Sz = Math.min(cv.parentNode.clientWidth, 560), dprm = Math.min(2, W.devicePixelRatio || 1);
  cv.style.width = cv.style.height = Sz + 'px'; cv.width = cv.height = Math.round(Sz * dprm);
  var g = cv.getContext('2d'); g.setTransform(dprm, 0, 0, dprm, 0, 0);
  var k = Sz / MAPC.width, o = MAPC.width / 2;
  g.drawImage(MAPC, 0, 0, Sz, Sz);
  drawMapOverlay(g, function (x, z) { return [(x + o) * k, (z + o) * k]; }, 0.8, elapsed);
  cv.onclick = function (e) {
    var r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / k - o, z = (e.clientY - r.top) / k - o, best = null, bd = 40;
    PLACES.forEach(function (p) { var d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } });
    if (best) setRoute(best);
  };
}
function closeMap() { $('bigmap').hidden = true; if (AUDIO) AUDIO.sfx('page', { vol: 0.4, pitch: 0.8 }); }

/* ================= menu, multiplayer UI ================= */
function openMenu() { $('help').hidden = false; INPUT.unlockPointer(); if (AUDIO) AUDIO.sfx('page', { vol: 0.7 }); }
function closeMenu() { $('help').hidden = true; if (AUDIO) AUDIO.sfx('page', { vol: 0.4, pitch: 0.8 }); }
function anyPanelOpen() { return !$('help').hidden || !$('bigmap').hidden || !$('mp').hidden || !$('owner').hidden || !$('outfits').hidden || !$('maker').hidden || (DAD && DAD.panelOpen()) || !!(PHOTO && PHOTO.active) || !$('collectPanel').hidden || (LEAGUE && LEAGUE.panelOpen()); }   /* SUPER wave 3: collection page blocks input */   /* DAD PIECE: spelling bee blocks game input; SUPER wave 1: photo mode too */
var NET_LOADING = null;
function openMp() {
  $('help').hidden = true; $('mp').hidden = false; INPUT.unlockPointer();
  if (NET || NET_LOADING) { renderMp(); return; }
  $('mpStatus').textContent = 'Getting multiplayer ready...';
  NET_LOADING = import('./jadon-net.js').then(function (mod) {
    NET = mod.createNet(CTX, { makeDog: function () { var d = createDog(CTX); return d; }, checkOwner: function (tk, id) { return OWNER ? OWNER.checkBound(tk, id) : false; } });
    NET.onEvent(onNetEvent);
    if (CALLDAD) CALLDAD.setNet(NET);
    var sel = $('mpNick'); sel.innerHTML = '';
    var saved = lsGet('jcity.nick', null);
    mod.NICKS.forEach(function (n) { var o = doc.createElement('option'); o.value = o.textContent = n; if (n === saved) o.selected = true; sel.appendChild(o); });
    W.__JCITY.net = NET; renderMp();
  }).catch(function () { $('mpStatus').textContent = 'Multiplayer could not load right now. You can still play by yourself!'; NET_LOADING = null; });
}
function renderMp() {
  if (!NET) return;
  var st = NET.state, inRoom = st !== 'off' && st !== 'connecting' && st !== 'hostleft';
  $('mpSetup').hidden = inRoom || st === 'hostleft'; $('mpRoom').hidden = !inRoom;
  var hl = $('mpHostLeft'); if (hl) hl.hidden = st !== 'hostleft';
  $('mpCodeShow').textContent = NET.code || '';
  var lk = $('mpLink'); if (lk) lk.textContent = NET.linkText ? NET.linkText() : '';
  var names = []; if (NET.peers) NET.peers.forEach(function (p) { names.push(p.nick || 'Friend'); });
  $('mpPlayers').textContent = 'You' + (names.length ? ', ' + names.join(', ') : '') + (names.length ? '' : ' (waiting for friends)');
  $('mpStart').hidden = !(NET.isHost && (st === 'lobby' || st === 'done'));
  $('mpStatus').textContent = st === 'connecting' ? 'Connecting...' : st === 'rejoining' ? 'Reconnecting... hang on!' : st === 'lobby' ? (NET.isHost ? 'Tell your friend this code. When everyone is in, start the match!' : 'Waiting for the host to start the match') : st === 'match' ? 'Paint match on!' : st === 'done' ? 'Match over!' : '';
}
function onNetEvent(ev) {
  if (!ev) return;
  if (ev.type === 'error') { $('mpStatus').textContent = ev.msg || 'Something went wrong with multiplayer.'; toast(ev.msg || 'Multiplayer problem'); }
  else if (ev.type === 'joined') { toast('You are in the room!'); AUDIO.sfx('ding'); bossNet(); }
  else if (ev.type === 'chk' && ev.o && ev.d && CHK) CHK.fire(new T.Vector3().fromArray(ev.o), new T.Vector3().fromArray(ev.d), ev.from || 'remote');
  else if (ev.type === 'boss') { if (ev.mine) { NET.setOwner(true); toast('Boss mode works in this room too!'); } else toast((ev.nick || 'A friend') + ' is the BOSS! Watch out for flying chickens!', 3500); }
  else if (ev.type === 'join') { toast((ev.nick || 'A friend') + ' joined!'); AUDIO.sfx('ding'); }
  else if (ev.type === 'rejoin') { toast((ev.nick || 'A friend') + ' is back!'); AUDIO.sfx('ding'); }
  else if (ev.type === 'rejoining') toast('Connection wobbled — reconnecting...');
  else if (ev.type === 'rejoined') AUDIO.sfx('ding');
  else if (ev.type === 'hostleft') { if ($('mpNewCode')) $('mpNewCode').textContent = ev.code || ''; toast('The host left. Start a new room so friends can join you!'); }
  else if (ev.type === 'leave') toast((ev.nick || 'A friend') + ' left');
  else if (ev.type === 'shot' && ev.o && ev.d) { PAINT.fire(new T.Vector3().fromArray(ev.o), new T.Vector3().fromArray(ev.d), ev.col || '#FF5CE1', ev.from || 'remote'); }
  else if (ev.type === 'match') { closeMp(); $('matchHud').hidden = false; toast('Paint match! Most paint hits wins', 3500); AUDIO.sfx('whistle', { vol: 0.7 }); AUDIO.sfx('win', { vol: 0.6 });   /* SOUND piece: referee whistle starts the match */ if (!P.hasBlaster) { P.hasBlaster = true; P.ammo = 120; P.clip = 30; } P.ammo = Math.max(P.ammo, 120); P.slot = 2; P.hp = P.maxHp; renderStats(); }
  else if (ev.type === 'ko' && ev.mine) matchKnockOut();
  else if (ev.type === 'end') { $('matchHud').hidden = true; AUDIO.sfx(ev.iWon ? 'win' : 'lose'); }
  else if (ev.type === 'respawn' && ev.mine) { P.ko = 0; P.matchKo = false; P.hp = P.maxHp; if (P.mode === 'walk') { refreshNear(P.pos.x, P.pos.z); } renderStats(); }
  renderMp(); renderMatch();
}
function renderMatch() {
  if (!NET || !NET.match || NET.state !== 'match') return;
  var m = NET.match; $('matchTime').textContent = Math.max(0, Math.ceil(m.timeLeft || 0)) + 's';
  var rows = []; Object.keys(m.scores || {}).forEach(function (id) { var nick = id === (NET.myId || 'me') ? 'You' : ((NET.peers && NET.peers.get && NET.peers.get(id) && NET.peers.get(id).nick) || 'Friend'); rows.push([nick, m.scores[id]]); });
  rows.sort(function (a, b) { return b[1] - a[1]; });
  $('matchScores').textContent = rows.map(function (r) { return r[0] + ' ' + r[1]; }).join('  ·  ');
}
function closeMp() { $('mp').hidden = true; }
/* Portrait phones get one friendly, dismissible nudge to rotate for the full
   city. It never blocks play: it is a small pill, the game runs fine behind
   it, and OK (or rotating) makes it go away for the session. */
var ROTATE_OK = false;
try { ROTATE_OK = !!sessionStorage.getItem('jcity.rotate.ok'); } catch (e) {}
function rotateCheck() {
  var el = $('rotateHint'); if (!el) return;
  el.hidden = !(COARSE && running && !ROTATE_OK && W.innerHeight > W.innerWidth);
}
function bindRadioBtn(el, tap, hold) {
  if (!el) return;
  var held = false, timer = 0;
  el.addEventListener('pointerdown', function () {
    held = false;
    timer = setTimeout(function () { held = true; hold(); }, 550);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
    el.addEventListener(ev, function () {
      if (timer) { clearTimeout(timer); timer = 0; }
      if (ev === 'pointerup' && !held) tap();
    });
  });
}
// controls2: orientation reflow. Class-only — rotating the phone never
// touches game state; rotating back removes the class and portrait is whole.
var ORIENT_TOASTED = false;
function onOrientChange(o) {
  doc.body.classList.toggle('land', o === 'landscape');
  if (o === 'landscape' && COARSE && !ORIENT_TOASTED) { ORIENT_TOASTED = true; toast('Landscape! Full CoD layout'); }
}
function renderDogBtn() { var b = $('dogBtn'); if (b) b.textContent = DOG_OUT ? 'Rocket: away (tap to call back)' : 'Rocket: here (tap to send away)'; }
function bindHud() {
  var ro = $('rotateOk'); if (ro) ro.addEventListener('click', function () { ROTATE_OK = true; try { sessionStorage.setItem('jcity.rotate.ok', '1'); } catch (e) {} rotateCheck(); });
  W.addEventListener('resize', rotateCheck);
  // controls2: always-visible HUD pause + radio (top-centre — clear of the
  // wheel bottom-right and the Call Dad button top-right)
  var pb = $('pauseBtn'); if (pb) pb.addEventListener('click', openMenu);
  var hrp = $('hudRadioPrev'); if (hrp) hrp.addEventListener('click', function () { if (RADIO) RADIO.prevStation(); });
  var hrn = $('hudRadioNext'); if (hrn) hrn.addEventListener('click', function () { if (RADIO) RADIO.nextStation(); });
  var hrt = $('hudRadioTrack'); if (hrt) hrt.addEventListener('click', function () { if (RADIO) RADIO.nextTrack(); });
  $('mini').addEventListener('click', openMap);
  $('mapBtn').addEventListener('click', openMap);
  $('mapClose').addEventListener('click', closeMap);
  $('todBtn').addEventListener('click', cycleTod);
  $('wxBtn').addEventListener('click', cycleWeather);
  CALLDAD = createCallDad({ doc: doc, $: $, getNet: function () { return NET; }, toast: toast, sfx: function (n, o) { if (AUDIO) AUDIO.sfx(n, o); }, lsGet: lsGet, lsSet: lsSet });
  CALLDAD.bind();
  MAKER = createMaker({ doc: doc, $: $, toast: toast, sfx: function (n, o) { if (AUDIO) AUDIO.sfx(n, o); }, say: function (t) { if (AUDIO && AUDIO.say) AUDIO.say(t); }, lsGet: lsGet, lsSet: lsSet, onClose: closeMaker });   /* say: BOSS REFINEMENT — spoken Maker ETA (AUDIO.say respects the voices on/off setting) */
  MAKER.bind();
  $('makerBtn').addEventListener('click', openMaker);
  $('makerMenuBtn').addEventListener('click', openMaker);   // Final touches: the same Maker panel, from the menu's settings rows
  $('mpBtn').addEventListener('click', openMp);
  $('mpBtn2').addEventListener('click', openMp);
  $('mpClose').addEventListener('click', closeMp);
  $('ownerGo').addEventListener('click', ownerSignIn);
  $('ownerClose').addEventListener('click', closeOwner);
  $('helpBtn').addEventListener('click', openMenu);
  $('helpClose').addEventListener('click', closeMenu);
  $('turnStop').addEventListener('click', clearRoute);
  // Radio buttons (Piece 7): tap = change station, hold = change song.
  bindRadioBtn($('radioPrev'), function () { if (RADIO) RADIO.prevStation(); }, function () { if (RADIO) RADIO.prevTrack(); });
  bindRadioBtn($('radioNext'), function () { if (RADIO) RADIO.nextStation(); }, function () { if (RADIO) RADIO.nextTrack(); });
  $('radioPlay').addEventListener('click', function () { if (RADIO) RADIO.toggle(); });
  $('radioMute').addEventListener('click', function () { AUDIO.setMuted(!AUDIO.isMuted()); renderRadio(); });
  $('npPrev').addEventListener('click', function () { if (RADIO) RADIO.prevStation(); });
  $('npNext').addEventListener('click', function () { if (RADIO) RADIO.nextStation(); });
  $('npPlay').addEventListener('click', function () { if (RADIO) RADIO.toggle(); });
  var rv = $('radioVol');
  rv.value = Math.round((SAVE ? SAVE.data.settings.radioVolume : 0.6) * 100);
  rv.addEventListener('input', function () { if (RADIO) RADIO.setVolume(parseInt(rv.value, 10) / 100); });
  var mv = $('musicVol');
  mv.value = Math.round(MUSIC_VOL * 100);
  mv.addEventListener('input', function () { MUSIC_VOL = parseInt(mv.value, 10) / 100; if (RADIO) RADIO.setMusicVolume(MUSIC_VOL); saveDirty(); });
  var svx = $('setSfx');
  svx.value = Math.round(SFX_VOL * 100);
  svx.addEventListener('input', function () { SFX_VOL = parseInt(svx.value, 10) / 100; if (AUDIO && AUDIO.setSfxVolume) AUDIO.setSfxVolume(SFX_VOL); saveDirty(); });
  $('outfitBtn').addEventListener('click', openOutfits);
  $('outfitBtn2').addEventListener('click', openOutfits);
  $('outfitClose').addEventListener('click', closeOutfits);
  $('collectBtn').addEventListener('click', function () { if (COLLECT) COLLECT.togglePanel(); });   /* SUPER wave 3 */
  $('collectClose').addEventListener('click', function () { if (COLLECT) COLLECT.closePanel(); });   /* SUPER wave 3 */
  if (SAVE && !SAVE.available) $('saveState').textContent = 'Saving is off in this browser.';
  var soArm = 0;
  $('startOver').addEventListener('click', function () {
    var now = Date.now();
    if (now - soArm > 4000) { soArm = now; $('startOver').textContent = 'Tap again to erase EVERYTHING'; return; }
    if (SAVE) SAVE.reset();
    ['jcity.coins', 'jcity.gems', 'jcity.cape', 'jcity.bonk', 'jcity.nick', 'jcity.voices', 'jcity.sens', 'jcity.invert', 'jcity.help.seen'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    W.location.reload();
  });
  $('voicesBtn').addEventListener('click', function () { var on = !lsGet('jcity.voices', true); lsSet('jcity.voices', on); AUDIO.setVoices(on); $('voicesBtn').textContent = on ? 'Talking people: on' : 'Talking people: off'; });
  $('voicesBtn').textContent = lsGet('jcity.voices', true) ? 'Talking people: on' : 'Talking people: off';
  $('sens').value = SENS; $('sens').addEventListener('input', function () { SENS = parseFloat($('sens').value) || 1; lsSet('jcity.sens', SENS); saveDirty(); });
  $('invert').checked = !!INVERT; $('invert').addEventListener('change', function () { INVERT = $('invert').checked; lsSet('jcity.invert', INVERT); saveDirty(); });
  /* ---- options menu (controls/options piece): every control applies live
     via applySettings()/applyHudMode() and persists through the unified
     save (collectSave copies SET into data.settings). ---- */
  $('hudBtn').addEventListener('click', toggleHud);
  /* Clean HUD restore: triple-tap anywhere on the touch screen brings the
     HUD back (the listener lives on the document so taps land even when
     the hidden touch layer is gone). */
  doc.addEventListener('pointerdown', cleanTapRestore);
  var oq = $('setQuality'); oq.value = SET.quality;
  oq.addEventListener('change', function () { SET.quality = oq.value; applySettings(); saveDirty(); toast('Graphics quality: ' + oq.options[oq.selectedIndex].text + ' (some bits, like smooth edges, apply next visit)'); });
  var ov = $('setView'); ov.value = SET.viewDist; $('setViewVal').textContent = SET.viewDist + ' m';
  ov.addEventListener('input', function () { SET.viewDist = parseInt(ov.value, 10) || 620; $('setViewVal').textContent = SET.viewDist + ' m'; applySettings(); saveDirty(); });
  var oh = $('setHud'); oh.value = SET.hudMode;
  oh.addEventListener('change', function () { SET.hudMode = oh.value; applyHudMode(); saveDirty(); });
  var of = $('setFov'); of.value = SET.fov; $('setFovVal').textContent = SET.fov + '\u00B0';
  of.addEventListener('input', function () { SET.fov = parseInt(of.value, 10) || 64; $('setFovVal').textContent = SET.fov + '\u00B0'; saveDirty(); });
  var osx = $('setSfx'); osx.value = Math.round(SET.sfxVol * 100);
  osx.addEventListener('input', function () { SET.sfxVol = (parseInt(osx.value, 10) || 0) / 100; if (AUDIO && AUDIO.setSfxVolume) AUDIO.setSfxVolume(SET.sfxVol); saveDirty(); });
  var osh = $('setShake'); osh.checked = !!SET.shake;
  osh.addEventListener('change', function () { SET.shake = osh.checked; saveDirty(); });
  var orm = $('setMotion'); orm.checked = !!SET.reduceMotion;
  orm.addEventListener('change', function () { SET.reduceMotion = orm.checked; saveDirty(); });
  var oaa = $('setAssist'); oaa.checked = !!SET.aimAssist;
  oaa.addEventListener('change', function () { SET.aimAssist = oaa.checked; AIM_ASSIST = oaa.checked; saveDirty(); toast(oaa.checked ? 'Aim assist on — near misses get a friendly nudge' : 'Aim assist off — pure skill!'); });   // train #3: ONE #setAssist binding drives both SET.aimAssist and controls2's AIM_ASSIST
  oaa.addEventListener('change', function () { SET.aimAssist = oaa.checked; saveDirty(); toast(oaa.checked ? 'Aim assist on — near misses get a friendly nudge' : 'Aim assist off — pure skill!'); });
  /* Living Sky settings: the sky module reads SET live every frame, so
     these apply the moment they change. */
  var osm = $('setSkyMode'); if (osm) { osm.value = SET.skyMode; osm.addEventListener('change', function () { SET.skyMode = osm.value; saveDirty(); toast('Sky: ' + osm.options[osm.selectedIndex].text); }); }
  var odl = $('setDayLen'); if (odl) { odl.value = String(SET.dayLength); odl.addEventListener('change', function () { SET.dayLength = parseInt(odl.value, 10) || 12; saveDirty(); }); }
  var own = $('setWinter'); if (own) { own.checked = !!SET.winter; own.addEventListener('change', function () { SET.winter = own.checked; saveDirty(); toast(own.checked ? 'Winter mode on — if it rains, it snows!' : 'Winter mode off'); }); }
  applyHudMode();
  // controls2 settings (every toggle also persists through collectSave)
  var lf = $('setLeftFire'); if (lf) { lf.checked = !!LEFT_FIRE; lf.addEventListener('change', function () { LEFT_FIRE = lf.checked; if (INPUT) INPUT.setLeftFire(LEFT_FIRE); saveDirty(); }); }
  var ts = $('setTapSprint'); if (ts) { ts.checked = !!TAP_SPRINT; ts.addEventListener('change', function () { TAP_SPRINT = ts.checked; if (INPUT) INPUT.setTapSprint(TAP_SPRINT); saveDirty(); }); }
  var db = $('dogBtn'); if (db) { renderDogBtn(); db.addEventListener('click', function () { setDogOut(!DOG_OUT); }); }
  /* RESCUE PIECE: Bolt companion toggle (state lives in the rescue module + save) */
  var bb = $('boltBtn'); if (bb) { bb.addEventListener('click', function () { if (!RESCUE) return; var on = RESCUE.toggleBolt(); bb.textContent = on ? 'Bolt the bot: on' : 'Bolt the bot: off'; }); if (RESCUE) bb.textContent = RESCUE.boltOn() ? 'Bolt the bot: on' : 'Bolt the bot: off'; }
  doc.querySelectorAll('#slots .slot').forEach(function (el, i) { el.addEventListener('click', function () { selectSlot(i); }); });
  $('mpHost').addEventListener('click', function () {
    if (!NET) return; var nick = $('mpNick').value; lsSet('jcity.nick', nick); P.nick = nick;
    $('mpStatus').textContent = 'Making a room...';
    NET.host(nick).then(function () { renderMp(); bossNet(); }, function (e) { $('mpStatus').textContent = (e && e.message) || 'Could not make a room. Try again in a moment.'; });
  });
  $('mpJoin').addEventListener('click', function () {
    if (!NET) return; var nick = $('mpNick').value; lsSet('jcity.nick', nick); P.nick = nick;
    var code = ($('mpCode').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    $('mpStatus').textContent = 'Joining ' + code + '...';
    NET.join(code, nick).then(function () { renderMp(); }, function (e) { $('mpStatus').textContent = (e && e.message) || 'Could not find that room. Check the code with your friend.'; });
  });
  $('mpStart').addEventListener('click', function () { if (NET) NET.startMatch(180); });
  $('mpLeave').addEventListener('click', function () { if (NET) NET.leave(); $('matchHud').hidden = true; renderMp(); });
  $('mpNewRoom').addEventListener('click', function () { if (NET && NET.newRoom) { $('mpStatus').textContent = 'Making your new room...'; NET.newRoom().then(function () { renderMp(); bossNet(); }, function (e) { $('mpStatus').textContent = (e && e.message) || 'Could not make the room. Try again in a moment.'; renderMp(); }); } });
  $('mpNoRoom').addEventListener('click', function () { if (NET && NET.dismissHostLeft) NET.dismissHostLeft(); renderMp(); });
  if (!lsGet('jcity.help.seen', false)) { $('help').hidden = false; lsSet('jcity.help.seen', true); }
}
function selectSlot(i) {
  if (i === 3 && !P.boss) return;
  if (i === 2 && !P.hasBlaster) { toast('Find a paint blaster first! Look for the glowing blasters'); return; }
  if (i !== 1) dropHeld();
  if (P.slot !== i) AUDIO.sfx('ui', { vol: 0.4 });
  P.slot = i; renderStats();
}
/* ================= owner's secret (Boss only, checked by the server with Google sign-in) ================= */
function onSecret() {
  if (!OWNER) return;
  if (P.boss) { selectSlot(3); toast('Boss mode is on. Chicken Chucker ready!'); return; }
  OWNER.isOwner().then(function (ok) { if (ok) enterBoss(); else openOwner(); });
}
function enterBoss() {
  P.boss = true; P.infinite = true; P.reload = 0;
  if (!P.hasBlaster) P.hasBlaster = true;
  P.clip = 30; P.ammo = Math.max(P.ammo, 240);
  attachChucker(); dropHeld(); P.slot = 3;
  AUDIO.sfx('win'); AUDIO.sfx('squawk');
  toast('BOSS MODE! Infinite ammo + the Chicken Chucker 3000', 4200);
  renderStats(); bossNet();
}
function bossNet() {
  if (!P.boss || !NET || !NET.myId || NET.state === 'off' || NET.state === 'connecting') return;
  if (NET.isHost) { NET.setOwner(true); return; }
  OWNER.bindTicket(NET.myId).then(function (tk) { if (tk) NET.sendOwnerTicket(tk); }, function () {});
}
function openOwner() { $('owner').hidden = false; $('ownerMsg').textContent = 'Secret move found! Only the boss can use it. Sign in with Google to check.'; INPUT.unlockPointer(); }
function closeOwner() { $('owner').hidden = true; }
function ownerSignIn() {
  $('ownerMsg').textContent = 'Opening Google...';
  OWNER.startSignIn().then(function (r) {
    if (r && !r.ok) $('ownerMsg').textContent = r.why === 'not-set-up' ? 'The secret is not switched on yet.' : 'Could not reach the sign-in right now. Try again in a bit.';
  }, function () { $('ownerMsg').textContent = 'Could not reach the sign-in right now. Try again in a bit.'; });
}
function cycleWeather() { if (SKY) SKY.cycleWeather(); var k = SKY ? SKY.weatherKind() : WEATHER.cycle(); toast({ clear: 'Sunny skies', cloudy: 'Cloudy', rain: 'Rainy day', storm: 'Thunderstorm!', snow: 'Snow day!', fog: 'Foggy', bubbles: 'BUBBLE RAIN!' }[k] || k); }

/* ================= taunts + dances (emote wheel slots 0-7) =================
   Slots 0-3 are taunts, 4-7 are dances. A quick tap of the emote input plays
   slot 7 (Spin Star) — the classic spin emote this game always had. Moving,
   jumping or getting bonked cancels any emote. Dances root the player (except
   the moonwalk, which glides backwards) and nearby townsfolk join in. */
var EMOTES = [
  { id: 'point', kind: 'taunt', dur: 1.6, line: 'Ha! Gotcha!', sfx: 'laugh' },
  { id: 'catch', kind: 'taunt', dur: 1.6, line: "Can't catch me!", sfx: 'taunt' },
  { id: 'chicken', kind: 'taunt', dur: 1.8, line: 'Bawk bawk bawk!', sfx: 'squawk' },
  { id: 'raspberry', kind: 'taunt', dur: 1.2, line: 'Pbbbt!', sfx: 'raspberry' },
  { id: 'robot', kind: 'dance', dur: 3.2 },
  { id: 'swing', kind: 'dance', dur: 3.2 },
  { id: 'moonwalk', kind: 'dance', dur: 3.2 },
  { id: 'spin', kind: 'dance', dur: 2.4 }
];
function startEmote(i) {
  var e = EMOTES[i];
  if (!e || P.mode !== 'walk' || P.ko > 0 || !P.onGround || HELD) return;
  P.act = { id: e.id, kind: e.kind, t: e.dur, dur: e.dur };
  P.actHalf = false; P.partyAt = 0; P.crouch = false; P.slide = 0;
  if (e.kind === 'taunt') {
    if (e.sfx) AUDIO.sfx(e.sfx, { vol: 0.85 });
    if (e.line) floatText(P.pos, e.line, '#FFD23F');
    if (PEDS.party) PEDS.party(P.pos, 8, 'taunt');
  } else {
    AUDIO.sfx('dance', { vol: 0.9 });
    if (PEDS.party) logParty(PEDS.party(P.pos, 9, 'dance'));
  }
}

/* ================= per-frame input handling ================= */
function handleInput(inp, dt) {
  if (CINE && CINE.locksInput) return false;   // CUTSCENES: the film has the controls
  if (inp.menu) { if (anyPanelOpen()) { closeMenu(); closeMap(); closeMp(); closeOwner(); closeOutfits(); closeMaker(); if (COLLECT) COLLECT.closePanel(); } else openMenu(); }
  if (inp.hud) toggleHud();
  if (inp.map) { if ($('bigmap').hidden) openMap(); else closeMap(); }
  if (anyPanelOpen()) return false;
  if (P.sitT > 0 || P.flyT > 0 || P.travT > 0) return false;   // Grumble's script (or the traversal gear) has the controls right now
  if (inp.secret) onSecret();
  if (inp.tod) cycleTod();
  if (inp.weather) cycleWeather();
  if (RADIO) {
    if (inp.radioNext) RADIO.nextStation();          // N / driving D-pad right tap
    if (inp.radioPrev) RADIO.prevStation();          // V
    if (inp.radioToggle) RADIO.toggle();             // P
    if (inp.trackNext) RADIO.nextTrack();            // . / driving D-pad right hold
    if (inp.trackPrev) RADIO.prevTrack();            // , / driving D-pad left
  }
  if (inp.interact) interact();
  if (inp.dog) callDog();
  // world2: HOLD the dog button ~0.6 s = "Rocket, stay here" (controls2's hold gesture;
  // a tap is the call, so the hold only ever sends him TO stay, never cancels a call)
  if (P.mode === 'walk' && inp.dogHeld) {
    DOG_HOLD_T += dt;
    if (DOG_HOLD_T >= 0.6 && !DOG_HOLD_FIRED) { DOG_HOLD_FIRED = true; if (!DOG_OUT) setDogOut(true); }
  } else { DOG_HOLD_T = 0; DOG_HOLD_FIRED = false; }
  // paint grenade: pressing starts the arc preview, letting go throws (a quick tap just throws)
  if (inp.grenade) grnAiming = true;
  if (!inp.grenadeHeld && grnAiming) { grnAiming = false; if (P.mode === 'walk' && P.ko <= 0) throwGrenade(); }
  if (P.mode === 'drive' && inp.lights) toggleLights();
  if (P.mode === 'walk' && P.ko <= 0) {
    // paint grenades: the core throw (hold = arc preview, release = throw, above) owns the
    // grenade input; the missions piece reads the same stock via the renderStats mirror.
    if (inp.slot >= 0) {
      // missions piece: pressing the blaster key again cycles the paint weapon rack
      if (inp.slot === 2 && P.slot === 2 && P.hasBlaster && MISSIONS) MISSIONS.cycleWeapon(1);
      else selectSlot(inp.slot);
    }
    var avail = P.boss ? 4 : P.hasBlaster ? 3 : 2;
    if (inp.slotNext) { if (P.slot === 2 && P.hasBlaster && MISSIONS) MISSIONS.cycleWeapon(1); else selectSlot((P.slot + 1) % avail); }
    if (inp.slotPrev) { if (P.slot === 2 && P.hasBlaster && MISSIONS) MISSIONS.cycleWeapon(-1); else selectSlot((P.slot + avail - 1) % avail); }
    if (inp.emotePick != null && inp.emotePick >= 0) startEmote(inp.emotePick);
    else if (inp.emote && P.onGround) startEmote(7);   // quick tap = Spin Star, the classic emote
    if (inp.reload) { if (P.weapon === 'uzi' && GEAR) GEAR.reloadDarts(); else startReload(); }   // gear piece: the Uzi reloads its own darts
    // controls2: double-tap strike near a character = grab. A successful grab
    // swallows this press so it never also bonks or fires.
    var grabbed = false;
    if (inp.grabTap && !HELD && (P.slot === 0 || P.slot === 1)) grabbed = tryGrab();
    /* TRAVERSAL PIECE: airborne with the web shooter, Fire shoots a web instead
       (jadon-traversal.js reads the same edge in its update) */
    var airWeb = !P.onGround && P.hasWebs;
    if (!grabbed) {
      if (HELD && (P.slot === 0 || P.slot === 1)) {
        // holding someone: the slam input (pad R3) throws them (melee2's slam
        // when merged, the base throw until then); PUNCH / KICK / FIRE = rapid
        // strikes, and the button pressed picks the limb
        if (inp.slap) { if (MELEE) MELEE.slam(); else grabOrThrow(); }
        else if ((inp.punch || inp.kick) && P.attack <= 0) heldStrike(inp.kick);
        else if (inp.fire && P.attack <= 0) heldStrike(null);
      } else if (inp.slap && P.slot === 0 && P.attack <= 0) attack();
      else if (inp.punch && P.slot === 0 && P.attack <= 0) { if (MELEE) MELEE.strike(false); else attack(); }
      else if (inp.kick && P.slot === 0 && P.attack <= 0) { if (MELEE) MELEE.strike(true); else attack(); }
      else if (P.slot === 0 && inp.fire && P.attack <= 0 && !airWeb) attack();
      else if (P.slot === 1 && inp.fire && !airWeb) grabOrThrow();
      else if (DAD && DAD.rangeActive() && inp.fireHeld) DAD.bowFire();   /* DAD PIECE: bow beats blaster mid-contest */
      else if (P.slot === 2 && inp.fireHeld && !airWeb) fireBlaster();
      else if (P.slot === 3 && inp.fireHeld && !airWeb) fireChicken();
    }
    if (inp.aim && !holdingGun()) { if (!P.hasBlaster) toast('Find a paint blaster to use aim mode!'); else selectSlot(2); }
  }
  return true;
}

/* ================= loop ================= */
var INP_EMPTY = { moveX: 0, moveY: 0, lookX: 0, lookY: 0 };
function frame() {
  raf = requestAnimationFrame(frame);
  var rawDt = Math.min(0.05, clock.getDelta());
  var dt = (CINE && CINE.active) ? rawDt * CINE.timeScale() : rawDt;   // CUTSCENES: moment slow-motion
  if (FEEL) dt = FEEL.scaleDt(dt);   // SUPER wave 1: hitstop / slow-mo feel layer
  elapsed += dt;
  frameAvg = lerp(frameAvg, dt * 1000, 0.05);
  var inp = INPUT.poll();
  FRAME_INP = inp;   // SUPER wave 3: modules read this frame's input via hooks.input()
  // HUD auto-fade: in 'auto' mode the HUD melts away after 4 s with no input
  // and pops back the moment anything moves, aims or fires.
  if (SET.hudMode === 'auto') {
    var hudActive = Math.abs(inp.moveX) > 0.05 || Math.abs(inp.moveY) > 0.05 || Math.abs(inp.lookX) > 0.001 || Math.abs(inp.lookY) > 0.001 || inp.fireHeld || inp.aimHeld;
    if (!hudActive) { for (var ek in inp) { if (inp[ek] === true) { hudActive = true; break; } } }
    if (hudActive) lastInputAt = elapsed;
    doc.body.classList.toggle('hud-faded', elapsed - lastInputAt > 4 && !anyPanelOpen());
  }
  var live = handleInput(inp, dt);
  updateGrenadeArc(live && grnAiming && P.mode === 'walk' && P.grenades > 0 && P.ko <= 0);
  var mv = live ? inp : INP_EMPTY;
  if (PHOTO && PHOTO.active) mv = INP_EMPTY;   // Super Builder wave 1: Jadon holds still for his photo
  // timers
  if (P.attack > 0) P.attack -= dt; if (P.kick > 0) P.kick -= dt; if (P.throwT > 0) P.throwT -= dt; if (P.hurt > 0) P.hurt -= dt; if (P.emote > 0) P.emote -= dt;
  if (P.act) {
    P.act.t -= dt;
    if (P.act.kind === 'dance') {
      if (!P.actHalf && P.act.t < P.act.dur / 2) { P.actHalf = true; AUDIO.sfx('dance', { vol: 0.65, pitch: 1.12 }); }
      if (elapsed > P.partyAt) { P.partyAt = elapsed + 1.3; if (PEDS.party) logParty(PEDS.party(P.pos, 9, 'dance')); }
    }
    if (P.act.t <= 0) P.act = null;
  }

  if (P.combo && elapsed - P.comboT > 0.9) { P.combo = 0; renderCombo(); }
  if (P.fireCd > 0) P.fireCd -= dt;
  if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) { var need = 30 - P.clip, take = Math.min(need, P.ammo); P.clip += take; P.ammo -= take; renderStats(); } }
  if (P.str > 0) { P.str -= dt; if (P.str <= 0) { P.str = 0; renderStats(); } }
  if (P.spd > 0) { P.spd -= dt; if (P.spd <= 0) { P.spd = 0; renderStats(); } }
  if (P.bonk > 0) { P.bonk -= dt; if (Math.ceil(P.bonk) !== Math.ceil(P.bonk + dt)) renderBonk(); if (P.bonk <= 0) { P.bonk = 0; endBonk(); } }
  if (P.mode === 'drive') driveStep(dt, mv);
  else if (P.mode === 'dog') dogRideStep(dt, mv);
  else if (P.mode === 'ride') rideStep(dt, mv);
  else walkStep(dt, mv);
  syncCar();
  trafficStep(dt);
  // world2: finish a claimed-car take now that traffic has settled, and
  // trickle replacement traffic in so taken cars never empty the streets
  if (TAKE_PENDING) { var tp2 = TAKE_PENDING; TAKE_PENDING = null; if (P.mode === 'walk') enterCar({ kind: 'traffic', t: tp2 }); }
  if (TAKE_RESPAWN.length && elapsed >= TAKE_RESPAWN[0]) { if (spawnTrafficCar()) TAKE_RESPAWN.shift(); else TAKE_RESPAWN[0] = elapsed + 5; }
  WORLD.update(elapsed, dt);
  if (SCREENS) SCREENS.update(elapsed, dt, camera.position);
  if (WORLD.tramps) WORLD.tramps.forEach(function (tp) { if (tp.mesh && tp.squash > 0) { tp.squash -= dt; tp.mesh.scale.y = 1 - Math.sin(tp.squash / 0.3 * Math.PI) * 0.4; } });
  // Rocket
  var dstate = DSTATE;
  dstate.mode = P.mode === 'dog' ? 'ride' : DOG_COMING ? 'come' : DOG_OUT ? 'stay' : 'follow'; dstate.speed = P.mode === 'dog' ? D.speed : Math.hypot(P.vel.x, P.vel.z); dstate.fly = D.fly; dstate.bank = D.bank; dstate.pitch = D.pitch;
  dstate.playerPos = P.mode === 'dog' ? D.pos : P.mode === 'drive' ? CAR.position : P.pos; dstate.playerHeading = P.mode === 'dog' ? D.heading : P.heading; dstate.moving = P.moving; dstate.happy = D.treat > 0;
  dstate.stayX = D.stayX; dstate.stayZ = D.stayZ; dstate.lookHeading = CAM.yaw;
  if (D.treat > 0) D.treat -= dt;
  DOG.update(dt, dstate);
  // world2: the called run ends — greet once, back to plain following
  if (DOG_COMING && P.mode !== 'dog' && DOG.arrived) {
    DOG_COMING = false;
    if (DOG_COME_GREET) { DOG_COME_GREET = false; toast(DOG_HI[(Math.random() * DOG_HI.length) | 0]); }
  }
  if (P.mode !== 'dog' && DOG.pos && !DOG_OUT && !DOG_COMING) { maybeDogUnstick(); }   // never unstick a waiting dog to the player
  // controls2: context fight buttons — PUNCH/KICK fade into the wheel when a
  // character is close enough to fight (or already grabbed)
  FIGHT_T -= dt;
  if (FIGHT_T <= 0) {
    FIGHT_T = 0.15;
    var fc = false;
    if (P.mode === 'walk' && PEDS) {
      if (HELD) fc = true;
      else { var pl = PEDS.list; for (var fi = 0; fi < pl.length; fi++) { var pp = pl[fi]; if (pp.state !== 'flying' && pp.state !== 'held' && pp.pos.distanceTo(P.pos) < 3.4) { fc = true; break; } } }
    }
    doc.body.classList.toggle('fight', fc);
  }
  if (P.mode === 'dog') { AV.position.copy(P.pos); AV.rotation.y = P.heading; }
  AV.visible = P.mode !== 'drive';
  if (BLASTER) BLASTER.visible = P.slot === 2 && P.hasBlaster && P.mode === 'walk' && P.weapon !== 'uzi' && P.weapon !== 'bat';   // gear piece: the Uzi/bat models take the hand instead
  if (GEAR) GEAR.update(dt);   // gear piece
  if (BLASTER) BLASTER.scale.setScalar(DAD && DAD.state.superBB ? 1.3 : 1);   /* DAD PIECE: Super BB looks super */
  if (CHUCKER) CHUCKER.visible = P.slot === 3 && P.boss && P.mode === 'walk';
  poseAvatar(dt, elapsed);
  PEDS.update(dt);
  if (DAD) DAD.update(dt);   /* DAD PIECE */
  if (RESCUE) RESCUE.update(dt);   /* RESCUE PIECE */
  if (SUMMON) SUMMON.update(dt);   /* DADSUMMON PIECE */
  if (LEAGUE) LEAGUE.update(dt);   /* DADSUMMON PIECE */
  PAINT.update(dt, paintTargets());
  if (MISSIONS) MISSIONS.update(dt);
  if (LIVING) LIVING.update(dt);   /* CONTENT2: routines + town events, after missions so busy-checks see fresh state */
  if (CHK) CHK.update(dt, PAINT_TARGETS, onChickenHit);
  if (TROLL) TROLL.update(dt);
  if (TOYS) TOYS.update(dt);   /* SUPER wave 2 toys */
  if (WORLD3) WORLD3.update(dt);   /* WORLD3 */
  if (MELEE) MELEE.update(dt);
  if (TRAVERSAL) TRAVERSAL.update(dt);   /* TRAVERSAL PIECE */
  pickupStep(dt);
  if (CHAL) CHAL.update(dt);   /* SUPER wave 3 */
  if (COLLECT) COLLECT.update(dt);   /* SUPER wave 3 */
  if (NET && NET.state !== 'off') { P.anim = P.mode === 'drive' ? 'drive' : P.mode === 'dog' ? 'ride' : P.mode === 'ride' ? 'ride' : !P.onGround ? 'jump' : P.moving ? (P.sprint ? 'run' : 'walk') : 'idle'; NET.update(dt); if (NET.state === 'match') renderMatch(); }
  // CUTSCENES: Grumble's throw is already a flight — chase it while it lasts
  var tState = TROLL ? TROLL.state : null;
  if (tState === 'FLIGHT' && CINE_TROLL_WAS !== 'FLIGHT' && CINE) CINE.moment('trollThrow');
  CINE_TROLL_WAS = tState;
  if (CINE && CINE.active) { CINE.update(rawDt); CINE_WAS = true; }
  else if (PHOTO && PHOTO.active) PHOTO.camStep(dt, inp);   // SUPER wave 1: photo mode flies the camera
  else { if (CINE_WAS) { CINE_WAS = false; camPos.copy(camera.position); } cameraStep(dt, mv); }   // hand the lens back where the film left it
  if (FEEL) FEEL.frame(dt, inp);   // SUPER wave 1
  if (ONBOARD) ONBOARD.frame(dt, inp);   // SUPER wave 1
  // LIVING SKY: advance the clock, the weather director and sky life
  // first; SKY.frame() is the blended preset consumed below (same fields
  // as the old TODS entries), and TOD_NAME tracks it for legacy readers.
  if (SKY) { SKY.update(dt, camera.position); var tn = SKY.todName(); if (tn !== TOD_NAME) TOD_NAME = tn; }
  // base sun/sky/fog for the time of day; the weather module then layers its own fog + lightning flash on top
  var p = SKY ? SKY.frame() : TODS[TOD_NAME], wl = WEATHER.light != null ? WEATHER.light : 1;
  sun.intensity = p.sunI * wl; hemi.intensity = p.hemiI * (0.75 + 0.25 * wl);
  scene.fog.density = p.fogD * clamp(620 / SET.viewDist, 0.45, 2.2);   // options: view distance scales the fog falloff
  WEATHER.update(dt, camera.position);
  if (AMBIENCE) AMBIENCE.update(dt);   /* SUPER wave 2: backdrop life */
  if (WORLD.roadMats && WEATHER.wetness != null) WORLD.roadMats.forEach(function (m) {
    if (m.userData.r0 == null) m.userData.r0 = m.roughness;
    m.roughness = m.userData.r0 * (1 - WEATHER.wetness * 0.6);
    // wet streets mirror the sky: lift reflections with wetness, dimmed at night
    var e0 = m.userData.e0 != null ? m.userData.e0 : 1, nk = m.userData.nightK || 0;
    m.envMapIntensity = e0 * (1 + WEATHER.wetness * 1.2) * (1 - nk * 0.55);
  });
  var snap = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
  var fx = Math.round(P.pos.x / snap) * snap, fz = Math.round(P.pos.z / snap) * snap;
  sun.position.set(fx + SUN_DIR.x * 150, Math.max(20, SUN_DIR.y * 150) + P.pos.y, fz + SUN_DIR.z * 150); sun.target.position.set(fx, P.pos.y, fz);
  sky.position.copy(camera.position);
  if (DEST_BEAM) DEST_BEAM.material.opacity = 0.5 + 0.35 * Math.sin(elapsed * 3);
  if (ROUTE_MESH && CHEV && !motionCalm()) CHEV.offset.y = -elapsed * 1.4;
  if (elapsed - ROUTE_AT > 0.5) { ROUTE_AT = elapsed; updateRoute(); }
  if (elapsed - PROMPT_AT > 0.15) { PROMPT_AT = elapsed; updatePrompt(); renderWhere(); drawMini(elapsed); if (P.reload > 0) renderStats(); }
  overlayStep();
  AUDIO.update(P.mode === 'drive', Math.hypot(P.pos.x - C.x, P.pos.z - C.z), C.speed, C.thr || 0);
  if (composer && p.bloom > 0 && !govNoBloom) composer.render(); else renderer.render(scene, camera);
  adaptDpr();
}
var DSTATE = { mode: 'follow', speed: 0, fly: 0, bank: 0, pitch: 0, playerPos: null, playerHeading: 0, moving: false, stayX: 0, stayZ: 0, lookHeading: 0 };
function maybeDogUnstick() {
  var dp = DOG.pos; if (!dp) return;
  if (dp.distanceTo(P.mode === 'drive' ? CAR.position : P.pos) > 80) { dp.set(P.pos.x - 3, P.pos.y, P.pos.z - 3); DOG.group.position.copy(dp); }
}
function adaptDpr() {
  if (elapsed - lastDprCheck < 2.5) return; lastDprCheck = elapsed;
  if (GOV) GOV.update(frameAvg);
  var cap = Math.min(DPR_CAP * govDprMul, W.devicePixelRatio || 1);
  var nd = dpr;
  if (frameAvg > 24 && dpr > 0.7) nd = Math.max(0.7, dpr - 0.2);
  else if (frameAvg < 14 && dpr < cap) nd = Math.min(cap, dpr + 0.15);
  if (nd > cap) nd = cap;
  if (nd !== dpr) { dpr = nd; renderer.setPixelRatio(dpr); if (composer) composer.setPixelRatio(dpr); }
}
/* governor ladder: 1 = DPR cap x0.85, 2 = + bloom off, 3 = + shadow map
   1024, 4 = + sun shadows off. Buildings keep their baked AO grounding
   at every level, so the city never starts floating. */
function applyGovLevel(level) {
  govLevel = level;
  govDprMul = [1, 0.85, 0.7, 0.7, 0.6][level] || 1;
  govNoBloom = level >= 2;
  if (sun && renderer && renderer.shadowMap.enabled) {
    var want = level >= 3 ? 1024 : TIERS[QUALITY].shadowMap;
    if (sun.shadow.mapSize.x !== want) {
      sun.shadow.mapSize.set(want, want);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    sun.castShadow = level < 4;
  }
}
var READY = false;
/* Mobile piece: keep the screen awake while playing. Wake lock is a
   progressive enhancement — unsupported browsers and rejected requests
   (no gesture yet, tab hidden) just fall through and the game plays on.
   start() re-requests, which also covers the browser auto-releasing the
   lock when the tab is hidden and shown again. */
var wakeLock = null;
function grabWakeLock() {
  if (wakeLock || !navigator.wakeLock || doc.hidden) return;
  try {
    navigator.wakeLock.request('screen').then(function (wl) {
      wakeLock = wl;
      wl.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () { /* not allowed right now — retried on next start/gesture */ });
  } catch (e) { /* no wake lock API */ }
}
function dropWakeLock() { if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; } }
function start() { if (running || !READY) return; running = true; grabWakeLock(); clock.getDelta(); rotateCheck(); frame(); }
function stop() { running = false; dropWakeLock(); cancelAnimationFrame(raf); rotateCheck(); }

/* ================= cutscenes: settings + mission cast glue ================= */
function cineSettings() {
  var s = { reduceMotion: REDUCED, screenShake: true };
  try { if (doc.documentElement && doc.documentElement.dataset && doc.documentElement.dataset.motion === 'reduced') s.reduceMotion = true; } catch (e) {}
  if (SAVE && SAVE.data && SAVE.data.settings) {
    var st = SAVE.data.settings;
    if (st.reduceMotion != null) s.reduceMotion = !!st.reduceMotion;   // options piece keys, read when present
    if (st.screenShake != null) s.screenShake = !!st.screenShake;
  }
  return s;
}
var CINE_NAMES = { rosa: 'Chef Rosa', mayor: 'Mayor Marbles', bea: 'Bus Driver Bea', ada: 'Ada', mo: 'Mechanic Mo', librarian: 'The Librarian', grumble: 'Grumble', pete: 'Slippery Pete', mop: 'Mop, of the Muddle Twins', top: 'Top, of the Muddle Twins', confetti: 'Captain Confetti', dj: 'DJ Feedback', pickle: 'Picklepants the Cat', baron: 'Baron von Bubbles', nina: 'Mail Carrier Nina', bandit: 'Bandit the Raccoon', noodler: 'Stan the Night Noodler' };   /* CONTENT2 cast extension */
function cineActorWrap(a, name) {
  if (!a) return null;
  return {
    pos: a.pos, h: 1.7, name: name || '', voice: a.voice,
    face: function (x, z) { a.heading = Math.atan2(x - a.pos.x, z - a.pos.z); },
    pose: function (pname, on) {
      if (pname === 'wave') a.wave = !!on;
      else if (pname === 'spin') a.spin = on ? 2.2 : 0;
      else if (pname === 'stuck') a.stuck = on ? 3 : 0;
    }
  };
}
function cineMissionCast(def, mapi) {
  var cast = {};
  var g = mapi.GIVERS && mapi.GIVERS[def.giver];
  if (g) cast.giver = cineActorWrap(g, CINE_NAMES[def.giver]);
  var b = mapi.BAD && mapi.BAD[def.wrapActor];
  if (b) cast.bad = cineActorWrap(b, CINE_NAMES[def.wrapActor]);
  if (def.id === 'mission2' && mapi.BAD && mapi.BAD.top) cast.bad2 = cineActorWrap(mapi.BAD.top, CINE_NAMES.top);
  return cast;
}
function cineMissionScene(def, which) {
  var sc = MISSION_SCENES[def.id];
  if (!sc || !sc[which]) return null;
  return typeof sc[which] === 'function' ? sc[which](def) : sc[which];
}
/* One clean render with no HUD — photo mode's shutter uses this. */
function renderOnce() { var p = TODS[TOD_NAME]; if (composer && p.bloom > 0) composer.render(); else renderer.render(scene, camera); }


/* ================= boot ================= */
var CTX = null, MISSIONS = null, GEAR = null, LIVING = null;   /* CONTENT2: LIVING */
var AMBIENCE = null;   // SUPER wave 2: backdrop / flags / smoke / fountain / motes
var CINE = null, CINE_WAS = false, CINE_TROLL_WAS = null, CINE_BOOST_WAS = false;   /* CUTSCENES */
function boot() {
  if (!JL) { showErr('Game files missing', 'A game script did not load. Try refreshing the page.'); return; }
  /* Mobile piece: ONE first-gesture handler for audio unlock + wake lock,
     registered before the world builds (it used to be registered after the
     build finished, so a tap on the loading screen unlocked nothing and a
     second tap was needed). It stays armed until the audio module exists,
     fires once, and removes itself. */
  var kick = function () {
    if (!AUDIO) return;
    AUDIO.ensure(); if (RADIO) RADIO.userGesture(); grabWakeLock();
    W.removeEventListener('pointerdown', kick); W.removeEventListener('keydown', kick);
  };
  W.addEventListener('pointerdown', kick); W.addEventListener('keydown', kick);
  $('loaderTxt').textContent = 'Building the city';
  /* Super Builder wave 1 (polish): the wait teaches the game — loader
     tips rotate until the loader fades. */
  var LOADER_TIPS = [
    'Building the city',
    'Tip: hold RUN and push the stick all the way to sprint',
    'Tip: double jump, then jump again backwards for a backflip',
    'Tip: Rocket the dog can FLY. Press Q to call him',
    'Tip: Zoom Gas has free nuggets and fruit punch',
    'Tip: the tower elevator goes all the way to the roof',
    'Tip: press the camera button for Photo Mode',
    'Almost ready...'
  ];
  var tipIx = 0;
  var tipTimer = setInterval(function () {
    var el = $('loaderTxt'), ld = $('loader');
    if (!el || !ld || ld.classList.contains('done')) { clearInterval(tipTimer); return; }
    tipIx = (tipIx + 1) % LOADER_TIPS.length; el.textContent = LOADER_TIPS[tipIx];
  }, 2400);
  LAYOUT = JL.plan();
  LAYOUT.landmarks.forEach(function (lm) { LM[lm.kind] = LM[lm.kind] || lm; LM[lm.id] = lm; });
  try { initRenderer(); } catch (e) { showErr('3D not available here', 'This browser could not start 3D graphics (' + (e && e.message ? e.message : 'unknown') + '). Try Chrome, Edge or Safari.'); return; }
  GOV = createGovernor(applyGovLevel);
  fontsReady().then(function () {
    try {
      TEX = makeTextures(QUALITY);
      /* WORLD3: register the expansion zones BEFORE the world builds, so
         the terrain sheet flattens for the airport/forest/track/rink and
         the forest + track-access trails join the dirt ribbons. */
      if (W.JadonLayout3 && JL.setWorld3) JL.setWorld3(W.JadonLayout3.zonesFor(JL));
      WORLD = buildWorld(scene, LAYOUT, JL, TEX, QUALITY);
      SCREENS = buildScreens(scene, JL, QUALITY, BASE);
      PLACES = WORLD.places; SOLIDS = WORLD.solids;
      /* Music is the station radio's job now (Piece 7): createAudio keeps
         SFX, engine, weather beds and voices; its flat playlist is retired
         (the old Jadon FM tracks stay in assets/city/radio/, unused). */
      AUDIO = createAudio([], function () { renderRadio(); }, function () { if (RADIO) RADIO.duckPulse(); });
      createSfxPack(BASE).attach(AUDIO);
      createSfx2(BASE).attach(AUDIO);   /* SOUND piece: chains after pack 1 */
      AUDIO.setVoices && AUDIO.setVoices(lsGet('jcity.voices', true));
      SAVE = createSave({
        seedLegacy: function (d) {
          d.player.coins = lsGet('jcity.coins', 0) | 0;
          d.player.gems = lsGet('jcity.gems', 0) | 0;
          d.player.bonkBest = lsGet('jcity.bonk', 0) | 0;
          d.player.cape = lsGet('jcity.cape', 0) | 0;
          d.player.nick = lsGet('jcity.nick', null);
        },
        collect: collectSave,
        onSaved: flashSaved,
        onFailed: function () { var el = $('saveState'); if (el) el.textContent = 'Saving is off in this browser.'; }
      });
      seedLegacyKeysFromSave();
      loadSettingsFromSave();   // options piece: SET + SENS/INVERT now mirror the save
      // controls2: restore the controls settings (the save's deep-merge gives
      // old saves the defaults automatically)
      LEFT_FIRE = !!SAVE.data.settings.leftFire; TAP_SPRINT = SAVE.data.settings.tapSprint !== false;
      AIM_ASSIST = SAVE.data.settings.aimAssist !== false; DOG_OUT = !!SAVE.data.settings.dogOut;
      DOG_OUT = SAVE.data.settings.dogOut !== false;   // world2: persisted with-you state; a missing key (older save) = the new staying default
      MUSIC_VOL = SAVE.data.settings.musicVol != null ? Math.max(0, Math.min(1, +SAVE.data.settings.musicVol)) : 1;
      SFX_VOL = SAVE.data.settings.sfxVol != null ? Math.max(0, Math.min(1, +SAVE.data.settings.sfxVol)) : 0.8;
      if (AUDIO.setSfxVolume) AUDIO.setSfxVolume(SFX_VOL);
      RADIO = createRadio({
        base: BASE,
        say: function (t) { AUDIO.say(t, { kind: 'man', pitch: 0.95, rate: 1.02, char: 'dj' }); },   /* VOICE PIECE: pre-rendered DJ clips */
        onChange: renderRadio,
        onDirty: function () { saveDirty(); }
      });
      RADIO.restore({ station: SAVE.data.radio.station, track: SAVE.data.radio.track, volume: SAVE.data.settings.radioVolume });
      RADIO.setMusicVolume(MUSIC_VOL);
      CTX = {
        THREE: T, scene: scene, camera: camera, renderer: renderer, quality: QUALITY, layout: JL, solids: SOLIDS, places: PLACES,
        groundY: groundY, pushOut: function (o, r, list) { return pushOut(o, r, list || nearSolidsFor(o)); }, audio: AUDIO, player: P, save: SAVE,
        hud: { toast: toast, floatText: floatText, bubble: bubble }, onPlayerHit: onPlayerHit, time: function () { return elapsed; }
      };
      CINE = createCutscenes(CTX, {
        radio: function () { return RADIO; },
        settings: cineSettings,
        seen: function (id) { return !!(SAVE && SAVE.data.cine && SAVE.data.cine.seen && SAVE.data.cine.seen[id]); },
        markSeen: function (id) { if (!SAVE) return; if (!SAVE.data.cine) SAVE.data.cine = { seen: {} }; if (!SAVE.data.cine.seen) SAVE.data.cine.seen = {}; SAVE.data.cine.seen[id] = 1; saveDirty(); },
        facePlayer: function (x, z) { P.heading = Math.atan2(x - P.pos.x, z - P.pos.z); },
        heroPose: function () { if (P.mode === 'walk' && P.ko <= 0 && P.onGround) P.emote = 2.4; },
        playerPos: function () { return P.mode === 'drive' && CAR ? CAR.position : P.mode === 'dog' && DOG && DOG.pos ? DOG.pos : P.pos; },
        velocityOf: function () { if (P.mode === 'drive') return { x: Math.sin(C.heading) * C.speed, z: Math.cos(C.heading) * C.speed }; return { x: P.vel.x, z: P.vel.z }; },
        predicates: { trollFlight: function () { return P.flyT > 0; } },
        missionCast: cineMissionCast,
        missionScene: cineMissionScene,
        moments: MOMENT_DEFS
      });
      CTX.cine = CINE;
      INPUT = createInput(renderer.domElement, { coarse: COARSE, tapSprint: TAP_SPRINT, leftFire: LEFT_FIRE, onOrient: onOrientChange, emoteLabels: ['Point + Laugh', "Can't Catch Me!", 'Chicken Tease', 'Raspberry!', 'Robot Dance', 'Side Swing', 'Moonwalk', 'Spin Star'] });
      PEDS = createPeds(CTX, { count: QUALITY === 'high' ? 60 : QUALITY === 'medium' ? 44 : 28 });
      PAINT = createPaint(CTX); PAINT.onHit(onPaintHit);
      CHK = createChickens(CTX);
      TROLL = createTrollFamily(CTX, {
        isHost: function () { return !NET || NET.state === 'off' || NET.isHost; },
        matchActive: function () { return !!(NET && NET.state === 'match'); },
        uiBlocked: anyPanelOpen,
        questActive: function () { return !!(MISSIONS && MISSIONS.activeKind && MISSIONS.activeKind()); },   // the troll yields while a mission/quest run is live (S3-5)
        steer: function () { return INPUT && INPUT.state ? INPUT.state.moveX : 0; },
        isNight: function () { return TOD_NAME === 'night'; },
        renderStats: renderStats,
        spawnTurboCar: spawnTurboCar,
        shieldBlock: function () { return GEAR ? GEAR.tryBlock('mallet') : false; }   /* GEAR PIECE hook (CHANGES.md) */
      });
      /* SUPER wave 3: Delivery Dash + Stunt Score + golden lunchboxes. */
      var wave3Hooks = {
        save: function () { return SAVE; },
        markDirty: saveDirty,
        renderStats: renderStats,
        places: function () { return PLACES; },
        input: function () { return FRAME_INP; },
        /* C3/C5: the Pizza Palace door belongs to Delivery Dash — when NEAR
           is only the pizza prompt, report "nothing near" so the module's
           own prompt + interact edge own the Use button there. */
        cityNear: function () {
          return (NEAR && NEAR.kind === 'place' && NEAR.place && NEAR.place.kind === 'pizza') ? null : NEAR;
        },
        traffic: function () { return TRAFFIC; },
        car: function () { return { C: C, CAR: CAR }; },
        uiBlocked: anyPanelOpen,
        setRoute: function (target, label) { setRoute(deliveryRoutePlace(target, label)); },
        clearRoute: clearRoute
      };
      CHAL = createChallenges(CTX, wave3Hooks);
      COLLECT = createCollect(CTX, wave3Hooks);
      TOYS = createToys(CTX, {
        input: function () { return INPUT; },
        cityNear: function () { return NEAR ? NEAR.kind : null; },
        pedsParty: function (pos, radius, mode) { if (PEDS && PEDS.party) PEDS.party(pos, radius, mode); },
        dogPos: function () { return (DOG && DOG.pos) || (DOG && DOG.group ? DOG.group.position : null); }
      });
      /* WORLD3 expansion: annex buildings, Jadon International Airport,
         the Whispering Woods, the Jadon GP circuit, the roller rink and
         the walk-in interiors. Interiors are solo-only (multiplayer stays
         outside-only); the theater screen borrows the billboards' clips. */
      WORLD3 = createWorld3(CTX, {
        mats: function () { return WORLD.mats; },
        places: function () { return PLACES; },
        teleport: function (x, y, z) { P.pos.set(x, y, z); P.vel.set(0, 0, 0); refreshNear(x, z); camInit = false; },
        soloOnly: function () { return !NET || NET.state === 'off'; },
        isNight: function () { return TOD_NAME === 'night'; },
        screenClips: function () { return SCREENS ? SCREENS.clips : []; },
        screenBase: function () { return BASE + 'assets/city/screens/'; },
        nearRink: function (on) { if (on && RADIO && RADIO.state && !RADIO.state().playing) RADIO.play(); },
        ambience: function (kind) { if (kind === 'forest') AUDIO.sfx('wingflap', { vol: 0.12 }); }
      });
      MELEE = createMelee(CTX, {
        peds: function () { return PEDS; },
        pedInFront: pedInFront,
        held: function () { return HELD; },
        clearHeld: function () { HELD = null; },
        shake: function (v) { CAM.shake = Math.max(CAM.shake, v); },
        rumble: function (a, b, ms) { if (INPUT) INPUT.rumble(a, b, ms); },
        score: function (n) { if (P.bonk > 0) { P.bonkScore += n; renderBonk(); } },
        setCombo: meleeSetCombo,
        remoteBonk: meleeRemoteBonk,
        cars: meleeCars,
        isDriven: function (g) { return P.mode === 'drive' && g === CAR; },
        dad: function () { return DAD; },   // dad piece wired in by the integrator: every melee path no-sells him
        batEquipped: function () { return GEAR ? GEAR.batOut() : false; }   /* GEAR PIECE hook (CHANGES.md) */
      });
      /* TRAVERSAL PIECE: web shooter + jetpack (jadon-traversal.js) */
      TRAVERSAL = createTraversal(CTX, {
        input: function () { return INPUT && INPUT.state ? INPUT.state : null; },
        camYaw: function () { return CAM.yaw; },
        saveDirty: saveDirty,
        uiBlocked: anyPanelOpen,
        matchActive: function () { return !!(NET && NET.state === 'match'); },
        groundSpots: function () {
          var out = [];
          LAYOUT.landmarks.forEach(function (lm) {
            if (lm.kind !== 'toys' && lm.kind !== 'arcade') return;
            var e = lm.entrance || lm.door; if (!e) return;
            out.push({ x: e.x + 7, z: e.z + (lm.door && lm.door.face === 'N' ? -3 : 3) });
          });
          return out;
        },
        roofSpots: function () {
          var out = [];
          SOLIDS.forEach(function (s) { if (s.roof && s.h > 12 && s.h < 90 && s.hw > 3) out.push({ x: s.x, y: s.h, z: s.z }); });
          if (LM.tower && LM.tower.roof) out.push({ x: LM.tower.roof.x, y: LM.tower.roof.y, z: LM.tower.roof.z });
          return out;
        },
        gasNear: function () {
          for (var i = 0; i < LAYOUT.landmarks.length; i++) {
            var lm = LAYOUT.landmarks[i];
            if (lm.kind === 'gas' && Math.abs(lm.x - P.pos.x) < 8 && Math.abs(lm.z - P.pos.z) < 8) return true;
          }
          return false;
        }
      });
      OWNER = createOwner({ beforeLeave: persist });
      WEATHER = createWeather(CTX, {});
      AMBIENCE = createAmbience(CTX, {
        tod: function () { return TOD_NAME; },
        quality: function () { return QUALITY; },
        world: function () { return WORLD; }
      });
      /* LIVING SKY: continuous day cycle + weather director + sky life.
         The setNight hook fans the continuous night factor out to the
         world / screens / peds / Dad / headlights, exactly like the old
         applyTod snap did — now smooth. First boot starts at your real
         local time; later boots restore the saved sky hour. */
      SKY = createSky({
        scene: scene, camera: camera, sun: sun, hemi: hemi, sky: sky, renderer: renderer,
        bloom: bloom, bloomScale: TIERS[QUALITY].bloomScale, quality: QUALITY,
        weather: WEATHER, audio: AUDIO, clouds: WORLD ? WORLD.clouds : null,
        sunDir: SUN_DIR, envTex: function () { return envTex; }, settings: SET,
        initialHours: (SAVE && SAVE.data && SAVE.data.world && typeof SAVE.data.world.skyHour === 'number') ? SAVE.data.world.skyHour : (new Date().getHours() + new Date().getMinutes() / 60),
        initialWeather: ssGet('jcity.wx', null) || (SAVE && SAVE.data ? SAVE.data.world.wx : null)
      }, {
        setNight: function (k) {
          if (WORLD) WORLD.setNight(k);
          if (SCREENS) SCREENS.setNight(k);
          if (PEDS && PEDS.setNight) PEDS.setNight(k);
          if (DAD && DAD.setNight) DAD.setNight(k);
          if (CAR) { CAR.userData.mats.head.emissiveIntensity = 0.6 + k * 3; if (headLight) headLight.intensity = C.lightsOn ? k * 60 : 0; }
        },
        toast: toast,
        label: function (txt) { var b = $('todBtn'); if (b) b.textContent = txt; },
        sfx: function (n, o) { if (AUDIO) AUDIO.sfx(n, o); },
        setPedWeather: function (info) { if (PEDS && PEDS.setWeather) PEDS.setWeather(info); },
        govLevel: function () { return govLevel; },
        townEvent: function (kind) { if (LIVING && LIVING.townEvent) LIVING.townEvent(kind); }   /* SKY x CONTENT2 wiring (train #3) */
      });
      RIDES = createRides(CTX, {
        groundAt: groundAt,
        pushOut: function (o, r, y) { return pushOut(o, r, nearSolids, y); },
        camYaw: function () { return CAM.yaw; },
        sfx: function (n, o) { AUDIO.sfx(n, o); },
        floatText: floatText, toast: toast,
        rumble: function (a, b, ms) { INPUT.rumble(a, b, ms); },
        time: function () { return elapsed; }
      });
      CTX.rides = RIDES;   // integrator wiring: Dad's registerSuperBike lands in the rides vehicle registry (train #3 SPEC-5 fix)
      DAD = createDad(CTX, { paint: PAINT, onUnlock: function (k) { if (CTX.cine) CTX.cine.moment(k === 'superBB' ? 'unlockBB' : 'unlockBike'); } });   /* DAD PIECE + CUTSCENES integrator edit */
      /* weather restore is SKY's job now (initialWeather, above) */
      initPlayer(); initCars(); initDog(); initPickups(); initGrenadeArc(); buildMapImage();
      MISSIONS = createMissions(CTX, {
        paint: PAINT, peds: PEDS,
        park: function (e) { PARKED.push(e); },
        carState: function () { return C; }, currentCar: function () { return CAR; },
        places: function () { return PLACES; }, dogPos: function () { return D.pos; },
        setRoute: setRoute, clearRoute: clearRoute,
        todName: function () { return TOD_NAME; },
        cine: CTX.cine ? CTX.cine.missionHooks : null   /* CUTSCENES integrator edit */
      });
      /* GEAR PIECE: Foam Bat + Nerf Uzi + Shield Vest (jadon-gear.js) */
      GEAR = createGear(CTX, {
        peds: function () { return PEDS; },
        pedInFront: pedInFront,
        paintTargets: paintTargets,
        dartHit: gearDartHit,
        hasWeapon: function (id) { return MISSIONS ? MISSIONS.state.weapons.indexOf(id) >= 0 : false; },
        addWeapon: function (id) { if (MISSIONS) MISSIONS.addWeapon(id, true); },   // quiet: gear runs its own celebration
        missionsDone: function () { return MISSIONS ? Object.keys(MISSIONS.state.missionsDone).length : 0; },
        held: function () { return HELD; },
        setCombo: gearSetCombo,
        score: function (n) { if (P.bonk > 0) { P.bonkScore += n; renderBonk(); } },
        shake: function (k) { CAM.shake = Math.max(CAM.shake, k); },
        rumble: function (a, b, c) { INPUT.rumble(a, b, c); },
        dad: function () { return DAD; },
        spots: gearSpots,
        uiBlocked: anyPanelOpen
      });
      attachGear();
      if (SAVE) SAVE.flush();   // SPEC-3: run collectSave once now so the outfits closet reads bridged progress from the first open
      /* RESCUE PIECE: Bolt + Dad Rescue. Created last: it needs PEDS, DAD
         and MISSIONS all live. CTX.save is how its state persists. */
      CTX.save = SAVE;
      RESCUE = createRescue(CTX, {
        peds: PEDS, dad: DAD, missions: MISSIONS,
        renderStats: renderStats,
        banner: showRescueBanner,
        matchActive: function () { return !!(NET && NET.state === 'match'); },
        uiBlocked: anyPanelOpen
      });
      /* CONTENT2: the living town — routines, time-aware lines, town events.
         Reads the missions cast through the API (GIVERS/BAD/activeInfo). */
      LIVING = createLiving(CTX, {
        missions: function () { return MISSIONS; },
        dogPos: function () { return D.pos; },
        bark: function () { if (D.bark) D.bark(); },
        todName: function () { return TOD_NAME; }
      });
      /* DADSUMMON PIECE: the secret Dad Summon + the Jadon Street League.
         Created after RESCUE: the summon drives DAD, GEAR, RADIO, PAINT,
         PEDS, MISSIONS and TROLL; the league needs cars + coins + CINE. */
      SUMMON = createDadSummon(CTX, {
        dad: function () { return DAD; },
        radio: function () { return RADIO; },
        gear: function () { return GEAR; },
        paint: function () { return PAINT; },
        peds: function () { return PEDS; },
        missions: function () { return MISSIONS; },
        troll: function () { return TROLL; },
        input: function () { return FRAME_INP; },
        isHost: function () { return !NET || NET.state === 'off' || NET.isHost; },
        matchActive: function () { return !!(NET && NET.state === 'match'); },
        missionActive: function () { return !!(MISSIONS && MISSIONS.activeKind && MISSIONS.activeKind()); },
        uiBlocked: anyPanelOpen,
        markDirty: saveDirty
      });
      LEAGUE = createLeague(CTX, {
        input: function () { return FRAME_INP; },
        cityNear: function () { return (NEAR && NEAR.kind === 'place' && NEAR.place && NEAR.place.kind === 'gas') ? null : NEAR; },   /* the board stands at the gas door: its prompt wins there */
        missionActive: function () { return !!(MISSIONS && MISSIONS.activeKind && MISSIONS.activeKind()); },
        uiBlocked: anyPanelOpen,
        markDirty: saveDirty,
        makeRivalCar: function (def) {
          var skin = null;
          for (var si = 0; si < SKINS.length; si++) if (SKINS[si].name === def.skin) { skin = SKINS[si]; break; }
          return newCar('car', skin || skinForHex(def.color), false);
        },
        placePlayerCar: function (slot) {
          C.x = slot.x; C.z = slot.z; C.heading = slot.h; C.speed = 0; C.steer = 0;
          if (CAR) { CAR.position.set(slot.x, groundY(slot.x, slot.z), slot.z); CAR.rotation.y = slot.h; }
          P.pos.set(slot.x, groundY(slot.x, slot.z), slot.z); P.heading = slot.h;
        },
        addCoins: function (n) { P.coins += n; lsSet('jcity.coins', P.coins); renderStats(); saveDirty(); },
        grantPaintJob: function () {
          var skin = null;
          for (var si = 0; si < SKINS.length; si++) if (SKINS[si].name === 'League Stripes') { skin = SKINS[si]; break; }
          if (skin && CAR) { try { applySkin(CAR, skin); } catch (e) {} CAR.userData.skin = skin; }
        },
        cineMoment: function (id) { if (CINE) CINE.moment(id); }
      });
      /* TRAIN #4: wire the WORLD3 Jadon GP into the Street League race
         card (the league's documented registerTrackCircuit plug point;
         world3's checkpoints pass through as {x, z, ...} objects). */
      if (LEAGUE && LEAGUE.registerTrackCircuit && WORLD3 && WORLD3.track) {
        try { LEAGUE.registerTrackCircuit({ id: WORLD3.track.id, name: WORLD3.track.name, div: 'pro', laps: 2, checkpoints: WORLD3.track.checkpoints }); } catch (e) {}
      }
      if (SAVE.data.player.hasBlaster) { P.hasBlaster = true; P.ammo = SAVE.data.player.paint | 0; P.clip = Math.max(0, Math.min(30, SAVE.data.player.clip | 0)); if (!P.grenades) P.grenades = 3; }
      if (SAVE.data.player.webs) P.hasWebs = true;   /* TRAVERSAL PIECE */
      if (SAVE.data.player.jetpack) P.hasJetpack = true;   /* TRAVERSAL PIECE */
      applyTod(SAVE.data.world.tod && TODS[SAVE.data.world.tod] ? SAVE.data.world.tod : TOD_NAME, true); loadEnv();
      bindHud(); renderStats(); renderRadio();
      /* Super Builder wave 1: feel + onboarding + photo mode. Created
         last, on purpose — every system they watch already exists. */
      FEEL = createFeel(CTX, {
        cam: CAM, reduced: REDUCED,
        inner: function () { return AV && AV.userData ? AV.userData.inner : null; },
        car: function () { return C; }
      });
      ONBOARD = createOnboard(CTX, {
        coarse: COARSE,
        cam: function () { return CAM; },
        dogPos: function () { return DOG && DOG.pos ? DOG.pos : null; },
        blasterPos: function () { return { x: SPAWN.x + 4, z: SPAWN.z - 3 }; },
        save: function () { return SAVE; }, markDirty: saveDirty,
        lsGet: lsGet, lsSet: lsSet, renderStats: renderStats,
        feel: function () { return FEEL; }
      });
      PHOTO = createPhoto(CTX, {
        cam: function () { return CAM; },
        sens: function () { return { sens: SENS, invert: INVERT }; },
        save: function () { return SAVE; }, markDirty: saveDirty,
        canEnter: function () { return running && !anyPanelOpen() && P.ko <= 0; },
        renderOnce: renderOnce
      });
      refreshNear(P.pos.x, P.pos.z);
      $('loader').classList.add('done'); $('app').hidden = false;
      var kick = function () { AUDIO.ensure(); W.removeEventListener('pointerdown', kick); W.removeEventListener('keydown', kick); };
      W.addEventListener('pointerdown', kick); W.addEventListener('keydown', kick);
      /* The radio plays at all times (Final touches): the game only boots
         from the Start tap, so try to start the music right now on that
         gesture's activation; if the browser still says no, the kick
         listener above lands it on the player's very next tap or key. */
      if (RADIO) RADIO.userGesture();
      if (SAVE.freshStart) toast('New adventure! Your old save could not be read, so we started fresh.', 4500);
      READY = true; start();
      if (ONBOARD) ONBOARD.start();
      OWNER.finishSignIn().then(function (r) {
        if (!r) return;
        if (r.ok) enterBoss();
        else if (r.why === 'not-owner') toast('Nope! That secret is only for the boss', 3500);
        else if (r.why !== 'cancelled') toast('The boss check did not finish. Try the secret again', 3200);
      }, function () { toast('The boss check did not finish. Try the secret again', 3200); });
      W.__JCITY = { P: P, C: C, D: D, places: PLACES, peds: PEDS, dog: DOG, dad: DAD, rescue: RESCUE, paint: PAINT, chickens: CHK, troll: TROLL, toys: TOYS, weather: WEATHER, rides: RIDES, input: INPUT, audio: AUDIO, renderer: renderer, scene: scene, camera: camera, meshCount: WORLD.meshCount, CAM: CAM, quality: QUALITY,
        enterCar: enterCar, exitCar: exitCar, mountDog: mountDog, dismountDog: dismountDog, setRoute: setRoute, collect: collect, attack: attack, onPlayerHit: onPlayerHit, applyTod: applyTod, openMp: openMp, traffic: TRAFFIC, net: null, frameAvg: function () { return frameAvg; },
        save: SAVE, radio: RADIO, cine: CINE, wearOutfit: wearOutfit, openOutfits: openOutfits, melee: MELEE, traversal: TRAVERSAL, gear: GEAR, living: LIVING,
        feel: FEEL, onboard: ONBOARD, photo: PHOTO, challenges: CHAL, collect: COLLECT, world3: WORLD3, summon: SUMMON, league: LEAGUE };
    } catch (e) { console.error(e); showErr('The city tripped over', 'Something went wrong while building the city (' + (e && e.message ? e.message : 'unknown') + '). Try refreshing.'); }
  });
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) { stop(); persist(); } else start(); });
  W.addEventListener('pagehide', persist);
}
function nearSolidsFor(o) { return (Math.abs(o.x - nearX) < 30 && Math.abs(o.z - nearZ) < 30) ? nearSolids : SOLIDS.filter(function (s) { return Math.abs(s.x - o.x) < s.hw + 6 && Math.abs(s.z - o.z) < s.hd + 6; }); }
function fontsReady() {
  var wait = new Promise(function (r) { setTimeout(r, 700); });
  try {
    if (!doc.fonts || !doc.fonts.load) return wait.then(function () {});
    var all = Promise.all(['700 40px "Space Grotesk"', '800 40px "Orbitron"', '800 40px "Baloo 2"'].map(function (f) { return doc.fonts.load(f).catch(function () {}); }));
    return Promise.race([all, wait]).then(function () {});
  } catch (e) { return Promise.resolve(); }
}
function persist() {
  if (!P || P.ko > 0) return;
  ssSet('jcity.car', { x: C.x, z: C.z, h: C.heading });
  if (P.mode === 'walk' || P.mode === 'ride') ssSet('jcity.pos', { x: P.pos.x, z: P.pos.z, h: P.heading });
  if (WEATHER) ssSet('jcity.wx', SKY ? SKY.weatherKind() : WEATHER.kind);   /* LIVING SKY: persist the director's kind (bubbles included) */
}
boot();
