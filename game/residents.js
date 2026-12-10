/* JERICA'S CITY — RESIDENTS (Shift task 2026-12-10, train 1).
   Pure, Node-safe resident identity + dialogue + reaction math.
   peds.js owns the 3D bodies; this module gives every walker/chatter a
   stable name, a role in the city, situation-aware lines, and the
   proximity reaction rules (greet / pause / step aside). No DOM, no
   THREE, no allocation-heavy work — safe to unit-test headless. */

export var RESIDENT_NAMES = [
  'Maya', 'Leo', 'Priya', 'Sam', 'Nora', 'Eli', 'Zoe', 'Omar',
  'Ivy', 'Ben', 'Lena', 'Kai', 'Ruth', 'Hugo', 'Tara', 'Finn',
  'Ana', 'Jude', 'Mila', 'Cole', 'Sana', 'Reed', 'Opal', 'Nils',
  'Gia', 'Amos', 'Cleo', 'Dario', 'Esme', 'Felix', 'Hana', 'Iris',
  'Jonas', 'Kira', 'Liam', 'Mona', 'Nate', 'Ola', 'Paul', 'Rhea',
  'Silas', 'Tess', 'Umar', 'Vera'
];

export var RESIDENT_ROLES = [
  'baker', 'busker', 'gardener', 'teacher', 'skater', 'librarian',
  'mechanic', 'painter', 'lifeguard', 'florist', 'coach', 'biker'
];

/* Situation lines. {name} and {role} are filled by dialogueFor(). Lines
   point at real city systems (missions, radio, pets, districts) so a
   greeting doubles as a soft tutorial, never a dead toast. */
export var RESIDENT_LINES = {
  greet: [
    "Hi Jerica! {name} here — lovely day in the city.",
    "Hey Jerica! I'm {name}, the {role}. Need anything?",
    "Morning, Jerica! {name} at your service.",
    "Hi hi! {name} here. The plaza looks great today, right?"
  ],
  hint: [
    "Psst — mission givers glow with a name tag. Talk to them for coins!",
    "The radio plays 3000 Studios originals. Best soundtrack in the city!",
    "Lost? Open your phone map — every district is marked.",
    "Paintball splats wash off. Mostly. Aim at targets, not neighbours!",
    "DAD swings by in his truck now and then. A chat with him heals you up."
  ],
  busy: [
    "Can't stop long, Jerica — {role} duties call!",
    "On my way, on my way… catch you at the plaza, Jerica!"
  ],
  startled: [
    "Whoa! Careful there, Jerica!",
    "Eek! Almost bowled me over!"
  ]
};

function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Stable identity for a ped seed (1-based, matches peds.js seeding).
   Same seed -> same resident on every visit, so names stick. */
export function residentProfile(seed) {
  var s = Math.max(1, Math.floor(Math.abs(Number(seed) || 1)));
  var rng = mulberry32(s * 2654435761);
  return {
    seed: s,
    name: RESIDENT_NAMES[(s - 1) % RESIDENT_NAMES.length],
    role: RESIDENT_ROLES[Math.floor(rng() * RESIDENT_ROLES.length)],
    friendliness: 0.4 + rng() * 0.6 /* 0.4..1 — greet range scaling */
  };
}

/* Pick a line for a situation. `turn` rotates lines so repeat talks
   don't repeat verbatim. Unknown situations fall back to greet. */
export function dialogueFor(seed, situation, turn) {
  var profile = residentProfile(seed);
  var lines = RESIDENT_LINES[situation] || RESIDENT_LINES.greet;
  var idx = Math.abs(Math.floor(Number(turn) || 0) + profile.seed) % lines.length;
  return lines[idx]
    .replace('{name}', profile.name)
    .replace('{role}', profile.role);
}

/* Proximity reaction rules (pure).
   distance: metres to player. playerSpeed: m/s (0 when unknown).
   Returns { action, greetRange } where action is one of:
     'ignore'  — too far / nothing to do
     'greet'   — in friendly range: pause, face player, say a line
     'step-aside' — player is about to collide: sidestep, startled line
   A fast-approaching player widens the step-aside radius so residents
   dodge a sprinting Jerica instead of being walked through. */
export var GREET_RANGE = 3.2;
export var STEP_ASIDE_RANGE = 1.15;

export function reactionFor(seed, distance, playerSpeed) {
  var d = Number(distance);
  if (!isFinite(d) || d < 0) return { action: 'ignore', greetRange: 0 };
  var speed = Math.max(0, Number(playerSpeed) || 0);
  var profile = residentProfile(seed);
  var greetRange = GREET_RANGE * (0.75 + profile.friendliness * 0.5);
  var dodgeRange = STEP_ASIDE_RANGE + Math.min(1.2, speed * 0.18);
  if (d <= dodgeRange) return { action: 'step-aside', greetRange: greetRange };
  if (d <= greetRange) return { action: 'greet', greetRange: greetRange };
  return { action: 'ignore', greetRange: greetRange };
}

/* Cooldown gate so a crowd never toast-spams: a resident greets at
   most once per perResidentMs, and the whole city at most once per
   globalMs. Pure: caller passes timestamps. */
export var GREET_COOLDOWN_MS = 90000;
export var GLOBAL_GREET_COOLDOWN_MS = 12000;

export function canGreet(nowMs, lastResidentMs, lastGlobalMs) {
  var now = Number(nowMs) || 0;
  if (lastResidentMs && now - lastResidentMs < GREET_COOLDOWN_MS) return false;
  if (lastGlobalMs && now - lastGlobalMs < GLOBAL_GREET_COOLDOWN_MS) return false;
  return true;
}
