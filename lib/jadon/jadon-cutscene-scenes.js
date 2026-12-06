/* Jadon's City: cutscene CONTENT (Piece: CUTSCENES).
   Every scene script for the engine in jadon-cutscene.js lives here, as data:
   mission intros/outros for the 6 starter missions, plus the cool-moment
   one-shot definitions (MOMENT_DEFS). Lines are funny, PG-13, and reuse the
   missions' own brief/wrap text (passed in on the mission def) wherever the
   game already had the perfect line, so the film and the game never drift.

   Cast roles used by the scripts: 'player' (built into the engine), 'giver',
   'bad', 'bad2' (Mission 2's second twin), 'point' (a fixed spot, moments).
   Speaker names/voices for mission actors ride on the actors themselves
   (the missions module's GIVERS/BAD maps); 'dad' lines carry their own. */

var JADON_LINE = { kind: 'kid', pitch: 1.3, rate: 1.05 };
var DAD_LINE = { kind: 'man', pitch: 0.8, rate: 0.95 };

/* shot helpers — keep the scripts below readable */
function sph(at, a, r, h, look, extra) {
  var cam = { mode: 'sph', at: at, a: a, r: r, h: h, look: look || at, lookH: 1.35 };
  if (extra) for (var k in extra) cam[k] = extra[k];
  return cam;
}
function shot(dur, cam, extra) {
  var s = { dur: dur, cam: cam };
  if (extra) for (var k in extra) s[k] = extra[k];
  return s;
}
function line(who, text, voice) { return { who: who, text: text, voice: voice }; }

/* The standard 3-beat intro shape: the bad guy's scheme, the giver's brief
   (the game's own words), then the hero shot with the plan. Missions with a
   quirk (a second twin, a villain who lives in a van) override below.

   SOUND DESIGN (SOUND piece): every shot carries timed cues (engine field
   `cues: [atSec, name, vol, pitch?]`) and a radio duck level. Intros: the
   camera sweep whooshes in, the scheme reveal earns a crowd gasp over a
   deep duck, the hero shot pops. Outros run over the pack's dance-beat
   bed with the radio half-ducked: the villain gets a sad trombone and a
   sniffle, the celebration gets a real crowd cheer + the win sting. */
function stdIntro(def, schemeLine) {
  return { shots: [
    shot(3.4, sph('bad', [2.4, 1.5], [8, 6], [2.6, 1.8], 'bad'),
      { line: line('bad', schemeLine), do: [['bad', 'pose', 'wave', true]],
        duck: 0.15, cues: [[0, 'whoosh', 0.22], [0.9, 'gasp', 0.5]] }),
    shot(3.6, sph('giver', [-0.6, 0.4], [6.5, 5], [2.0, 1.6], 'giver'),
      { line: line('giver', def.brief[0]), do: [['giver', 'face', 'player'], ['player', 'face', 'giver']],
        duck: 0.3, cues: [[0, 'whoosh', 0.18]] }),
    shot(3.4, sph('player', [2.8, 1.9], [6, 4.2], [1.9, 1.5], 'player'),
      { line: line('giver', def.brief[1]), do: [['player', 'face', 'bad']],
        duck: 0.3, cues: [[0, 'whoosh', 0.18], [0.4, 'pop', 0.5]] })
  ] };
}
function stdOutro(def, badExtra, giverLine) {
  return { bed: { loop: 'beat', vol: 0.3 }, duck: 0.45, shots: [
    shot(3.2, sph('bad', [1.2, 0.4], [6.5, 5], [2.0, 1.5], 'bad'),
      { line: line('bad', def.wrap), cues: [[0.25, 'lose', 0.35, 0.9]] }),
    shot(3.0, sph('bad', [0.4, -0.5], [5, 4.2], [1.6, 1.4], 'bad'),
      { line: line('bad', badExtra), cues: [[0.3, 'sob', 0.3]] }),
    shot(3.4, sph('player', [-1.8, -0.9], [6, 4.4], [2.0, 1.6], 'player'),
      { line: line('giver', giverLine), do: [['player', 'pose', 'celebrate', true], ['giver', 'pose', 'wave', true]],
        duck: 0.55, cues: [[0.1, 'cheer', 0.7], [0.5, 'win', 0.5]] })
  ] };
}

