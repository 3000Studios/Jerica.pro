// Headless tests: Xbox input layer + street combat pure logic.
// Run: node --test tests/street-combat.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stickVector, lookRates, lookScale, createLookAccel, stepLookAccel,
  createBuffer, bufferPress, bufferPeek, bufferConsume,
  isHold, createTapTracker, tapStep, chordHeld,
  createContextStack, normalizeSettings, loadSettings, saveSettings,
  playHaptic, frameFromState, HAPTICS, CONTEXTS
} from '../game/input-layer.js';
import {
  MOVES, createCombo, tryMove, comboExpired, pickTarget,
  assistHeading, reactionForMove, dodgeVelocity, wrapAngle
} from '../game/street-combat.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('stickVector: deadzone zeroes drift, rescale + curve shape magnitude', () => {
  assert.deepEqual(stickVector(0.05, -0.05, 0.15, 1.6), { x: 0, y: 0, mag: 0 });
  const full = stickVector(1, 0, 0.15, 1.6);
  assert.ok(near(full.x, 1) && near(full.mag, 1));
  const half = stickVector(0.575, 0, 0.15, 1); // (0.575-.15)/.85 = 0.5
  assert.ok(near(half.mag, 0.5, 1e-9));
  const curved = stickVector(0.575, 0, 0.15, 1.6);
  assert.ok(curved.mag < 0.5 && curved.mag > 0); // finer near centre
  const diag = stickVector(0.8, 0.8, 0.15, 1);
  assert.ok(near(diag.x, diag.y) && diag.mag <= 1);
  assert.equal(stickVector(NaN, undefined).mag, 0);
});

test('lookRates: sensitivity 6 = 240/180 deg/s, linear, clamped', () => {
  const r = lookRates(6);
  assert.ok(near(r.yaw, 240 * Math.PI / 180));
  assert.ok(near(r.pitch, 180 * Math.PI / 180));
  assert.ok(near(lookRates(3).yaw, r.yaw / 2));
  assert.ok(near(lookRates(99).yaw, lookRates(10).yaw));
  assert.ok(near(lookRates(0).yaw, lookRates(1).yaw));
});

test('lookScale: ADS x0.55/zoom, assist x0.65, stacks', () => {
  assert.equal(lookScale({}), 1);
  assert.ok(near(lookScale({ ads: true, zoom: 2 }), 0.275));
  assert.ok(near(lookScale({ assist: true }), 0.65));
  assert.ok(near(lookScale({ ads: true, zoom: 1, assist: true }), 0.55 * 0.65));
});

test('lookAccel: arms after 0.10s >0.92, ramps to 1.6 over 0.35s, ADS kills it', () => {
  const st = createLookAccel();
  let m = 1;
  for (let i = 0; i < 6; i++) m = stepLookAccel(st, 0.95, 1 / 60, false); // 0.10s arm
  assert.ok(m >= 1 && m < 1.05, `arming, got ${m}`);
  for (let i = 0; i < 24; i++) m = stepLookAccel(st, 0.95, 1 / 60, false); // +0.40s ramp
  assert.ok(near(m, 1.6, 1e-6), `full accel, got ${m}`);
  for (let i = 0; i < 30; i++) m = stepLookAccel(st, 0.95, 1 / 60, true); // ADS decays
  assert.ok(near(m, 1, 1e-6));
  const st2 = createLookAccel();
  for (let i = 0; i < 60; i++) m = stepLookAccel(st2, 0.5, 1 / 60, false); // below threshold
  assert.equal(m, 1);
});

test('buffer: attack/dodge 150ms, jump 100ms, consume clears', () => {
  const buf = createBuffer();
  bufferPress(buf, 'punch', 1000);
  assert.equal(bufferPeek(buf, 'punch', 1149), true);
  assert.equal(bufferPeek(buf, 'punch', 1151), false);
  bufferPress(buf, 'jump', 1000);
  assert.equal(bufferConsume(buf, 'jump', 1099), true);
  assert.equal(bufferConsume(buf, 'jump', 1099), false); // already consumed
  bufferPress(buf, 'dodge', 0);
  assert.equal(bufferPeek(buf, 'dodge', 150), true);
});

