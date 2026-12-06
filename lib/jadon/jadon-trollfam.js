/* Jadon's City: the Troll Family (world3 piece, 2026-12-05).
   Grumble was only the beginning. His cousins have moved to town:

     GRUMBLE  — the original. Moss green, orange tufts, polka-dot bow tie.
     BRAMBLE  — the big cousin. Teal skin, electric-blue hair, 1.18x size,
                slower voice, twice as proud of his bonk.
     MUMBLE   — the little cousin. Plum skin, mint hair, 0.78x size,
                squeaky voice, cries at half the volume but twice the tears.

   All three share the one event engine (jadon-troll.js createTroll with a
   def): same sneak -> bonk -> laugh -> run -> fall -> CRY choice point,
   same HELP (+100 paintballs, grenades refilled) and SHOOT (3x growth,
   cross-map throw to a trampoline + Comet GT) branches. What differs is
   the look, the voice, the lines, the landing-zone offset (each troll
   keeps his own trampoline pair + turbo car) and the cooldown: cooldowns
   are PER TROLL (storage keys jcity.troll.<id>.*), so helping Brumble
   does not bench Grumble.

   The family runs ONE event at a time: a gate hook arms exactly one
   troll (round-robin after each event ends) and the manager exposes the
   exact API jadon-city.js already uses for TROLL (update, target,
   onPaint, onBlast, onGiggle, wantsPrompt, helpUp, state, pos), plus
   promptName() so the help prompt names whoever is actually crying.
   Encounter rate: each troll rolls at 1.3x the original rate while
   armed, so the family as a whole shows up a little more often than
   Grumble alone ever did — and a fresh cousin can appear while another
   is still on his own cooldown. */
import { createTroll } from './jadon-troll.js';

export var TROLL_DEFS = [
  {
    id: 'grumble', name: 'Grumble', baseScale: 1,
    colors: { skin: 0x6aa84f, skinDark: 0x598f42, belly: 0xcfe8a8, hair: 0xff8a1c, tie: 0xff3b5c, umb: 0x8338ec },
    voice: { kind: 'man', pitch: 0.5, rate: 0.92 },
    zoneOff: { x: 0, z: 0 }, rollMul: 1.3, cdPrefix: 'jcity.troll.'
  },
  {
    id: 'bramble', name: 'Bramble', baseScale: 1.18,
    colors: { skin: 0x3fa8a0, skinDark: 0x2f8a84, belly: 0xbfe8dd, hair: 0x2e7fff, tie: 0xffd23f, umb: 0x2b4c7e },
    voice: { kind: 'man', pitch: 0.38, rate: 0.85, char: 'bramble' },
    zoneOff: { x: 7, z: -5 }, rollMul: 1.3, cdPrefix: 'jcity.troll.bramble.',
    lines: {
      gotcha: 'GOTCHA, JADON! Bramble strikes!',
      laugh: "HARR-harr-harr! Textbook bonk. I wrote the textbook.",
      cry: '*sniff* …A big troll is allowed big feelings…',
      thanks: "You are a friend of the family now. A hundred, from Bramble's own stash.",
      cousin: 'Grumble is my cousin. I am the DELUXE cousin.',
      big: 'You splatted the BIG cousin. Brave. Foolish. Brave.',
      up: 'UP WE GO, SMALL FRIEND.',
      giggle: 'Harr!'
    }
  },
  {
    id: 'mumble', name: 'Mumble', baseScale: 0.78,
    colors: { skin: 0x9a6ac8, skinDark: 0x7f56ab, belly: 0xe4d4f5, hair: 0x51e0a5, tie: 0x54b9ff, umb: 0xff8a1c },
    voice: { kind: 'kid', pitch: 0.9, rate: 1.05, char: 'mumble' },
    zoneOff: { x: -6, z: 6 }, rollMul: 1.3, cdPrefix: 'jcity.troll.mumble.',
    lines: {
      gotcha: 'gotcha, jadon! …was that loud enough?',
      laugh: "hee hee hee! i did it! i really bonked!",
      cry: '*sniffle* …m-my mallet has betrayed me…',
      thanks: "th-thank you. a hundred paintballs. i counted them twice.",
      cousin: 'grumble taught me everything. bramble taught me the rest.',
      big: 'oh no. oh no oh no. the SMALL option was RIGHT THERE.',
      up: 'up we go, little— wait. i am the little one.',
      giggle: 'hee!'
    }
  }
];

export function createTrollFamily(ctx, hooks) {
  hooks = hooks || {};
  var members = [], armed = 0, wasActive = false;

  function anyActive() {
    for (var i = 0; i < members.length; i++) if (members[i].isActive()) return members[i];
    return null;
  }
  TROLL_DEFS.forEach(function (def, idx) {
    var h = Object.assign({}, hooks, {
      familyGate: function () { return armed === idx && !anyActive(); }
    });
    members.push(createTroll(ctx, h, def));
  });

  /* one shared paint target whose pos/radius follow the active troll
     (the core pushes TROLL.target into its paint target list each frame) */
  var famTarget = { pos: null, radius: 0.8, kind: 'troll', ref: null };
  var V3 = null;
  function syncTarget() {
    var a = anyActive() || members[armed];
    if (a && a.target) {
      famTarget.pos = a.target.pos;
      famTarget.radius = a.target.radius;
    }
  }
  syncTarget();

  function update(dt) {
    // if the armed troll is benched on his own cooldown, hand the gate to
    // a fresh cousin instead of making the whole family wait him out
    if (!anyActive() && members[armed].cooldownLeft() > 30) {
      for (var k = 1; k < members.length; k++) {
        var cand = (armed + k) % members.length;
        if (members[cand].cooldownLeft() <= 0) { armed = cand; break; }
      }
    }
    for (var i = 0; i < members.length; i++) members[i].update(dt);
    var act = anyActive();
    if (wasActive && !act) {
      // the event just ended: arm the next cousin in line
      armed = (armed + 1) % members.length;
    }
    wasActive = !!act;
    syncTarget();
  }
  function active() { return anyActive() || members[armed]; }

  var api = {
    update: update,
    target: famTarget,
    members: members,
    onPaint: function (h) { var a = anyActive(); if (a) a.onPaint(h); },
    onBlast: function (x, z, r) { var a = anyActive(); if (a) a.onBlast(x, z, r); },
    onGiggle: function () { var a = anyActive(); if (a) a.onGiggle(); },
    wantsPrompt: function () { var a = anyActive(); return a ? a.wantsPrompt() : false; },
    helpUp: function () { var a = anyActive(); if (a) a.helpUp(); },
    promptName: function () { var a = active(); return a ? a.promptName() : 'Grumble'; },
    get state() { var a = anyActive(); return a ? a.state : 'IDLE'; },
    get pos() { var a = active(); return a ? a.pos : members[0].pos; }
  };
  famTarget.ref = api;
  return api;
}
