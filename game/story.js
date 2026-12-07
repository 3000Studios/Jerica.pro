/* STORY CAMPAIGN — "The Night the Lights Went Out" (JC-BUILD T4).
   The campaign is DATA on top of Train 2's mission system, exactly
   as docs/CONNECTED-CITIES.md promised: eight story missions written
   as ordinary mission defs (game/missions.js patterns), flagged
   story:true and chained with `next`. missions.js stays the engine —
   it registers these defs (registerMissionDefs), offers only the
   current chain link (the story gate below), and calls back through
   ctx.onMissionAccept / ctx.onMissionComplete so this module can
   bracket missions with cutscenes (game/cutscene.js).

   Chain shape: M1 discovery → M2–M3 investigation → M4–M5 escalation
   → the mid-arc twist (Grumble was PROTECTING the crystals — he has
   been hiding the city's shiny things all along, which is what his
   Train 2 "lost stars" really were) → M6–M7 alliance → M8 finale at
   Jerica Tower: pop Baron von Bubbles' three bubble barriers against
   the clock, then the standoff plays out in the finale cutscene
   (paint only — the Baron ends dizzy, apologises, and returns every
   crystal). PG-13, paint/darts only, nobody dies.

   Story state persists as save.story = { stage, flags, finished }
   (additive; the save key never changes). `stage` is DERIVED from
   save.missions.completed by syncStoryStage — it can never drift
   from what the player actually finished. On completion the night
   skyline permanently relights: this module owns a sparkle layer
   over the plaza rooftops + a Tower-crystal glow that only appears
   at night (graphics.js day-cycle phase) once save.story.finished
   is latched. A plaza sign by the tower steps replays any scene
   without touching progress. */

import { buildFigure } from './missions.js';

/* ---------------- the chain (registration order = chain order) -- */
export var STORY_CHAIN = [
  'story-1-dark-tower',
  'story-2-sparkle-clues',
  'story-3-bubble-chase',
  'story-4-market-crystal',
  'story-5-hidden-crystals',
  'story-6-trolls-map',
  'story-7-tower-shards',
  'story-8-bubble-barriers'
];