test('hold 250ms, double-tap 220ms, chord', () => {
  assert.equal(isHold(0, 249), false);
  assert.equal(isHold(0, 250), true);
  const tr = createTapTracker();
  assert.equal(tapStep(tr, true, false, 0), null);
  assert.equal(tapStep(tr, false, true, 100), null);
  assert.equal(tapStep(tr, true, false, 300), 'double'); // 200ms after release
  const tr2 = createTapTracker();
  tapStep(tr2, true, false, 0); tapStep(tr2, false, true, 100);
  assert.equal(tapStep(tr2, true, false, 400), null); // too slow
  assert.equal(chordHeld({ a: true, b: true }, ['a', 'b']), true);
  assert.equal(chordHeld({ a: true }, ['a', 'b']), false);
});

test('context stack: top owns input, push/pop, Room/FPS tables exist', () => {
  const cs = createContextStack('Street');
  assert.equal(cs.current(), 'Street');
  cs.push('FPS'); assert.equal(cs.current(), 'FPS');
  cs.push('FPS'); assert.equal(cs.depth(), 2); // no duplicate push
  cs.push('Menu'); assert.equal(cs.current(), 'Menu');
  cs.pop(); assert.equal(cs.current(), 'FPS');
  cs.pop('Street'); assert.equal(cs.current(), 'FPS'); // only top pops by name
  cs.pop('FPS'); assert.equal(cs.current(), 'Street');
  cs.pop(); assert.equal(cs.current(), 'Street'); // base never pops
  for (const c of ['Menu', 'Room', 'Street', 'FPS']) assert.ok(CONTEXTS[c], c);
});

test('settings: normalize, rebinding validation, storage round-trip', () => {
  const s = normalizeSettings({ sensitivity: 99, invertY: true, deadzone: 9, curve: 0.1,
    bindings: { punch: 'KeyU', bogus: 'KeyU', kick: 42 } });
  assert.equal(s.sensitivity, 10);
  assert.equal(s.invertY, true);
  assert.equal(s.deadzone, 0.4);
  assert.equal(s.curve, 0.5);
  assert.deepEqual(s.bindings, { punch: 'KeyU' });
  const mem = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; } };
  saveSettings(mem, { sensitivity: 8, invertY: true });
  const back = loadSettings(mem);
  assert.equal(back.sensitivity, 8);
  assert.equal(back.invertY, true);
  assert.equal(loadSettings(null).sensitivity, 6);
  assert.equal(loadSettings({ getItem: () => '{broken' }).sensitivity, 6);
});

test('haptics presets match spec and route through input.rumble', () => {
  assert.deepEqual(HAPTICS.light, { strong: 0.2, weak: 0, ms: 60 });
  assert.deepEqual(HAPTICS.heavy, { strong: 0.6, weak: 0.3, ms: 120 });
  assert.deepEqual(HAPTICS.slam, { strong: 1, weak: 0.6, ms: 220 });
  assert.deepEqual(HAPTICS.fire, { strong: 0, weak: 0.35, ms: 40 });
  const calls = [];
  assert.equal(playHaptic({ rumble: (...a) => calls.push(a) }, 'slam'), true);
  assert.deepEqual(calls, [[1, 0.6, 220]]);
  assert.equal(playHaptic(null, 'slam'), false);
  assert.equal(playHaptic({ rumble() {} }, 'nope'), false);
});

test('frameFromState: merges device state, slap->punch, rawLook uses spec rates', () => {
  const f = frameFromState(
    { moveX: 0.5, moveY: 1, lookX: 0.01, lookY: -0.02, slap: true, kick: false,
      jumpHeld: true, sprintTap: true, device: 'pad' },
    { context: 'Street' });
  assert.equal(f.context, 'Street');
  assert.equal(f.pressed.punch, true);
  assert.equal(f.held.jump, true);
  assert.equal(f.held.sprint, true);
  assert.deepEqual(f.move, { x: 0.5, y: 1 });
  const raw = frameFromState({}, { rawLook: { x: 1, y: 0 }, dt: 0.1, settings: { sensitivity: 6 } });
  assert.ok(near(raw.look.x, 240 * Math.PI / 180 * 0.1, 1e-9)); // full stick, half second
  const ads = frameFromState({}, { rawLook: { x: 1, y: 0 }, dt: 0.1, ads: true, zoom: 2 });
  assert.ok(near(ads.look.x, raw.look.x * 0.275, 1e-9));
  const inv = frameFromState({}, { rawLook: { x: 0, y: 1 }, dt: 0.1, settings: { invertY: true } });
  assert.ok(inv.look.y < 0);
});

