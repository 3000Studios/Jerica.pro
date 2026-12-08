/* MORE PETS — Jerica's City V12 (JC-P4-02 Phase B, LIFE),
   V13 fix (JC-P4-03 play-test #7 defect #6): the kitten + parrot
   were UNFINDABLE. Root causes, verified against base V12
   (jerica-game.js, districts.js, missions-life.js, phone.js):
     (1) The kitten's home was the Dreamland Park district CENTRE
         (-200,-200) — the exact centre of the pond (r 14) AND the
         fountain (basin cylinder r 1.4-1.6, y 0-0.8; column to y 1.8).
         The whole kitten is ~0.59 m tall, so it sat ENTIRELY INSIDE
         the solid fountain basin, invisible from every angle. The
         win (2.2 m) was theoretically reachable, but no player could
         see what to walk toward. step() also pins home pets to the
         home spot every frame, so it could never wander out.
     (2) The parrot's home was the Animal Paradise district CENTRE
         (0,200) — open plaza, spawns fine, but a 0.55 m green parrot
         on green grass in a 180 m-wide district cell, with NO beacon,
         NO map marker, NO mission and NO Help line mentioning it.
         Nothing in the game ever told the player either pet exists.
         The tester never left Diamond Downtown — correctly, since
         nothing pointed them elsewhere.
   V13 FIX (this file only — no other file touched):
     - Homes moved OFF the district centres to clear, walkable,
       landmark-adjacent lawn: kitten to the pond's south lawn
       (park dx 0, dz +18 -> -200,-182; 18 m south of the fountain,
       clear of the pond ellipse, trees, swings and PARK CAFE);
       parrot to the front of BIRD HOUSE (animal dx -20, dz -10 ->
       -20,190; 4 m south of the Bird House south face, clear of the
       zoo walls, dome and neighbouring buildings).
     - Each home now has a BEACON (same proven pattern as the café
       beam in jerica-game.js: SOLID MeshBasicMaterial, fog:false,
       bright colour + white-hot core + emissive octahedron top):
       ground ring + 9 m beam + pulsing octahedron. Visible only
       while the pet is at home (hidden while following or
       dismissed), so it marks exactly where to walk.
     - New api.getPetLocations() hook (same shape as climb/dad
       getLocation/getPosition) so phone.js can plot the pets on the
       map — snippet in NOTES.md; the coordinator applies it.
   V18 FIX (JC-P4-04, play-test #8 FAIL 2 — this file, full rewrite
   of the home resolution; the V13 homes NEVER took effect live):
     - The V13 dx/dz values were correct but resolvePetHome() could
       NEVER apply them: findDistrict() only accepts a DISTRICTS
       *array* from ctx, but live ctx.districts is the districts
       module's init() return value { group, meshes, colliders } —
       an object with no district centres at all — and it is only
       set AFTER pets init anyway (initP400Modules runs after
       initP306Modules). So every live home fell back to
       def.base (-60,60) / (60,60), next to downtown — which is why
       the map showed all markers in one downtown cluster and why
       no kitten, parrot or beacon was ever seen in Dreamland Park
       or Animal Paradise. Fixed by importing the static DISTRICTS
       array directly (same '/game/districts.js?v=17' module the
       game already loads — no new fetch, no cycle: districts.js
       imports only three) as the fallback when the ctx lookup
       finds nothing, and by re-resolving homes live
       (refreshHomes) until a district-based home is in use.
   The puppy was the start. Two more obtainable pets, same follow +
   persist + dismiss rules as puppy.js:

     🐱 Kitten — waits on the south lawn of Dreamland Park
                 (Phase A district 'park'; base V6 fallback: the
                 quiet south-west lawn).
     🦜 Parrot — waits in front of BIRD HOUSE in Animal Paradise
                 (Phase A district 'animal'; base V6 fallback: the
                 south-east lawn).

   PET-SLOT DECISION (documented here so the coordinator never has to
   guess): ONE ACTIVE PET AT A TIME. The save keeps a collection —
   save.pets = { owned: ['kitten', ...], active: 'kitten' | null } —
   but only the ACTIVE pet follows Jerica. Winning a new pet swaps it
   in; the previous pet goes home to its spot and can be re-won by
   walking up to it again. The puppy keeps its own flag (save.puppy)
   and its own module; the two systems cooperate:
     - winning a kitten/parrot while the puppy follows calls
       puppy.dismiss() (puppy goes home to the summit, re-winnable);
     - if the puppy is won while a kitten/parrot is active, pets.js
       parks its pet at home (it stays owned, just not following).
   Dismiss rule (same as the puppy): a paintball or web hit makes the
   active pet yelp, scamper off and despawn with a cartoon poof — no
   harm shown. It stays OWNED; walk home and it follows again.
   No collider, no movement blocking — pets never touch the base
   game's colliders, boot, entry flow, cafe doorway or HUD.
   ES module, Node-safe: THREE comes from ctx.THREE, every
   document/window access is guarded, init() never throws. */