export var MISSION_SCENES = {
  mission1: {   /* Peel Out! — Rosa / Slippery Pete */
    intro: function (def) { return stdIntro(def, 'Peels OUT, dignity IN! Nobody crosses my plaza without doing the banana dance!'); },
    outro: function (def) { return stdOutro(def, 'My own peels... my only weakness... and also stairs.', 'Grazie, Jadon! The plaza is a plaza again — everybody walk NORMAL, please!'); }
  },
  mission2: {   /* Sign Language — Bea / Mop & Top */
    intro: function (def) {
      return { shots: [
        shot(3.2, sph('bad', [2.2, 1.4], [7.5, 5.5], [2.2, 1.7], 'bad'),
          { line: line('bad', 'Left sign, right sign... EVERY sign gets a brand-new home!'), do: [['bad', 'face', 'bad2'], ['bad2', 'face', 'bad']],
            duck: 0.15, cues: [[0, 'whoosh', 0.22], [0.9, 'gasp', 0.5]] }),
        shot(3.2, sph('bad2', [1.4, 0.6], [7, 5.2], [2.0, 1.6], 'bad2'),
          { line: line('bad2', 'The bus stop had it coming. It knows what it did.'), do: [['bad2', 'pose', 'wave', true]],
            duck: 0.2, cues: [[0, 'whoosh', 0.18], [0.5, 'pop', 0.45]] }),
        shot(3.6, sph('giver', [-0.6, 0.4], [6.5, 5], [2.0, 1.6], 'giver'),
          { line: line('giver', def.brief[0]), do: [['giver', 'face', 'player'], ['player', 'face', 'giver']],
            duck: 0.3, cues: [[0, 'whoosh', 0.18]] }),
        shot(3.4, sph('player', [2.8, 1.9], [6, 4.2], [1.9, 1.5], 'player'),
          { line: line('giver', def.brief[1]), do: [['player', 'face', 'bad']],
            duck: 0.3, cues: [[0, 'whoosh', 0.18], [0.4, 'pop', 0.5]] })
      ] };
    },
    outro: function (def) {
      return { bed: { loop: 'beat', vol: 0.3 }, duck: 0.45, shots: [
        shot(3.2, sph('bad', [1.2, 0.4], [6.5, 5], [2.0, 1.5], 'bad'),
          { line: line('bad', def.wrap), do: [['bad', 'face', 'bad2']], cues: [[0.25, 'lose', 0.35, 0.9]] }),
        shot(3.0, sph('bad2', [0.6, -0.3], [6, 4.6], [1.9, 1.5], 'bad2'),
          { line: line('bad2', 'He means BOTH of us. Probably. Wait — which one am I again?'), cues: [[0.3, 'sob', 0.3]] }),
        shot(3.4, sph('player', [-1.8, -0.9], [6, 4.4], [2.0, 1.6], 'player'),
          { line: line('giver', 'Every sign is home, and the MOON is back in the sky where it belongs.'), do: [['player', 'pose', 'celebrate', true], ['giver', 'pose', 'wave', true]],
            duck: 0.55, cues: [[0.1, 'cheer', 0.7], [0.5, 'win', 0.5]] })
      ] };
    }
  },
  mission3: {   /* Confetti Emergency — Mayor Marbles / Captain Confetti */
    intro: function (def) { return stdIntro(def, 'A parade is just litter that BELIEVES in itself!'); },
    outro: function (def) { return stdOutro(def, 'Tell the fountain... it sparkles now. Like my soul USED to.', 'My hat is confetti-free. A mayoral miracle, Jadon.'); }
  },
  mission4: {   /* Turn It DOWN — Ada / DJ Feedback (his actor hides in the van
                   until it stops, so the intro hears him before it sees him) */
    intro: function (def) {
      return { shots: [
        shot(3.4, sph('giver', [2.4, 1.5], [8, 6], [2.6, 1.8], 'giver'),
          { line: { who: 'bad', name: 'DJ Feedback (booming from his van)', text: 'ONE NOTE. INFINITE ENCORE. YOU ARE WELCOME.', voice: { kind: 'man', pitch: 1.0, rate: 1.05 } },
            duck: 0.12, cues: [[0, 'boom', 0.3, 0.8], [0.15, 'pop', 0.4], [0.7, 'gasp', 0.45]] }),
        shot(3.6, sph('giver', [-0.6, 0.4], [6.5, 5], [2.0, 1.6], 'giver'),
          { line: line('giver', def.brief[0]), do: [['giver', 'face', 'player'], ['player', 'face', 'giver']],
            duck: 0.3, cues: [[0, 'whoosh', 0.18]] }),
        shot(3.4, sph('player', [2.8, 1.9], [6, 4.2], [1.9, 1.5], 'player'),
          { line: line('giver', def.brief[1]), do: [['player', 'face', 'giver']],
            duck: 0.3, cues: [[0, 'whoosh', 0.18], [0.4, 'pop', 0.5]] })
      ] };
    },
    outro: function (def) { return stdOutro(def, 'City Talk 101, huh? Traffic and weather. ...I can work with that.', 'Hear that, Jadon? Nothing. Beautiful, beautiful nothing.'); }
  },
  mission5: {   /* The Pickle Cat Burglar — Mo / Picklepants */
    intro: function (def) { return stdIntro(def, 'Every hubcap in the city. MINE. A dragon needs her treasure.'); },
    outro: function (def) { return stdOutro(def, '(snore) ...five more minutes... the hubcaps are safe...', 'Hubcaps back, cat napped. Perfect ending, kid.'); }
  },
  mission6: {   /* Bubble Trouble — Mayor Marbles / Baron von Bubbles */
    intro: function (def) { return stdIntro(def, 'Bubble Day is EVERY day when I am in charge! Which is always!'); },
    outro: function (def) { return stdOutro(def, 'A baron never surrenders. He merely... becomes foam.', 'Bubble Day is now OFFICIAL, Jadon. The fountain has earned it.'); }
  },
  /* ================= CONTENT2: missions 7-12 =================
     Cast note for the integrator: the host glue's CINE_NAMES map (cutscenes
     piece, jadon-city.js) needs three new entries — nina: 'Mail Carrier
     Nina', bandit: 'Bandit the Raccoon', noodler: 'Stan the Night Noodler'.
     Until then those actors caption under their raw ids. */
  mission7: {   /* Rocket's Super Sniffer — Bea / Bandit (Rocket co-stars) */
    intro: function (def) {
      return { shots: [
        shot(3.4, sph('bad', [2.4, 1.5], [8, 6], [2.6, 1.8], 'bad'),
          { line: line('bad', 'The park is a buffet and I am the guest of honour. Nobody suspects the tail.'), do: [['bad', 'pose', 'wave', true]] }),
        shot(3.6, sph('giver', [-0.6, 0.4], [6.5, 5], [2.0, 1.6], 'giver'),
          { line: line('giver', def.brief[0]), do: [['giver', 'face', 'player'], ['player', 'face', 'giver']] }),
        shot(3.4, sph('player', [2.8, 1.9], [6, 4.2], [1.9, 1.5], 'player'),
          { line: { who: 'giver', name: 'Rocket', text: '(determined sniffing) ...oh, he has the scent. He ALWAYS has the scent.', voice: JADON_LINE }, sfx: ['bark', 0.5], do: [['player', 'face', 'bad']] })
      ] };
    },
    outro: function (def) { return stdOutro(def, 'And I would do it again! ...After a bath. And a nap. And maybe one sandwich.', 'Rocket is officially the best nose in the city. The trophy is a biscuit. He ate the trophy.'); }
  },
  mission8: {   /* Parade Day Panic! — Mayor Marbles / Captain Confetti */
    intro: function (def) { return stdIntro(def, 'A parade without confetti is just traffic with drums!'); },
    outro: function (def) { return stdOutro(def, 'Frame the peels. All of them. Art belongs in a museum and on roads.', 'THE PARADE IS SAVED! I am putting that on a plaque. The plaque will also be saved.'); }
  },
  mission9: {   /* The Great Lost-and-Found — Nina / the Muddle Twins */
    intro: function (def) { return stdIntro(def, 'We delivered them to the concept of the houses. Concepts are very big right now.'); },
    outro: function (def) { return stdOutro(def, 'Five parcels, zero concepts. Our helping career is over.', 'Every parcel home! Jadon, you are officially my favourite route.'); }
  },
  mission10: {   /* Bubble Grand Prix — Mo / Baron von Bubbles */
    intro: function (def) { return stdIntro(def, 'Wheels are a fad. Bubbles are forever. RACE ME, GROUND CHILD.'); },
    outro: function (def) { return stdOutro(def, 'Rematch. Double or bubbles.', 'HA! Soap loses, wheels win! Somebody write that on the garage wall!'); }
  },
  mission11: {   /* Night Shift — Ada / Stan the Night Noodler */
    intro: function (def) { return stdIntro(def, '...ding... (a sleep-triangle solo, performed entirely unconsciously)...'); },
    outro: function (def) { return stdOutro(def, 'Tell the triangle... it played beautifully tonight...', 'Stan is home, the light is calm, and so am I. Thank you, Jadon.'); }
  },
  mission12: {   /* Rooftop Rescue — the Librarian / Biscuit (no villain: the
                   villain is HEIGHTS). Custom shape: no 'bad' in the cast. */
    intro: function (def) {
      return { shots: [
        shot(3.6, sph('giver', [-0.6, 0.4], [6.5, 5], [2.0, 1.6], 'giver'),
          { line: line('giver', def.brief[0]), do: [['giver', 'face', 'player'], ['player', 'face', 'giver']] }),
        shot(3.4, sph('player', [2.8, 1.9], [6, 4.2], [1.9, 1.5], 'player'),
          { line: line('giver', def.brief[1]), do: [['player', 'pose', 'wave', true]] }),
        shot(3.0, sph('player', [0.6, 2.6], [7, 5], [3.2, 2.4], 'player'),
          { line: { who: 'player', name: 'Biscuit (from the roof)', text: '(a tiny, extremely unbothered meow)', voice: JADON_LINE } })
      ] };
    },
    outro: function (def) {
      return { shots: [
        shot(3.4, sph('giver', [1.2, 0.4], [6, 4.6], [2.0, 1.5], 'giver'),
          { line: line('giver', def.wrap) }),
        shot(3.4, sph('player', [-1.8, -0.9], [6, 4.4], [2.0, 1.6], 'player'),
          { line: { who: 'giver', name: 'Biscuit', text: '(tiny, smug purring — she regrets nothing)', voice: JADON_LINE }, do: [['player', 'pose', 'celebrate', true], ['giver', 'pose', 'wave', true]] })
      ] };
    }
  }
};

