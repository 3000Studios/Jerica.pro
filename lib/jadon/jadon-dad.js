/* Jadon's City: DAD (2026-12-05, Dad piece).
   A friendly grown-up NPC who tours the city, hangs out at the landmarks,
   says cool encouraging things, and runs a three-rung challenge ladder:
     1) he hands Jadon a FOAM SWORD -> foam-sword duel (first to 5 touches)
        -> win and he hands over the BOW
     2) BOW + suction-cup arrows -> target contest vs Dad (beat his score)
        -> win unlocks the SUPER BB BLASTER (the slot-2 blaster goes
           automatic and hits harder; jadon-city reads state.superBB)
     3) SPELLING BEE vs Dad (age-7 word bank, Dad theatrically bungles his
        hard word when Jadon is doing well) -> win unlocks the SUPER BIKE
        (descriptor exported below; the rides piece registers it)
   HARD RULE: Jadon cannot hurt Dad. Paint brushes off, slaps and grabs get
   no-sold, chickens get caught one-handed, ground pounds just make him
   adjust his sunglasses. He is never knocked down and never gets angry.
   Dad is a mentor, never a villain. Losing any rung = a funny line and an
   instant retry, no punishment.
   Persistence: localStorage 'jcity.dad' (the base game's jcity.* pattern).
   If the host ever passes the auto-save object (radio piece jadon-save.js)
   as ctx.save, the ladder mirrors into save.data.world.dadLadder and that
   copy wins on load; see loadState().
   One real Group of meshes (not instanced like the peds) so he can wear
   sunglasses, hold a foam sword and catch things. No per-frame allocation
   in update: temps are module-scope, lines are preallocated arrays.
   RESCUE PIECE (2026-12-05): beginRescue(hooks) below adds the Dad Rescue
   state machine (sprint-in / bonk chain / snack handoff / dash-off) driven
   by jadon-rescue.js; RESCUE_LINES is its line bank. */
import * as THREE from 'three';