export var STORY_DEFS = [
  {
    id: 'story-1-dark-tower', giver: 'pippa', pattern: 'goto', story: true,
    next: 'story-2-sparkle-clues', preScene: 'intro', postScene: 'm1-end',
    title: 'The Night the Lights Went Out',
    text: 'The Tower lights are going out! Pippa saw something at the tower steps — hurry to the glowing ring!',
    target: { x: 0, z: -16, r: 3 },
    reward: 25
  },
  {
    id: 'story-2-sparkle-clues', giver: 'bibi', pattern: 'collect', story: true,
    next: 'story-3-bubble-chase', postScene: 'm2-end',
    title: 'Sparkle Clues',
    text: 'Bibi of the Funny Five found sparkle clues around the plaza. Pick up all four and piece together the trail!',
    items: [
      { x: -4, z: 16 }, { x: 22, z: -4 }, { x: -18, z: -6 }, { x: 34, z: 22 }
    ],
    pickupLabel: 'clues', pickupEmoji: '🔎', itemColor: '#7fd4ff',
    reward: 30
  },
  {
    id: 'story-3-bubble-chase', giver: 'zip', pattern: 'timed', story: true,
    next: 'story-4-market-crystal', preScene: 'm3-start', postScene: 'm3-end',
    title: 'The Bubble Chase',
    text: 'Baron\'s bubble van is fleeing east! Hop in the Turbo Jeep by the tower and hit Zip\'s rings before the bubble trail goes cold!',
    targets: [
      { x: 44, z: 0, r: 4.5 }, { x: 76, z: -30, r: 4.5 },
      { x: 76, z: 34, r: 4.5 }, { x: 10, z: -12, r: 5 }
    ],
    seconds: 200,
    reward: 45
  },
  {
    id: 'story-4-market-crystal', giver: 'marla', pattern: 'deliver', story: true,
    next: 'story-5-hidden-crystals', postScene: 'm4-end',
    title: 'The Market Crystal',
    text: 'Marla found a real sparkle crystal under her market stall — Baron dropped it! Pick it up and carry it to Sandy at Starlight Beach.',
    target: { x: 72, z: -38, r: 2.6 },
    targets: [{ x: 72, z: -38, r: 2.6 }, { x: 6, z: 61.5, r: 3 }],
    pickupText: 'pick up the wrapped sparkle crystal at the Crystal Market',
    dropText: 'carry the crystal to Sandy at Starlight Beach',
    reward: 40
  },
  {
    id: 'story-5-hidden-crystals', giver: 'sandy', pattern: 'collect', story: true,
    next: 'story-6-trolls-map', preScene: 'twist', postScene: 'm5-end',
    title: 'The Hidden Crystals',
    text: 'Someone has been hiding the beach crystals to keep them safe. Recover all five from the sand and the pier!',
    items: [
      { x: -28, z: 70 }, { x: -30, z: 90 }, { x: 14, z: 76 },
      { x: -44, z: 80 }, { x: 38, z: 66 }
    ],
    pickupLabel: 'crystals', pickupEmoji: '💎', itemColor: '#ff5da2',
    reward: 45
  },
  {
    id: 'story-6-trolls-map', giver: 'grumble', pattern: 'escort', story: true,
    next: 'story-7-tower-shards', preScene: 'm6-start', postScene: 'm6-end',
    title: 'The Troll\'s Map',
    text: 'Grumble knows every hiding spot in the city. Walk him to the tower steps so he can plan the Tower crystal\'s defences!',
    target: { x: 0, z: -16, r: 3.5 },
    escortText: 'walk Grumble to the tower steps',
    reward: 40
  },
  {
    id: 'story-7-tower-shards', giver: 'chunk', pattern: 'collect', story: true,
    next: 'story-8-bubble-barriers', postScene: 'm7-end',
    title: 'Shard Power',
    text: 'Chunk needs three humming Tower shards placed around the city — they sing near the crystal shards you\'ve been finding. Collect all three!',
    items: [
      { x: 2, z: -21 }, { x: 56, z: -14 }, { x: 42, z: 42 }
    ],
    pickupLabel: 'Tower shards', pickupEmoji: '💎', itemColor: '#ff2bd1',
    reward: 50
  },
  {
    id: 'story-8-bubble-barriers', giver: 'grumble', pattern: 'timed', story: true,
    next: null, preScene: 'm8-start', postScene: 'finale',
    title: 'Pop the Bubble Barriers!',
    text: 'Baron von Bubbles is at the Tower, hiding behind three bubble barriers! Pop every ring around the plaza before the timer runs out!',
    targets: [
      { x: 8, z: -18, r: 3 }, { x: -8, z: -18, r: 3 }, { x: 0, z: -11, r: 3 }
    ],
    seconds: 75,
    reward: 150
  }
];

/* ---------------- the scripts (cutscene.js data format) --------- */
/* voice = clip id under /assets/jerica/voice/story/<voice>.mp3,
   rendered locally with Piper (see docs/CONNECTED-CITIES.md). */