/* JC-P4-04 V18: the static district list. The live ctx lookup in
   findDistrict() can never return it (see header) — this import is
   what makes the V13 homes real. Same specifier jerica-game.js
   already loads ('/game/districts.js?v=17'), so the browser reuses
   the cached module; districts.js imports only three, so there is
   no import cycle with this file. */
import { DISTRICTS } from '/game/districts.js?v=17';

export var WIN_RADIUS = 2.2;      /* metres from the pet to win it */
export var FOLLOW_DIST = 2.4;     /* metres behind Jerica while following */
export var BARK_MIN = 5;          /* seconds between idle sounds (min) */
export var BARK_MAX = 9;          /* seconds between idle sounds (max) */
export var WEB_HIT_RADIUS = 1.2;  /* webs splat radius that counts as a hit */
export var SHOT_RANGE = 45;       /* paintball ray test range (metres) */
export var PARROT_FLY_HEIGHT = 2.2; /* parrot hovers this high while following */
export var BEACON_HEIGHT = 9;     /* pet home beacon beam height (metres) */

export var PET_DEFS = [
  {
    id: 'kitten', name: 'Kitten', emoji: '🐱',
    blurb: 'A tiny orange kitten waiting on the south lawn of Dreamland Park.',
    hint: 'Dreamland Park, south lawn by the pond — follow the orange beacon.',
    district: { id: 'park', dx: 0, dz: 18 },
    base: { x: -60, z: 60 },
    color: '#f2a541', belly: '#fff2dc', dark: '#8a5a2b', beacon: '#ff9e2b',
    sound: 'meow', phrases: ['meow! pet me!', 'purrr…', 'meow meow!', 'pet me pleeeease!']
  },
  {
    id: 'parrot', name: 'Parrot', emoji: '🦜',
    blurb: 'A chatty green parrot waiting in front of BIRD HOUSE in Animal Paradise.',
    hint: 'Animal Paradise, in front of BIRD HOUSE — follow the green beacon.',
    district: { id: 'animal', dx: -20, dz: -10 },
    base: { x: 60, z: 60 },
    color: '#3fae5a', belly: '#ffd21f', dark: '#2a6a3a', beacon: '#2bff88',
    sound: 'squawk', phrases: ['squawk! hello!', 'pretty bird!', 'squawk squawk!', 'hello hello!']
  }
];

export function petById(id) {
  for (var i = 0; i < PET_DEFS.length; i++) if (PET_DEFS[i].id === id) return PET_DEFS[i];
  return null;
}