var TAU = Math.PI * 2;
function pick(a) { return a[(Math.random() * a.length) | 0]; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrapAng(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function lerpAng(a, b, k) { return a + wrapAng(b - a) * k; }

/* ================= Dad's line bank ================= */
export var DAD_LINES = {
  greetFirst: [
    "Well, well. Look who it is. The coolest kid in the city.",
    "There he is! I was just telling everyone my kid runs this town.",
    "Hey, champ. Ready to learn some very serious Dad skills?"
  ],
  greet: [
    "Hey, champ!", "There's my favourite hero!", "Looking cool today, kiddo.",
    "Back for more Dad wisdom? Smart move.", "Hey! Perfect timing, I was just being awesome over here."
  ],
  tips: [
    "Tip from Dad: pizza gives you super strength. Science. Probably.",
    "Pro tip: three quick bonks make a SUPER BONK. You've got the gift.",
    "Remember: Rocket believes in you. So do I. Mostly Rocket.",
    "If a grumpy person chases you, run in a zigzag. Works on geese too.",
    "Aim with LT, fire with RT. Smooth and cool, like your old man.",
    "Coins are shiny, but gems are shinier. That's just economics.",
    "A good hero always checks both ways. Even flying ones."
  ],
  jokes: [
    "Why did the paintball go to school? To get a little brighter!",
    "I would tell you a joke about pizza, but it is a little cheesy.",
    "What do you call a dog that does magic tricks? A Labracadabrador!",
    "Why don't scientists trust atoms? Because they make up everything!",
    "I used to be a banker, but I lost interest. Dad joke complete.",
    "What did the ocean say to the beach? Nothing, it just waved."
  ],
  proud: [
    "That's my kid right there.", "Unbelievable scenes. Proud Dad moment.",
    "Did everyone see that? My kid did that.", "You've got skills, champ. Runs in the family.",
    "Somewhere, a trophy is getting jealous."
  ],
  hangout: [
    "Great day for a walk, huh?", "This city just keeps getting cooler.",
    "I come here to think deep Dad thoughts.", "Fresh air, cool shades, best kid in town. Life is good.",
    "One day this will all be yours. The walking, I mean. The city is the city's."
  ],
  nosellPaint: [
    "Nice try. Dad has +10 paint resistance.", "Whoa! Almost got a drop on the jacket. Almost.",
    "I dodged paint in 'Nam. The car wash, I mean. Long story.",
    "Paint just slides right off these shades.", "Good shot! Bad target. I'm basically a statue."
  ],
  nosellSlap: [
    "Whoa there, champ. Too cool to bonk.", "Caught your hand! Still got the reflexes.",
    "Nice swing! I invented that swing. Probably.", "Bonk-proof, kiddo. Dad armour is real."
  ],
  nosellGrab: [
    "Easy, tiger. Nobody lifts Dad. Dad lifts YOU. (Gently.)",
    "Whoa! Points for trying. Zero points for lifting me.",
    "I weigh as much as a fridge full of encyclopedias. Nice try though."
  ],
  nosellCatch: [
    "Caught it. One hand. No big deal.", "A chicken? For me? You shouldn't have.",
    "And Dad snags it out of the air! The crowd goes mild!"
  ],
  nosellSlam: [
    "Did the ground just move? Must have been the wind.",
    "Earthquake? Nah. Just my kid showing off. I'm fine.",
    "Sunglasses: adjusted. Dad: unmoved."
  ],
  giveSword: [
    "Every hero needs a foam sword. Rules: bonk gently, laugh loudly.",
    "This is the legendary Foam Sword of Dadness. It has never lost. It has also never won. Yet."
  ],
  duelIntro: [
    "En garde! First to 5 touches. I have been practising on the garden hose.",
    "Foam swords up! First to 5 touches wins the mighty BOW. Show me what you've got!"
  ],
  duelBlock: ["Blocked! Dad defence!", "Clang! Well, foam-clang.", "Ha! The hose taught me that one."],
  duelTouchYou: ["Ooh! A touch for Jadon!", "Got me! The student rises!", "Ow. Foam ow. Point to you!"],
  duelTouchDad: ["Touch! Dad still has it!", "Gotcha! Slow and steady, champ.", "One for the old man!"],
  duelWin: [
    "You beat me fair and square! The BOW is yours, champion.",
    "Incredible! Take the bow. And my respect. Mostly the bow."
  ],
  duelLose: [
    "Dad takes this one! Shake it off, champ — rematch whenever you're ready.",
    "So close! I only won because of my lucky socks. Try again!"
  ],
  giveBow: ["Suction-cup arrows only. They stick to targets and tickle everything else."],
  rangeIntro: [
    "Target time! You've got 15 arrows. Beat my score and the SUPER BB BLASTER is yours.",
    "Fifteen arrows, eight targets, one extremely confident Dad. Beat my score!"
  ],
  rangeDadScore: ["Dad scores!", "The old man can still aim!", "Count it! Dad points!"],
  rangeWin: [
    "Out-shot by my own kid. I have never been prouder. The SUPER BB BLASTER is yours!",
    "Champion shooting! Take the Super BB Blaster — full auto, maximum splat."
  ],
  rangeLose: [
    "Dad's aim wins this round! Grab more arrows and show me how it's done.",
    "Ooh, close one! Champions always ask for one more round."
  ],
  giveBB: ["That blaster now fires FULL AUTO and splats extra hard. Use it responsibly-ish."],
  spellIntro: [
    "The Dad Spelling Bee! Spell your words right, and try not to laugh when I spell mine.",
    "Welcome to the spelling bee. My words are much harder. That is the deal."
  ],
  spellWin: [
    "You out-spelled me! The SUPER BIKE is yours. Fastest bike in the city!",
    "A spelling champion! Take the Super Bike, champ. You earned every letter."
  ],
  spellLose: [
    "Dad keeps the spelling crown... this time. Words fear you now. Rematch?",
    "So close! Your brain is warming up. One more bee, whenever you're ready."
  ],
  dadSpellMiss: [
    "Wait. Wait wait wait. That can't be right...",
    "Hmm. I may have added a letter. Or seven.",
    "In my defence, that word is basically a spelling trap."
  ],
  dadSpellRight: ["Nailed it. Obviously.", "Correct. Dad brain still undefeated in that round.", "Boom. Spelled it like a dictionary."],
  rematch: [
    "Rematch time! Champions never stay retired for long.",
    "You want another go? That's the spirit. Let's do it!"
  ]
};

/* ================= Dad Rescue lines (Rescue piece) ================= */
export var RESCUE_LINES = {
  arrive: [
    "Hold on, champ! Dad's coming!",
    "Nobody bonks my kid! NOBODY!",
    "Dad senses: tingling! I'm here, buddy!"
  ],
  bonk: [
    "Bonk! And bonk! And YOU get a bonk!",
    "This is for messing with my boy!",
    "Dad bonk barrage! Coming through!"
  ],
  handoff: [
    "Snack delivery. Tip your driver.",
    "Nobody messes with my boy. Eat up, champ.",
    "One Dad Snack, extra hero sauce. Down the hatch!"
  ],
  exit: [
    "And Dad's off! Laundry waits for no hero!",
    "Gotta run — literally. Love you, champ!",
    "Dad out! Faster than your homework excuses!"
  ]
};

/* DADSUMMON PIECE (2026-12-05): the secret Dad Summon. The Boss's own
   lines lead the holler bank — Dad shouts them verbatim while the foam
   gatling does its work. Everything here is paint and foam: bad guys go
   dizzy with stars, nobody gets hurt, Dad least of all (no-sell is
   untouched — a summon can never start mid-duel/contest/bee/rescue). */
export var SUMMON_LINES = {
  zip: [
    "DAD, INCOMING! Mind the landing, everybody!",
    "Wheeee — I mean. Ahem. Tactical descent. Very serious."
  ],
  gift: [
    "For you, champ. TWO mini Uzis. Dual wield! Pew responsibly.",
    "Early birthday present. Don't tell your mother about the second one."
  ],
  holler: [
    "IF YOU WANT SOME, COME GET SOME!!!",
    "NOBODY'S GOT NOTHING ON ME!!!",
    "POW POW POW POW POW!",
    "IF YOU WANT SOME, COME GET SOME!!!",
    "NOBODY'S GOT NOTHING ON ME!!!",
    "You want some?! There's PLENTY!"
  ],
  clear: [
    "And THAT is how Dad does it.",
    "Area clear. You're safe, champ. You're always safe."
  ],
  exit: [
    "Dad's gotta fly! Literally this time!",
    "Love you, champ! Hold the ladder... I mean — see you at dinner!"
  ]
};

/* ================= spelling banks ================= */
/* Jadon's words: age-7 fair, each with a friendly clue. */
export var SPELL_WORDS = [
  { word: 'rocket', clue: 'It flies all the way to the moon!' },
  { word: 'paint', clue: 'You splat it all over the city!' },
  { word: 'sword', clue: 'Dad gave you a foam one!' },
  { word: 'tiger', clue: 'A big stripy cat!' },
  { word: 'pizza', clue: 'Cheesy, round and delicious!' },
  { word: 'happy', clue: 'How you feel on your birthday!' },
  { word: 'jump', clue: 'Up, up, and land on two feet!' },
  { word: 'star', clue: 'It twinkles in the night sky!' },
  { word: 'moon', clue: 'It glows over the city at night!' },
  { word: 'frog', clue: 'It says ribbit and loves ponds!' },
  { word: 'duck', clue: 'It quacks and waddles!' },
  { word: 'bear', clue: 'A big furry animal that loves honey!' },
  { word: 'kite', clue: 'It dances in the wind on a string!' },
  { word: 'boat', clue: 'It floats and sails on water!' },
  { word: 'fish', clue: 'It swims and blows bubbles!' },
  { word: 'cake', clue: 'Birthday candles go on top!' },
  { word: 'snow', clue: 'Cold, white and perfect for snowballs!' },
  { word: 'rain', clue: 'It splashes down from the clouds!' },
  { word: 'book', clue: 'Full of stories and pictures!' },
  { word: 'tree', clue: 'Tall, green and great for shade!' }
];
/* Dad's words: much harder, on purpose. He bungles them when Jadon is winning. */
export var DAD_WORDS = ['hippopotamus', 'spaghetti', 'rhinoceros', 'kaleidoscope', 'chrysanthemum', 'helicopter', 'dinosaur', 'broccoli'];

/* Two wrong spellings for the choice buttons: letter swap / vowel swap /
   doubled letter — always different from the real word. */
export function spellChoices(word) {
  var out = [], tries = 0;
  function push(w) { if (w && w !== word && out.indexOf(w) < 0) out.push(w); }
  while (out.length < 2 && tries++ < 24) {
    var i = 1 + ((Math.random() * (word.length - 2)) | 0), mode = (Math.random() * 3) | 0, w;
    if (mode === 0) w = word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
    else if (mode === 1) {
      var vowels = 'aeiou', c = word[i];
      if (vowels.indexOf(c) >= 0) { var nv = vowels[(vowels.indexOf(c) + 1 + ((Math.random() * 3) | 0)) % 5]; w = word.slice(0, i) + nv + word.slice(i + 1); }
      else w = word.slice(0, i) + word[i] + word.slice(i);
    } else w = word.slice(0, i) + word[i] + word.slice(i);
    push(w);
  }
  while (out.length < 2) push(word + 'h');
  var all = [word, out[0], out[1]];
  for (var k = all.length - 1; k > 0; k--) { var j = (Math.random() * (k + 1)) | 0, tmp = all[k]; all[k] = all[j]; all[j] = tmp; }
  return all;
}

/* ================= the Super Bike (rides piece registers this) ================= */
export var SUPER_BIKE = {
  id: 'super-bike', kind: 'bike', name: "Dad's Super Bike",
  desc: 'The fastest bike in the city. Beat Dad at the spelling bee to earn it.',
  topSpeed: 46, accel: 26, grip: 0.92, turbo: true,
  base: '#FFD21F', p: 'stripes', unlockFlag: 'dadLadder.superBike'
};
/* Register the bike with whatever vehicle registry the rides piece exposes.
   Tries, in order: an explicit api object, ctx.rides, window.JadonRides.
   Returns true when a registry accepted it. Safe to call repeatedly. */
export function registerSuperBike(api, force) {
  var cands = [];
  if (api) cands.push(api);
  if (typeof window !== 'undefined' && window.JadonRides) cands.push(window.JadonRides);
  for (var i = 0; i < cands.length; i++) {
    var r = cands[i];
    try {
      if (typeof r.registerVehicle === 'function') { r.registerVehicle(SUPER_BIKE, force); return true; }
      if (typeof r.addVehicle === 'function') { r.addVehicle(SUPER_BIKE, force); return true; }
      if (Array.isArray(r.vehicles)) {
        for (var k = 0; k < r.vehicles.length; k++) if (r.vehicles[k] && r.vehicles[k].id === SUPER_BIKE.id) return true;
        r.vehicles.push(SUPER_BIKE); return true;
      }
    } catch (e) { /* registry not ready yet; the unlock flag still persists */ }
  }
  return false;
}

/* ================= persistence ================= */
var LS_KEY = 'jcity.dad';
function defaultState() {
  return {
    v: 1, stage: 0,           /* 0 meet, 1 duel ready, 2 range ready, 3 spelling ready, 4 all done */
    sword: false, bow: false, superBB: false, superBike: false,
    duelWins: 0, rangeWins: 0, spellWins: 0, talks: 0, met: false
  };
}
function cleanState(s) {
  var d = defaultState();
  if (!s || typeof s !== 'object') return d;
  for (var k in d) if (s[k] != null && typeof s[k] === typeof d[k]) d[k] = s[k];
  d.stage = clamp(d.stage | 0, 0, 4);
  return d;
}

/* ================= the Dad module ================= */
export function createDad(ctx, opts) {
  opts = opts || {};
  var T = ctx.THREE || THREE;
  var L = ctx.layout;
  var scene = ctx.scene;
  var audio = ctx.audio || null;
  var paint = opts.paint || null;
  var onUnlock = opts.onUnlock || null;   /* CUTSCENES: optional moment hook */
  var low = ctx.quality === 'low';

  /* ----- state ----- */
  var S = loadState();
  function loadState() {
    // jadon-save.js (radio piece) wins when the host wires it in as ctx.save:
    // the ladder then lives at save.data.world.dadLadder.
    try {
      if (ctx.save && ctx.save.data && ctx.save.data.world) {
        var w = ctx.save.data.world;
        if (w.dadLadder) return cleanState(w.dadLadder);
        var legacy = null;
        try { legacy = JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) {}
        w.dadLadder = cleanState(legacy);
        return w.dadLadder;
      }
    } catch (e) {}
    try { return cleanState(JSON.parse(localStorage.getItem(LS_KEY))); } catch (e) { return defaultState(); }
  }
  function persist() {
    try {
      if (ctx.save && ctx.save.data && ctx.save.data.world) {
        ctx.save.data.world.dadLadder = S;
        if (ctx.save.markDirty) ctx.save.markDirty();
      }
    } catch (e) {}
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) {}
    if (S.superBike) registerSuperBike(ctx.rides);
  }

  /* ----- voice + speech ----- */
  var DAD_VOICE = { kind: 'man', pitch: 0.6, rate: 0.92, char: 'dad' };   /* VOICE PIECE */
  var now = 0, lastSay = -9, lastVoice = -9, reactCd = 0;
  function ppos() { return ctx.player ? ctx.player.pos : null; }
  function distP() { var pp = ppos(); return pp ? Math.hypot(pos.x - pp.x, pos.z - pp.z) : 999; }
  function sfx(name, vol) { if (audio && audio.sfx) { try { audio.sfx(name, { vol: vol == null ? 0.7 : vol, dist: distP() }); } catch (e) {} } }
  function say(text, force) {
    if (!force && now - lastSay < 2.4) return;
    lastSay = now;
    var d = distP();
    if (d < 45 && ctx.hud && ctx.hud.bubble) ctx.hud.bubble(bubblePos, text, 1700 + text.length * 42);
    if (d < 18 && audio && audio.say && now - lastVoice > 1.6) { lastVoice = now; try { audio.say(text, DAD_VOICE); } catch (e) {} }
  }
  function sayFrom(arr, force) { say(pick(arr), force); }
  function toast(msg, ms) { if (ctx.hud && ctx.hud.toast) ctx.hud.toast(msg, ms); }
  function floaty(text, color) { if (ctx.hud && ctx.hud.floatText) ctx.hud.floatText(center, text, color || '#FFD23F'); }

  /* ----- build Dad ----- */
  function mat(c, r, m) { return new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.65 : r, metalness: m || 0 }); }
  var SKIN = mat(0xE8B08A, 0.6), DENIM = mat(0x2456A6, 0.7), TEE = mat(0xF4F4F0, 0.8),
      JEANS = mat(0x2B3550, 0.75), SHOE = mat(0xFFFFFF, 0.5), HAIR = mat(0x2B1B0E, 0.8),
      BLACK = mat(0x101014, 0.18, 0.45), FOAM = mat(0xFFD21F, 0.55), FOAM2 = mat(0xFF7A00, 0.5),
      WOOD = mat(0x8B5A2B, 0.8);

  var group = new T.Group(); group.name = 'Dad';
  var inner = new T.Group(); group.add(inner);
  var blob = new T.Mesh(new T.CircleGeometry(0.4, 16).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false }));
  blob.position.y = 0.02; group.add(blob);

  function limb(r, len, m) {
    var g = new T.Group();
    var c = new T.Mesh(new T.CapsuleGeometry(r, len, 3, low ? 6 : 9), m);
    c.position.y = -(len / 2 + r); c.castShadow = !low; g.add(c);
    return g;
  }
  var legL = limb(0.095, 0.6, JEANS); legL.position.set(0.11, 0.94, 0); inner.add(legL);
  var legR = limb(0.095, 0.6, JEANS); legR.position.set(-0.11, 0.94, 0); inner.add(legR);
  [legL, legR].forEach(function (leg) {
    var shoe = new T.Mesh(new T.BoxGeometry(0.14, 0.09, 0.26), SHOE);
    shoe.position.set(0, -0.9, 0.05); leg.add(shoe);
  });
  var torso = new T.Mesh(new T.CapsuleGeometry(0.215, 0.34, 4, low ? 8 : 12), DENIM);
  torso.scale.set(1.1, 1, 0.72); torso.position.y = 1.28; torso.castShadow = !low; inner.add(torso);
  var tee = new T.Mesh(new T.BoxGeometry(0.2, 0.3, 0.03), TEE); tee.position.set(0, 1.3, 0.145); inner.add(tee);
  var armL = limb(0.068, 0.48, DENIM); armL.position.set(0.29, 1.52, 0); inner.add(armL);
  var armR = limb(0.068, 0.48, DENIM); armR.position.set(-0.29, 1.52, 0); inner.add(armR);
  [armL, armR].forEach(function (arm) {
    var hand = new T.Mesh(new T.SphereGeometry(0.075, 8, 6), SKIN);
    hand.position.y = -0.62; arm.add(hand);
  });
  var headG = new T.Group(); headG.position.y = 1.64; inner.add(headG);
  var head = new T.Mesh(new T.SphereGeometry(0.2, low ? 10 : 14, low ? 8 : 11), SKIN);
  head.scale.y = 1.06; head.position.y = 0.13; head.castShadow = !low; headG.add(head);
  var hair = new T.Mesh(new T.SphereGeometry(0.205, low ? 10 : 14, 6, 0, TAU, 0, Math.PI * 0.42), HAIR);
  hair.position.y = 0.145; headG.add(hair);
  var shades = new T.Group(); shades.position.set(0, 0.16, 0.16); headG.add(shades);
  var lens = new T.Mesh(new T.BoxGeometry(0.35, 0.1, 0.05), BLACK); shades.add(lens);
  var templeL = new T.Mesh(new T.BoxGeometry(0.04, 0.03, 0.18), BLACK); templeL.position.set(0.18, 0.01, -0.08); shades.add(templeL);
  var templeR = templeL.clone(); templeR.position.x = -0.18; shades.add(templeR);

  /* foam sword builder (Dad's + the one Jadon "holds") */
  function foamSword() {
    var g = new T.Group(); g.name = 'FoamSword';
    var blade = new T.Mesh(new T.CapsuleGeometry(0.05, 0.52, 3, 8), FOAM);
    blade.scale.z = 0.45; blade.position.y = 0.42; blade.castShadow = !low; g.add(blade);
    var tip = new T.Mesh(new T.SphereGeometry(0.05, 8, 6), FOAM2); tip.scale.z = 0.45; tip.position.y = 0.72; g.add(tip);
    var guard = new T.Mesh(new T.BoxGeometry(0.2, 0.045, 0.09), FOAM2); guard.position.y = 0.1; g.add(guard);
    var grip = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, 0.14, 8), WOOD); grip.position.y = 0.0; g.add(grip);
    return g;
  }
  var dadSword = foamSword(); dadSword.position.set(0, -0.66, 0.04); dadSword.rotation.x = Math.PI / 2 - 0.25; dadSword.visible = false; armR.add(dadSword);
  /* DADSUMMON PIECE: the BIG foam gatling — a chunky cluster of six soft
     barrels on a drum. Lives on Dad's group, chest height, visible only
     while the summon's gatling phase runs. It fires paint, never bullets:
     the barrels are pool-noodle foam over a toy drum. */
  var gatling = (function () {
    var g = new T.Group();
    var drumM = new T.MeshStandardMaterial({ color: 0xFF7A1A, roughness: 0.5 });
    var foamM = new T.MeshStandardMaterial({ color: 0x2456C8, roughness: 0.65 });
    var darkM = new T.MeshStandardMaterial({ color: 0x2B2F36, roughness: 0.6 });
    var drum = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.34, 14).rotateX(Math.PI / 2), drumM); g.add(drum);
    for (var bi = 0; bi < 6; bi++) {
      var a = bi / 6 * Math.PI * 2;
      var b = new T.Mesh(new T.CylinderGeometry(0.038, 0.038, 0.52, 8).rotateX(Math.PI / 2), foamM);
      b.position.set(Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0.22); g.add(b);
    }
    var grip = new T.Mesh(new T.BoxGeometry(0.07, 0.2, 0.07), darkM); grip.position.set(0, -0.24, -0.05); g.add(grip);
    var sight = new T.Mesh(new T.BoxGeometry(0.05, 0.08, 0.12), darkM); sight.position.set(0, 0.22, 0); g.add(sight);
    g.position.set(0, 1.18, 0.42); g.visible = false;
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  })();
  group.add(gatling);
  /* simple bow (Dad holds it during the target contest) */
  var dadBow = new T.Group();
  var bowArc = new T.Mesh(new T.TorusGeometry(0.36, 0.026, 6, 14, 2.2), WOOD);
  bowArc.rotation.z = -1.1; dadBow.add(bowArc);
  var string = new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 0.62, 4), TEE);
  string.position.set(0.115, 0, 0); dadBow.add(string);
  dadBow.position.set(0, -0.66, 0.06); dadBow.visible = false; armL.add(dadBow);

  /* Jadon's own foam sword + bow: module-owned, posed at his hand each frame */
  var heroSword = foamSword(); heroSword.visible = false; if (scene) scene.add(heroSword);
  var heroBow = dadBow.clone(); heroBow.visible = false; if (scene) scene.add(heroBow);

  if (scene) scene.add(group);

  /* ----- anchors ----- */
  var pos = group.position;
  var center = new T.Vector3(), headPos = new T.Vector3(), bubblePos = new T.Vector3();
  var target = { pos: center, radius: 0.62, kind: 'dad', ref: null };   /* ref set to api below */

  /* ----- hangouts / route ----- */
  var hangouts = [];
  try {
    var plan = L.plan ? L.plan() : null;
    if (plan && plan.landmarks) plan.landmarks.forEach(function (lm) {
      if (!lm.door) return;
      var off = lm.door.face === 'N' ? { x: 0, z: -4 } : lm.door.face === 'S' ? { x: 0, z: 4 } : lm.door.face === 'E' ? { x: 4, z: 0 } : { x: -4, z: 0 };
      hangouts.push({ x: lm.door.x + off.x, z: lm.door.z + off.z, name: lm.name });
    });
  } catch (e) {}
  if (!hangouts.length) hangouts.push({ x: 0, z: 40, name: 'the city' });
  var routeIdx = 0, dwell = 6, heading = 0, walkPhase = 0, speedNow = 0;
  var startSpot = hangouts[0];
  pos.set(startSpot.x, ctx.groundY ? ctx.groundY(startSpot.x, startSpot.z) : 0, startSpot.z);

  /* ----- reaction / pose state ----- */
  var react = { kind: '', t: 0 };        /* brush / catch / plant / stagger */
  var shadesT = 5;                        /* next sunglasses-adjust */
  var greetCd = 0, chatCd = 8;

  function setReact(kind, dur) { react.kind = kind; react.t = dur; }

  /* ================= NO-SELL =================
     Paint, slaps, grabs, chickens and ground pounds all land here.
     Dad reacts with a pose + a line. He never takes damage, never falls. */
  function noSell(kind, info) {
    if (duel.active && kind !== 'paint') return;      /* mid-duel, hits are duel business */
    if (now < reactCd) return;
    reactCd = now + 1.1;
    if (kind === 'paint') { setReact('brush', 0.55); sayFrom(DAD_LINES.nosellPaint); }
    else if (kind === 'slap') { setReact('catch', 0.5); sayFrom(DAD_LINES.nosellSlap); floaty('TOO COOL!', '#3DC8FF'); }
    else if (kind === 'grab') { setReact('step', 0.5); sayFrom(DAD_LINES.nosellGrab); floaty('NOPE!', '#3DC8FF'); }
    else if (kind === 'catch') { setReact('catch', 0.55); sayFrom(DAD_LINES.nosellCatch); floaty('CAUGHT IT!', '#7CFF8A'); sfx('pop', 0.8); }
    else if (kind === 'slam') { setReact('plant', 0.7); sayFrom(DAD_LINES.nosellSlam); floaty('UNMOVED!', '#FFD23F'); }
  }
  function facingDot() {
    var pp = ppos(); if (!pp) return -1;
    var dx = pos.x - pp.x, dz = pos.z - pp.z, d = Math.hypot(dx, dz) || 1;
    var P = ctx.player;
    return (dx * Math.sin(P.heading) + dz * Math.cos(P.heading)) / d;
  }
  function meleeCheck() {
    if (duel.active || range.active || spell.open) return false;
    if (distP() > 2.3 || facingDot() < 0.15) return false;
    noSell('slap'); return true;
  }
  function grabCheck() {
    if (duel.active || range.active || spell.open) return false;
    if (distP() > 2.1) return false;
    noSell('grab'); return true;
  }
  function shockCheck() { if (distP() < 5.5) noSell('slam'); }

  /* ================= DAD RESCUE (Rescue piece) =================
     Driven by jadon-rescue.js: it owns the triggers, cooldowns, target
     snapshots and the heal; Dad's body does the work here. Phases:
       in      — super-speed sprint to Jadon (26 u/s, road-runner legs)
       bonk    — dash between the snapshot targets, one stylish hit each
                 (hooks.bonkAt lands the actual peds/missions dizzy hit)
       handoff — stand close, arm out, hooks.heal() fires the real heal
                 at the snack-pack moment (the pack visual is rescue-side)
       out     — 34 u/s dash to a far hangout; normal touring resumes
     Dad stays unhurtable throughout: noSell is untouched, and a rescue
     can never start mid-duel / mid-contest / mid-spelling-bee. */
  var rescue = { active: false, phase: '', t: 0, queue: [], hooks: null, healed: false, said: false, exitX: 0, exitZ: 0, inSpeed: 26 };
  var rescueInfo = { phase: '', t: 0 };   /* mutated in place: zero-alloc reads for the rescue module's snack-pack arc */
  var RESCUE_IN_SPEED = 26, RESCUE_URGENT_SPEED = 36, RESCUE_OUT_SPEED = 34;
  function beginRescue(hooks, urgent) {
    if (rescue.active || duel.active || range.active || spell.open) return false;
    if (!hooks || !hooks.bonkAt || !hooks.heal) return false;
    rescue.active = true; rescue.hooks = hooks; rescue.healed = false; rescue.said = false; rescue.t = 0;
    rescue.inSpeed = urgent ? RESCUE_URGENT_SPEED : RESCUE_IN_SPEED;   /* a KO gets the REALLY fast Dad */
    rescue.queue = hooks.targets ? (hooks.targets() || []).slice() : [];
    rescue.phase = distP() < 10 ? (rescue.queue.length ? 'bonk' : 'handoff') : 'in';
    rescueInfo.phase = rescue.phase; rescueInfo.t = 0;
    sayFrom(RESCUE_LINES.arrive, true);
    if (hooks.onPhase) hooks.onPhase('in');
    return true;
  }
  function rescueNext(phase) {
    rescue.phase = phase; rescue.t = 0; rescue.said = false;
    rescueInfo.phase = phase; rescueInfo.t = 0;
    if (rescue.hooks && rescue.hooks.onPhase) rescue.hooks.onPhase(phase);
  }
  function rescueStep(dt) {
    var P = ctx.player, pp = P ? P.pos : null;
    rescue.t += dt; rescueInfo.t = rescue.t;
    if (!pp) { rescue.active = false; rescueInfo.phase = ''; if (rescue.hooks && rescue.hooks.onPhase) rescue.hooks.onPhase('done'); return; }
    if (rescue.phase === 'in') {
      moveToward(pp.x, pp.z, rescue.inSpeed, dt, true);
      if (distP() < 2.7) rescueNext(rescue.queue.length ? 'bonk' : 'handoff');
    } else if (rescue.phase === 'bonk') {
      var cur = rescue.queue[0];
      if (!cur) { rescueNext('handoff'); return; }
      var dd = Math.hypot(cur.x - pos.x, cur.z - pos.z);
      if (dd > 1.5) moveToward(cur.x, cur.z, 20, dt, false);
      else if (rescue.t > 0.16) {
        if (!rescue.said) { rescue.said = true; sayFrom(RESCUE_LINES.bonk); }
        setReact('swing', 0.3);
        rescue.hooks.bonkAt(cur.x, cur.z);
        sfx('punch', 1);
        rescue.queue.shift();
        rescue.t = 0;
      }
    } else if (rescue.phase === 'handoff') {
      if (distP() > 2.1) moveToward(pp.x, pp.z, 6, dt, true); else facePlayer(0.2);
      if (!rescue.said && rescue.t > 0.12) {
        rescue.said = true; setReact('give', 0.95);
        sayFrom(RESCUE_LINES.handoff, true);
      }
      if (!rescue.healed && rescue.t > 0.55) { rescue.healed = true; rescue.hooks.heal(); }
      if (rescue.t > 1.05) {
        /* exit: the farthest hangout, so he is GONE, not just jogging off */
        var best = null, bd = -1;
        for (var i = 0; i < hangouts.length; i++) {
          var hd = Math.hypot(hangouts[i].x - pp.x, hangouts[i].z - pp.z);
          if (hd > bd) { bd = hd; best = hangouts[i]; }
        }
        if (best) { rescue.exitX = best.x; rescue.exitZ = best.z; routeIdx = hangouts.indexOf(best); }
        else { rescue.exitX = pos.x + (pos.x - pp.x) * 4; rescue.exitZ = pos.z + (pos.z - pp.z) * 4; }
        sayFrom(RESCUE_LINES.exit, true);
        rescueNext('out');
      }
    } else if (rescue.phase === 'out') {
      moveToward(rescue.exitX, rescue.exitZ, RESCUE_OUT_SPEED, dt, false);
      if (Math.hypot(rescue.exitX - pos.x, rescue.exitZ - pos.z) < 1.2 || distP() > 58 || rescue.t > 4.5) {
        rescue.active = false; rescueInfo.phase = ''; rescueInfo.t = 0;
        var h = rescue.hooks; rescue.hooks = null;
        if (h && h.onPhase) h.onPhase('done');
      }
    }
  }

  /* ================= DADSUMMON PIECE: the Dad Summon =================
     Dad's body for the secret summon (jadon-dadsummon.js owns the rules,
     the helicopter and the targets; this owns the man). Phases:
       zip     — slides down the heli rope from hooks.anchor() to the ground
       gift    — hands Jadon the dual mini Uzis (hooks.onGift fires once)
       gatling — the big foam gatling: faces hooks.target(), asks
                 hooks.spray(target) on a fast clock, hollers the Boss's
                 lines; ends when hooks.areaClear() says the street is
                 clean (or a hard 16 s cap — comedy has a runtime)
       climb   — back up the rope at hooks.ropePos() to the heli door
       ride    — hidden aboard the heli; when hooks.gone() says it has
                 flown off, Dad reappears at the nearest hangout and the
                 normal tour resumes.
     hooks: { anchor() -> {x,y,z} heli door, ropePos() -> {x,z},
              target() -> {x,z,down} | null, spray(t), areaClear(),
              onGift(), onPhase(name), gone() }                        */
  var summon = { active: false, phase: '', t: 0, hooks: null, gifted: false, sprayCd: 0, hollerCd: 0, airborne: false };
  var summonInfo = { phase: '', t: 0 };   /* mutated in place, like rescueInfo */
  var SUMMON_ZIP_SPEED = 4.2, SUMMON_CLIMB_SPEED = 4.6, SUMMON_GATLING_MAX = 16;
  function beginSummon(hooks) {
    if (summon.active || rescue.active || duel.active || range.active || spell.open) return false;
    if (!hooks || !hooks.anchor || !hooks.spray || !hooks.areaClear) return false;
    var a = hooks.anchor(); if (!a) return false;
    summon.active = true; summon.hooks = hooks; summon.gifted = false; summon.t = 0;
    summon.sprayCd = 0; summon.hollerCd = 0; summon.airborne = true;
    pos.x = a.x; pos.y = a.y; pos.z = a.z;
    heading = ctx.player ? Math.atan2(ctx.player.pos.x - pos.x, ctx.player.pos.z - pos.z) : heading;
    summonNext('zip');
    sayFrom(SUMMON_LINES.zip, true);
    return true;
  }
  function summonNext(phase) {
    summon.phase = phase; summon.t = 0;
    summonInfo.phase = phase; summonInfo.t = 0;
    if (summon.hooks && summon.hooks.onPhase) summon.hooks.onPhase(phase);
  }
  function summonEnd() {
    summon.active = false; summon.phase = ''; summon.airborne = false;
    summonInfo.phase = ''; summonInfo.t = 0;
    gatling.visible = false;
    var h = summon.hooks; summon.hooks = null;
    if (h && h.onPhase) h.onPhase('done');
  }
  function summonStep(dt) {
    var P = ctx.player, pp = P ? P.pos : null;
    summon.t += dt; summonInfo.t = summon.t;
    if (!pp) { summonEnd(); return; }
    var gy = ctx.groundY ? ctx.groundY(pos.x, pos.z) : 0;
    if (summon.phase === 'zip') {
      var a = summon.hooks.anchor();
      if (a) { pos.x += (a.x - pos.x) * Math.min(1, dt * 3); pos.z += (a.z - pos.z) * Math.min(1, dt * 3); }
      pos.y -= SUMMON_ZIP_SPEED * dt;
      facePlayer(0.08);
      if (pos.y <= gy + 0.02) { pos.y = gy; summon.airborne = false; summonNext('gift'); }
    } else if (summon.phase === 'gift') {
      if (distP() > 2.2) moveToward(pp.x, pp.z, 5, dt, true); else facePlayer(0.2);
      if (!summon.gifted && summon.t > 0.55) {
        summon.gifted = true; setReact('give', 0.95);
        sayFrom(SUMMON_LINES.gift, true);
        if (summon.hooks.onGift) summon.hooks.onGift();
      }
      if (summon.t > 1.5) { summonNext('gatling'); summon.hollerCd = 0; }
    } else if (summon.phase === 'gatling') {
      gatling.visible = true;
      var tgt = summon.hooks.target ? summon.hooks.target() : null;
      if (tgt) {
        heading = lerpAng(heading, Math.atan2(tgt.x - pos.x, tgt.z - pos.z), 1 - Math.exp(-10 * dt));
        summon.sprayCd -= dt;
        if (summon.sprayCd <= 0) { summon.sprayCd = 0.085; summon.hooks.spray(tgt); }
      }
      summon.hollerCd -= dt;
      if (summon.hollerCd <= 0) { summon.hollerCd = 2.6 + Math.random() * 0.7; sayFrom(SUMMON_LINES.holler, true); }
      if ((summon.hooks.areaClear() && summon.t > 1.6) || summon.t > SUMMON_GATLING_MAX) {
        gatling.visible = false;
        sayFrom(SUMMON_LINES.clear, true);
        summonNext('climb');
      }
    } else if (summon.phase === 'climb') {
      summon.airborne = true;
      var rp = summon.hooks.ropePos ? summon.hooks.ropePos() : null;
      if (rp) {
        var dx = rp.x - pos.x, dz = rp.z - pos.z, dd = Math.hypot(dx, dz);
        if (dd > 0.3) { pos.x += dx / dd * Math.min(dd, 7 * dt); pos.z += dz / dd * Math.min(dd, 7 * dt); }
        else pos.y += SUMMON_CLIMB_SPEED * dt;
      } else pos.y += SUMMON_CLIMB_SPEED * dt;
      var a2 = summon.hooks.anchor();
      if (a2 && pos.y >= a2.y - 0.1) {
        /* aboard! park the body at the nearest hangout, invisible, until
           the heli has flown off (hooks.gone) — then the tour resumes */
        var best = null, bd = 1e9;
        for (var i = 0; i < hangouts.length; i++) {
          var hd = Math.hypot(hangouts[i].x - pp.x, hangouts[i].z - pp.z);
          if (hd < bd) { bd = hd; best = hangouts[i]; }
        }
        if (best) { pos.x = best.x; pos.z = best.z; pos.y = ctx.groundY ? ctx.groundY(pos.x, pos.z) : 0; routeIdx = hangouts.indexOf(best); }
        group.visible = false;
        sayFrom(SUMMON_LINES.exit, true);
        summonNext('ride');
      }
    } else if (summon.phase === 'ride') {
      if (summon.hooks.gone && summon.hooks.gone()) { group.visible = true; summonEnd(); }
      else if (summon.t > 8) { group.visible = true; summonEnd(); }   /* never stay invisible */
    }
  }

  /* ================= RUNG 1: foam-sword duel ================= */
  var duel = { active: false, you: 0, dad: 0, guard: false, guardT: 1.2, atkT: 2, teleT: 0, swingCd: 0, farT: 0, rematch: false };
  function startDuel(rematch) {
    var P = ctx.player;
    if (!P || P.mode !== 'walk' || P.ko > 0) { toast('Hop out and stand tall — duel time needs two feet on the ground!'); return; }
    duel.active = true; duel.you = 0; duel.dad = 0; duel.guard = false; duel.guardT = 1.4; duel.atkT = 1.8; duel.teleT = 0; duel.swingCd = 0; duel.farT = 0; duel.rematch = !!rematch;
    dadSword.visible = true;
    sayFrom(rematch ? DAD_LINES.rematch : DAD_LINES.duelIntro, true);
    toast('Foam-sword duel! First to 5 touches. Bonk Dad with your sword (Hands + Fire)', 3600);
    sfx('win', 0.4);
  }
  function endDuel(won) {
    duel.active = false; dadSword.visible = S.stage >= 1;
    if (won) {
      if (!duel.rematch) {
        S.stage = 2; S.bow = true; persist();
        sayFrom(DAD_LINES.duelWin, true); sayFrom(DAD_LINES.giveBow, false);
        toast('You won the duel! Dad gave you the BOW. Next: the target contest!', 4200);
      } else { S.duelWins++; persist(); sayFrom(DAD_LINES.duelWin, true); toast('Rematch won! Champion stuff.', 3000); }
      sfx('win', 0.9);
    } else {
      sayFrom(DAD_LINES.duelLose, true); sfx('lose', 0.5);
      toast('Dad wins the duel — rematch whenever you are ready!', 3200);
    }
  }
  function duelSwing() {
    if (!duel.active || duel.swingCd > 0) return;
    duel.swingCd = 0.28;
    if (distP() > 2.7) return;
    if (duel.guard) { sfx('pop', 0.7); floaty('BLOCKED!', '#FFFFFF'); sayFrom(DAD_LINES.duelBlock); return; }
    duel.you++;
    setReact('stagger', 0.45); sfx('pop', 1);
    floaty('TOUCH! You ' + duel.you + ' · Dad ' + duel.dad, '#7CFF8A');
    sayFrom(DAD_LINES.duelTouchYou);
    if (duel.you >= 5) endDuel(true);
  }
  function duelStep(dt) {
    var P = ctx.player, d = distP();
    if (!P || P.mode !== 'walk') { duel.active = false; dadSword.visible = S.stage >= 1; toast('Duel paused — Dad waits right here.'); return; }
    if (duel.swingCd > 0) duel.swingCd -= dt;
    // keep a duelling distance, face the player
    if (d > 2.3) moveToward(P.pos.x, P.pos.z, 2.4, dt, true);
    else facePlayer(dt * 1.6);
    if (d > 9) { duel.farT += dt; if (duel.farT > 3) { duel.active = false; dadSword.visible = S.stage >= 1; say('Hey! The duel is over here, champ!', true); return; } }
    else duel.farT = 0;
    // guard windows: sword up = blocked, sword low = open. Telegraph is the pose itself.
    duel.guardT -= dt;
    if (duel.guardT <= 0) { duel.guard = !duel.guard; duel.guardT = duel.guard ? 0.85 : 1.15 + Math.random() * 0.5; }
    // Dad attacks
    if (duel.teleT > 0) {
      duel.teleT -= dt;
      if (duel.teleT <= 0) {
        sfx('whoosh', 0.7);
        var dodged = !P.onGround || (P.moving && P.sprint) || d > 2.7;
        if (!dodged) {
          duel.dad++;
          floaty('DAD TOUCH! You ' + duel.you + ' · Dad ' + duel.dad, '#FF9F1C');
          sayFrom(DAD_LINES.duelTouchDad);
          if (ctx.onPlayerHit) ctx.onPlayerHit(2, pos);
          if (duel.dad >= 5) { endDuel(false); return; }
        } else floaty('WHIFF!', '#FFFFFF');
        duel.atkT = 1.5 + Math.random() * 1.1;
      }
    } else {
      duel.atkT -= dt;
      if (duel.atkT <= 0 && d < 2.9) { duel.teleT = 0.5; if (Math.random() < 0.4) say('Here it comes!', true); }
    }
  }

  /* ================= RUNG 2: target contest ================= */
  var range = { active: false, arrows: 0, you: 0, dad: 0, dadShots: 0, dadT: 2.2, fireCd: 0, finishT: 0, rematch: false, targets: [] };
  var tgtRoot = new T.Group(); tgtRoot.name = 'DadTargets'; tgtRoot.visible = false; if (scene) scene.add(tgtRoot);
  function makeTarget() {
    var g = new T.Group();
    var post = new T.Mesh(new T.CylinderGeometry(0.05, 0.06, 1.15, 7), WOOD); post.position.y = 0.57; g.add(post);
    var board = new T.Group(); board.position.y = 1.5; g.add(board);
    var ring1 = new T.Mesh(new T.CircleGeometry(0.58, 20), mat(0xFFFFFF, 0.5)); board.add(ring1);
    var ring2 = new T.Mesh(new T.CircleGeometry(0.4, 18), mat(0xFF5252, 0.5)); ring2.position.z = 0.012; board.add(ring2);
    var ring3 = new T.Mesh(new T.CircleGeometry(0.2, 14), mat(0xFFD21F, 0.45)); ring3.position.z = 0.024; board.add(ring3);
    var t = { group: g, board: board, center: new T.Vector3(), slide: 0, phase: Math.random() * TAU, baseX: 0, wob: 0, ref: null };
    t.ref = { dadTarget: t };
    tgtRoot.add(g);
    return t;
  }
  for (var ti = 0; ti < 8; ti++) range.targets.push(makeTarget());

  function startRange(rematch) {
    var P = ctx.player;
    if (!P || P.mode !== 'walk' || P.ko > 0) { toast('Feet on the ground for target practice, champ!'); return; }
    for (var i = 0; i < range.targets.length; i++) {
      var t = range.targets[i], a = (i / (range.targets.length - 1) - 0.5) * 1.15;
      var dist = 9.5 + (i % 3) * 1.8;
      var px = P.pos.x + Math.sin(P.heading + a) * dist, pz = P.pos.z + Math.cos(P.heading + a) * dist;
      t.group.position.set(px, ctx.groundY ? ctx.groundY(px, pz) : 0, pz);
      t.group.lookAt(P.pos.x, t.group.position.y, P.pos.z);
      t.baseX = px; t.slide = i % 3 === 1 ? 1.1 : 0; t.wob = 0;
      t.center.set(px, t.group.position.y + 1.5, pz);
    }
    range.active = true; range.arrows = 15; range.you = 0; range.dad = 0; range.dadShots = 0;
    range.dadT = 2.4; range.fireCd = 0; range.finishT = 0; range.rematch = !!rematch;
    tgtRoot.visible = true; dadBow.visible = true;
    sayFrom(rematch ? DAD_LINES.rematch : DAD_LINES.rangeIntro, true);
    toast('Target contest! 15 arrows — hold Fire to shoot the bow. Beat Dad\'s score!', 3800);
    sfx('win', 0.4);
  }
  function endRange() {
    range.active = false; tgtRoot.visible = false; dadBow.visible = false;
    var won = range.you > range.dad;
    if (won) {
      if (!range.rematch) {
        S.stage = 3; S.superBB = true; persist();
        if (onUnlock) { try { onUnlock('superBB'); } catch (e) {} }   /* CUTSCENES */
        sayFrom(DAD_LINES.rangeWin, true); sayFrom(DAD_LINES.giveBB, false);
        toast('SUPER BB BLASTER unlocked! Your paint blaster is now FULL AUTO!', 4400);
      } else { S.rangeWins++; persist(); sayFrom(DAD_LINES.rangeWin, true); toast('Rematch won! Sharpest shooter in the city.', 3000); }
      sfx('win', 0.9);
    } else {
      sayFrom(DAD_LINES.rangeLose, true); sfx('lose', 0.5);
      toast('Dad wins ' + range.dad + ' to ' + range.you + ' — grab 15 more arrows and try again!', 3400);
    }
  }
  var _dir = new T.Vector3(), _org = new T.Vector3();
  function bowFire() {
    if (!range.active || range.fireCd > 0 || range.arrows <= 0 || !paint) return;
    range.fireCd = 0.3; range.arrows--;
    var P = ctx.player;
    if (ctx.camera) ctx.camera.getWorldDirection(_dir); else _dir.set(Math.sin(P.heading), 0, Math.cos(P.heading));
    _org.set(P.pos.x, P.pos.y + 1.3, P.pos.z).addScaledVector(_dir, 0.5);
    paint.fire(_org, _dir, 0xFF8A1F, 'me');
    sfx('pew', 0.5);
    if (range.arrows === 0) { range.finishT = 1.4; toast('Last arrow gone! Counting the score...', 1800); }
    else if (range.arrows % 5 === 0) floaty(range.arrows + ' arrows left', '#FFFFFF');
  }
  function rangeHit(ref, info) {
    if (!range.active || !ref || !ref.dadTarget) return;
    var t = ref.dadTarget;
    var d = info && info.point ? info.point.distanceTo(t.center) : 0.5;
    var pts = d < 0.2 ? 3 : d < 0.4 ? 2 : 1;
    range.you += pts; t.wob = 1;
    sfx('ding', pts === 3 ? 1 : 0.7);
    floaty('+' + pts + (pts === 3 ? ' BULLSEYE!' : '') + ' · You ' + range.you + ' · Dad ' + range.dad, pts === 3 ? '#FFD23F' : '#7CFF8A');
  }
  function rangeStep(dt) {
    if (range.fireCd > 0) range.fireCd -= dt;
    for (var i = 0; i < range.targets.length; i++) {
      var t = range.targets[i];
      if (t.slide) {
        var nx = t.baseX + Math.sin(now * 0.9 + t.phase) * t.slide;
        t.center.x += nx - t.group.position.x; t.group.position.x = nx;
      }
      if (t.wob > 0) { t.wob = Math.max(0, t.wob - dt * 2.2); t.board.rotation.x = Math.sin(now * 26) * 0.16 * t.wob; }
      else t.board.rotation.x *= 0.8;
    }
    // Dad shoots too: capped at 8 shots, honest ramp
    if (range.dadShots < 8 && range.arrows > 0) {
      range.dadT -= dt;
      if (range.dadT <= 0) {
        range.dadT = 2.2 + Math.random() * 0.7; range.dadShots++;
        var tt = range.targets[(Math.random() * range.targets.length) | 0];
        var roll = Math.random(), pts = roll < 0.3 ? 0 : roll < 0.72 ? 1 : roll < 0.93 ? 2 : 3;
        if (pts > 0) {
          range.dad += pts; tt.wob = 1;
          if (ctx.hud && ctx.hud.floatText) ctx.hud.floatText(tt.center, 'Dad +' + pts, '#FF9F1C');
          sayFrom(DAD_LINES.rangeDadScore);
        } else if (ctx.hud && ctx.hud.floatText) ctx.hud.floatText(tt.center, 'Dad missed!', '#FFFFFF');
        sfx('pew', 0.35);
      }
    }
    if (range.finishT > 0) { range.finishT -= dt; if (range.finishT <= 0) endRange(); }
  }
  function appendTargets(arr) {
    if (!range.active) return;
    for (var i = 0; i < range.targets.length; i++) {
      var t = range.targets[i];
      arr.push({ pos: t.center, radius: 0.62, kind: 'dadTarget', ref: t.ref });
    }
  }

  /* ================= RUNG 3: spelling bee =================
     Panel markup lives in city/index.html (#dadPanel), styled in city.css.
     Game input is blocked while it is open via jadon-city's anyPanelOpen().
     Rounds alternate: Jadon picks the right spelling of his word from 3
     buttons; then Dad spells a HARD word letter by letter. When Jadon has
     2+ stars Dad theatrically bungles his word (keeps it winnable but
     earned: Jadon still has to spell his own words right). */
  var spell = { open: false, you: 0, dad: 0, round: 0, word: null, busy: false, timer: 0, rematch: false, usedDad: [] };
  var elPanel = null, elMsg = null, elStage = null, elChoices = null;
  function $(id) { return typeof document !== 'undefined' ? document.getElementById(id) : null; }
  function ensurePanel() {
    if (elPanel || typeof document === 'undefined') return !!elPanel;
    elPanel = $('dadPanel'); elMsg = $('dadSpellMsg'); elStage = $('dadSpellStage'); elChoices = $('dadSpellChoices');
    if (!elPanel) return false;
    var quit = $('dadSpellQuit');
    if (quit) quit.addEventListener('click', closeSpelling);
    return true;
  }
  function spellKeys(e) {
    if (!spell.open || spell.busy || !elChoices) return;
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 3) { var b = elChoices.children[n - 1]; if (b) b.click(); }
  }
  function stars(n) { var s = ''; for (var i = 0; i < 3; i++) s += i < n ? '⭐' : '☆'; return s; }
  function spellScore() { if (elMsg) elMsg.textContent = 'You ' + stars(spell.you) + '   ·   Dad ' + stars(spell.dad) + '   — first to 3 stars!'; }
  function openSpelling(rematch) {
    if (!ensurePanel()) { toast('Dad is ready for the spelling bee!'); return; }
    spell.open = true; spell.you = 0; spell.dad = 0; spell.round = 0; spell.busy = false; spell.rematch = !!rematch; spell.usedDad = [];
    elPanel.hidden = false;
    if (typeof document !== 'undefined') document.addEventListener('keydown', spellKeys);   /* same-ref add is a no-op if already on */
    sayFrom(rematch ? DAD_LINES.rematch : DAD_LINES.spellIntro, true);
    spellScore();
    nextSpellRound();
  }
  function closeSpelling() {
    spell.open = false; spell.busy = false;
    if (spell.timer) { clearInterval(spell.timer); spell.timer = 0; }
    if (elPanel) elPanel.hidden = true;
    if (typeof document !== 'undefined') document.removeEventListener('keydown', spellKeys);
  }
  function endSpelling(won) {
    if (won) {
      if (!spell.rematch) {
        S.stage = 4; S.superBike = true; persist();
        if (onUnlock) { try { onUnlock('superBike'); } catch (e) {} }   /* CUTSCENES */
        registerSuperBike(ctx.rides, true);
        sayFrom(DAD_LINES.spellWin, true);
        toast('SUPER BIKE unlocked! The fastest bike in the city is yours!', 4400);
      } else { S.spellWins++; persist(); sayFrom(DAD_LINES.spellWin, true); toast('Rematch won! Spelling champion stays champion.', 3000); }
      sfx('win', 0.9);
    } else {
      sayFrom(DAD_LINES.spellLose, true); sfx('lose', 0.5);
      toast('Dad keeps the spelling crown this time — rematch whenever!', 3200);
    }
    setTimeout(closeSpelling, 900);
  }
  function nextSpellRound() {
    if (!spell.open) return;
    if (spell.you >= 3 || spell.dad >= 3 || spell.round >= 5) { endSpelling(spell.you > spell.dad); return; }
    spell.round++;
    spell.word = SPELL_WORDS[(Math.random() * SPELL_WORDS.length) | 0];
    spell.busy = false;
    if (elStage) elStage.innerHTML = '<p class="dadclue">' + spell.word.clue + '</p><p class="dadprompt">Spell the word: <b>' + spell.word.word.toUpperCase() + '</b></p>';
    if (audio && audio.say) { try { audio.say('Spell: ' + spell.word.word, DAD_VOICE); } catch (e) {} }
    if (elChoices) {
      elChoices.innerHTML = '';
      spellChoices(spell.word.word).forEach(function (choice, idx) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'hbtn dadchoice'; b.textContent = (idx + 1) + '. ' + choice;
        b.addEventListener('click', function () { answerSpell(choice); });
        elChoices.appendChild(b);
      });
    }
    spellScore();
  }
  function answerSpell(choice) {
    if (!spell.open || spell.busy) return;
    spell.busy = true;
    if (choice === spell.word.word) {
      spell.you++; sfx('ding', 0.9);
      if (elStage) elStage.innerHTML = '<p class="dadprompt">⭐ Correct! <b>' + spell.word.word.toUpperCase() + '</b> — nice spelling, champ!</p>';
      say('Correct! Great spelling, champ!', true);
    } else {
      sfx('lose', 0.4);
      if (elStage) elStage.innerHTML = '<p class="dadprompt">So close! It is spelled <b>' + spell.word.word.toUpperCase() + '</b>. Watch Dad try his monster word...</p>';
      say('So close! It is ' + spell.word.word.toUpperCase() + '. Watch this, though...', true);
    }
    spellScore();
    setTimeout(dadSpellTurn, 1500);
  }
  function dadSpellTurn() {
    if (!spell.open) return;
    var word = DAD_WORDS[(Math.random() * DAD_WORDS.length) | 0];
    if (spell.usedDad.indexOf(word) >= 0) word = DAD_WORDS[(Math.random() * DAD_WORDS.length) | 0];
    spell.usedDad.push(word);
    var rigged = spell.you >= 2;                       /* Dad bungles it when Jadon is doing well */
    var missAt = rigged ? Math.floor(word.length * 0.7) : -1;
    var shown = '', i = 0;
    if (elStage) elStage.innerHTML = '<p class="dadprompt">Dad\'s word: <b>' + word.toUpperCase() + '</b></p><p class="dadletters" id="dadLetters">Dad: </p>';
    if (elChoices) elChoices.innerHTML = '';
    if (spell.timer) clearInterval(spell.timer);
    spell.timer = setInterval(function () {
      var lettersEl = $('dadLetters');
      if (!spell.open) { clearInterval(spell.timer); spell.timer = 0; return; }
      if (i === missAt) {
        shown += word[i] === 's' ? 'Z' : 'S';
        if (lettersEl) lettersEl.textContent = 'Dad: ' + shown.split('').join('-');
        clearInterval(spell.timer); spell.timer = 0;
        sayFrom(DAD_LINES.dadSpellMiss, true);
        if (elStage) elStage.innerHTML += '<p class="dadprompt">' + pick(DAD_LINES.dadSpellMiss) + ' No star for Dad!</p>';
        spellScore();
        setTimeout(nextSpellRound, 1900);
        return;
      }
      shown += word[i]; i++;
      if (lettersEl) lettersEl.textContent = 'Dad: ' + shown.split('').join('-').toUpperCase();
      if (audio && audio.sfx) { try { audio.sfx('ui', { vol: 0.25 }); } catch (e) {} }
      if (i >= word.length) {
        clearInterval(spell.timer); spell.timer = 0;
        spell.dad++;
        sayFrom(DAD_LINES.dadSpellRight, true);
        if (elStage) elStage.innerHTML += '<p class="dadprompt">Dad spelled it! ⭐ for Dad.</p>';
        spellScore();
        setTimeout(nextSpellRound, 1700);
      }
    }, 300);
  }

  /* ================= talk + ladder flow ================= */
  var REMATCH_NAMES = ['foam-sword duel', 'target contest', 'spelling bee'];
  function promptText() {
    var P = ctx.player;
    if (!P || P.mode !== 'walk' || P.ko > 0 || duel.active || range.active || spell.open) return null;
    if (S.stage === 0) return 'Talk to Dad';
    if (S.stage === 1) return 'Foam-sword duel with Dad!';
    if (S.stage === 2) return 'Target contest with Dad!';
    if (S.stage === 3) return 'Spelling bee with Dad!';
    return 'Rematch: ' + REMATCH_NAMES[S.talks % 3] + ' with Dad!';
  }
  function nearPlayer(d) { return distP() < d; }
  function interact() {
    if (duel.active || range.active || spell.open) return;
    S.talks++;
    if (S.stage === 0) {
      S.met = true; S.stage = 1; S.sword = true; persist();
      dadSword.visible = true;
      sayFrom(DAD_LINES.greetFirst, true);
      setTimeout(function () { sayFrom(DAD_LINES.giveSword, true); }, 2600);
      toast('Dad gave you the FOAM SWORD! Talk to him again for your first duel', 4200);
      sfx('pickup', 0.9);
      return;
    }
    if (S.stage === 1) { startDuel(false); return; }
    if (S.stage === 2) { startRange(false); return; }
    if (S.stage === 3) { openSpelling(false); return; }
    var r = (S.talks - 1) % 3;
    if (r === 0) startDuel(true);
    else if (r === 1) startRange(true);
    else openSpelling(true);
  }
  function talkAmbient() {
    var r = Math.random();
    if (r < 0.4) sayFrom(DAD_LINES.tips);
    else if (r < 0.7) sayFrom(DAD_LINES.jokes);
    else sayFrom(DAD_LINES.proud);
  }

  /* ================= movement + animation ================= */
  var _v = new THREE.Vector3();
  function groundSettle(dt) { var gy = ctx.groundY ? ctx.groundY(pos.x, pos.z) : 0; pos.y += (gy - pos.y) * (1 - Math.exp(-14 * dt)); }
  function moveToward(tx, tz, speed, dt, stopShort) {
    var dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
    var want = stopShort ? Math.max(0, d - 1.9) : d;
    if (want > 0.02) {
      var st = Math.min(want, speed * dt);
      pos.x += dx / d * st; pos.z += dz / d * st;
      heading = lerpAng(heading, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt));
      speedNow = speed;
    } else speedNow = 0;
    return d;
  }
  function facePlayer(k) {
    var pp = ppos(); if (!pp) return;
    heading = lerpAng(heading, Math.atan2(pp.x - pos.x, pp.z - pos.z), k || 0.12);
  }

  function update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    now += dt;
    var P = ctx.player, pp = P ? P.pos : null, d = distP();
    speedNow = 0;

    if (summon.active) summonStep(dt);
    else if (rescue.active) rescueStep(dt);
    else if (duel.active) duelStep(dt);
    else if (range.active) { rangeStep(dt); if (pp && d > 3.2) moveToward(pp.x, pp.z, 2.6, dt, true); else facePlayer(0.1); }
    else if (spell.open) { facePlayer(0.1); }
    else if (react.t > 0) { facePlayer(0.14); }
    else if (pp && d < 3.4 && P.mode === 'walk') {
      facePlayer(0.12);
      if (greetCd <= 0 && d < 3.2) { greetCd = 25; sayFrom(S.met ? DAD_LINES.greet : DAD_LINES.greetFirst); }
    }
    else {
      // tour the hangouts
      var spot = hangouts[routeIdx % hangouts.length];
      var dd = Math.hypot(spot.x - pos.x, spot.z - pos.z);
      if (dd > 0.6) moveToward(spot.x, spot.z, 1.75, dt, false);
      else {
        dwell -= dt;
        if (Math.random() < dt * 0.05) heading += (Math.random() - 0.5) * 0.6;
        if (dwell <= 0) { routeIdx++; dwell = 14 + Math.random() * 18; }
        if (pp && d < 7 && chatCd <= 0) { chatCd = 16 + Math.random() * 10; sayFrom(DAD_LINES.hangout); }
      }
    }
    if (greetCd > 0) greetCd -= dt;
    if (chatCd > 0) chatCd -= dt;
    // idle chatter near the player (not mid-game)
    if (!summon.active && !rescue.active && !duel.active && !range.active && !spell.open && pp && d < 6 && d > 3.4 && Math.random() < dt * 0.012) talkAmbient();
    if (ctx.pushOut && !summon.airborne) ctx.pushOut(pos, 0.45);
    if (!summon.airborne) groundSettle(dt);   /* DADSUMMON: on the rope, Dad's y is his own */

    /* ---- pose ---- */
    var moving = speedNow > 0.2;
    if (moving) walkPhase += dt * speedNow * 4.4;
    var ph = walkPhase, sw = moving ? Math.sin(ph) * 0.55 : 0;
    var duelPose = duel.active, guardPose = duelPose && duel.guard, telePose = duelPose && duel.teleT > 0;
    // legs
    legL.rotation.x = sw; legR.rotation.x = -sw;
    // arms: defaults swing with the walk
    var aL = -sw * 0.45, aR = sw * 0.45, aLZ = 0.07, aRZ = -0.07;
    if (!moving && !duelPose && react.t <= 0 && !range.active) { aL = 0.04 * Math.sin(now * 1.3); aR = 0.04 * Math.cos(now * 1.1); }
    if (range.active) { aL = -0.9; aR = 0.15; }                       /* holding the bow up */
    if (duelPose) {
      aL = -0.5; aLZ = 0.35;
      aR = guardPose ? -1.5 : telePose ? -2.6 : -0.95;               /* guard / telegraph / ready */
      aRZ = guardPose ? -0.5 : -0.15;
    }
    if (react.t > 0) {
      react.t -= dt;
      var rk = Math.sin((react.t) * 14);
      if (react.kind === 'brush') { aR = -1.9 + rk * 0.25; aRZ = -0.4; aL = -0.4; }
      else if (react.kind === 'swing') { aR = -2.9 + rk * 0.55; aRZ = -0.65; aL = -0.7; aLZ = 0.3; }   /* RESCUE PIECE: the big bonk swing */
      else if (react.kind === 'give') { aR = -1.5; aRZ = -0.15; aL = -0.3; }                            /* RESCUE PIECE: snack handoff, arm out */
      else if (react.kind === 'catch') { aR = -1.45; aRZ = -0.1; }
      else if (react.kind === 'plant') { aL = -0.25; aR = -0.25; aLZ = 0.85; aRZ = -0.85; }
      else if (react.kind === 'step') { aL = -0.7; aR = -0.7; }
      else if (react.kind === 'stagger') { aL = -2.4; aR = -2.4; }
    }
    if (summon.active) {   /* DADSUMMON PIECE poses */
      if (summon.phase === 'zip' || summon.phase === 'climb') {
        aL = -2.95; aR = -2.95; aLZ = 0.12; aRZ = -0.12;              /* both hands on the rope */
        legL.rotation.x = 0.35; legR.rotation.x = 0.22;              /* legs dangling, knees soft */
      } else if (summon.phase === 'gatling') {
        var jit = Math.sin(now * 55) * 0.045;                        /* recoil shudder */
        aL = -1.32 + jit; aR = -1.38 - jit; aLZ = 0.3; aRZ = -0.3;   /* two hands on the big foam gatling */
        legL.rotation.x = 0.12; legR.rotation.x = -0.1;              /* braced stance */
      }
    }
    // sunglasses adjust now and then (the coolest idle in the city)
    shadesT -= dt;
    if (shadesT <= 0) { shadesT = 7 + Math.random() * 6; if (!duelPose && react.t <= 0) setReact('shades', 0.8); }
    if (react.kind === 'shades' && react.t > 0) { aR = -2.35; aRZ = -0.2; }
    var kk = 1 - Math.exp(-14 * dt);
    armL.rotation.x += (aL - armL.rotation.x) * kk; armR.rotation.x += (aR - armR.rotation.x) * kk;
    armL.rotation.z += (aLZ - armL.rotation.z) * kk; armR.rotation.z += (aRZ - armR.rotation.z) * kk;
    inner.rotation.x = react.kind === 'stagger' && react.t > 0 ? -0.22 * (react.t / 0.45) : (moving ? 0.04 : 0);
    inner.position.y = moving ? Math.abs(Math.sin(ph)) * 0.045 : 0.008 * Math.sin(now * 1.3);
    group.rotation.y = heading;
    dadSword.visible = duel.active || (S.sword && react.kind !== 'brush');
    // anchors
    center.set(pos.x, pos.y + 1.05, pos.z);
    headPos.set(pos.x, pos.y + 1.95, pos.z);
    bubblePos.set(pos.x, pos.y + 2.5, pos.z);

    /* ---- Jadon's foam sword / bow visuals ---- */
    if (P && pp) {
      var showSword = S.sword && P.mode === 'walk' && !range.active;
      heroSword.visible = !!showSword;
      if (showSword) {
        var hx = -Math.cos(P.heading), hz = Math.sin(P.heading);
        heroSword.position.set(pp.x + hx * 0.34, pp.y + 1.02, pp.z + hz * 0.34);
        var atk = P.attack > 0 ? Math.sin((1 - P.attack / 0.3) * Math.PI) : 0;
        heroSword.rotation.set(1.2 - atk * 1.9, P.heading, 0, 'YXZ');
      }
      heroBow.visible = range.active && P.mode === 'walk';
      if (heroBow.visible) {
        var bx = Math.cos(P.heading), bz = -Math.sin(P.heading);
        heroBow.position.set(pp.x + bx * 0.3, pp.y + 1.25, pp.z + bz * 0.3);
        heroBow.rotation.set(0, P.heading, 0, 'YXZ');
      }
    }
  }

  function setNight(k) {
    var e = 0.16 * clamp(k || 0, 0, 1);
    [DENIM, TEE, JEANS, SKIN, HAIR].forEach(function (m) { m.emissive.setRGB(e, e, e * 1.25); });
  }
  function dispose() {
    if (spell.open) closeSpelling();
    if (group.parent) group.parent.remove(group);
    if (heroSword.parent) heroSword.parent.remove(heroSword);
    if (heroBow.parent) heroBow.parent.remove(heroBow);
    if (tgtRoot.parent) tgtRoot.parent.remove(tgtRoot);
  }

  var api = {
    update: update, group: group, pos: pos, center: center, headPos: headPos, bubblePos: bubblePos,
    target: target, state: S, lines: DAD_LINES, superBike: SUPER_BIKE,
    promptText: promptText, nearPlayer: nearPlayer, interact: interact,
    noSell: noSell, meleeCheck: meleeCheck, grabCheck: grabCheck, shockCheck: shockCheck,
    duelActive: function () { return duel.active; }, duelSwing: duelSwing,
    beginRescue: beginRescue,   /* RESCUE PIECE */
    beginSummon: beginSummon,   /* DADSUMMON PIECE */
    summonActive: function () { return summon.active; },
    summonPhase: function () { return summon.active ? summon.phase : null; },
    summonInfo: function () { return summonInfo; },
    summonLines: SUMMON_LINES,
    gatlingPos: function (out) { out.set(pos.x + Math.sin(heading) * 0.45, pos.y + 1.25, pos.z + Math.cos(heading) * 0.45); return out; },
    rescueActive: function () { return rescue.active; },
    rescuePhase: function () { return rescue.active ? rescue.phase : null; },
    rescueInfo: function () { return rescueInfo; },
    rescueLines: RESCUE_LINES,
    rangeActive: function () { return range.active; }, rangeHit: rangeHit, bowFire: bowFire, appendTargets: appendTargets,
    panelOpen: function () { return spell.open; }, openSpelling: openSpelling,
    registerSuperBike: function () { return registerSuperBike(ctx.rides, true); },
    setNight: setNight, dispose: dispose
  };
  target.ref = api;
  if (S.superBike) registerSuperBike(ctx.rides);
  return api;
}
