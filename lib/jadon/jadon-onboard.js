/* Jadon's City — FIRST-MINUTE ONBOARDING (Super Builder, Wave 1).
   A friendly 60-second guided intro quest for a brand-new player:
   eight tiny steps (move, look, jump, sprint, grab the blaster, paint,
   say hi to Rocket, ride something) shown on one card with progress
   dots, a glowing beam over the current target, and a coin + gem
   reward at the end. Skippable at any moment; never shown again once
   finished or skipped; never shown to a player who already knows the
   city (blaster in hand or coins in pocket at boot = quietly done).

   Progress lives in localStorage 'jcity.onboard.v1' (the same pattern
   as 'jcity.help.seen') and is mirrored into SAVE.data.super.onboard.
   Detection is pure state-watching — no game system is modified. */
import * as THREE from 'three';
var T = THREE;
var doc = typeof document !== 'undefined' ? document : null;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

/* Step definitions. check(s, snap) mutates the accumulators in s.acc and
   returns true when the step is complete. snap = { P, inp, camYaw,
   dogPos, dt }. Exported for the headless tests. */
export var STEPS = [
  {
    id: 'move', title: 'Move it!',
    textKb: 'Walk around with W A S D or the arrow keys.',
    textTouch: 'Push the stick to walk around.',
    check: function (s, n) { s.acc.move += n.moveDist; return s.acc.move > 4; }
  },
  {
    id: 'look', title: 'Look around!',
    textKb: 'Move the mouse to look. This city is YOURS.',
    textTouch: 'Drag the right side of the screen to look around.',
    check: function (s, n) { s.acc.look += n.lookDelta; return s.acc.look > 1.6; }
  },
  {
    id: 'jump', title: 'Jump!',
    textKb: 'Press SPACE to jump. Press it again in the air for a DOUBLE jump!',
    textTouch: 'Tap JUMP! Tap it again in the air for a DOUBLE jump!',
    check: function (s, n) { return n.P.jumps >= 1 || (!n.P.onGround && n.P.vel.y > 3); }
  },
  {
    id: 'sprint', title: 'Run FAST!',
    textKb: 'Hold SHIFT while you run to sprint.',
    textTouch: 'Tap RUN, then push the stick all the way to sprint.',
    check: function (s, n) { if (n.P.sprint && n.P.moving) s.acc.sprint += n.dt; return s.acc.sprint > 0.8; }
  },
  {
    id: 'blaster', title: 'Grab the paint blaster!',
    textKb: 'Follow the light beam — a paint blaster is waiting by the tower door.',
    textTouch: 'Follow the light beam — a paint blaster is waiting by the tower door.',
    target: 'blaster',
    check: function (s, n) { return !!n.P.hasBlaster; }
  },
  {
    id: 'paint', title: 'Make a splash!',
    textKb: 'Hold the mouse button (or RT) to spray some paint!',
    textTouch: 'Hold FIRE to spray some paint!',
    check: function (s, n) { if (n.P.hasBlaster && n.P.slot === 2 && n.inp && n.inp.fireHeld) s.acc.fire += n.dt; return s.acc.fire > 0.25; }
  },
  {
    id: 'rocket', title: 'Say hi to Rocket!',
    textKb: 'Rocket is your flying dog. Walk up and say hi!',
    textTouch: 'Rocket is your flying dog. Walk up and say hi!',
    target: 'dog',
    check: function (s, n) { return !!(n.dogPos && n.P.pos.distanceTo(n.dogPos) < 3.4); }
  },
  {
    id: 'ride', title: 'Take a ride!',
    textKb: 'Hop in any car, or climb on Rocket with E. Zoom zoom!',
    textTouch: 'Hop in any car, or climb on Rocket. Zoom zoom!',
    check: function (s, n) { return n.P.mode === 'drive' || n.P.mode === 'dog'; }
  }
];