export var SCENES = {
  'intro': {
    id: 'intro', title: 'The Night the Lights Went Out',
    lines: [
      { who: 'jerica', voice: 'intro-01', line: 'Another sparkly evening in my city. Best. City. Ever.' },
      { who: 'pippa', voice: 'intro-02', line: 'Jerica! Come quick — something\'s wrong at the Tower!' },
      { who: 'jerica', voice: 'intro-03', line: 'Wrong? The Tower crystal NEVER goes wrong.' },
      { who: 'pippa', voice: 'intro-04', line: 'Look! The plaza lights are dimming, one by one. If this keeps up, the whole city goes dark!' },
      { who: 'baron', voice: 'intro-05', fx: 'pop', line: 'Ha-HA! Sparkle crystals for my bubble palace! Shine, my pretties, SHINE!' },
      { who: 'jerica', voice: 'intro-06', line: 'Baron von Bubbles?! He\'s stealing our sparkle crystals!' },
      { who: 'jerica', voice: 'intro-07', line: 'Not on my watch. Baron, I\'m coming for those crystals!' }
    ]
  },
  'm1-end': {
    id: 'm1-end', title: 'The Trail Begins',
    lines: [
      { who: 'pippa', voice: 'm1-end-01', line: 'The Tower\'s gone dim, but its big crystal is still here — he took the little ones first.' },
      { who: 'jerica', voice: 'm1-end-02', line: 'So the big crystal is his final prize.' },
      { who: 'pippa', voice: 'm1-end-03', line: 'Bibi saw something sparkly near the plaza. The Funny Five are on the case!' },
      { who: 'jerica', voice: 'm1-end-04', line: 'Then so am I. Clues first, Baron later.' }
    ]
  },
  'm2-end': {
    id: 'm2-end', title: 'Funny Five Findings',
    lines: [
      { who: 'bibi', voice: 'm2-end-01', line: 'Four clues! Bubble footprints, a bubble wand, and SO much glitter.' },
      { who: 'zip', voice: 'm2-end-02', line: 'The trail heads EAST. Crystal Shopping District. Zoom zoom!' },
      { who: 'jerica', voice: 'm2-end-03', line: 'And these sparkles match the Tower crystal exactly.' },
      { who: 'bibi', voice: 'm2-end-04', line: 'Baron\'s bubble van left bubble tracks all down the road!' },
      { who: 'jerica', voice: 'm2-end-05', line: 'Then we follow the bubbles. Funny Five, keep your eyes open!' }
    ]
  },
  'm3-start': {
    id: 'm3-start', title: 'Wheels Up',
    lines: [
      { who: 'zip', voice: 'm3-start-01', line: 'My tour rings are still glowing — use them as your chase route!' },
      { who: 'jerica', voice: 'm3-start-02', line: 'Jeep time. Nobody out-drives the Turbo Jeep!' },
      { who: 'zip', voice: 'm3-start-03', line: 'Hit every ring before the trail goes cold. GO!' }
    ]
  },
  'm3-end': {
    id: 'm3-end', title: 'Bubbled',
    lines: [
      { who: 'jerica', voice: 'm3-end-01', line: 'The bubble trail ends at the Crystal Market. He was HERE.' },
      { who: 'marla', voice: 'm3-end-02', line: 'He bubble-rushed my market and dropped something sparkly under my stall!' },
      { who: 'jerica', voice: 'm3-end-03', line: 'A real sparkle crystal. Marla — I\'ll get it somewhere safe. Sandy at the beach will guard it.' }
    ]
  },
  'm4-end': {
    id: 'm4-end', title: 'The Dimming Shore',
    lines: [
      { who: 'sandy', voice: 'm4-end-01', line: 'A real sparkle crystal! Marla found it under her stall?' },
      { who: 'jerica', voice: 'm4-end-02', line: 'Baron dropped it fleeing the market. Sandy — the pier light just flickered.' },
      { who: 'sandy', voice: 'm4-end-03', line: 'The beach lights are dimming too. And look — bubble foam on the sand.' },
      { who: 'jerica', voice: 'm4-end-04', line: 'He\'s coming for the beach crystals next. We have to find them first!' }
    ]
  },
  'twist': {
    id: 'twist', title: 'The Troll\'s Secret',
    lines: [
      { who: 'sandy', voice: 'twist-01', line: 'Someone keeps moving the beach crystals at night. We never see who.' },
      { who: 'grumble', voice: 'twist-02', line: 'GRR. Stop digging around, sparkle girl.' },
      { who: 'jerica', voice: 'twist-03', line: 'GRUMBLE?! You\'ve been taking the beach crystals?!' },
      { who: 'grumble', voice: 'twist-04', line: 'TAKING? Hiding! I hide them! Big bubble bully can\'t steal what he can\'t find!' },
      { who: 'jerica', voice: 'twist-05', line: 'You were PROTECTING them… like your \'lost stars\' in the plaza!' },
      { who: 'grumble', voice: 'twist-06', line: 'Hmph. Stars, crystals — I hide the shiny things. It\'s what a troll does.' },
      { who: 'sandy', voice: 'twist-07', line: 'Then help us, Grumble. Show Jerica where the rest are hidden!' },
      { who: 'grumble', voice: 'twist-08', line: '…Fine. But I grumble the whole time.' }
    ]
  },
  'm5-end': {
    id: 'm5-end', title: 'Alliance',
    lines: [
      { who: 'grumble', voice: 'm5-end-01', line: 'That\'s all of them. Every crystal I hid, safe.' },
      { who: 'jerica', voice: 'm5-end-02', line: 'With these back, the beach lights come home. Thank you, Grumble.' },
      { who: 'grumble', voice: 'm5-end-03', line: 'Don\'t thank me. Help me save the BIG one. Tower crystal\'s next.' },
      { who: 'jerica', voice: 'm5-end-04', line: 'Deal. Funny Five, Grumble, everybody — we defend the Tower!' }
    ]
  },
  'm6-start': {
    id: 'm6-start', title: 'The Troll\'s Map',
    lines: [
      { who: 'grumble', voice: 'm6-start-01', line: 'I know every hiding spot in this city. The Tower crystal needs all of them.' },
      { who: 'jerica', voice: 'm6-start-02', line: 'Walk with me to the Tower, Grumble. Show me the map in that grumbly head.' }
    ]
  },
  'm6-end': {
    id: 'm6-end', title: 'At the Tower',
    lines: [
      { who: 'grumble', voice: 'm6-end-01', line: 'Here. If the little crystals ring the Tower, the big one stays lit.' },
      { who: 'jerica', voice: 'm6-end-02', line: 'Chunk! We need Tower shards — the humming kind — placed around the plaza!' },
      { who: 'grumble', voice: 'm6-end-03', line: 'And hurry. I smell bubbles.' }
    ]
  },
  'm7-end': {
    id: 'm7-end', title: 'The Ring of Light',
    lines: [
      { who: 'chunk', voice: 'm7-end-01', line: 'Shards placed! The plaza is humming like a happy fridge!' },
      { who: 'jerica', voice: 'm7-end-02', line: 'The ring is set. Now we wait for—' },
      { who: 'baron', voice: 'm7-end-03', fx: 'pop', line: 'DID SOMEONE SAY… SPARKLES?!' },
      { who: 'jerica', voice: 'm7-end-04', line: 'Baron. Right on cue. Everybody — paint at the ready!' }
    ]
  },
  'm8-start': {
    id: 'm8-start', title: 'Baron von Bubbles',
    lines: [
      { who: 'baron', voice: 'm8-start-01', line: 'Jerica! Stand aside. That Tower crystal will power my bubble palace FOREVER!' },
      { who: 'jerica', voice: 'm8-start-02', line: 'Over my watch, Baron. The crystals belong to the city!' },
      { who: 'baron', voice: 'm8-start-03', fx: 'pop', line: 'Then face my BUBBLE BARRIERS! Pop them if you can, little sparkle!' },
      { who: 'grumble', voice: 'm8-start-04', line: 'Pop his bubbles, kid. We believe in you. Grr. That was sincere.' }
    ]
  },
  'finale': {
    id: 'finale', title: 'The Lights Come Home',
    lines: [
      { who: 'baron', voice: 'finale-01', fx: 'dizzy', line: 'My barriers! My beautiful bubbles! Whoa… whoa… so dizzy…' },
      { who: 'jerica', voice: 'finale-02', fx: 'splat', line: 'Gotcha! Paint wins again, Baron.' },
      { who: 'baron', voice: 'finale-03', line: 'Ugh… I only wanted my palace to sparkle like your city does…' },
      { who: 'jerica', voice: 'finale-04', line: 'Baron… you could have just ASKED to visit.' },
      { who: 'baron', voice: 'finale-05', line: 'I… I\'m sorry, Jerica. Truly. Here — every crystal I took. All of them.' },
      { who: 'grumble', voice: 'finale-06', line: 'Hmph. Even bullies can learn. Eventually.' },
      { who: 'dad', voice: 'finale-07', line: 'Did somebody order a light show? Because WOW, look at that Tower!' },
      { who: 'jerica', voice: 'finale-08', fx: 'flare', line: 'The crystals are home. The city lights up — and it stays lit.' },
      { who: 'jerica', voice: 'finale-09', line: 'Best. City. Ever. Thanks for saving it with me!' }
    ]
  }
};

