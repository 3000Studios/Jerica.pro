/* JERICA'S CITY V12 — DAD NPC (JC-P3-06, dad worker).
   DAD, the Boss's character, as a visiting NPC.
   - Stylized 3D figure built procedurally from the photo's TRAITS ONLY
     (short buzzed hair, light skin, dark jacket over a black shirt, thin
     chain necklace, a little taller than Jerica). NO photorealistic face
     scan, NO copy of the photo anywhere — the photo is reference only
     and is never read, copied, or shipped by this module.
   - Visits every 5 minutes of VISIBLE play time (wall-clock seconds
     while the page is visible — JC-P4-02: the old frame-dt timer ran
     slower than the wall clock below 20 fps and never fired in a
     throttled tab, play-test #6): drives in in his pickup truck, parks
     near the plaza, hands over +20 paintballs, then drives off. A HUD
     countdown (🚚 DAD in M:SS) shows the wait; toasts announce arrival
     and departure.
   - Talk to DAD (walk close, press E / tap USE): +25 coins, health
     restored to full, DAD dances ~4 s. Once per visit (no farming).
   - Paintballs: aim with the camera, click / tap FIRE (or hold) to
     shoot. Jadon's mechanic, adapted: arcing projectile, coloured
     splat decal + splat SFX on surfaces. Ammo in the HUD; DAD refills.
     JC-P4-02 firing fixes: mouse fire uses the input lib's `fire`
     EDGE (one shot per click) with a one-frame look check so an
     orbit-drag costs 0 paintballs instead of spraying them (play-test
     #5 drain: 9 → 3 → 2 while just looking around); touch/pad keep
     level fireHeld (dedicated FIRE controls, no drag conflict); and a
     visible 🎨 FIRE button shoots with NO pointer lock at all (the old
     path could never fire when pointer lock failed — play-test #6).
   Integration (see CONTRACT.md): the coordinator calls init(ctx) once
   (ctx: THREE, G, WORLD, save, persist(), toast(), audio) and registers
   the returned api.update — or the exported update(dt, t) — with
   registerUpdate, ONCE per frame AFTER G.input.poll() (step() polls
   first; this module reads the same frame's edge flags from
   G.input.state and consumes them so nothing double-fires).
   Self-contained: no static imports (THREE comes from ctx), Node-safe
   (every document/window access guarded), init() never throws.
   Does NOT touch: boot, entry flow, cafe doorway/colliders, save
   system, HUD fix. Adds no colliders, moves no existing ones. $0. */

export var DAD_CONFIG = {
  VISIT_EVERY: 300,          /* seconds of VISIBLE play time between visits
                                (wall clock while the page is visible) */
  PAINTBALLS_PER_VISIT: 20,
  PAINTBALLS_STARTER: 10,    /* first session starts with a few to try */
  TALK_COINS: 25,
  TALK_RANGE: 2.6,           /* metres from DAD to show the Talk prompt */
  TALK_HEALTH: 100,          /* talk restores health to full */
  PARKED_STAY: 60,           /* seconds DAD waits by the truck */
  DANCE_SECONDS: 4,
  TRUCK_SPEED: 9,            /* m/s drive-in / drive-off */
  BEACON_COLOR: '#ff9f43',   /* JC-P4-04: beacon orange — matches the
                                phone map marker colour for DAD (#ff9f43,
                                phone.js) so the 3D beam and the map agree */
  APPROACH_RANGE: 12,        /* JC-P4-04: metres — inside this the HUD
                                pill shows distance + a turn arrow and the
                                prompt pill points at the beacon. The talk
                                itself still needs TALK_RANGE (2.6 m). */
  ENTER: { x: -95, z: 34 },  /* west edge of the map, clear south lane */
  STOP: { x: -8, z: 34 },    /* park spot: plaza south edge, clear of the
                                cafe door lane (door x20 z14) and of every
                                building collider (bakery ends z32) */
  DAD_STAND: { x: -6.2, z: 31.6 }, /* where DAD stands beside the truck */
  SHOT_SPEED: 26,
  SHOT_GRAVITY: 18,
  SHOT_COOLDOWN: 0.18,       /* seconds between shots (hold-to-fire) */
  SHOT_RANGE: 60,
  SPLAT_MAX: 40,             /* oldest splat removed past this */
  SPLAT_LIFE: 30,            /* seconds before a splat is cleaned up */
  DAD_HEIGHT: 1.78           /* taller than Jerica (1.32) */
};

var SPLAT_COLORS = ['#ff2d78', '#2d9bff', '#ffd21f', '#39d353', '#9d4dff', '#ff7a1a'];
var TAU = Math.PI * 2;

var active = null; /* the live instance (init sets it; update delegates) */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist2(ax, az, bx, bz) {
  var dx = ax - bx, dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}
/* Wall-clock seconds (performance.now preferred, Date fallback).
   The visit timer runs on this, NOT on frame dt — see step(). */
function nowS() {
  if (typeof performance !== 'undefined' && performance.now) return performance.now() / 1000;
  return Date.now() / 1000;
}
/* Seconds remaining → "M:SS" for the HUD countdown. */
function fmtClock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  var m = Math.floor(sec / 60), s = sec % 60;
  return m + ':' + (s < 10 ? '0' : '') + s;
}
/* True while the page is actually visible. A hidden tab does not burn
   the visit timer (the original design intent); no document (Node
   harness) counts as visible. */
function pageVisible() {
  try {
    if (typeof document !== 'undefined' && document && document.visibilityState === 'hidden') return false;
  } catch (e) { /* assume visible */ }
  return true;
}

/* ---------------- procedural DAD (same pivot rig as buildPerson) --------
   Root > hips > spine > head / shoulder > elbow > hand; hips > thigh >
   knee. Pivot names match poseAvatar()'s expectations so the same
   posing language works. Feet at y=0, facing +Z at rotation 0. */