export function createOnboard(ctx, hooks) {
  hooks = hooks || {};
  var P = ctx.player, audio = ctx.audio;
  var coarse = !!hooks.coarse;
  var store = hooks.lsGet ? hooks.lsGet('jcity.onboard.v1', null) : null;
  var state = {
    active: false, done: !!(store && store.done), step: store && store.step ? clamp(store.step | 0, 0, STEPS.length - 1) : 0,
    acc: { move: 0, look: 0, sprint: 0, fire: 0 }, startedAt: 0, delay: 0, finished: false
  };
  var prevX = P.pos.x, prevZ = P.pos.z, prevYaw = hooks.cam ? hooks.cam().yaw : 0;
  var beam = null, card = null, titleEl = null, textEl = null, dotsEl = null;

  function sfx(name, o) { if (audio && audio.sfx) audio.sfx(name, o || {}); }
  function persist() {
    if (hooks.lsSet) hooks.lsSet('jcity.onboard.v1', { done: state.done, step: state.step });
    var sv = hooks.save ? hooks.save() : null;
    if (sv && sv.data) {
      sv.data.super = sv.data.super || {};
      sv.data.super.onboard = { done: state.done, step: state.step };
      if (hooks.markDirty) hooks.markDirty();
    }
  }

  /* ---------------- DOM card + target beam ---------------- */
  function buildDom() {
    if (!doc || card) return;
    var app = doc.getElementById('app'); if (!app) return;
    card = doc.createElement('div');
    card.id = 'onboard'; card.className = 'onboard'; card.hidden = true;
    card.innerHTML = '<div class="onboard__head"><span class="onboard__tag">New here?</span><b id="onboardTitle"></b></div>' +
      '<p id="onboardText"></p>' +
      '<div class="onboard__row"><span id="onboardDots" class="onboard__dots"></span>' +
      '<button id="onboardSkip" class="hbtn hbtn--sm" type="button">Skip the tour</button></div>';
    app.appendChild(card);
    titleEl = card.querySelector('#onboardTitle');
    textEl = card.querySelector('#onboardText');
    dotsEl = card.querySelector('#onboardDots');
    card.querySelector('#onboardSkip').addEventListener('click', function () { skip(); });
  }
  function renderCard() {
    if (!card) return;
    var st = STEPS[state.step]; if (!st) return;
    titleEl.textContent = 'Step ' + (state.step + 1) + ' of ' + STEPS.length + ' — ' + st.title;
    textEl.textContent = coarse ? st.textTouch : st.textKb;
    var dots = '';
    for (var i = 0; i < STEPS.length; i++) dots += '<i class="' + (i < state.step ? 'done' : i === state.step ? 'now' : '') + '"></i>';
    dotsEl.innerHTML = dots;
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
  }
  function buildBeam() {
    if (beam || !ctx.scene) return;
    var geo = new T.CylinderGeometry(0.55, 0.85, 34, 12, 1, true);
    var mat = new T.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.3, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, fog: false });
    beam = new T.Mesh(geo, mat);
    beam.position.y = 17; beam.visible = false;
    ctx.scene.add(beam);
  }
  function targetPos() {
    var st = STEPS[state.step]; if (!st || !st.target) return null;
    if (st.target === 'blaster') return hooks.blasterPos ? hooks.blasterPos() : null;
    if (st.target === 'dog') return hooks.dogPos ? hooks.dogPos() : null;
    return null;
  }

  /* ---------------- flow ---------------- */
  function start() {
    if (state.done || state.active) return;
    // a player who already has the blaster or a coin stash knows the city
    if (P.hasBlaster || P.coins >= 10) { state.done = true; persist(); return; }
    buildDom(); buildBeam();
    state.active = true; state.delay = 1.2;
    prevX = P.pos.x; prevZ = P.pos.z;
    if (card) { renderCard(); }
  }
  function advance() {
    sfx('ding', { vol: 0.7 });
    state.step++;
    state.acc = { move: 0, look: 0, sprint: 0, fire: 0 };
    if (state.step >= STEPS.length) { finish(); return; }
    persist(); renderCard();
    var st = STEPS[state.step];
    if (st.id === 'rocket' && hooks.dogPos) {
      var dp = hooks.dogPos();
      if (dp && ctx.hud && ctx.hud.bubble) ctx.hud.bubble(dp, "That's you! Hi hi hi!", 2200);
    }
  }
  function finish() {
    state.active = false; state.done = true; state.finished = true; persist();
    if (card) card.hidden = true;
    if (beam) beam.visible = false;
    P.coins += 30; P.gems += 1;
    if (hooks.renderStats) hooks.renderStats();
    if (hooks.markDirty) hooks.markDirty();
    sfx('fanfare');
    var feel = hooks.feel ? hooks.feel() : null;
    if (feel && feel.burst) feel.burst({ x: P.pos.x, y: P.pos.y + 1.4, z: P.pos.z }, { colors: [0xffd23f, 0xff5aa7, 0x58d7ff, 0x7cff8a], count: ctx.quality === 'low' ? 30 : 60, speed: 2.4, up: 2.6, life: 1.15, grav: 3.2, drag: 0.8 });
    if (ctx.hud && ctx.hud.toast) ctx.hud.toast('Tour complete! +30 coins and +1 gem. The city is yours — go make some trouble (the fun kind)!', 5200);
  }
  function skip() {
    if (!state.active) return;
    state.active = false; state.done = true; persist();
    if (card) card.hidden = true;
    if (beam) beam.visible = false;
    if (ctx.hud && ctx.hud.toast) ctx.hud.toast('Tour skipped — the Menu button up top explains everything. Have fun!', 3200);
  }

  /* Called once per frame from the city loop while playing. */
  function frame(dt, inp) {
    if (!state.active) return;
    if (state.delay > 0) { state.delay -= dt; if (state.delay <= 0 && card) { card.hidden = false; renderCard(); } prevX = P.pos.x; prevZ = P.pos.z; return; }
    var cam = hooks.cam ? hooks.cam() : null;
    var yaw = cam ? cam.yaw : prevYaw;
    var snap = {
      P: P, inp: inp, dt: dt,
      moveDist: Math.hypot(P.pos.x - prevX, P.pos.z - prevZ),
      lookDelta: Math.abs(yaw - prevYaw),
      dogPos: hooks.dogPos ? hooks.dogPos() : null
    };
    prevX = P.pos.x; prevZ = P.pos.z; prevYaw = yaw;
    var st = STEPS[state.step];
    if (st && st.check(state, snap)) { advance(); return; }
    var tp = targetPos();
    if (beam) {
      if (tp) { beam.visible = true; beam.position.x = tp.x; beam.position.z = tp.z; beam.material.opacity = 0.22 + 0.12 * Math.sin(ctx.time() * 3); }
      else beam.visible = false;
    }
  }

  return {
    start: start, frame: frame, skip: skip,
    steps: STEPS, state: state,
    get active() { return state.active; },
    get done() { return state.done; }
  };
}