/* Replay order for the plaza sign: every scene, in story order. */
export var SCENE_ORDER = [
  'intro', 'm1-end', 'm2-end', 'm3-start', 'm3-end', 'm4-end',
  'twist', 'm5-end', 'm6-start', 'm6-end', 'm7-end', 'm8-start', 'finale'
];

export function storyDefById(id) {
  for (var i = 0; i < STORY_DEFS.length; i++) if (STORY_DEFS[i].id === id) return STORY_DEFS[i];
  return null;
}

export function sceneById(id) { return SCENES[id] || null; }

/* ---------------- save: save.story (additive, derived stage) ---- */
export function ensureStorySave(save) {
  if (!save || typeof save !== 'object') return { stage: 0, flags: {}, finished: false };
  if (!save.story || typeof save.story !== 'object') save.story = { stage: 0, flags: {}, finished: false };
  var st = save.story;
  if (typeof st.stage !== 'number' || isNaN(st.stage) || st.stage < 0) st.stage = 0;
  if (st.stage > STORY_CHAIN.length) st.stage = STORY_CHAIN.length;
  if (!st.flags || typeof st.flags !== 'object') st.flags = {};
  if (typeof st.finished !== 'boolean') st.finished = false;
  return st;
}

/* stage = how many chain links, in order, are in missions.completed.
   Derived, never incremented by hand — reloads and legacy saves land
   exactly where the player's completions say they should. */