test('combo: chain order, recovery gate, kick jumps to kick, expiry resets', () => {
  const c = createCombo();
  assert.equal(tryMove(c, 'jump', 0), null);
  let hit = tryMove(c, 'punch', 0);
  assert.equal(hit.move.name, 'jab');
  assert.equal(tryMove(c, 'punch', 0.1), null); // recovering (dur .30)
  hit = tryMove(c, 'punch', 0.3);
  assert.equal(hit.move.name, 'cross');
  hit = tryMove(c, 'punch', 0.65);
  assert.equal(hit.move.name, 'roundhouse');
  hit = tryMove(c, 'punch', 1.05);
  assert.equal(hit.move.name, 'uppercut');
  hit = tryMove(c, 'kick', 1.45);
  assert.equal(hit.move.name, 'spin-kick');
  assert.equal(hit.hits, 5);
  hit = tryMove(c, 'punch', 2.0); // chain wrapped
  assert.equal(hit.move.name, 'jab');
  const c2 = createCombo();
  assert.equal(tryMove(c2, 'kick', 0).move.name, 'roundhouse');
  const c3 = createCombo();
  tryMove(c3, 'punch', 0);
  assert.equal(comboExpired(c3, 1.2), true);
  assert.equal(tryMove(c3, 'punch', 1.2).move.name, 'jab'); // expired -> restart
  assert.equal(MOVES.length, 5);
});

test('buffered press chains at recovery (150ms window, 30/60/144Hz)', () => {
  for (const hz of [30, 60, 144]) {
    const c = createCombo(); const buf = createBuffer();
    tryMove(c, 'punch', 0); // jab, ready at 0.30
    bufferPress(buf, 'punch', 200); // pressed 100ms early
    let chained = null;
    for (let frame = 0; frame < hz; frame++) {
      const t = frame / hz;
      if (c.readyAt <= t && bufferConsume(buf, 'punch', t * 1000)) {
        chained = tryMove(c, 'punch', t); break;
      }
    }
    assert.ok(chained && chained.move.name === 'cross', `${hz}Hz chained`);
  }
});

test('pickTarget: cone + range, facing beats nearer-behind, air when empty', () => {
  const ahead = { x: 0, z: 2.5, ref: 'ahead' };
  const behind = { x: 0, z: -1, ref: 'behind' };
  const far = { x: 0, z: 9, ref: 'far' };
  const side = { x: 2.8, z: 0.2, ref: 'side' };
  const t = pickTarget(0, 0, 0, [behind, far, side, ahead]);
  assert.equal(t.ref, 'ahead');
  assert.equal(pickTarget(0, 0, 0, [behind, far]), null);
  assert.equal(pickTarget(0, 0, 0, []), null);
  assert.equal(pickTarget(0, 0, 0, null), null);
});

test('assistHeading turns toward target, capped; reaction is slapstick', () => {
  const h = assistHeading(0, 0, 0, { x: 2, z: 0 }, 1 / 60);
  assert.ok(h > 0 && h <= 9 / 60 + 1e-9);
  assert.equal(assistHeading(1, 0, 0, null, 0.1), 1);
  const r = reactionForMove(MOVES[4], 0, 0, 0, 2);
  assert.equal(r.hurt, false);
  assert.equal(r.finisher, true);
  assert.ok(r.staggerZ > 2 && near(r.staggerX, 0));
  assert.ok(r.dizzyS > reactionForMove(MOVES[0], 0, 0, 0, 2).dizzyS);
});

test('dodgeVelocity: neutral = backward, stick direction honoured', () => {
  const back = dodgeVelocity(0, 0, 0); // heading 0 -> forward +z
  assert.ok(near(back.vx, 0) && back.vz < 0);
  const fwd = dodgeVelocity(0, 1, 0);
  assert.ok(fwd.vz > 0 && near(Math.hypot(fwd.vx, fwd.vz), 7.5));
  const left = dodgeVelocity(-1, 0, 0);
  assert.ok(left.vx > 0 || left.vx < 0); // sideways, sign per camera convention
  assert.ok(near(wrapAngle(Math.PI * 3), Math.PI));
});