var S = null; /* module state, created by init() */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist3(ax, ay, az, bx, by, bz) {
  var dx = ax - bx, dy = ay - by, dz = az - bz;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
function play(ctx, name) {
  try { if (ctx && ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play(name); } catch (e) { /* audio optional */ }
}
function say(ctx, msg, ms) {
  try { if (ctx && typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* toast optional */ }
}
function persist(ctx) {
  try { if (ctx && typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* persist optional */ }
}

export function ensurePetSave(ctx) {
  var s = ctx && ctx.save ? ctx.save : null;
  if (!s) return null;
  if (!s.pets || typeof s.pets !== 'object') s.pets = { owned: [], active: null };
  if (!Array.isArray(s.pets.owned)) s.pets.owned = [];
  if (s.pets.active !== null && typeof s.pets.active !== 'string') s.pets.active = null;
  return s.pets;
}

export function getActivePet(ctx) {
  var p = ensurePetSave(ctx);
  return p ? p.active : null;
}

export function isOwned(ctx, id) {
  var p = ensurePetSave(ctx);
  return !!p && p.owned.indexOf(id) !== -1;
}

export function isFollowing(ctx) {
  if (!S) return false;
  var active = getActivePet(ctx);
  if (!active) return false;
  var pet = S.pets[active];
  return !!(pet && pet.state === 'following');
}

/* District lookup (same convention as shops.js / missions-life.js):
   Phase A DISTRICTS via ctx.districts, else the V6 base spot.
   JC-P4-04 V18: the ctx branches can NEVER match live — ctx.districts
   is the districts module's init() return { group, meshes, colliders }
   (an object, not an array, and with no DISTRICTS property), set only
   after pets init by initP400Modules. So fall back to the statically
   imported DISTRICTS array before giving up to the V6 base spot;
   without this fallback every home silently landed at def.base. */
export function findDistrict(ctx, id) {
  var list = null;
  try {
    if (ctx) {
      if (Array.isArray(ctx.districts)) list = ctx.districts;
      else if (ctx.modules && Array.isArray(ctx.modules.districts)) list = ctx.modules.districts;
      else if (ctx.WORLD && Array.isArray(ctx.WORLD.districts)) list = ctx.WORLD.districts;
      else if (ctx.modules && ctx.modules.districts && Array.isArray(ctx.modules.districts.DISTRICTS)) list = ctx.modules.districts.DISTRICTS;
    }
  } catch (e) { /* lookup is a bonus */ }
  if (!list) {
    try { if (Array.isArray(DISTRICTS)) list = DISTRICTS; } catch (e) { /* static list is a bonus */ }
  }
  if (!list) return null;
  for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
  return null;
}

export function resolvePetHome(ctx, def) {
  if (def.district) {
    var d = findDistrict(ctx, def.district.id);
    if (d && typeof d.cx === 'number' && typeof d.cz === 'number') {
      return { x: d.cx + (def.district.dx || 0), z: d.cz + (def.district.dz || 0), district: true };
    }
  }
  return { x: def.base.x, z: def.base.z, district: false };
}

/* Re-resolve homes live until every pet sits on a district-based
   home. With the static DISTRICTS import this succeeds at init, so
   this is belt-and-braces for any future path where the district
   list arrives late (or a test ctx grows one): it moves the pet
   group AND its beacon to the true home. No-op once homesOk. */
function refreshHomes(ctx) {
  if (!S || S.homesOk) return !!(S && S.homesOk);
  var ok = true;
  Object.keys(S.pets).forEach(function (id) {
    var pet = S.pets[id];
    var home = resolvePetHome(ctx || S.ctx, pet.def);
    if (!home.district) { ok = false; return; }
    if (home.x !== pet.home.x || home.z !== pet.home.z) {
      pet.home = { x: home.x, z: home.z, y: 0, district: true };
      try { if (pet.group) pet.group.position.set(home.x, 0, home.z); } catch (e) { /* mesh is a bonus */ }
      try { if (pet.beacon) pet.beacon.position.set(home.x, 0, home.z); } catch (e) { /* beacon is a bonus */ }
    }
  });
  S.homesOk = ok;
  return ok;
}

/* Live pet locations for the phone map (same hook shape as climb's
   getCourseLocation / dad's getPosition): one row per pet with its
   home spot, so phone.js can plot them without knowing districts.
   Safe before init (returns []) and safe with no save. */
export function getPetLocations(ctx) {
  var out = [];
  var c = ctx || (S && S.ctx) || null;
  if (!S) {
    /* pre-init: homes still resolve from the defs + district list */
    PET_DEFS.forEach(function (def) {
      var home = resolvePetHome(c, def);
      out.push({ id: def.id, name: def.name, emoji: def.emoji, hint: def.hint, x: home.x, z: home.z, owned: false, active: false, state: 'home' });
    });
    return out;
  }
  var save = ensurePetSave(c);
  /* JC-P4-04 V18: never report a stale fallback home once the
     district list is available — re-resolve first. */
  if (!S.homesOk) refreshHomes(c);
  Object.keys(S.pets).forEach(function (id) {
    var pet = S.pets[id];
    out.push({
      id: id, name: pet.def.name, emoji: pet.def.emoji, hint: pet.def.hint,
      x: pet.home.x, z: pet.home.z,
      owned: !!(save && save.owned.indexOf(id) !== -1),
      active: !!(save && save.active === id),
      state: pet.state
    });
  });
  return out;
}

function playerPos(ctx) {
  var G = ctx && ctx.G ? ctx.G : null;
  if (G && G.player) {
    return {
      x: G.player.x || 0, y: G.player.y || 0, z: G.player.z || 0,
      heading: G.player.heading || 0,
      speed: Math.sqrt((G.player.vx || 0) * (G.player.vx || 0) + (G.player.vz || 0) * (G.player.vz || 0))
    };
  }
  return null;
}

function puppyFollowing(ctx) {
  try {
    var p = ctx && ctx.modules ? ctx.modules.puppy : null;
    if (p && typeof p.isFollowing === 'function') return !!p.isFollowing();
    if (p && typeof p.isFollowing !== 'undefined') return !!p.isFollowing;
  } catch (e) { /* puppy is optional */ }
  return false;
}

/* ---- procedural pets (THREE only; skipped when absent) ---- */
function mat(T3, color, rough) {
  try { return new T3.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.9 : rough }); }
  catch (e) { return new T3.MeshBasicMaterial({ color: color }); }
}
function ball(T3, r, color, sx, sy, sz) {
  var m = new T3.Mesh(new T3.SphereGeometry(r, 14, 10), mat(T3, color));
  m.scale.set(sx || 1, sy || 1, sz || 1);
  m.castShadow = true;
  return m;
}

function buildKitten(T3, def) {
  var g = new T3.Group();
  g.name = 'pet-kitten';
  var body = ball(T3, 0.22, def.color, 1, 0.85, 1.4);
  body.position.set(0, 0.26, 0);
  g.add(body);
  var head = new T3.Group();
  head.position.set(0, 0.42, 0.28);
  var skull = ball(T3, 0.17, def.color, 1, 0.95, 0.95);
  head.add(skull);
  /* triangle ears */
  [-1, 1].forEach(function (side) {
    var ear = new T3.Mesh(new T3.ConeGeometry(0.07, 0.12, 4), mat(T3, def.color));
    ear.position.set(0.09 * side, 0.16, 0);
    ear.rotation.z = -0.2 * side;
    ear.castShadow = true;
    head.add(ear);
  });
  var nose = ball(T3, 0.03, '#ff7fa8', 1, 0.8, 0.8);
  nose.position.set(0, -0.02, 0.16);
  head.add(nose);
  g.add(head);
  g.userData.head = head;
  /* tail: thin cylinder, angled up */
  var tail = new T3.Mesh(new T3.CylinderGeometry(0.03, 0.045, 0.34, 8), mat(T3, def.color));
  tail.position.set(0, 0.42, -0.32);
  tail.rotation.x = -0.7;
  tail.castShadow = true;
  g.add(tail);
  g.userData.tail = tail;
  return g;
}

function buildParrot(T3, def) {
  var g = new T3.Group();
  g.name = 'pet-parrot';
  var body = ball(T3, 0.2, def.color, 0.9, 1.15, 1.1);
  body.position.set(0, 0.28, 0);
  g.add(body);
  var belly = ball(T3, 0.13, def.belly, 1, 1.1, 0.7);
  belly.position.set(0, 0.26, 0.12);
  g.add(belly);
  var head = new T3.Group();
  head.position.set(0, 0.55, 0.1);
  head.add(ball(T3, 0.13, def.color, 1, 1, 1));
  var beak = new T3.Mesh(new T3.ConeGeometry(0.05, 0.14, 8), mat(T3, '#ff9e2b'));
  beak.position.set(0, -0.02, 0.16);
  beak.rotation.x = Math.PI / 2;
  head.add(beak);
  g.add(head);
  g.userData.head = head;
  /* wings (flap while flying) */
  var wings = [];
  [-1, 1].forEach(function (side) {
    var w = new T3.Mesh(new T3.BoxGeometry(0.34, 0.04, 0.2), mat(T3, def.dark));
    w.position.set(0.24 * side, 0.34, 0);
    w.castShadow = true;
    g.add(w);
    wings.push(w);
  });
  g.userData.wings = wings;
  /* long tail feathers */
  var tail = new T3.Mesh(new T3.BoxGeometry(0.1, 0.02, 0.4), mat(T3, def.dark));
  tail.position.set(0, 0.16, -0.28);
  tail.rotation.x = 0.4;
  g.add(tail);
  return g;
}

/* Home beacon (V13): ground ring + tall beam + pulsing octahedron so
   the pet's spot reads from across its district. Same proven recipe
   as the café beam (jerica-game.js) and the mission target ring
   (missions.js): SOLID MeshBasicMaterial (never additive — additive
   pink at 0.4 opacity was invisible on a bright sky), fog:false so
   distance fog never swallows it, bright pet colour + white-hot
   core for contrast. Visual only: never added to any collider list,
   no movement blocking. Shown only while the pet is at home —
   hidden while it follows Jerica or is mid-poof after a dismiss. */
function buildBeacon(T3, def, home) {
  var g = new T3.Group();
  g.name = 'pet-beacon-' + def.id;
  var beaconColor = def.beacon || def.color;
  var ring = new T3.Mesh(
    new T3.RingGeometry(1.2, 1.7, 28),
    new T3.MeshBasicMaterial({ color: beaconColor, transparent: true, opacity: 0.85, side: T3.DoubleSide, fog: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.name = 'pet-beacon-ring-' + def.id;
  g.add(ring);
  /* Beam is deliberately narrower (r 0.55-0.8) and more transparent
     than the café beam (r 1.5-2.2, opacity 0.95): the pet stands
     INSIDE the beam, and a fat opaque column would hide the very
     animal it marks. The octahedron on top is the long-distance
     signal; the ring marks the exact win spot. */
  var beam = new T3.Mesh(
    new T3.CylinderGeometry(0.55, 0.8, BEACON_HEIGHT, 12, 1, true),
    new T3.MeshBasicMaterial({ color: beaconColor, transparent: true, opacity: 0.55, side: T3.DoubleSide, fog: false, depthWrite: false })
  );
  beam.position.y = BEACON_HEIGHT / 2;
  beam.name = 'pet-beacon-beam-' + def.id;
  g.add(beam);
  var core = new T3.Mesh(
    new T3.CylinderGeometry(0.22, 0.32, BEACON_HEIGHT, 8, 1, true),
    new T3.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, side: T3.DoubleSide, fog: false, depthWrite: false })
  );
  core.position.y = BEACON_HEIGHT / 2;
  core.name = 'pet-beacon-core-' + def.id;
  g.add(core);
  var top = new T3.Mesh(
    new T3.OctahedronGeometry(0.55),
    /* JC-P4-04 V18: fog:false like the rest of the beacon — the
       octahedron is the long-distance signal; with the default
       fog:true it dimmed out across its own district. */
    new T3.MeshStandardMaterial({ color: def.color, emissive: beaconColor, emissiveIntensity: 1.6, roughness: 0.2, fog: false })
  );
  top.position.y = BEACON_HEIGHT + 0.4;
  top.castShadow = true;
  top.name = 'pet-beacon-top-' + def.id;
  g.add(top);
  g.position.set(home.x, 0, home.z);
  g.userData.ring = ring;
  g.userData.beam = beam;
  g.userData.core = core;
  g.userData.top = top;
  return g;
}

/* Speech bubble (DOM, puppy.js convention): the pet begs for pets. */
function showBubble(ctx, pet, text) {
  try {
    if (typeof document === 'undefined') return;
    var id = 'petBubble-' + pet.def.id;
    var b = document.getElementById(id);
    if (!b) {
      b = document.createElement('div');
      b.id = id;
      b.style.cssText = 'position:absolute;left:50%;bottom:150px;transform:translateX(-50%);z-index:19;background:#fff;color:#140410;border:2px solid #ff5da2;border-radius:16px;padding:6px 12px;font:700 14px/1.4 system-ui,sans-serif;pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,.25)';
      /* JC-P4-03: bubble lives inside #app — body-level z-19 sat UNDER
         the opaque z-40 #game shell and never painted (same bug class
         as the HUD buttons). */
      (document.getElementById('app') || document.body).appendChild(b);
    }
    b.textContent = pet.def.emoji + ' ' + text;
    b.style.display = 'block';
    clearTimeout(b._h);
    b._h = setTimeout(function () { b.style.display = 'none'; }, 2600);
  } catch (e) { /* bubble is a bonus */ }
}
function hideBubble(pet) {
  try {
    if (typeof document === 'undefined') return;
    var b = document.getElementById('petBubble-' + pet.def.id);
    if (b) b.style.display = 'none';
  } catch (e) { /* ignore */ }
}

/* Win a pet: owned + active, previous active pet goes home, the puppy
   goes home too (one active pet at a time). Persists. */
export function winPet(ctx, id) {
  if (!S) return false;
  var pet = S.pets[id];
  var def = petById(id);
  if (!pet || !def) return false;
  var save = ensurePetSave(ctx);
  if (!save) return false;
  /* the puppy goes home first (one active pet at a time) */
  try {
    var pup = ctx && ctx.modules ? ctx.modules.puppy : null;
    if (pup && typeof pup.dismiss === 'function' && puppyFollowing(ctx)) pup.dismiss();
  } catch (e) { /* puppy is optional */ }
  /* the previously active Phase B pet goes home */
  if (save.active && save.active !== id && S.pets[save.active]) {
    parkPet(ctx, save.active);
  }
  if (save.owned.indexOf(id) === -1) save.owned.push(id);
  save.active = id;
  pet.state = 'following';
  pet.yelpT = 0;
  persist(ctx);
  play(ctx, 'coin');
  say(ctx, def.emoji + ' You won the ' + def.name + '! It follows you now. 🎉', 5000);
  showBubble(ctx, pet, def.phrases[0]);
  return true;
}

/* Park a pet at home (still owned, just not following). */
export function parkPet(ctx, id) {
  if (!S) return false;
  var pet = S.pets[id];
  if (!pet) return false;
  pet.state = 'home';
  hideBubble(pet);
  try {
    if (pet.group) pet.group.position.set(pet.home.x, pet.home.y || 0, pet.home.z);
  } catch (e) { /* mesh is a bonus */ }
  var save = ensurePetSave(ctx);
  if (save && save.active === id) { save.active = null; persist(ctx); }
  return true;
}

/* Dismiss the ACTIVE pet with a cartoon poof (same rule as the
   puppy: shot or webbed). It stays owned; walk home to win it back. */
export function dismiss(ctx) {
  if (!S) return false;
  var active = getActivePet(ctx);
  if (!active || !S.pets[active]) return false;
  return dismissPet(ctx, active);
}

export function dismissPet(ctx, id) {
  if (!S) return false;
  var pet = S.pets[id];
  if (!pet) return false;
  var def = pet.def;
  pet.state = 'dismissed';
  pet.dismissT = 0.6; /* poof animation window */
  hideBubble(pet);
  play(ctx, 'poof');
  say(ctx, def.emoji + ' The ' + def.name + ' scampered off! (It is safe — go say hi again at home.)', 4000);
  var save = ensurePetSave(ctx);
  if (save && save.active === id) { save.active = null; persist(ctx); }
  return true;
}

/* Ray test for paintballs: does a shot from origin along dir hit the
   ACTIVE pet? Same shape as puppy.js checkShot(). */
export function checkShot(ctx, origin, dir) {
  if (!S || !origin || !dir) return null;
  var active = getActivePet(ctx);
  if (!active) return null;
  var pet = S.pets[active];
  if (!pet || pet.state !== 'following' || !pet.group) return null;
  var px = pet.group.position.x, py = pet.group.position.y + 0.3, pz = pet.group.position.z;
  var dx = px - origin.x, dy = py - origin.y, dz = pz - origin.z;
  var along = dx * dir.x + dy * dir.y + dz * dir.z;
  if (along < 0 || along > SHOT_RANGE) return null;
  var cx = origin.x + dir.x * along, cy = origin.y + dir.y * along, cz = origin.z + dir.z * along;
  var d = dist3(px, py, pz, cx, cy, cz);
  return d <= 1.0 ? { pet: active, dist: along } : null;
}

/* Web splat test: a web landing within WEB_HIT_RADIUS of the active
   pet dismisses it (same as the puppy). */
export function checkWebHit(ctx, x, y, z) {
  if (!S) return null;
  var active = getActivePet(ctx);
  if (!active) return null;
  var pet = S.pets[active];
  if (!pet || pet.state !== 'following' || !pet.group) return null;
  var d = dist3(pet.group.position.x, pet.group.position.y, pet.group.position.z, x, y || 0, z);
  return d <= WEB_HIT_RADIUS ? { pet: active, dist: d } : null;
}

function step(dt, t) {
  if (!S) return;
  var ctx = S.ctx;
  /* JC-P4-04 V18: keep re-resolving homes until district-based.
     No-op (one boolean read) once homesOk. */
  if (!S.homesOk) refreshHomes(ctx);
  var pp = playerPos(ctx);
  var save = ensurePetSave(ctx);
  var active = save ? save.active : null;
  /* Yield to the puppy: if the puppy is following, our pet parks at
     home (one active pet at a time — the puppy won the slot). A short
     no-win cooldown stops the pet parking and instantly re-winning in
     the same frame and dismissing the puppy; the player can still win
     it deliberately by walking up after the cooldown. */
  if (active && puppyFollowing(ctx)) {
    parkPet(ctx, active);
    if (S.pets[active]) S.pets[active].noWinUntil = t + 1.5;
    active = null;
  }
  Object.keys(S.pets).forEach(function (id) {
    var pet = S.pets[id];
    var def = pet.def;
    /* Beacon visibility + pulse: the beacon marks the home spot, so
       it is visible exactly when the pet is AT home (unowned, parked
       or respawned after a poof) and hidden while the pet follows
       Jerica or is mid-poof. Runs before the state branches below,
       which return early. */
    try {
      if (pet.beacon) {
        pet.beacon.visible = (pet.state === 'home');
        if (pet.beacon.visible && pet.beacon.userData.top) {
          pet.beacon.userData.top.rotation.y += dt * 1.2;
          var pulse = 1 + 0.12 * Math.sin(t * 3);
          pet.beacon.userData.top.scale.set(pulse, pulse, pulse);
        }
      }
    } catch (e) { /* beacon is a bonus */ }
    if (!pet.group) return;
    if (pet.state === 'dismissed') {
      /* cartoon poof: shrink fast, then respawn at home */
      pet.dismissT -= dt;
      var k = Math.max(0.01, pet.dismissT / 0.6);
      try { pet.group.scale.set(k, k, k); } catch (e) { /* ignore */ }
      if (pet.dismissT <= 0) {
        pet.state = 'home';
        try {
          pet.group.scale.set(1, 1, 1);
          pet.group.position.set(pet.home.x, pet.home.y || 0, pet.home.z);
        } catch (e) { /* ignore */ }
      }
      return;
    }
    if (pet.state === 'following') {
      if (!pp) return;
      /* trail behind Jerica */
      var bx = pp.x - Math.sin(pp.heading) * FOLLOW_DIST;
      var bz = pp.z - Math.cos(pp.heading) * FOLLOW_DIST;
      var flyY = def.id === 'parrot' ? PARROT_FLY_HEIGHT : 0;
      var cur = pet.group.position;
      var ease = Math.min(1, dt * 6);
      cur.x += (bx - cur.x) * ease;
      cur.z += (bz - cur.z) * ease;
      cur.y += (flyY - cur.y) * Math.min(1, dt * 3);
      /* face Jerica */
      try { pet.group.rotation.y = Math.atan2(pp.x - cur.x, pp.z - cur.z); } catch (e) { /* ignore */ }
      /* idle motion: kitten tail wag + head tilt, parrot wing flap */
      if (def.id === 'parrot' && pet.group.userData.wings) {
        var flap = Math.sin(t * 14) * 0.55;
        try {
          pet.group.userData.wings[0].rotation.z = 0.3 + flap;
          pet.group.userData.wings[1].rotation.z = -0.3 - flap;
        } catch (e) { /* ignore */ }
      } else if (pet.group.userData.tail) {
        try { pet.group.userData.tail.rotation.y = Math.sin(t * 3) * 0.5; } catch (e) { /* ignore */ }
      }
      /* idle chatter on a loop */
      pet.chatterT -= dt;
      if (pet.chatterT <= 0) {
        pet.chatterT = BARK_MIN + Math.random() * (BARK_MAX - BARK_MIN);
        var phrase = def.phrases[Math.floor(Math.random() * def.phrases.length)];
        showBubble(ctx, pet, phrase);
        play(ctx, def.sound);
      }
      return;
    }
    /* home: idle at the home spot; win on approach — but never win
       while the puppy holds the follow slot (otherwise the pet would
       park and instantly re-win in the same frame and dismiss the
       puppy; the player must win the puppy's slot deliberately by
       walking up after the puppy is gone). */
    if (pet.state === 'home') {
      try {
        pet.group.position.set(pet.home.x, pet.home.y || 0, pet.home.z);
        pet.group.rotation.y += dt * 0.4; /* look around */
      } catch (e) { /* ignore */ }
      if (pp && t >= (pet.noWinUntil || 0)) {
        var d = dist3(pp.x, pp.y, pp.z, pet.home.x, pet.home.y || 0, pet.home.z);
        if (d <= WIN_RADIUS) winPet(ctx, id);
      }
    }
  });
}

export function init(ctx) {
  if (S) return S.api;
  var pets = {};
  var T3 = ctx && ctx.THREE ? ctx.THREE : null;
  var scene = ctx && ctx.G ? ctx.G.scene : null;
  PET_DEFS.forEach(function (def) {
    var home = { x: def.base.x, z: def.base.z, y: 0 };
    try { home = resolvePetHome(ctx, def); home.y = 0; } catch (e) { home = { x: def.base.x, z: def.base.z, y: 0 }; }
    var pet = { def: def, home: home, state: 'home', group: null, beacon: null, chatterT: 3 + Math.random() * 3, dismissT: 0, noWinUntil: 0 };
    try {
      if (T3 && scene && typeof scene.add === 'function') {
        pet.group = def.id === 'kitten' ? buildKitten(T3, def) : buildParrot(T3, def);
        pet.group.position.set(home.x, 0, home.z);
        scene.add(pet.group);
        /* V13: beacon at the home spot so the pet can be found. */
        pet.beacon = buildBeacon(T3, def, home);
        scene.add(pet.beacon);
      }
    } catch (e) { pet.group = null; pet.beacon = null; }
    pets[def.id] = pet;
  });
  S = { ctx: ctx, pets: pets, api: null, homesOk: false };
  /* JC-P4-04 V18: homes are district-based iff every pet resolved
     through a district (never the V6 base fallback). */
  try {
    S.homesOk = PET_DEFS.every(function (def) {
      var p = pets[def.id];
      return !!(p && p.home && p.home.district);
    });
  } catch (e) { S.homesOk = false; }
  /* restore the active pet from the save (owned + active, and the
     puppy is not currently following) */
  try {
    var save = ensurePetSave(ctx);
    if (save && save.active && pets[save.active] && isOwned(ctx, save.active) && !puppyFollowing(ctx)) {
      pets[save.active].state = 'following';
    } else if (save && save.active && !isOwned(ctx, save.active)) {
      save.active = null;
    }
  } catch (e) { /* restore is a bonus */ }
  if (ctx && typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);
  var api = {
    update: step,
    pets: pets,
    active: function () { return getActivePet(ctx); },
    isFollowing: function () { return isFollowing(ctx); },
    win: function (id) { return winPet(ctx, id); },
    dismiss: function () { return dismiss(ctx); },
    dismissPet: function (id) { return dismissPet(ctx, id); },
    park: function (id) { return parkPet(ctx, id); },
    checkShot: function (o, d) { return checkShot(ctx, o, d); },
    checkWebHit: function (x, y, z) { return checkWebHit(ctx, x, y, z); },
    getPetLocations: function () { return getPetLocations(ctx); },
    locations: function () { return getPetLocations(ctx); },
    refreshHomes: function () { return refreshHomes(ctx); },
    homesOk: function () { return !!(S && S.homesOk); }
  };
  S.api = api;
  return api;
}

export default { init: init, PET_DEFS: PET_DEFS, winPet: winPet, dismiss: dismiss, ensurePetSave: ensurePetSave, getActivePet: getActivePet, getPetLocations: getPetLocations, refreshHomes: refreshHomes, resolvePetHome: resolvePetHome, findDistrict: findDistrict };