export function syncStoryStage(save) {
  var st = ensureStorySave(save);
  var done = (save.missions && Array.isArray(save.missions.completed)) ? save.missions.completed : [];
  var stage = 0;
  while (stage < STORY_CHAIN.length && done.indexOf(STORY_CHAIN[stage]) >= 0) stage += 1;
  st.stage = stage;
  st.finished = stage >= STORY_CHAIN.length;
  return st;
}

/* The missions.js story gate: a story def is offerable only when it
   is the chain's current link and the campaign isn't finished. */
export function storyGate(def, save) {
  if (!def || !def.story || !save) return false;
  var st = syncStoryStage(save);
  if (st.finished) return false;
  return STORY_CHAIN[st.stage] === def.id;
}

/* Is it night in the day cycle? t in [0,1): 0 = deep night,
   0.5 = midday (graphics.js dayCycleState). Pure — unit-tested. */
export function isNightPhase(t) {
  if (typeof t !== 'number' || isNaN(t)) return false;
  var x = ((t % 1) + 1) % 1;
  return x < 0.16 || x > 0.9;
}

function noopApi() {
  return {
    update: function () {},
    get state() { return { stage: 0, finished: false, scenes: 0 }; },
    defs: STORY_DEFS, scenes: SCENES,
    dispose: function () {}
  };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.THREE || !ctx.G) return noopApi();
    var T = ctx.THREE, G = ctx.G, save = ctx.save || {};
    var st = syncStoryStage(save);
    var scene3 = G.scene || null;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;

    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }
    function say(msg, ms) { try { if (ctx.toast) ctx.toast(msg, ms); } catch (e) {} }
    function persist() { try { if (ctx.persist) ctx.persist(); } catch (e) {} }
    function playerPos() {
      return G.player ? { x: G.player.x, z: G.player.z, y: G.player.y || 0 } : { x: 0, z: 24, y: 0 };
    }
    function dist(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
    function playScene(id) {
      var sc = sceneById(id);
      var cs = ctx.cutscene || (ctx.modules && ctx.modules.cutscene);
      if (sc && cs && typeof cs.play === 'function') return cs.play(sc);
      return false;
    }

    /* --- mission hooks (missions.js calls these on the shared ctx) --- */
    ctx.onMissionAccept = function (def) {
      if (!def || !def.story) return;
      syncStoryStage(save); persist();
      if (def.preScene && !st.flags['pre-' + def.id]) {
        st.flags['pre-' + def.id] = true; persist();
        playScene(def.preScene);
      }
    };
    ctx.onMissionComplete = function (def) {
      if (!def || !def.story) return;
      var wasFinished = st.finished;
      syncStoryStage(save);
      if (st.finished && !wasFinished) {
        st.flags.finishedAt = Date.now();
        say('🌟 STORY COMPLETE: "The Night the Lights Went Out" — the skyline relights for good! Replay any scene at the plaza sign.', 8000);
      }
      persist();
      if (def.postScene) playScene(def.postScene);
    };

    /* --- finale dressing: the Baron + his bubble barriers (M8) --- */
    var baronFig = null, bubbles = [];
    try {
      if (scene3) {
        baronFig = buildFigure(T, { name: 'Baron von Bubbles', color: '#5a3fae', hair: '#cfd8ff', h: 1.5 });
        baronFig.position.set(3.5, 0, -21.5);
        baronFig.rotation.y = Math.PI; /* face the plaza */
        baronFig.visible = false;
        baronFig.name = 'story-baron';
        scene3.add(baronFig);
        var m8 = storyDefById('story-8-bubble-barriers');
        (m8.targets || []).forEach(function (tg, i) {
          var b = new T.Mesh(new T.SphereGeometry(1.5, 18, 14),
            new T.MeshStandardMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.1, emissive: 0x2a4a7a, emissiveIntensity: 0.6 }));
          b.position.set(tg.x, 1.5, tg.z);
          b.visible = false;
          b.name = 'story-bubble-' + i;
          scene3.add(b);
          bubbles.push(b);
        });
      }
    } catch (e) { baronFig = null; bubbles = []; }

    /* --- the relit skyline: sparkle layer + Tower glow (finale) --- */
    var sparkles = null, sparkleMat = null;
    try {
      if (scene3) {
        sparkles = new T.Group();
        sparkles.name = 'story-skyline-sparkle';
        sparkleMat = new T.MeshBasicMaterial({ color: 0xffd9f2, transparent: true, opacity: 0.9, fog: false });
        var spots = [
          [0, 60, -34], [-24, 28, -20], [28, 20, -18], [-28, 24, -40], [30, 26, -38],
          [-26, 14, 14], [36, 22, 2], [-38, 18, -4], [-28, 16, 26], [13, 3, -16],
          [-13, 3, -16], [76, 10, -30], [76, 10, 30], [-30, 6, 57], [40, 6, 44]
        ];
        spots.forEach(function (s, i) {
          var m = new T.Mesh(new T.OctahedronGeometry(i === 0 ? 1.6 : 0.55), sparkleMat);
          m.position.set(s[0], s[1], s[2]);
          m.name = 'story-sparkle-' + i;
          sparkles.add(m);
        });
        sparkles.visible = false;
        scene3.add(sparkles);
      }
    } catch (e) { sparkles = null; }
    var crystalGlowOn = false, crystalBase = null;
    function towerCrystal() {
      try { return scene3 && scene3.getObjectByName ? scene3.getObjectByName('tower-crystal') : null; } catch (e) { return null; }
    }
    function setCrystalGlow(on) {
      var c = towerCrystal();
      if (!c || !c.material) return;
      if (crystalBase == null && typeof c.material.emissiveIntensity === 'number') crystalBase = c.material.emissiveIntensity;
      if (crystalBase == null) return;
      try { c.material.emissiveIntensity = on ? crystalBase + 1.4 : crystalBase; } catch (e) {}
      crystalGlowOn = on;
    }

    /* --- "The End" replay sign by the tower steps --- */
    var SIGN = { x: 5.5, z: -12.5 };
    var promptEl = null;
    try {
      if (scene3) {
        var sign = new T.Group();
        sign.name = 'story-replay-sign';
        var post = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 1.5, 8),
          new T.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.9 }));
        post.position.y = 0.75; post.castShadow = true; sign.add(post);
        if (hasDom) {
          var cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
          var c2 = cv.getContext('2d');
          c2.fillStyle = '#101830'; c2.fillRect(0, 0, 256, 96);
          c2.font = '900 30px system-ui, sans-serif'; c2.textAlign = 'center';
          c2.fillStyle = '#ff5da2'; c2.fillText('🎬 THE END', 128, 40);
          c2.fillStyle = '#ffffff'; c2.font = '700 20px system-ui, sans-serif';
          c2.fillText('replay the story', 128, 72);
          var tex = new T.CanvasTexture(cv);
          if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
          var board = new T.Mesh(new T.PlaneGeometry(1.9, 0.71),
            new T.MeshBasicMaterial({ map: tex, transparent: false, fog: false, side: T.DoubleSide }));
          board.position.y = 1.55;
          sign.add(board);
        }
        sign.position.set(SIGN.x, 0, SIGN.z);
        sign.rotation.y = Math.PI; /* face the plaza spawn side */
        scene3.add(sign);
      }
    } catch (e) { /* the sign is a bonus */ }
    if (hasDom) {
      try {
        promptEl = document.createElement('div');
        promptEl.id = 'storyPrompt';
        promptEl.style.cssText = 'position:fixed;left:50%;bottom:196px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.88);color:#fff;border:1px solid #ff5da2;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
        document.body.appendChild(promptEl);
      } catch (e) { promptEl = null; }
    }

    var S = { age: 0, replayIdx: 0, lastStage: -1, bubbleStage: 0 };

    function step(dt) {
      S.age += dt;
      var pp = playerPos();
      var missionsApi = (ctx.modules && ctx.modules.missions) || ctx.missions || null;
      var mState = null;
      try { mState = missionsApi ? missionsApi.state : null; } catch (e) { mState = null; }

      /* M8 dressing: Baron + barriers track the live mission state */
      var m8Active = !!(mState && mState.active === 'story-8-bubble-barriers');
      if (baronFig) {
        baronFig.visible = m8Active;
        if (m8Active) baronFig.position.y = Math.abs(Math.sin(S.age * 2.2)) * 0.04;
      }
      var stage = mState && mState.progress ? (mState.progress.stage || 0) : 0;
      bubbles.forEach(function (b, i) {
        var show = m8Active && stage <= i;
        if (b.visible && !show && m8Active) play('poof'); /* popped! */
        b.visible = show;
        if (show) { var s = 1 + Math.sin(S.age * 3 + i * 2) * 0.05; b.scale.set(s, s, s); }
      });
      S.bubbleStage = stage;

      /* finale consequence: the relit skyline, latched by the save */
      var night = false;
      try {
        var gfx = ctx.graphics || (ctx.modules && ctx.modules.graphics);
        if (gfx && typeof gfx.getDayTime === 'function') night = isNightPhase(gfx.getDayTime());
      } catch (e) { night = false; }
      var lit = !!(st.finished && night);
      if (sparkles) {
        sparkles.visible = lit;
        if (lit) {
          sparkles.children.forEach(function (m, i) { m.rotation.y += dt * (0.6 + (i % 3) * 0.3); });
          if (sparkleMat) sparkleMat.opacity = 0.65 + Math.sin(S.age * 2.4) * 0.3;
        }
      }
      if (lit !== crystalGlowOn) setCrystalGlow(lit);

      /* replay sign prompt */
      var cs = ctx.cutscene || (ctx.modules && ctx.modules.cutscene);
      var scenePlaying = false;
      try { scenePlaying = !!(cs && cs.state && cs.state.playing); } catch (e) {}
      var nearSign = dist(pp.x, pp.z, SIGN.x, SIGN.z) <= 3 && st.stage > 0 && !scenePlaying;
      if (promptEl) {
        if (nearSign) {
          var sc = sceneById(SCENE_ORDER[S.replayIdx % SCENE_ORDER.length]);
          promptEl.textContent = '🎬 Replay story scene: "' + (sc ? sc.title : '') + '" — press E / tap USE';
          promptEl.style.display = 'block';
        } else promptEl.style.display = 'none';
      }
      if (nearSign) {
        var input = (G.input && G.input.state) || null;
        if (input && input.interact) {
          input.interact = false;
          var id = SCENE_ORDER[S.replayIdx % SCENE_ORDER.length];
          S.replayIdx += 1;
          if (!playScene(id)) say('🎬 That scene is not available right now.', 3000);
        }
      }
    }
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      update: step,
      get state() {
        return { stage: st.stage, finished: st.finished, scenes: SCENE_ORDER.length };
      },
      defs: STORY_DEFS,
      scenes: SCENES,
      dispose: function () {
        try {
          if (baronFig && scene3) scene3.remove(baronFig);
          bubbles.forEach(function (b) { if (scene3) scene3.remove(b); });
          if (sparkles && scene3) scene3.remove(sparkles);
          if (crystalGlowOn) setCrystalGlow(false);
          if (promptEl && promptEl.parentNode) promptEl.parentNode.removeChild(promptEl);
          if (ctx.onMissionAccept) ctx.onMissionAccept = null;
          if (ctx.onMissionComplete) ctx.onMissionComplete = null;
        } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[story] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