/* ---------------- cool moments ----------------
   build(data, api) -> { script, cast }. The engine gates them: `once`
   moments persist in the save (save.data.cine.seen), `cooldown` is engine
   clock seconds between firings, and a moment never interrupts a scene. */
export var MOMENT_DEFS = {
  /* Grumble's throw is already a flight — the film just chases it. The shot
     runs until the trollFlight predicate drops (the landing), then a short
     orbit sticks the landing. */
  trollThrow: {
    build: function () {
      return { script: { shots: [
        shot(9, { mode: 'chase', at: 'player', r: 8, h: 3.4 },
          { ease: 'lin', until: 'trollFlight', maxDur: 9,
            cues: [[0, 'whoosh', 0.5], [1.1, 'laugh', 0.5, 1.25]] }),
        shot(1.8, sph('player', [0.2, 1.4], [6.5, 5], [2.2, 1.6], 'player'),
          { line: line('player', '...I can see my house from up there. Worth it.', JADON_LINE),
            cues: [[0.05, 'cheer', 0.45]] })
      ] }, cast: {} };
    }
  },
  /* Body-slamming someone onto a car (melee piece fires this with the car's
     position): a half-second of slow motion on the impact orbit, then the
     pull-back. 75 s cooldown — slams stay special. */
  carSlam: {
    cooldown: 75,
    build: function (data) {
      var p = { x: data.x || 0, y: data.y || 0, z: data.z || 0 };
      return { script: { shots: [
        shot(1.15, sph('point', [0.4, 1.15], [5.5, 4.0], [1.7, 1.1], 'point', { lookH: 0.7 }),
          { slow: 0.3, slowDur: 0.55, shake: 0.5, ease: 'out',
            cues: [[0, 'boom', 0.4, 0.7]] }),
        shot(1.7, sph('point', [1.15, 2.0], [4.0, 7.5], [1.1, 2.6], 'point', { lookH: 0.9 }),
          { line: line('player', 'Car: dented. Alarm: furious. Me: awesome.', JADON_LINE),
            cues: [[0.2, 'pop', 0.4]] })
      ] }, cast: { point: { pos: p, h: 1.1, name: '' } } };
    }
  },
  /* Dad-ladder unlocks (the dad piece fires these through opts.onUnlock). */
  unlockBB: {
    once: true,
    build: function () {
      return { script: { shots: [
        shot(3.2, sph('player', [-0.8, 0.5], [6, 3.6], [2.0, 1.5], 'player'),
          { line: { who: 'dad', name: 'Dad', text: 'You out-shot me fair and square, kid.', voice: DAD_LINE },
            cues: [[0.15, 'gem', 0.5]] }),
        shot(3.4, sph('player', [0.5, 1.3], [3.6, 3.0], [1.5, 1.4], 'player'),
          { line: { who: 'dad', name: 'Dad', text: 'The SUPER BB BLASTER is yours. Full auto. Use it silly.', voice: DAD_LINE },
            do: [['player', 'pose', 'celebrate', true]], sfx: ['jingle', 0.6], cues: [[0.3, 'gem', 0.4], [0.9, 'cheer', 0.4]] })
      ] }, cast: {} };
    }
  },
  unlockBike: {
    once: true,
    build: function () {
      return { script: { shots: [
        shot(3.2, sph('player', [-0.8, 0.5], [6, 3.6], [2.0, 1.5], 'player'),
          { line: { who: 'dad', name: 'Dad', text: 'B-E-A-utiful spelling, champ.', voice: DAD_LINE },
            cues: [[0.15, 'gem', 0.5]] }),
        shot(3.4, sph('player', [0.5, 1.3], [3.6, 3.0], [1.5, 1.4], 'player'),
          { line: { who: 'dad', name: 'Dad', text: 'The SUPER BIKE is yours — fastest thing on two wheels.', voice: DAD_LINE },
            do: [['player', 'pose', 'celebrate', true]], sfx: ['jingle', 0.6], cues: [[0.3, 'gem', 0.4], [0.9, 'cheer', 0.4]] })
      ] }, cast: {} };
    }
  },
  /* DADSUMMON PIECE: winning the Champion's Cup (jadon-league fires
     this once, when the trophy is earned). */
  leagueChampion: {
    once: true,
    build: function () {
      return { script: { shots: [
        shot(3.4, sph('player', [-0.7, 0.6], [6.5, 3.8], [2.0, 1.5], 'player'),
          { line: line('player', 'LEAGUE CHAMPION! The big trophy is MINE!', JADON_LINE),
            cues: [[0.1, 'cheer', 0.55], [0.5, 'jingle', 0.5]] }),
        shot(3.6, sph('player', [0.6, 1.5], [4.2, 3.2], [1.5, 1.4], 'player'),
          { line: { who: 'dad', name: 'Dad', text: 'That is my boy! Fastest kid in the whole city!', voice: DAD_LINE },
            do: [['player', 'pose', 'celebrate', true]], sfx: ['win', 0.6], cues: [[0.3, 'gem', 0.45], [1.0, 'cheer', 0.5]] })
      ] }, cast: {} };
    }
  },
  /* The very first time Jadon ever floors the turbo: a short chase beat.
     Once ever (save flag) — after that, turbo is just Tuesday. */
  turboLaunch: {
    once: true, lock: false,   // never lock the controls mid-drive: the car
                               // keeps boosting while the camera chases it

    build: function () {
      return { script: { shots: [
        shot(3.0, { mode: 'chase', at: 'player', r: 8.5, h: 3.0 }, { ease: 'lin', sfx: ['whoosh', 0.45], cues: [[0.35, 'turbo', 0.45]] })
      ] }, cast: {} };
    }
  }
};