function buildDadFigure(T) {
  var H = DAD_CONFIG.DAD_HEIGHT;
  var skin = '#F1C27D';        /* light skin, per the reference traits */
  var hairC = '#1A1210';       /* buzzed: very dark brown, near-black */
  var jacketC = '#2B2F3A';     /* dark jacket */
  var shirtC = '#141414';      /* black shirt underneath */
  var jeansC = '#2B3550';
  var shoeC = '#1C1C22';

  function mat(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.7 : rough, metalness: 0 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  function mesh(geo, material, x, y, z, parent, name) {
    var o = new T.Mesh(geo, material);
    o.position.set(x, y, z);
    if (name) o.name = name;
    o.castShadow = true;
    parent.add(o);
    return o;
  }
  function box(w, h, d) { return new T.BoxGeometry(w, h, d); }
  function sph(r, w, h) { return new T.SphereGeometry(r, w || 12, h || 9); }
  function cyl(rt, rb, h, s) { return new T.CylinderGeometry(rt, rb, h, s || 10); }

  var hipY = H * 0.485, shoulderY = H * 0.795, torsoLen = shoulderY - hipY;
  var torsoR = 0.105 * H, neckR = 0.032 * H, hr = 0.072 * H;
  var thighLen = hipY - H * 0.245, shinLen = H * 0.245 - 0.045 * H;
  var upperLen = H * 0.17, foreLen = H * 0.155;

  var root = new T.Group(); root.name = 'dad';
  var hips = new T.Group(); hips.name = 'hips'; hips.position.y = hipY; root.add(hips);
  var pelvis = mesh(sph(torsoR * 0.94, 12, 9), mat(jeansC, 0.78), 0, 0.01, 0, hips, 'pantsPelvis');
  pelvis.scale.set(1.05, 0.72, 0.78);
  mesh(cyl(torsoR * 0.97, torsoR * 0.99, 0.035, 14), mat('#3A2A1A', 0.7), 0, 0.055, 0, hips, 'belt').scale.z = 0.78;
  /* legs */
  [-1, 1].forEach(function (s) {
    var thigh = new T.Group(); thigh.name = s < 0 ? 'thighL' : 'thighR';
    thigh.position.set(s * torsoR * 0.52, 0.01, 0); hips.add(thigh);
    var legM = mat(jeansC, 0.78);
    mesh(cyl(0.052 * H * 0.62, 0.045 * H * 0.62, thighLen - 0.045 * H, 10), legM, 0, -thighLen / 2, 0, thigh, 'pantsThigh');
    var knee = new T.Group(); knee.name = s < 0 ? 'kneeL' : 'kneeR';
    knee.position.y = -thighLen; thigh.add(knee);
    mesh(sph(0.045 * H * 0.62, 9, 7), legM, 0, 0, 0, knee, 'kneeBall');
    mesh(cyl(0.04 * H * 0.62, 0.036 * H * 0.62, shinLen - 0.035 * H, 10), legM, 0, -shinLen / 2, 0, knee, 'pantsShin');
    var shoeG = new T.Group(); shoeG.position.set(0, -shinLen, 0.012 * H); knee.add(shoeG);
    mesh(box(0.085, 0.028, 0.24), mat('#EDEAE2', 0.5), 0, -0.032, 0.03, shoeG, 'sole');
    var shoe = mesh(sph(0.055, 10, 7), mat(shoeC, 0.45), 0, -0.012, 0.028, shoeG, 'shoe');
    shoe.scale.set(0.78, 0.55, 2.05);
  });
  /* spine + torso: dark jacket, black shirt panel down the open front */
  var spine = new T.Group(); spine.name = 'spine'; spine.position.y = 0.02; hips.add(spine);
  var jacketM = mat(jacketC, 0.75);
  var torso = mesh(box(torsoR * 2, torsoLen, torsoR * 1.5), jacketM, 0, torsoLen / 2, 0, spine, 'torso');
  torso.scale.z = 0.82;
  mesh(box(torsoR * 1.1, torsoLen * 0.82, 0.02), mat(shirtC, 0.8), 0, torsoLen * 0.48, torsoR * 0.62, spine, 'shirtFront');
  mesh(cyl(neckR * 1.45, neckR * 1.7, 0.045, 12), mat(jacketC, 0.7), 0, torsoLen * 0.99, 0, spine, 'collar');
  /* jacket zip: thin pale line down the shirt panel edge */
  mesh(box(0.012, torsoLen * 0.8, 0.012), mat('#C0C6CE', 0.35, { metalness: 0.6 }), torsoR * 0.56, torsoLen * 0.48, torsoR * 0.63, spine, 'zip');
  /* thin chain necklace: small gold torus resting on the collar */
  var chain = mesh(new T.TorusGeometry(neckR * 1.5, 0.006, 6, 20), mat('#D9B26F', 0.3, { metalness: 0.85 }), 0, torsoLen * 0.94, torsoR * 0.3, spine, 'chain');
  chain.rotation.x = Math.PI / 2 - 0.35;
  mesh(cyl(neckR, neckR * 1.15, 0.07, 10), mat(skin, 0.55), 0, torsoLen + 0.02, 0, spine, 'neck');
  /* arms: jacket sleeves, skin hands */
  [-1, 1].forEach(function (s) {
    var shoulder = new T.Group(); shoulder.name = s < 0 ? 'shoulderL' : 'shoulderR';
    shoulder.position.set(s * torsoR * 1.18, torsoLen * 0.96, 0); spine.add(shoulder);
    mesh(sph(0.055 * H * 0.6, 10, 8), jacketM, 0, -0.01, 0, shoulder, 'shoulderBall');
    mesh(cyl(0.042 * H * 0.6, 0.038 * H * 0.6, upperLen * 0.92, 9), jacketM, 0, -upperLen * 0.46, 0, shoulder, 'sleeve');
    var elbow = new T.Group(); elbow.name = s < 0 ? 'elbowL' : 'elbowR';
    elbow.position.y = -upperLen; shoulder.add(elbow);
    mesh(sph(0.038 * H * 0.6, 9, 7), jacketM, 0, 0, 0, elbow, 'elbowBall');
    mesh(cyl(0.034 * H * 0.6, 0.032 * H * 0.6, foreLen - 0.02, 9), jacketM, 0, -foreLen / 2, 0, elbow, 'forearm');
    var hand = new T.Group(); hand.name = s < 0 ? 'handL' : 'handR';
    hand.position.y = -foreLen; elbow.add(hand);
    mesh(sph(0.035 * H, 8, 6), mat(skin, 0.55), 0, -0.02, 0, hand, 'hand');
  });
  /* head: skull + jaw + nose + eyes + brows + smile, then the BUZZ CUT
     — a tight dark cap hugging the skull (sphere segment, radius just
     over the skull, flattened), no fringe, no spikes: stubble-short. */
  var head = new T.Group(); head.name = 'head'; head.position.y = torsoLen + 0.045; spine.add(head);
  var skull = mesh(sph(hr, 18, 14), mat(skin, 0.55), 0, hr * 0.98, -hr * 0.05, head, 'skull');
  skull.scale.set(0.92, 1.1, 0.97);
  var jaw = mesh(sph(hr * 0.8, 16, 10), mat(skin, 0.55), 0, hr * 0.42, hr * 0.1, head, 'jaw');
  jaw.scale.set(0.82, 0.72, 0.85);
  mesh(box(hr * 0.16, hr * 0.34, hr * 0.12), mat(skin, 0.55), 0, hr * 0.82, hr * 0.9, head, 'nose').rotation.x = 0.25;
  [-1, 1].forEach(function (s) {
    var white = mesh(sph(hr * 0.135, 10, 8), mat('#FFFFFF', 0.3), s * hr * 0.35, hr * 0.98, hr * 0.84, head, s < 0 ? 'eyeL' : 'eyeR');
    white.scale.set(1.05, 0.72, 0.45);
    var iris = mesh(sph(hr * 0.095, 8, 6), mat('#3A2A18', 0.2), s * hr * 0.35, hr * 0.98, hr * 0.945, head);
    iris.scale.set(1, 1, 0.45);
    var brow = mesh(box(hr * 0.36, hr * 0.075, hr * 0.07), mat(hairC, 0.8), s * hr * 0.36, hr * 1.24, hr * 0.85, head, 'brow');
    brow.rotation.z = s * -0.14; brow.rotation.y = s * 0.15;
    var ear = mesh(sph(hr * 0.19, 8, 6), mat(skin, 0.55), s * hr * 0.9, hr * 0.78, -hr * 0.02, head);
    ear.scale.set(0.38, 0.72, 0.55);
  });
  var mouth = mesh(new T.TorusGeometry(hr * 0.3, hr * 0.05, 6, 12, Math.PI * 0.9), mat('#B4655A', 0.5), 0, hr * 0.48, hr * 0.86, head, 'mouth');
  mouth.rotation.z = Math.PI * 1.05; mouth.rotation.x = -0.15;
  var buzz = mesh(sph(hr * 1.04, 14, 8, 0, TAU, 0, Math.PI * 0.46), mat(hairC, 0.9), 0, hr * 1.1, -hr * 0.06, head, 'hairDome');
  buzz.scale.set(0.97, 0.92, 1.0);

  var pivots = {};
  ['hips', 'spine', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'thighL', 'kneeL', 'thighR', 'kneeR', 'handR', 'handL'].forEach(function (n) {
    pivots[n] = root.getObjectByName(n) || null;
  });
  root.userData.pivots = pivots;
  return { group: root, pivots: pivots };
}

/* ---------------- pickup truck (procedural, front = +X) ---------------- */
function buildTruck(T) {
  function mat(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.6 : rough, metalness: 0 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  function mesh(geo, material, x, y, z, parent, name) {
    var o = new T.Mesh(geo, material);
    o.position.set(x, y, z);
    if (name) o.name = name;
    o.castShadow = true;
    parent.add(o);
    return o;
  }
  var g = new T.Group(); g.name = 'dadTruck';
  var paint = mat('#2456A8', 0.35, { metalness: 0.35 });
  var dark = mat('#14161C', 0.7);
  var glass = mat('#101826', 0.15, { metalness: 0.6 });
  /* chassis + bed + cab + hood (length along X, front +X) */
  mesh(new T.BoxGeometry(4.6, 0.28, 1.9), dark, 0, 0.55, 0, g, 'chassis');
  mesh(new T.BoxGeometry(2.4, 0.62, 1.9), paint, -1.05, 0.98, 0, g, 'bed');
  mesh(new T.BoxGeometry(2.4, 0.1, 1.9), mat('#1B2A4A', 0.6), -1.05, 1.32, 0, g, 'bedRail');
  mesh(new T.BoxGeometry(1.5, 1.05, 1.9), paint, 0.95, 1.2, 0, g, 'cab');
  mesh(new T.BoxGeometry(0.95, 0.55, 1.8), paint, 2.05, 0.95, 0, g, 'hood');
  /* windshield + side glass + grille + bumper + headlights */
  var shield = mesh(new T.BoxGeometry(0.08, 0.72, 1.7), glass, 1.72, 1.45, 0, g, 'windshield');
  shield.rotation.z = -0.22;
  mesh(new T.BoxGeometry(0.9, 0.5, 0.04), glass, 0.95, 1.5, 0.96, g, 'sideGlassR');
  mesh(new T.BoxGeometry(0.9, 0.5, 0.04), glass, 0.95, 1.5, -0.96, g, 'sideGlassL');
  mesh(new T.BoxGeometry(0.1, 0.34, 1.6), mat('#C0C6CE', 0.35, { metalness: 0.75 }), 2.53, 0.85, 0, g, 'grille');
  mesh(new T.BoxGeometry(0.18, 0.22, 1.9), mat('#C0C6CE', 0.3, { metalness: 0.8 }), 2.55, 0.5, 0, g, 'bumper');
  [-0.62, 0.62].forEach(function (z) {
    mesh(new T.SphereGeometry(0.11, 10, 8), new T.MeshStandardMaterial({ color: '#FFF6C8', emissive: '#FFE9A0', emissiveIntensity: 1.4, roughness: 0.3 }), 2.56, 1.05, z, g, 'headlight');
    mesh(new T.SphereGeometry(0.08, 10, 8), new T.MeshStandardMaterial({ color: '#FF3B30', emissive: '#FF3B30', emissiveIntensity: 0.8, roughness: 0.4 }), -2.36, 1.0, z, g, 'taillight');
  });
  /* paintball crates in the bed — the delivery, visible */
  var crateCols = ['#ff2d78', '#2d9bff', '#ffd21f'];
  crateCols.forEach(function (c, i) {
    mesh(new T.BoxGeometry(0.55, 0.45, 0.55), mat(c, 0.8), -1.5 + i * 0.65, 1.55, i % 2 ? 0.45 : -0.45, g, 'crate' + i);
  });
  /* wheels: pivot group per wheel so they spin around the axle (Z) */
  var wheels = [];
  [[1.6, 0.95], [1.6, -0.95], [-1.6, 0.95], [-1.6, -0.95]].forEach(function (p) {
    var pivot = new T.Group(); pivot.position.set(p[0], 0.35, p[1]); g.add(pivot);
    var tyre = new T.Mesh(new T.CylinderGeometry(0.35, 0.35, 0.26, 14), mat('#141414', 0.9));
    tyre.rotation.x = Math.PI / 2; tyre.castShadow = true; pivot.add(tyre);
    var hub = new T.Mesh(new T.CylinderGeometry(0.16, 0.16, 0.28, 10), mat('#C0C6CE', 0.35, { metalness: 0.7 }));
    hub.rotation.x = Math.PI / 2; pivot.add(hub);
    wheels.push(pivot);
  });
  return { group: g, wheels: wheels };
}

/* ---------------- DAD beacon (JC-P4-04, play-test #8 FAIL 6) -----------
   Root cause of the fail: DAD parks at (-8, 34), SOUTH of the spawn
   (0, 24) — behind the spawn camera, which faces north at the tower.
   The truck + DAD were in the scene and visible (the +20 paintball
   toast proves arrive() ran), but there was no beacon, no map cue the
   player could read (the phone map markers piled into one unreadable
   cluster, FAIL 2), no direction in the HUD pill, and the talk prompt
   only appears inside 2.6 m. A player who searched the cafe / plaza /
   fountain / tower / jeep — all north of spawn — never had a reason
   to walk south to the park spot. The T3 overhaul did NOT break this:
   its dad.js change (+66/-21) is only the weapons hook inside fire();
   arrive(), the truck, the DAD figure and the prompt are byte-intact
   from V13 (verified against the V13 file).
   Same proven recipe as the pet home beacon (pets.js) and the cafe
   beam: SOLID MeshBasicMaterial (never additive), fog:false so
   distance fog never swallows it, ground ring + 9 m beam + white-hot
   core + pulsing emissive octahedron on top. Visual only: never added
   to any collider list. Sits on the truck while it drives in (so the
   arrival is visible from anywhere on the plaza), then on DAD while
   he is parked. Hidden in every other phase. */
function buildBeacon(T) {
  var color = DAD_CONFIG.BEACON_COLOR;
  var g = new T.Group(); g.name = 'dadBeacon';
  var ring = new T.Mesh(
    new T.RingGeometry(1.2, 1.7, 28),
    new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.85, side: T.DoubleSide, fog: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.name = 'dad-beacon-ring';
  g.add(ring);
  /* Slimmer + more transparent than the cafe beam (r 1.5-2.2, 0.95):
     DAD stands INSIDE the beam, and a fat opaque column would hide
     the very character it marks (same reason as the pet beacon). */
  var beam = new T.Mesh(
    new T.CylinderGeometry(0.55, 0.8, 9, 12, 1, true),
    new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.5, side: T.DoubleSide, fog: false, depthWrite: false })
  );
  beam.position.y = 4.5;
  beam.name = 'dad-beacon-beam';
  g.add(beam);
  var core = new T.Mesh(
    new T.CylinderGeometry(0.22, 0.32, 9, 8, 1, true),
    new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, side: T.DoubleSide, fog: false, depthWrite: false })
  );
  core.position.y = 4.5;
  core.name = 'dad-beacon-core';
  g.add(core);
  var top = new T.Mesh(
    new T.OctahedronGeometry(0.55),
    new T.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 1.6, roughness: 0.2 })
  );
  top.position.y = 9.4;
  top.castShadow = true;
  top.name = 'dad-beacon-top';
  g.add(top);
  g.userData.ring = ring;
  g.userData.beam = beam;
  g.userData.core = core;
  g.userData.top = top;
  return g;
}

