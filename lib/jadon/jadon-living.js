/* Jadon's City: the LIVING TOWN (CONTENT2, 2026-12-05).
   Gives the named cast a daily life on top of the missions module:
   - ROUTINES: every giver (and the bad guys, between capers) walks between
     their spots on a schedule keyed to the game's three times of day
     ('day' = the morning shift, 'dusk' = the evening shift, 'night').
     They are the SAME actors the missions module animates and prompts
     against, so a ★ follows Rosa to the park at dusk all by itself.
   - TIME-AWARE LINES: when Jadon wanders close, characters say lines from
     a bank for the current time of day.
   - DISTRICT LINES: 12 ambient crowd lines per district (the six districts
     from the city tour), exported for jadon-peds' ambient chatter.
   - TOWN EVENTS: every couple of minutes the town does something on its
     own — a parade crosses the Plaza, bubbles rain on the park, or Rocket
     chases a squirrel. Event-driven and pooled: the per-frame cost is a
     handful of steering updates for the cast plus any active event's
     props. No scans, no allocations in the frame loop.
   The module never fights a mission: a character who is giving or
   wrap-acting the active mission stays put, and the bad guys only live
   their routines while no mission is running at all. */
import * as THREE from 'three';

var T = THREE;
var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrapAng(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function lerpAng(a, b, k) { return a + wrapAng(b - a) * k; }
function d2(ax, az, bx, bz) { var x = ax - bx, z = az - bz; return Math.sqrt(x * x + z * z); }
function pick(a) { return a[(Math.random() * a.length) | 0]; }

/* ---------------- districts ----------------
   The six districts from the site tour, anchored to real layout points.
   districtIdAt is a nearest-anchor lookup (6 checks, called when a ped
   speaks — never per frame). */
export var DISTRICTS = [
  { id: 'plaza', name: 'The Plaza' },
  { id: 'market', name: 'Market Row' },
  { id: 'school', name: 'Schoolyard Blocks' },
  { id: 'harbour', name: 'Harbour & Lighthouse Point' },
  { id: 'fairground', name: 'Fairground Flats' },
  { id: 'park', name: 'The Park & The Pond' }
];
var anchorCache = null, anchorLayout = null;
export function districtAnchors(L) {
  if (anchorLayout === L && anchorCache) return anchorCache;
  var LM = {};
  L.landmarkList().forEach(function (lm) { LM[lm.kind + (lm.kind === 'gas' ? (lm.j === 1 ? 'N' : 'S') : '')] = lm; });
  anchorCache = [
    { id: 'plaza', x: LM.tower.x, z: LM.tower.z },
    { id: 'market', x: LM.pizza.x, z: LM.pizza.z },
    { id: 'school', x: LM.tower.x + 90, z: LM.tower.z - 90 },
    { id: 'harbour', x: LM.tower.x, z: LM.tower.z + 90 },
    { id: 'fairground', x: LM.arcade.x, z: LM.arcade.z },
    { id: 'park', x: LM.park.x, z: LM.park.z }
  ];
  anchorLayout = L;
  return anchorCache;
}
export function districtIdAt(L, x, z) {
  var A = districtAnchors(L), best = 'plaza', bd = Infinity;
  for (var i = 0; i < A.length; i++) { var d = d2(x, z, A[i].x, A[i].z); if (d < bd) { bd = d; best = A[i].id; } }
  return best;
}
export var DISTRICT_LINES = {
  plaza: [
    'The statue looks GREAT painted. Do not tell the Mayor I said it first.',
    'I come to the Plaza every day just to watch for ridiculousness.',
    'Mayor Marbles waved at me once. I peaked. It is all downhill now.',
    'Best people-watching in the city, right here.',
    'If a parade starts, I am IN it. Those are the rules.',
    'The fountain has seen things. Bubbly things.',
    'I practise my dramatic gasp here. The Mayor insists on quality.',
    'Careful — this is prime troll-bonking territory.',
    'Somewhere in this city there is a kid who fixes EVERYTHING.',
    'I saw a dog fly over this plaza once. Nobody believes me.',
    'The tower elevator has the best view and the worst music.',
    'Plaza rule number one: never stand still near a banana peel.'
  ],
  market: [
    'Chef Rosa\'s nuggets should be illegal. Too powerful.',
    'The pigeons run Market Row. We just shop here.',
    'I plan my whole day around the lunch rush. As a spectator.',
    'Smell that? That is the smell of a hero\'s kitchen.',
    'Rosa gave me a free snack once. I framed the napkin.',
    'The market stalls sell everything except a quiet afternoon.',
    'If the nugget crate goes missing, check the pigeons. Then the raccoon.',
    'I bought three lunches today. THREE. No regrets.',
    'The lunch rush is our city\'s most dangerous sport.',
    'Somewhere a mail carrier is having a very long day.',
    'Market Row: come for the food, stay because a parade blocked the road.',
    'I judge restaurants by how dramatically the chef wears the hat. Rosa wins.'
  ],
  school: [
    'The bus stop said MOON again this morning. Classic twins.',
    'Bea has never been late. The signs have. Big difference.',
    'I check every sign twice now. Fool me once, Mop. Fool me once, Top.',
    'Schoolyard rule: if it is quiet, the twins are planning something.',
    'The Bumble Bus horn is my favourite song.',
    'Some kid re-homed four signs before breakfast. Legend.',
    'I do my homework under this tree. The tree has seen my grades. It judges.',
    'If you hear arguing about a sign, it is just the twins. It is always the twins.',
    'Best skipping pavement in the city. Officially measured. By me.',
    'The crossing guard costume is just a kid with a sticker. Works though.',
    'I lost a parcel here once. A mail carrier still talks about it.',
    'School\'s out means the city\'s chaos level goes UP. Science.'
  ],
  harbour: [
    'Keeper Ada lets me wave at the light. I wave every time.',
    'The Ducky Boat-Car waved back at me once. With its wing. Probably.',
    'Climb the tower at night. Trust the sign. Trust ME.',
    'The pond island is only reachable by duck. This is a known law of physics.',
    'Ada\'s picnics are legendary. The tower steps glow for them now.',
    'I swear the lighthouse light bends when the music is loud enough.',
    'Harbour rule: if a cat is on the roof, call the kid, not the ladder.',
    'The boats here are cars and the cars here are boats. You get used to it.',
    'Sunset at the Point is the prettiest show in town. Free, too.',
    'Something bubbly happens at this fountain on Saturdays. I feel it in my knees.',
    'A sleepwalker passed here once, playing a triangle. We do not discuss it.',
    'The light keeps us safe and the keeper keeps the light. Chain of heroes.'
  ],
  fairground: [
    'Sir Bouncealot bounced over my fence once. I applaud every time.',
    'This pavement has hosted more dance parties than the ballroom.',
    'Fairground rule: if music starts, you dance. It is basically a law.',
    'I once saw the Mayor join a conga line here. Official business, he said.',
    'The Arcade high score board is just one kid\'s name, forty times.',
    'Bounce-related incidents here are measured in giggles per hour.',
    'Best dancing spot in the city — the traffic stops itself.',
    'If a monster truck invites you to bounce, you bounce. Manners.',
    'I keep a confetti emergency kit. Captain-related reasons.',
    'The fairground lights make everyone look like a champion.',
    'Somewhere there is a trophy for loudest kazoo. DJ Feedback is banned from it.',
    'This district runs on turbo and good decisions. Mostly turbo.'
  ],
  park: [
    'Rocket naps here. The spot is classified. The snoring is not.',
    'Best dog in the city. Best park for the best dog. Fair.',
    'I saw a squirrel outrun a flying dog here. Greatest race of all time.',
    'The Waffle Van jingle is my alarm clock, my lunch bell, and my lullaby.',
    'Puppy Park: where every picnic is a shared picnic. Ask the raccoon.',
    'The bone statue wears paint now. Fashion icon.',
    'If it rains bubbles, it rains bubbles HERE. I keep a towel ready.',
    'A troll cried in this park once and a hero helped him up. I tear up every time.',
    'The pond ducks have a leader. He is a car. Long story.',
    'Grass this green should be illegal in nine districts.',
    'I count squirrels here. The squirrels count me back.',
    'Every great mission in this city starts or ends in this park. Check the facts.'
  ]
};
export function districtLineAt(L, x, z) {
  var bank = DISTRICT_LINES[districtIdAt(L, x, z)];
  return bank ? pick(bank) : null;
}

/* ---------------- character lines (morning=day, evening=dusk, night) --- */
export var CHAR_LINES = {
  rosa: {
    day: ['Morning, hero! The nuggets are hot and the pigeons are plotting.', 'A chef\'s day starts before the sun finishes yawning.'],
    dusk: ['Dinner rush soon. My hat is ready. My SPOON is ready.', 'Evening, Jadon! Smell that? That is a good day ending well.'],
    night: ['The kitchen sleeps, but the snack pass never does.', 'Night, hero. Even chefs dream of nuggets.']
  },
  mayor: {
    day: ['Morning! I have already gasped dramatically twice. City business.', 'A mayor\'s work is never done. Mostly because of the fountain.'],
    dusk: ['Evening address time! ...You are my whole audience. Perfect.', 'The city glows at dusk. I take full credit.'],
    night: ['A mayor sleeps with one eye open. For bubble-related emergencies.', 'Night, Jadon. The statue watches the city so I do not have to.']
  },
  ada: {
    day: ['Morning! The light is polished and so am I.', 'A keeper\'s rounds wait for no one. Well. They wait for you.'],
    dusk: ['Dusk is my favourite shift change. The sky does the paperwork.', 'Evening! Mind the glow paint on the steps — it is still proud.'],
    night: ['Night is when the light earns its name.', 'Quiet hours, bright light. That is the whole job and I love it.']
  },
  mo: {
    day: ['Morning! Three cars, two turbos, one me. Perfect ratio.', 'If it has wheels, I have opinions about it.'],
    dusk: ['Evening! Last tune-ups before the streetlights argue with me.', 'A good engine hums you a lullaby. A great one snores.'],
    night: ['Night garage rules: cocoa first, carburetors second.', 'Even the Comet sleeps. Do not tell it I said that.']
  },
  bea: {
    day: ['Morning! The Bumble Bus waits for nobody — except you. And Rocket. And— okay, everybody.', 'All aboard the punctuality express!'],
    dusk: ['Evening route is my favourite. Golden light, happy passengers.', 'The bus stop signs are correct today. I checked. Twice.'],
    night: ['Night, Jadon. The bus dreams of tomorrow\'s route.', 'Even off-duty, I stop at every imaginary bus stop. Habit.']
  },
  librarian: {
    day: ['Morning! You smell faintly of adventure and overdue heroics.', 'Every great hero has a library card. Those are the rules.'],
    dusk: ['Evening! The books are telling each other today\'s gossip.', 'Biscuit rates today\'s city news: four purrs.'],
    night: ['Shhh. The books are sleeping. Biscuit is... somewhere vertical, probably.', 'Night, hero. Even librarians check the roof before bed now.']
  },
  grumble: {
    day: ['Morning. I have bonked nobody yet. A personal record.', 'Grumble grumble. That was a happy one. I have range.'],
    dusk: ['Evening. The bridge looks almost handsome at dusk. Almost.', 'I apologised to a lamppost today. It happens.'],
    night: ['Trolls count bonks to fall asleep. One... two... zzz.', 'Night. Even my mallet is recharging.']
  },
  nina: {
    day: ['Morning! Forty parcels, two legs, zero shortcuts. Let\'s go!', 'A mail carrier\'s map is just a list of friends she has not delivered to yet.'],
    dusk: ['Evening route is the victory lap. Almost every parcel survived today.', 'If a parcel sparkles, it is lost. If it does not sparkle, it is also lost, but quieter.'],
    night: ['Night, Jadon. The mail sleeps. I dream in addresses.', 'Somewhere out there is a parcel I believe in.']
  },
  pete: {
    day: ['Morning! The peels are fresh and so am I!', 'A skateboard, a dream, and a bag of banana peels.'],
    dusk: ['Evening laps! The plaza is my racetrack and my canvas.', 'Golden hour makes every peel look heroic.'],
    night: ['Night skating is just skating with extra bravery.', 'Zzz— I mean. I never sleep. Peels rest, I do not.']
  },
  mop: {
    day: ['Morning! We have moved ZERO signs today. So far.', 'I am the good twin. Top said the same thing. Suspicious.'],
    dusk: ['Evening! The signs look lovely in this light. Wherever they are.', 'We put MOST of the signs back. Most is a strong word.'],
    night: ['Night. The signs dream of their true homes.', 'If a sign says MOON tonight, it earned it.']
  },
  top: {
    day: ['Morning! I am the good twin. Mop said the same thing. Suspicious.', 'Today we help. Probably. Mostly.'],
    dusk: ['Evening! Arguing with Mop is my cardio.', 'The bus stop deserved better and so did we.'],
    night: ['Night. I count signs to fall asleep. They keep moving.', 'Zzz. Tell Mop I won the argument in my dream.']
  },
  confetti: {
    day: ['Morning! Every day is a surprise party if you believe!', 'I have confetti in places confetti should never be.'],
    dusk: ['Evening sparkle is the BEST sparkle.', 'A sunset is just the sky doing confetti with light.'],
    night: ['Night confetti is a secret. Shhh. (It is still confetti.)', 'I sleep in a pile of unsorted celebration.']
  },
  pickle: {
    day: ['(yawn) The hubcaps are warm this morning. Five more minutes.', 'A dragon guards her treasure. The treasure is hubcaps. The dragon is me.'],
    dusk: ['Evening. The pile is arranged by shininess. Do not touch the system.', 'Cats invented dusk. You are welcome.'],
    night: ['(snore) ...hubcaps... mine... (snore)', 'Night is just a bigger nap with stars.']
  },
  baron: {
    day: ['Morning! The bubbles are rising and so is my genius!', 'A baron\'s bubble never pops. It merely retires.'],
    dusk: ['Evening! Bubble light at dusk is a portrait waiting to happen.', 'The fountain and I have an understanding. It fears me.'],
    night: ['Night bubbles are the sneakiest bubbles.', 'Even barons dream. Of larger domes.']
  },
  noodler: {
    day: ['(sleep-talking) ...ding... the triangle recital is at noon...', 'Stan is technically awake right now. Technically.'],
    dusk: ['(yawning) Evening already? I napped through two whole days once.', 'The triangle gets heavy at dusk. So do my eyelids.'],
    night: ['Zzz... ding... zzz...', '(snore) ...home... soup... ding...']
  }
};

/* ---------------- daily plans: period -> spot key ---------------- */
export var PLANS = {
  rosa: { day: 'pizzaDoor', dusk: 'fountain', night: 'pizzaDoor' },
  mayor: { day: 'towerDoorL', dusk: 'fountain', night: 'towerDoorL' },
  ada: { day: 'towerDoorR', dusk: 'parkGate', night: 'towerDoorR' },
  mo: { day: 'gasSDoor', dusk: 'gasNDoor', night: 'gasSDoor' },
  bea: { day: 'busSpot', dusk: 'fountain', night: 'busSpot' },
  librarian: { day: 'toysDoor', dusk: 'pizzaDoor', night: 'toysDoor' },
  grumble: { day: 'bridge', dusk: 'fountain', night: 'bridge' },
  nina: { day: 'iglooDoor', dusk: 'gasNDoor', night: 'iglooDoor' },
  pete: { day: 'parkNE', dusk: 'arcadeDoor', night: 'parkNE' },
  mop: { day: 'twinsHome', dusk: 'gasNDoor', night: 'twinsHome' },
  top: { day: 'twinsHome2', dusk: 'gasNDoor2', night: 'twinsHome2' },
  confetti: { day: 'perch', dusk: 'perch', night: 'perch' },
  pickle: { day: 'pickleHome', dusk: 'parkNW', night: 'pickleHome' },
  baron: { day: 'baronHome', dusk: 'fountain', night: 'baronHome' },
  noodler: { day: 'stanBench', dusk: 'stanBench', night: 'stanHome' }
};
var GIVER_IDS = ['rosa', 'mayor', 'ada', 'mo', 'bea', 'librarian', 'grumble', 'nina'];
var BAD_IDS = ['pete', 'mop', 'top', 'confetti', 'pickle', 'baron', 'noodler'];

export function createLiving(ctx, opts) {
  opts = opts || {};
  var scene = ctx.scene, P = ctx.player, L = ctx.layout, audio = ctx.audio;
  var now = 0;
  function groundY(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }
  function sfx(name, o) { if (audio && audio.sfx) try { audio.sfx(name, o || {}); } catch (e) {} }
  function missions() { return opts.missions ? opts.missions() : null; }
  function period() { return opts.todName ? opts.todName() : 'day'; }
  function logPost(type, data) {
    try { if (typeof window !== 'undefined' && window.JadonLog) window.JadonLog.post(type, data); } catch (e) {}
  }

  /* spots, resolved once from the real layout (same anchoring as missions) */
  var LM = {};
  L.landmarkList().forEach(function (lm) { LM[lm.kind + (lm.kind === 'gas' ? (lm.j === 1 ? 'N' : 'S') : '')] = lm; });
  function doorOf(lm, out) { var d = lm.door || { x: lm.x, z: lm.z + 40 }; return { x: d.x + (out || 0), z: d.z }; }
  var PARK = LM.park;
  var SPOTS = {
    pizzaDoor: doorOf(LM.pizza, 3), towerDoorL: doorOf(LM.tower, -4), towerDoorR: doorOf(LM.tower, 5),
    toysDoor: doorOf(LM.toys, -3), arcadeDoor: doorOf(LM.arcade, 3), iglooDoor: doorOf(LM.icecream, 3),
    gasNDoor: doorOf(LM.gasN, 0), gasSDoor: doorOf(LM.gasS, 3),
    fountain: { x: PARK.x + 12, z: PARK.z + 10 },
    parkGate: { x: PARK.x, z: PARK.z + L.BLOCK_HALF + 6 },
    bridge: { x: PARK.x, z: PARK.z + L.BLOCK_HALF + 6 },
    busSpot: { x: 41, z: -16 },
    parkNE: { x: PARK.x + 24, z: PARK.z + 14 },
    parkNW: { x: PARK.x - 19, z: PARK.z - 19 },
    twinsHome: { x: LM.tower.x - 20, z: LM.tower.z + 36 },
    twinsHome2: { x: LM.tower.x - 17, z: LM.tower.z + 36 },
    gasNDoor2: { x: LM.gasN.x + 6, z: LM.gasN.z + 38 },
    perch: { x: PARK.x, z: PARK.z, yOff: L.CURB_H + 2.75 },
    pickleHome: { x: PARK.x - 19, z: PARK.z - 19 },
    baronHome: { x: PARK.x + 8, z: PARK.z + 8 },
    stanBench: { x: PARK.x + 24, z: PARK.z + 14 },
    stanHome: { x: LM.tower.x + 90 + 19, z: LM.tower.z - 90 - 35.8 }
  };

  /* ---------------- routines ---------------- */
  var routines = {};   // id -> {a, isBad, tx, tz, yOff, period, nextSay}
  function cast() {
    var api = missions(); if (!api) return null;
    return { givers: api.GIVERS || {}, bads: api.BAD || {}, api: api };
  }
  function busyInfo() { var api = missions(); return api && api.activeInfo ? api.activeInfo() : null; }
  function isBusy(id, isBad) {
    var info = busyInfo();
    if (!info) return false;
    if (isBad) return true;   // bad guys freeze their routines during ANY mission
    return info.giver === id || info.wrapActor === id;
  }
  function retarget(r) {
    var plan = PLANS[r.id], spot = SPOTS[plan[period()] || plan.day];
    if (!spot) return;
    r.tx = spot.x; r.tz = spot.z; r.yOff = spot.yOff || 0; r.period = period();
  }
  function ensureRoutines() {
    var c = cast(); if (!c) return;
    GIVER_IDS.forEach(function (id) { if (c.givers[id] && !routines[id]) { routines[id] = { id: id, a: c.givers[id], isBad: false, tx: 0, tz: 0, yOff: 0, period: '', nextSay: 20 + Math.random() * 40 }; retarget(routines[id]); routines[id].tx = c.givers[id].pos.x; routines[id].tz = c.givers[id].pos.z; } });
    BAD_IDS.forEach(function (id) { if (c.bads[id] && !routines[id]) { routines[id] = { id: id, a: c.bads[id], isBad: true, tx: 0, tz: 0, yOff: 0, period: '', nextSay: 20 + Math.random() * 40 }; retarget(routines[id]); routines[id].tx = c.bads[id].pos.x; routines[id].tz = c.bads[id].pos.z; } });
  }
  function walkToward(r, dt) {
    var a = r.a;
    var dx = r.tx - a.pos.x, dz = r.tz - a.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.5) {
      var st = Math.min(d, 2.3 * dt);
      a.pos.x += dx / d * st; a.pos.z += dz / d * st;
      a.heading = lerpAng(a.heading, Math.atan2(dx, dz), Math.min(1, dt * 8));
      a.speedNow = 2.3;
    } else a.speedNow = 0;
    a.pos.y = groundY(a.pos.x, a.pos.z) + r.yOff;
  }

  /* ---------------- town events ---------------- */
  function std(color, rough) { return new T.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.6 : rough, metalness: 0 }); }
  function prop(geo, mat, x, z, y) {
    var m = new T.Mesh(geo, mat); m.castShadow = true;
    m.position.set(x, y != null ? y : groundY(x, z), z); scene.add(m); return m;
  }
  // parade: three floats on the tower-block road loop, distance-parameterised
  var parade = { active: false, t: 0, floats: [] };
  (function () {
    var cols = ['#FF5DA2', '#3A86FF', '#3DFF8B'];
    for (var i = 0; i < 3; i++) {
      var g = new T.Group();
      var body = new T.Mesh(new T.BoxGeometry(2.2, 1.5, 4.6), std(cols[i], 0.5)); body.position.y = 1.15; body.castShadow = true; g.add(body);
      var wg = new T.CylinderGeometry(0.42, 0.42, 0.3, 12), wm = std('#22223B', 0.7);
      [[-1.05, 1.5], [1.05, 1.5], [-1.05, -1.5], [1.05, -1.5]].forEach(function (o) {
        var w = new T.Mesh(wg, wm); w.rotation.z = Math.PI / 2; w.position.set(o[0], 0.42, o[1]); g.add(w);
      });
      var flag = new T.Mesh(new T.ConeGeometry(0.3, 0.8, 4), std('#FFD21F', 0.5)); flag.position.set(0, 2.4, -1.6); flag.rotation.x = Math.PI; g.add(flag);
      g.visible = false; scene.add(g);
      parade.floats.push({ g: g, s: -i * 11 });
    }
  })();
  var PARADE_LOOP = [[45, 45], [45, -45], [-45, -45], [-45, 45]];   // road centres around the tower block
  var PARADE_LEN = 360;
  function paradePoint(s) {
    s = ((s % PARADE_LEN) + PARADE_LEN) % PARADE_LEN;
    var seg = Math.floor(s / 90), k = (s - seg * 90) / 90;
    var a = PARADE_LOOP[seg], b = PARADE_LOOP[(seg + 1) % 4];
    return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, h: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }
  // bubble rain: a pooled 36-bubble shower over the park
  var bubbleRain = { active: false, t: 0, drops: [] };
  (function () {
    var mat = new T.MeshBasicMaterial({ color: 0xDFF6FF, transparent: true, opacity: 0.5, depthWrite: false });
    for (var i = 0; i < 36; i++) {
      var m = new T.Mesh(new T.SphereGeometry(0.14 + (i % 4) * 0.06, 10, 8), mat);
      m.visible = false; scene.add(m);
      bubbleRain.drops.push({ m: m, x: PARK.x + (Math.random() * 44 - 22), z: PARK.z + (Math.random() * 44 - 22), ph: Math.random() });
    }
  })();
  // the squirrel: small, brown, undefeated
  var squirrel = { active: false, t: 0, wp: 0, pauseT: 0, barkT: 0, g: null };
  (function () {
    var g = new T.Group();
    var fur = std('#8B5A2B', 0.9);
    var body = new T.Mesh(new T.SphereGeometry(0.16, 10, 8), fur); body.scale.set(1.3, 0.85, 0.9); body.position.y = 0.2; g.add(body);
    var head = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), fur); head.position.set(0.18, 0.34, 0); g.add(head);
    var tail = new T.Mesh(new T.CapsuleGeometry(0.06, 0.3, 2, 8), fur); tail.position.set(-0.2, 0.42, 0); tail.rotation.z = 1.0; g.add(tail);
    g.visible = false; scene.add(g); squirrel.g = g;
  })();
  var SQUIRREL_SPOTS = [
    { x: PARK.x - 20, z: PARK.z - 12 }, { x: PARK.x + 16, z: PARK.z - 20 }, { x: PARK.x + 24, z: PARK.z + 14 },
    { x: PARK.x - 6, z: PARK.z + 22 }, { x: PARK.x - 24, z: PARK.z + 6 }, { x: PARK.x + 4, z: PARK.z - 26 }
  ];
  var EVENTS = ['parade', 'bubbles', 'squirrel'];
  var eventState = { active: null, nextAt: 55, cycle: (Math.random() * 3) | 0, popT: 0 };
  function startEvent(kind) {
    eventState.active = kind;
    if (kind === 'parade') {
      parade.active = true; parade.t = 0;
      parade.floats.forEach(function (f, i) { f.s = -i * 11; f.g.visible = true; });
      logPost('dance_party', { place: 'The Plaza', count: 'the whole town', song: 'the parade band' });
      sfx('win', { vol: 0.4 });
    } else if (kind === 'bubbles') {
      bubbleRain.active = true; bubbleRain.t = 0;
      bubbleRain.drops.forEach(function (d) { d.m.visible = true; });
      var c = cast();
      if (c && c.givers.grumble) c.givers.grumble.say('Bubbles. From the sky. Naturally.');
    } else if (kind === 'squirrel') {
      squirrel.active = true; squirrel.t = 0; squirrel.wp = 0; squirrel.pauseT = 0; squirrel.barkT = 0;
      squirrel.g.visible = true;
      var s0 = SQUIRREL_SPOTS[0];
      squirrel.g.position.set(s0.x, groundY(s0.x, s0.z), s0.z);
    }
  }
  function endEvent() {
    parade.active = false; parade.floats.forEach(function (f) { f.g.visible = false; });
    bubbleRain.active = false; bubbleRain.drops.forEach(function (d) { d.m.visible = false; });
    squirrel.active = false; squirrel.g.visible = false;
    eventState.active = null;
    eventState.nextAt = now + 100 + Math.random() * 80;
  }
  function stepEvents(dt) {
    if (parade.active) {
      parade.t += dt;
      parade.floats.forEach(function (f) {
        f.s += dt * 5.5;
        var p = paradePoint(f.s);
        f.g.position.set(p.x, groundY(p.x, p.z), p.z); f.g.rotation.y = p.h;
      });
      if (parade.t > 75) endEvent();
    }
    if (bubbleRain.active) {
      bubbleRain.t += dt;
      bubbleRain.drops.forEach(function (d) {
        var fall = (bubbleRain.t * 0.45 + d.ph) % 1;
        d.m.position.set(d.x + Math.sin(now * 1.7 + d.ph * 9) * 0.6, groundY(d.x, d.z) + 6.5 - fall * 6.2, d.z);
      });
      eventState.popT -= dt;
      if (eventState.popT <= 0) { eventState.popT = 0.45; sfx('pop', { vol: 0.25 }); }
      if (bubbleRain.t > 22) endEvent();
    }
    if (squirrel.active) {
      squirrel.t += dt;
      var g = squirrel.g, tgt = SQUIRREL_SPOTS[squirrel.wp];
      var dx = tgt.x - g.position.x, dz = tgt.z - g.position.z, dd = Math.hypot(dx, dz);
      if (squirrel.pauseT > 0) squirrel.pauseT -= dt;
      else if (dd < 0.6) { squirrel.wp = (squirrel.wp + 1) % SQUIRREL_SPOTS.length; squirrel.pauseT = 0.4; }
      else {
        var st = Math.min(dd, 6.5 * dt);
        g.position.x += dx / dd * st; g.position.z += dz / dd * st;
        g.position.y = groundY(g.position.x, g.position.z) + Math.abs(Math.sin(now * 18)) * 0.08;
        g.rotation.y = Math.atan2(dx, dz);
      }
      // Rocket joins in if he is anywhere near the park: bubbles + the odd bark
      var dp = opts.dogPos ? opts.dogPos() : null;
      if (dp && d2(dp.x, dp.z, PARK.x, PARK.z) < 42) {
        squirrel.barkT -= dt;
        if (squirrel.barkT <= 0) {
          squirrel.barkT = 4.5;
          if (opts.bark) opts.bark();
          if (ctx.hud && ctx.hud.bubble) ctx.hud.bubble(new T.Vector3(dp.x, (dp.y || 0) + 1.6, dp.z), 'WOOF! (Squirrel protocol!)', 1300);
        }
      }
      if (squirrel.t > 26) endEvent();
    }
  }

  /* ---------------- the 1-second town tick ---------------- */
  var tickT = 0;
  function tick() {
    ensureRoutines();
    var per = period();
    Object.keys(routines).forEach(function (id) {
      var r = routines[id];
      if (r.period !== per && !isBusy(id, r.isBad)) retarget(r);
      // time-aware lines for whoever Jadon is standing near
      if (now > r.nextSay && d2(P.pos.x, P.pos.z, r.a.pos.x, r.a.pos.z) < 7.5) {
        var bank = (CHAR_LINES[id] || {})[per];
        if (bank && !isBusy(id, r.isBad)) { r.a.say(pick(bank)); }
        r.nextSay = now + 55 + Math.random() * 50;
      }
    });
    // town events: never during a mission, never two at once
    if (!eventState.active && !busyInfo() && now >= eventState.nextAt) {
      startEvent(EVENTS[eventState.cycle % EVENTS.length]);
      eventState.cycle++;
    }
  }
  function update(dt) {
    now += dt;
    tickT += dt;
    if (tickT >= 1) { tickT = 0; tick(); }
    Object.keys(routines).forEach(function (id) {
      var r = routines[id];
      if (isBusy(id, r.isBad)) { r.a.speedNow = 0; return; }
      if (r.a.lieDown > 0) { r.a.speedNow = 0; return; }   // asleep / knocked flat: not ours to move
      // airborne by another system (the Baron's float-away, a hop arc): hands off
      if (r.yOff === 0 && r.a.pos.y > groundY(r.a.pos.x, r.a.pos.z) + 1.5) { r.a.speedNow = 0; return; }
      walkToward(r, dt);
    });
    stepEvents(dt);
  }

  ensureRoutines();
  return {
    update: update,
    /* SKY x CONTENT2 wiring (train #3): the sky director fires this when its
       weather turns — a bubble-rain sky triggers the town's bubble event
       (respecting the same busy rails as the internal scheduler). Storms
       have no town event of their own; the weather module owns those. */
    townEvent: function (kind) {
      if (kind !== 'bubbles') return;
      if (eventState.active || busyInfo()) return;
      startEvent('bubbles');
    },
    districtAt: function (x, z) { return districtIdAt(L, x, z); },
    routines: routines,
    eventState: eventState,
    spots: SPOTS
  };
}