/* ---------------- no-op api (init failed soft) ---------------- */
function noopApi() {
  return {
    update: function () {},
    state: { phase: 'off', paintballs: 0, coins: 0, health: 100, visits: 0, dancing: false },
    shoot: function () { return false; },
    talk: function () { return false; },
    getLivePosition: function () { return null; },
    dispose: function () {}
  };
}

/* ---------------- init ---------------- */
export function init(ctx) {
  try {
    if (!ctx || !ctx.THREE) { console.warn('[dad] no THREE in ctx — DAD disabled, game unaffected'); return noopApi(); }
    var T = ctx.THREE;
    var G = ctx.G || null;
    var save = ctx.save || {};
    /* save defaults (additive — never overwrite what another module owns) */
    if (typeof save.v !== 'number') save.v = 5;
    if (typeof save.coins !== 'number') save.coins = 50;
    if (typeof save.health !== 'number') save.health = 100;
    if (typeof save.paintballs !== 'number') save.paintballs = DAD_CONFIG.PAINTBALLS_STARTER;
    if (typeof save.dadVisits !== 'number') save.dadVisits = 0;
    if (typeof save.dadWaitLeft !== 'number') save.dadWaitLeft = DAD_CONFIG.VISIT_EVERY;
    if (typeof save.dadTalkedVisit !== 'number') save.dadTalkedVisit = -1;
    save.paintballs = Math.max(0, Math.floor(save.paintballs));

    var scene = G && G.scene ? G.scene : null;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;

    var dad = buildDadFigure(T);
    var truck = buildTruck(T);
    var dadGroup = dad.group, truckGroup = truck.group;
    dadGroup.visible = false; truckGroup.visible = false;
    dadGroup.position.set(DAD_CONFIG.DAD_STAND.x, 0, DAD_CONFIG.DAD_STAND.z);
    truckGroup.position.set(DAD_CONFIG.ENTER.x, 0, DAD_CONFIG.ENTER.z);
    /* JC-P4-04 beacon (see buildBeacon): hidden until a visit starts. */
    var beaconGroup = buildBeacon(T);
    beaconGroup.visible = false;
    beaconGroup.position.set(DAD_CONFIG.STOP.x, 0, DAD_CONFIG.STOP.z);
    if (scene) { try { scene.add(dadGroup); scene.add(truckGroup); scene.add(beaconGroup); } catch (e) { /* headless: keep going */ } }

    var raycaster = new T.Raycaster();
    var tmpDir = new T.Vector3();
    var tmpFrom = new T.Vector3();

    /* --- HUD ammo pill + talk prompt (DOM only, created once) --- */
    var hudEl = null, promptEl = null;
    if (hasDom) {
      try {
        hudEl = document.createElement('div');
        hudEl.id = 'dadHud';
        hudEl.setAttribute('aria-live', 'polite');
        hudEl.style.cssText = 'margin-top:6px;display:inline-block;background:rgba(10,16,34,.72);color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:999px;padding:4px 12px;font:600 14px/1.4 system-ui,sans-serif;pointer-events:none';
        var host = document.querySelector('.hud--tl') || document.getElementById('hud') || document.body;
        if (host) host.appendChild(hudEl);
        promptEl = document.createElement('div');
        promptEl.id = 'dadPrompt';
        promptEl.style.cssText = 'position:absolute;left:50%;bottom:96px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.85);color:#fff;border:1px solid #ffd21f;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
        promptEl.textContent = '💬 Talk to DAD — press E / tap USE';
        /* JC-P4-03: prompt lives inside #app (same bug class as the HUD
           buttons) — body-level z-20 sat UNDER the opaque z-40 #game
           shell, so the prompt never painted. Inside #app it is above
           the canvas and below the z-40 help panel. */
        (document.getElementById('app') || document.body).appendChild(promptEl);
      } catch (e) { hudEl = null; promptEl = null; }
    }

    var S = {
      phase: 'idle',           /* idle | arriving | parked | leaving */
      waitLeft: save.dadWaitLeft,
      visitId: save.dadVisits, /* increments per arrival; talk keyed to it */
      parkedT: 0,
      danceT: 0,               /* >0 while DAD is dancing */
      danceSpin: 0,
      shotCd: 0,
      persistT: 0,
      outToastT: 0,            /* throttle for the out-of-ammo toast */
      lastWall: nowS(),        /* wall clock of the previous frame */
      playT: 0,                /* visible wall seconds accumulated */
      btnFireHeld: false,      /* the 🎨 FIRE button is held down */
      /* pendingShot dropped at rebase: the `fire`-EDGE mouse path was not
         merged (see shooting block) — the P4-01 classifier is the mouse path. */
      projectiles: [],         /* { mesh, vel:Vector3, life } */
      splats: [],              /* { mesh, born } */
      splatSweepT: 0,
      splatCount: 0,
      lastHud: '',
      fireHold: null           /* JC-P4-01: click-vs-drag classifier for the fire hold (below) */
    };

    /* --- 🎨 FIRE button (JC-P4-02): desktop only, NO pointer lock. ---
       The input lib only sets fireHeld once pointer lock engages, and
       the first click is consumed by the lock request — in any browser
       where lock fails (automation, iframe without the permission,
       user gesture rules) the mouse can NEVER shoot (play-test #6:
       clicks + a 14 s hold fired nothing). This button calls fire()
       directly: pointerdown shoots at once, holding repeats through
       the normal 0.18 s cooldown. Touch devices keep the native tFire
       wheel button (created by jadon-input.js), so no duplicate.
       JC-P4-03 (HUD fix, play-test #7 defect #1): this button was
       body-level `position:fixed; z-index:26` — below the z-40 .game
       shell, so it was invisible and unclickable. It now lives inside
       #app (`position:absolute`, same screen spot, z-index 30: above
       the canvas + touch layer, below the .panel dialogs at z-40 and
       the body-level z-60 dialogs). */
    var fireBtnEl = null;
    if (hasDom && !(G && G.input && G.input.isTouch)) {
      try {
        fireBtnEl = document.createElement('button');
        fireBtnEl.type = 'button';
        fireBtnEl.id = 'dadFireBtn';
        fireBtnEl.textContent = '🎨 FIRE';
        fireBtnEl.setAttribute('aria-label', 'Shoot a paintball (no mouse capture needed)');
        fireBtnEl.style.cssText = 'position:absolute;left:14px;top:420px;z-index:30;width:64px;height:64px;' +
          'border-radius:50%;border:2px solid rgba(255,210,31,.9);background:rgba(60,30,10,.72);' +
          'color:#ffe9a8;font:800 12px/1.1 system-ui,sans-serif;cursor:pointer;' +
          'touch-action:none;user-select:none;-webkit-user-select:none;';
        fireBtnEl.addEventListener('pointerdown', function (ev) {
          if (ev.preventDefault) ev.preventDefault();
          if (G && G.cutsceneLock) return; /* cinematics eat all input */
          S.btnFireHeld = true;
          fire();
        });
        var releaseBtn = function () { S.btnFireHeld = false; };
        fireBtnEl.addEventListener('pointerup', releaseBtn);
        fireBtnEl.addEventListener('pointercancel', releaseBtn);
        fireBtnEl.addEventListener('pointerleave', releaseBtn);
        var host = document.getElementById('app') || document.body;
        if (host) host.appendChild(fireBtnEl);
      } catch (e) { fireBtnEl = null; }
    }

    function play(name) {
      try {
        if (ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play(name);
      } catch (e) { /* audio is best-effort; never break the frame */ }
    }
    function say(msg, ms) {
      try { if (typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* ignore */ }
    }
    function persist() {
      save.dadWaitLeft = Math.max(0, Math.round(S.waitLeft));
      save.dadVisits = S.visitId;
      try { if (typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* ignore */ }
    }
    function refreshHud() {
      if (!hudEl) return;
      var txt = '🎨 ' + save.paintballs + ' · 🪙 ' + save.coins;
      if (typeof save.health === 'number' && save.health < 100) txt += ' · ❤️ ' + Math.max(0, Math.round(save.health)); /* T4: fall damage shows up here */
      /* JC-P4-02: the visit is VISIBLE now — a live countdown while
         waiting (play-test #6 had no HUD mention of DAD at all, so a
         dead timer and a running one looked identical). */
      if (S.phase === 'idle') txt += ' · 🚚 DAD in ' + fmtClock(S.waitLeft);
      else if (S.phase === 'arriving' || S.phase === 'parked') {
        /* JC-P4-04: the old pill said only "DAD is here!" — no
           direction, no distance, and the park spot sits behind the
           spawn camera. Now it points: "🚚 DAD is here! 10m ↙". */
        var tgt = liveTargetPos();
        var suffix = S.phase === 'arriving' ? ' on his way!' : ' is here!';
        if (tgt) {
          var pp2 = playerPos();
          var dd = Math.round(dist2(pp2.x, pp2.z, tgt.x, tgt.z));
          var arrow = targetArrow(tgt);
          txt += ' · 🚚 DAD' + suffix + ' ' + dd + 'm' + (arrow ? ' ' + arrow : '');
        } else {
          txt += ' · 🚚 DAD' + suffix;
        }
      }
      else if (S.phase === 'leaving') txt += ' · 🚚 DAD left';
      if (txt !== S.lastHud) { S.lastHud = txt; hudEl.textContent = txt; }
    }
    function playerPos() {
      if (G && G.player) return { x: G.player.x, z: G.player.z, y: G.player.y || 0 };
      return { x: 0, z: 24, y: 0 };
    }
    function inputState() {
      if (G && G.input && G.input.state) return G.input.state;
      return null;
    }
    /* JC-P4-04: where DAD can be found right now — the truck while it
       drives in, DAD himself while parked, null in every other phase.
       This is what the beacon tracks, what the HUD pill points at, and
       what the phone map marker should read (see api.getLivePosition;
       jerica-game.js currently overwrites dad.getPosition after init
       with a version that returns null while arriving — the coordinator
       should point it at getLivePosition so the marker shows the
       drive-in too). */
    function liveTargetPos() {
      if (S.phase === 'arriving') return { x: truckGroup.position.x, z: truckGroup.position.z };
      if (S.phase === 'parked') return { x: dadGroup.position.x, z: dadGroup.position.z };
      return null;
    }
    /* JC-P4-04: turn arrow toward the live target, from the camera's
       point of view (same math as the cafe compass, but against the
       camera forward instead of the player yaw — the camera is what
       the player actually sees through). Returns '' with no camera. */
    function targetArrow(target) {
      if (!target || !G || !G.camera || typeof G.camera.getWorldDirection !== 'function') return '';
      var pp = playerPos();
      var tx = target.x - pp.x, tz = target.z - pp.z;
      var d = Math.sqrt(tx * tx + tz * tz);
      if (d < 0.5) return '';
      tx /= d; tz /= d;
      try { G.camera.getWorldDirection(tmpDir); } catch (e) { return ''; }
      var fx = tmpDir.x, fz = tmpDir.z;
      var fl = Math.sqrt(fx * fx + fz * fz);
      if (fl < 0.01) return '';
      fx /= fl; fz /= fl;
      var dot = fx * tx + fz * tz;
      var cross = fz * tx - fx * tz; /* >0: target is to the camera's left */
      if (dot > 0.7) return '↑';
      if (dot < -0.7) return '↓';
      if (cross > 0.3) return dot > 0 ? '↖' : '↙';
      if (cross < -0.3) return dot > 0 ? '↗' : '↘';
      return cross >= 0 ? '←' : '→';
    }

    /* --- poses --- */
    function poseStanding(t) {
      var p = dad.pivots, b = Math.sin(t * 2) * 0.02;
      if (p.spine) { p.spine.rotation.x = b; p.spine.rotation.y = 0; }
      if (p.shoulderL) { p.shoulderL.rotation.x = b; p.shoulderL.rotation.z = 0.08; }
      if (p.shoulderR) { p.shoulderR.rotation.x = b; p.shoulderR.rotation.z = -0.08; }
      if (p.elbowL) p.elbowL.rotation.x = -0.15;
      if (p.elbowR) p.elbowR.rotation.x = -0.15;
      if (p.thighL) p.thighL.rotation.x = 0;
      if (p.thighR) p.thighR.rotation.x = 0;
      if (p.kneeL) p.kneeL.rotation.x = 0;
      if (p.kneeR) p.kneeR.rotation.x = 0;
      /* head tracks Jerica when she is close — a dad noticing his kid */
      if (p.head) {
        var pp = playerPos();
        var dx = pp.x - dadGroup.position.x, dz = pp.z - dadGroup.position.z;
        var d = Math.sqrt(dx * dx + dz * dz);
        if (d < 9 && d > 0.05) {
          var want = Math.atan2(dx, dz) - dadGroup.rotation.y;
          while (want > Math.PI) want -= TAU;
          while (want < -Math.PI) want += TAU;
          p.head.rotation.y = clamp(want, -0.6, 0.6);
        } else { p.head.rotation.y = 0; }
      }
    }
    function poseDance(dt, t) {
      var p = dad.pivots;
      var w = Math.sin(t * 10);
      if (p.shoulderL) { p.shoulderL.rotation.x = -2.3 + w * 0.5; p.shoulderL.rotation.z = 0.5 + w * 0.4; }
      if (p.shoulderR) { p.shoulderR.rotation.x = -2.3 - w * 0.5; p.shoulderR.rotation.z = -0.5 - w * 0.4; }
      if (p.elbowL) p.elbowL.rotation.x = -0.4;
      if (p.elbowR) p.elbowR.rotation.x = -0.4;
      if (p.spine) { p.spine.rotation.x = 0.12; p.spine.rotation.y = Math.sin(t * 5) * 0.3; }
      if (p.thighL) p.thighL.rotation.x = Math.max(0, Math.sin(t * 10)) * 0.5;
      if (p.thighR) p.thighR.rotation.x = Math.max(0, -Math.sin(t * 10)) * 0.5;
      if (p.kneeL) p.kneeL.rotation.x = Math.max(0, -Math.sin(t * 10)) * 0.7;
      if (p.kneeR) p.kneeR.rotation.x = Math.max(0, Math.sin(t * 10)) * 0.7;
      dadGroup.position.y = Math.abs(Math.sin(t * 10)) * 0.09; /* bounce */
      S.danceSpin += dt * (TAU / DAD_CONFIG.DANCE_SECONDS);   /* one full spin */
      dadGroup.rotation.y = S.danceSpin;
    }

    /* --- visit state machine --- */
    function startArrival() {
      S.phase = 'arriving';
      truckGroup.position.set(DAD_CONFIG.ENTER.x, 0, DAD_CONFIG.ENTER.z);
      truckGroup.rotation.y = 0; /* built facing +X: drives east */
      truckGroup.visible = true;
      dadGroup.visible = false;
      /* JC-P4-04: the beacon rides the truck in, so the arrival is
         visible from anywhere on the plaza, not just at the park spot. */
      beaconGroup.position.set(DAD_CONFIG.ENTER.x, 0, DAD_CONFIG.ENTER.z);
      beaconGroup.visible = true;
      if (promptEl) promptEl.style.display = 'none';
      play('car');
      say('🚚 DAD is driving in…');
    }
    function arrive() {
      S.phase = 'parked';
      S.visitId += 1;
      S.parkedT = DAD_CONFIG.PARKED_STAY;
      save.paintballs += DAD_CONFIG.PAINTBALLS_PER_VISIT;
      save.dadVisits = S.visitId;
      truckGroup.position.set(DAD_CONFIG.STOP.x, 0, DAD_CONFIG.STOP.z);
      dadGroup.position.set(DAD_CONFIG.DAD_STAND.x, 0, DAD_CONFIG.DAD_STAND.z);
      var pp = playerPos();
      dadGroup.rotation.y = Math.atan2(pp.x - dadGroup.position.x, pp.z - dadGroup.position.z);
      S.danceSpin = dadGroup.rotation.y;
      dadGroup.visible = true;
      /* JC-P4-04: beacon moves off the truck onto DAD — the ring marks
         the exact spot to walk to for the talk. */
      beaconGroup.position.set(DAD_CONFIG.DAD_STAND.x, 0, DAD_CONFIG.DAD_STAND.z);
      beaconGroup.visible = true;
      persist();
      say('🚚 DAD\'s here! +' + DAD_CONFIG.PAINTBALLS_PER_VISIT + ' paintballs — go say hi!');
    }
    function startLeaving() {
      S.phase = 'leaving';
      dadGroup.visible = false; /* DAD hops back in the truck */
      beaconGroup.visible = false;
      if (promptEl) promptEl.style.display = 'none';
      truckGroup.rotation.y = Math.PI; /* turn around: drives west, off-map */
      play('car');
      say('👋 DAD\'s heading out — see you in 5 minutes!');
    }

    /* --- talk --- */
    function talk() {
      if (S.phase !== 'parked' || S.danceT > 0) return false;
      if (save.dadTalkedVisit === S.visitId) {
        say('DAD already gave you coins this visit — he\'ll be back soon!');
        return false;
      }
      save.dadTalkedVisit = S.visitId;
      save.coins += DAD_CONFIG.TALK_COINS;
      save.health = DAD_CONFIG.TALK_HEALTH;
      S.danceT = DAD_CONFIG.DANCE_SECONDS;
      S.danceSpin = dadGroup.rotation.y;
      play('coin');
      play('dance');
      say('🪙 DAD gave you +' + DAD_CONFIG.TALK_COINS + ' coins and patched you up! (Health full)');
      persist();
      refreshHud();
      return true;
    }

    /* --- paintballs (Jadon's aim + shoot, adapted) --- */
    function fire() {
      if (S.shotCd > 0) return false;
      /* JC-OVERHAUL T3: weapons module (game/weapons.js) owns the mag
         bookkeeping when present. tryShot() is consulted ONCE per
         trigger pull: a null return is a veto (swapping / reloading /
         empty mag — weapons already gave the feedback), a params
         object describes a multi-pellet shot off the current mag, and
         the shared pool is NOT decremented (the mag was). When the
         module is absent the legacy path below runs byte-for-byte. */
      var fp = null, hasW = false;
      try {
        if (ctx.weapons && typeof ctx.weapons.tryShot === 'function') { hasW = true; fp = ctx.weapons.tryShot(); }
      } catch (e) { hasW = false; }
      if (hasW && !fp) return false;
      if (!hasW && save.paintballs <= 0) {
        if (S.outToastT <= 0) {
          say('Out of paintballs! DAD brings more every 5 minutes. 🎨');
          S.outToastT = 3;
        }
        return false;
      }
      if (!G || !G.camera) return false;
      S.shotCd = hasW ? fp.interval : DAD_CONFIG.SHOT_COOLDOWN;
      if (!hasW) save.paintballs -= 1;
      play('shoot');
      refreshHud();
      var pp = playerPos();
      G.camera.getWorldDirection(tmpDir);
      if (hasW) {
        /* spawn fp.pellets projectiles: the camera direction jittered
           per pellet inside the weapon's spread cone (orthonormal
           basis around the aim direction), each carrying its own
           gravity + splat radius for stepProjectiles/addSplat. */
        var baseDir = tmpDir.clone();
        var upRef = Math.abs(baseDir.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
        var axisA = new T.Vector3().crossVectors(baseDir, upRef).normalize();
        var axisB = new T.Vector3().crossVectors(axisA, baseDir).normalize();
        for (var pi = 0; pi < fp.pellets; pi++) {
          var pdir = baseDir.clone()
            .addScaledVector(axisA, (Math.random() * 2 - 1) * fp.spread)
            .addScaledVector(axisB, (Math.random() * 2 - 1) * fp.spread)
            .normalize();
          var pball = new T.Mesh(
            new T.SphereGeometry(0.09, 10, 8),
            new T.MeshBasicMaterial({ color: new T.Color(SPLAT_COLORS[S.splatCount % SPLAT_COLORS.length]) })
          );
          pball.position.set(pp.x, (pp.y || 0) + 1.4, pp.z);
          pball.castShadow = false;
          if (scene) scene.add(pball);
          S.projectiles.push({
            mesh: pball,
            vel: new T.Vector3(pdir.x * fp.speed, pdir.y * fp.speed, pdir.z * fp.speed),
            life: fp.range / fp.speed,
            color: SPLAT_COLORS[S.splatCount % SPLAT_COLORS.length],
            grav: fp.gravity,
            splatR: fp.splatR
          });
          S.splatCount += 1;
        }
      } else {
        var ball = new T.Mesh(
          new T.SphereGeometry(0.09, 10, 8),
          new T.MeshBasicMaterial({ color: new T.Color(SPLAT_COLORS[S.splatCount % SPLAT_COLORS.length]) })
        );
        ball.position.set(pp.x, (pp.y || 0) + 1.4, pp.z);
        ball.castShadow = false;
        if (scene) scene.add(ball);
        S.projectiles.push({
          mesh: ball,
          vel: new T.Vector3(tmpDir.x * DAD_CONFIG.SHOT_SPEED, tmpDir.y * DAD_CONFIG.SHOT_SPEED, tmpDir.z * DAD_CONFIG.SHOT_SPEED),
          life: 2.5,
          color: SPLAT_COLORS[S.splatCount % SPLAT_COLORS.length]
        });
        S.splatCount += 1;
      }
      /* JC-P4-02 Phase B EDIT 4: a paintball dismisses the ACTIVE kitten/parrot
         too (same rule as the puppy — shoot it and it scampers off). */
      try {
        if (ctx && ctx.modules && ctx.modules.pets && typeof ctx.modules.pets.checkShot === 'function' && G && G.camera) {
          var petHit = ctx.modules.pets.checkShot({ x: G.camera.position.x, y: G.camera.position.y, z: G.camera.position.z }, { x: tmpDir.x, y: tmpDir.y, z: tmpDir.z });
          if (petHit && petHit.pet) ctx.modules.pets.dismissPet(petHit.pet);
        }
      } catch (e) { /* pets optional */ }
      return true;
    }
    function addSplat(point, normal, color, radius) {
      var m = new T.Mesh(
        new T.CircleGeometry((typeof radius === 'number' && radius > 0) ? radius : 0.22, 12),
        new T.MeshBasicMaterial({ color: new T.Color(color), polygonOffset: true, polygonOffsetFactor: -2, transparent: true, opacity: 0.95 })
      );
      m.position.copy(point).addScaledVector(normal, 0.02);
      tmpFrom.copy(point).add(normal);
      m.lookAt(tmpFrom);
      if (scene) scene.add(m);
      S.splats.push({ mesh: m, born: S.age });
      while (S.splats.length > DAD_CONFIG.SPLAT_MAX) {
        var old = S.splats.shift();
        if (scene) scene.remove(old.mesh);
        if (old.mesh.material) old.mesh.material.dispose();
        if (old.mesh.geometry) old.mesh.geometry.dispose();
      }
      play('splat');
    }
    function stepProjectiles(dt) {
      var solids = (G && G.solidMeshes) || [];
      for (var i = S.projectiles.length - 1; i >= 0; i--) {
        var pr = S.projectiles[i];
        pr.life -= dt;
        var prev = pr.mesh.position.clone();
        pr.vel.y -= (typeof pr.grav === 'number' ? pr.grav : DAD_CONFIG.SHOT_GRAVITY) * dt;
        pr.mesh.position.addScaledVector(pr.vel, dt);
        var hit = null, hitNormal = null;
        var stepLen = pr.vel.length() * dt;
        if (stepLen > 0.001 && solids.length) {
          tmpDir.copy(pr.vel).normalize();
          raycaster.set(prev, tmpDir);
          raycaster.far = stepLen + 0.05;
          var hits = raycaster.intersectObjects(solids, false);
          if (hits.length) {
            hit = hits[0].point;
            hitNormal = hits[0].face && hits[0].face.normal
              ? hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld)
              : new T.Vector3(0, 1, 0);
          }
        }
        if (!hit && pr.mesh.position.y <= 0.02) {
          hit = new T.Vector3(pr.mesh.position.x, 0, pr.mesh.position.z);
          hitNormal = new T.Vector3(0, 1, 0);
        }
        if (hit) {
          addSplat(hit, hitNormal, pr.color, pr.splatR);
          if (scene) scene.remove(pr.mesh);
          S.projectiles.splice(i, 1);
        } else if (pr.life <= 0) {
          if (scene) scene.remove(pr.mesh);
          S.projectiles.splice(i, 1);
        }
      }
    }
    function sweepSplats(dt) {
      S.splatSweepT += dt;
      if (S.splatSweepT < 1) return;
      S.splatSweepT = 0;
      while (S.splats.length && (S.age - S.splats[0].born) > DAD_CONFIG.SPLAT_LIFE) {
        var old = S.splats.shift();
        if (scene) scene.remove(old.mesh);
        if (old.mesh.material) old.mesh.material.dispose();
        if (old.mesh.geometry) old.mesh.geometry.dispose();
      }
    }

    /* JC-P4-04: one owner for the prompt pill's text + visibility, so
       the talk / approach / hidden states can never fight each other
       across the arriving / parked / idle branches. textContent is
       only rewritten when it actually changes. */
    var lastPromptText = '';
    function setPrompt(text) {
      if (!promptEl) return;
      if (text) {
        if (lastPromptText !== text) { promptEl.textContent = text; lastPromptText = text; }
        promptEl.style.display = 'block';
      } else {
        lastPromptText = '';
        promptEl.style.display = 'none';
      }
    }

    /* --- per-frame update --- */
    S.age = 0;
    function step(dt, t) {
      if (!dt || dt <= 0) dt = 0.016;
      if (dt > 0.1) dt = 0.1;
      S.age += dt;
      if (S.shotCd > 0) S.shotCd -= dt;
      if (S.outToastT > 0) S.outToastT -= dt;
      var st = inputState();

      /* --- visit timer: VISIBLE wall-clock play time (JC-P4-02). ---
         The old code subtracted clamped frame dt (<= 0.05 s/frame), so
         below 20 fps the timer ran slower than the wall clock — in a
         throttled/background tab a "5-minute" visit could take 100
         wall-minutes (play-test #6: no visit in ~22 min, no toast, no
         truck, ammo still 10). Now each frame contributes its real
         elapsed wall seconds, but ONLY while the page is visible, so a
         hidden tab still does not burn the timer (the original design
         intent). Elapsed is clamped to 30 s/frame so a long cutscene
         (T4) or a sleep/resume cannot jump the timer. dt is still used
         for animation/physics only — never for the visit schedule. */
      var wallNow = nowS();
      var elapsed = wallNow - S.lastWall;
      S.lastWall = wallNow;
      var elapsedVis = 0;
      if (pageVisible() && elapsed > 0 && elapsed < 30) elapsedVis = elapsed;
      if (elapsedVis > 0) {
        S.playT += elapsedVis;
        if (S.phase === 'idle') {
          S.waitLeft -= elapsedVis;
          if (S.waitLeft <= 0) { S.waitLeft = 0; startArrival(); }
        }
      }
      if (S.phase === 'arriving') {
        var tx = truckGroup.position.x + DAD_CONFIG.TRUCK_SPEED * dt;
        truckGroup.position.x = Math.min(tx, DAD_CONFIG.STOP.x);
        truckGroup.position.y = Math.abs(Math.sin(S.age * 9)) * 0.03; /* engine bob */
        truck.wheels.forEach(function (w) { w.rotation.z -= (DAD_CONFIG.TRUCK_SPEED * dt) / 0.35; });
        /* JC-P4-04: beacon rides the truck; the pill points at it
           while the player is close enough to act on it. */
        beaconGroup.position.x = truckGroup.position.x;
        beaconGroup.position.z = truckGroup.position.z;
        var ap = playerPos();
        if (dist2(ap.x, ap.z, truckGroup.position.x, truckGroup.position.z) <= DAD_CONFIG.APPROACH_RANGE) {
          setPrompt('🚚 DAD is driving in — follow the orange beam!');
        } else {
          setPrompt('');
        }
        if (truckGroup.position.x >= DAD_CONFIG.STOP.x) { truckGroup.position.y = 0; arrive(); }
      } else if (S.phase === 'parked') {
        S.parkedT -= dt;
        if (S.danceT > 0) {
          S.danceT -= dt;
          poseDance(dt, t);
          if (S.danceT <= 0) { dadGroup.position.y = 0; dadGroup.rotation.y = S.danceSpin % TAU; }
        } else {
          poseStanding(t);
        }
        /* talk prompt + E / USE edge (consumed so it cannot double-fire).
           JC-P4-03: only consume the edge when a talk can actually
           happen — while DAD is dancing the prompt is hidden, so an E
           pressed then belongs to another module (shop / car / tower)
           and must not be swallowed here.
           JC-P4-04: the talk pill alone is not a finder. Inside
           APPROACH_RANGE (12 m) but outside TALK_RANGE the pill points
           at the orange beacon instead of staying hidden, so a player
           who can SEE the beam is also told what it is. */
        var pp = playerPos();
        var near = dist2(pp.x, pp.z, dadGroup.position.x, dadGroup.position.z) <= DAD_CONFIG.TALK_RANGE;
        var approach = dist2(pp.x, pp.z, dadGroup.position.x, dadGroup.position.z) <= DAD_CONFIG.APPROACH_RANGE;
        if (S.danceT > 0) setPrompt('');
        else if (near) setPrompt('💬 Talk to DAD — press E / tap USE');
        else if (approach) setPrompt('🚚 DAD is here — follow the orange beam!');
        else setPrompt('');
        if (near && S.danceT <= 0 && st && st.interact) { st.interact = false; talk(); }
        if (S.parkedT <= 0 && S.danceT <= 0) startLeaving();
      } else if (S.phase === 'leaving') {
        truckGroup.position.x -= DAD_CONFIG.TRUCK_SPEED * dt;
        truckGroup.position.y = Math.abs(Math.sin(S.age * 9)) * 0.03;
        truck.wheels.forEach(function (w) { w.rotation.z -= (DAD_CONFIG.TRUCK_SPEED * dt) / 0.35; });
        if (truckGroup.position.x <= DAD_CONFIG.ENTER.x) {
          truckGroup.visible = false;
          truckGroup.position.y = 0;
          S.phase = 'idle';
          S.waitLeft = DAD_CONFIG.VISIT_EVERY;
          persist();
        }
      }
      if (S.phase === 'idle') setPrompt('');

      /* JC-P4-04 beacon pulse: the top octahedron bobs + breathes so
         the beam reads as a live marker, not a static pole. */
      if (beaconGroup.visible) {
        var pulse = Math.sin(S.age * 4);
        var bTop = beaconGroup.userData.top;
        if (bTop) { bTop.position.y = 9.4 + pulse * 0.25; bTop.scale.setScalar(1 + pulse * 0.22); }
        var bRing = beaconGroup.userData.ring;
        if (bRing) { var rs = 1 + Math.sin(S.age * 2) * 0.08; bRing.scale.set(rs, rs, 1); }
        var bBeam = beaconGroup.userData.beam;
        if (bBeam && bBeam.material) bBeam.material.opacity = 0.5 + Math.sin(S.age * 2.5) * 0.12;
      }

      /* --- shooting: FIRE button + P4-01 click-vs-drag classifier (JC-P4-02 rebase).
         BOTH fixes kept. (1) The 🎨 FIRE button (desktop, JC-P4-02): pointerdown
         fires at once, holding repeats through the 0.18 s cooldown — no pointer
         lock involved (play-test #6: lock never engaged, so the mouse path
         could never fire at all). (2) P4-01 drag-gate: an unlocked mouse
         press-and-drag (orbiting) sets mouseHeld.fire for the whole drag, so
         level fireHeld fired a paintball every 0.18 s while the player was
         only orbiting — the play-test #5 paint drain (9 -> 2 while plain
         walking). Classify each hold: touch FIRE / pad RT have no mouse drag,
         and a locked pointer means aim-while-shooting is intended, so both
         keep the old level behaviour. An unlocked mouse hold fires only if it
         stays effectively still for 0.15 s (click-and-hold), and a quick still
         click fires once on release. Any hold that moves more than 0.20 rad of
         look before firing is a drag and is suppressed until the button is
         released. NOTE: P4-02's `fire`-EDGE mouse path was NOT merged — it
         would double-fire with the classifier (edge fires after the press,
         classifier fires on release), and the classifier is the live-proven
         path (paint gate 5/5 in JC-P4-01); observable behaviour is identical
         (click = 1 shot, drag = 0). Cutscenes (T4 G.cutsceneLock) suppress
         all firing. */
      if (G && G.cutsceneLock) {
        S.fireHold = null;
      } else if (S.btnFireHeld) {
        fire();
      } else if (st) {
        if (st.fireHeld) {
          if (!S.fireHold) S.fireHold = { t: 0, moved: 0, dragged: false, confirmed: false };
          var fh = S.fireHold;
          fh.t += dt;
          fh.moved += Math.abs(st.lookX || 0) + Math.abs(st.lookY || 0);
          var isTouchOrPad = !!(st.device && st.device !== 'kbm');
          var isLocked = false;
          try { isLocked = !!(G && G.input && G.input.locked); } catch (e) { /* ignore */ }
          if (isTouchOrPad || isLocked) {
            fire();
          } else if (!fh.dragged) {
            if (fh.moved > 0.20) fh.dragged = true;
            else if (!fh.confirmed && fh.t >= 0.15) { fh.confirmed = true; fire(); }
            else if (fh.confirmed) fire();
          }
        } else if (S.fireHold) {
          var fh2 = S.fireHold; S.fireHold = null;
          if (!fh2.dragged && !fh2.confirmed && fh2.t < 0.5 && fh2.moved <= 0.20) fire();
        }
      }

      stepProjectiles(dt);
      sweepSplats(dt);

      /* persist the countdown every ~10 s of visible play so a reload
         mid-wait resumes instead of restarting the full 5 minutes
         (wall seconds now, so a slow-fps tab persists on schedule too) */
      S.persistT += elapsedVis;
      if (S.persistT >= 10) { S.persistT = 0; persist(); }
      refreshHud();
    }

    refreshHud();
    var api = {
      update: step,
      get state() {
        return {
          phase: S.phase, waitLeft: Math.max(0, Math.round(S.waitLeft)),
          paintballs: save.paintballs, coins: save.coins, health: save.health,
          visits: S.visitId, dancing: S.danceT > 0,
          projectiles: S.projectiles.length, splats: S.splats.length,
          pos: liveTargetPos() /* JC-P4-04: truck pos while arriving,
                                  DAD pos while parked, null otherwise */
        };
      },
      shoot: fire,
      talk: talk,
      /* JC-P4-04: live findable position for the phone map marker —
         the truck while it drives in, DAD while parked, null otherwise.
         (jerica-game.js overwrites dad.getPosition after init with a
         version that returns null while arriving; the coordinator
         should point it at getLivePosition so the marker tracks the
         drive-in too.) */
      getLivePosition: function () { return liveTargetPos(); },
      dispose: function () {
        try {
          if (scene) { scene.remove(dadGroup); scene.remove(truckGroup); scene.remove(beaconGroup); }
          if (hudEl && hudEl.parentNode) hudEl.parentNode.removeChild(hudEl);
          if (promptEl && promptEl.parentNode) promptEl.parentNode.removeChild(promptEl);
          if (fireBtnEl && fireBtnEl.parentNode) fireBtnEl.parentNode.removeChild(fireBtnEl);
        } catch (e) { /* ignore */ }
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    console.warn('[dad] init failed soft:', err && err.message ? err.message : err);
    return noopApi();
  }
}

/* Delegating update for coordinators that register the module function
   directly instead of the api returned by init(). No-op until init runs. */
export function update(dt, t) {
  try {
    if (active && typeof active.update === 'function') active.update(dt, t);
  } catch (err) {
    console.warn('[dad] update failed soft:', err && err.message ? err.message : err);
  }
}
