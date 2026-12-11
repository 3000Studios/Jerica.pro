// Headless tests: conference-room wrestling pure logic.
// Run: node --test tests/room-wrestling.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOM, insideRoom, clampToRoom, createGrapple, grappleStep,
  slamResolution, throwVelocity, createDestructible,
  breakDestructible, stepDestructible, roomCameraFrame,
  SLAM_TIME_S, THROW_TIME_S, PROP_RESPAWN_S, ESCAPE_TAPS,
  ESCAPE_TIMEOUT_S, CARRY_SLOW, init
} from '../game/room-wrestling.js';
import {
  createContextStack, CONTEXTS, HAPTICS, playHaptic,
  createBuffer, bufferPress, bufferConsume, bufferPeek, frameFromState
} from '../game/input-layer.js';
import { touchButtonsForContext } from '../lib/jadon/jadon-touch.js';

test('room geometry: inside/clamp keep wrestlers in the arena', () => {
  assert.ok(insideRoom(ROOM.cx, ROOM.cz));
  assert.ok(!insideRoom(0, 24));                    // spawn plaza is outside
  const c = clampToRoom(999, -999, 0.7);
  assert.equal(c.x, ROOM.cx + ROOM.halfX - 0.7);
  assert.equal(c.z, ROOM.cz - ROOM.halfZ + 0.7);
  assert.ok(insideRoom(c.x, c.z));
});

test('grapple machine: grab -> strikes -> slam -> finish', () => {
  const g = createGrapple();
  const agent = { kind: 'agent' };
  assert.equal(grappleStep(g, 'slam', 0), null);    // nothing held yet
  assert.equal(grappleStep(g, 'grab', 0, agent).type, 'grab');
  assert.equal(g.mode, 'holding');
  assert.equal(grappleStep(g, 'strike', 0.1).strikes, 1);
  assert.equal(grappleStep(g, 'strike', 0.2).dizzy, false);
  assert.equal(grappleStep(g, 'strike', 0.3).dizzy, true);
  const slam = grappleStep(g, 'slam', 0.4);
  assert.equal(slam.type, 'slam');
  assert.equal(g.mode, 'slamming');
  assert.equal(grappleStep(g, 'grab', 0.5, agent), null);  // committed
  assert.equal(grappleStep(g, 'finish', 0.4 + SLAM_TIME_S - 0.01), null);
  assert.equal(grappleStep(g, 'finish', 0.4 + SLAM_TIME_S).type, 'slam-done');
  assert.equal(g.mode, 'idle');
  assert.equal(g.target, null);
});

test('grapple machine: throw and gentle release paths', () => {
  const g = createGrapple();
  grappleStep(g, 'grab', 0, { kind: 'crate' });
  assert.equal(grappleStep(g, 'release', 0.1).type, 'release');
  assert.equal(g.mode, 'idle');
  grappleStep(g, 'grab', 1, { kind: 'agent' });
  assert.equal(grappleStep(g, 'throw', 1.1).type, 'throw');
  assert.equal(grappleStep(g, 'finish', 1.1 + THROW_TIME_S).type, 'throw-done');
  assert.equal(g.mode, 'idle');
});

test('escape wiggle: mash to freedom, or the agent lets go', () => {
  const g = createGrapple();
  const agent = { kind: 'agent' };
  assert.equal(grappleStep(g, 'agentGrab', 10, agent).type, 'held');
  assert.equal(grappleStep(g, 'slam', 10.1), null); // pinned: no slam
  for (let i = 1; i < ESCAPE_TAPS; i++) {
    assert.equal(grappleStep(g, 'escapeTap', 10 + i * 0.1).type, 'wiggle');
  }
  const free = grappleStep(g, 'escapeTap', 11);
  assert.equal(free.type, 'escaped');
  assert.equal(free.how, 'wiggle');
  assert.equal(g.mode, 'idle');
  grappleStep(g, 'agentGrab', 20, agent);
  assert.equal(grappleStep(g, 'tick', 20 + ESCAPE_TIMEOUT_S - 0.1), null);
  const letGo = grappleStep(g, 'tick', 20 + ESCAPE_TIMEOUT_S);
  assert.equal(letGo.type, 'escaped');
  assert.equal(letGo.how, 'timeout');
});

test('slam resolution: landing, prop smash, couch softness, no hurt', () => {
  const chair = createDestructible('chair', ROOM.cx, ROOM.cz + 1.5);
  const far = createDestructible('crate', ROOM.cx + 9, ROOM.cz + 8);
  const couch = createDestructible('couch', ROOM.cx, ROOM.cz + 7.2);
  // heading 0 = +Z: land 1.5 m ahead, right on the chair
  const r = slamResolution(ROOM.cx, ROOM.cz, 0, [chair, far, couch]);
  assert.equal(r.hurt, false);
  assert.equal(r.haptic, 'slam');
  assert.deepEqual(r.broken, [chair]);
  assert.equal(r.onCouch, false);
  // slam next to the couch: softer, longer dizzy, couch never breaks
  const r2 = slamResolution(ROOM.cx, ROOM.cz + 5.7, 0, [couch]);
  assert.equal(r2.onCouch, true);
  assert.ok(r2.dizzyS > r.dizzyS);
  assert.deepEqual(r2.broken, []);
  // already-broken props are not re-broken
  chair.broken = true;
  assert.deepEqual(slamResolution(ROOM.cx, ROOM.cz, 0, [chair]).broken, []);
});

test('throw velocity: forward arc, power clamped', () => {
  const v = throwVelocity(0, 1);
  assert.ok(Math.abs(v.vx) < 1e-9 && v.vz > 0 && v.vy > 0);
  const wild = throwVelocity(0, 99);
  assert.equal(wild.vz, throwVelocity(0, 1.6).vz);
});

test('destructibles: break once, respawn on the timer, couch immune', () => {
  const crate = createDestructible('crate', 3, 4);
  assert.ok(crate.breakable && crate.grabbable);
  assert.ok(breakDestructible(crate, 100));
  assert.equal(breakDestructible(crate, 101), false);  // already broken
  assert.equal(stepDestructible(crate, 100 + PROP_RESPAWN_S - 0.1), false);
  crate.x = 99; crate.z = 99;                          // got flung
  assert.equal(stepDestructible(crate, 100 + PROP_RESPAWN_S), true);
  assert.equal(crate.broken, false);
  assert.equal(crate.x, 3);                            // back home
  const couch = createDestructible('couch', 0, 0);
  assert.equal(breakDestructible(couch, 0), false);
  const table = createDestructible('table', 0, 0);
  assert.ok(table.breakable && !table.grabbable);
});

test('room camera: frames both wrestlers, pulls back with spread', () => {
  const close = roomCameraFrame(ROOM.cx, ROOM.cz, ROOM.cx + 1, ROOM.cz);
  const far = roomCameraFrame(ROOM.cx - 8, ROOM.cz, ROOM.cx + 8, ROOM.cz);
  assert.ok(far.dist > close.dist);
  assert.ok(close.camZ < close.lookZ);                 // open south side
  assert.ok(close.camY > 5);
  assert.ok(Math.abs(far.lookX - ROOM.cx) < 0.01);     // centred midpoint
});

test('context push/pop: Room owns input inside, Street outside', () => {
  const stack = createContextStack('Street');
  assert.equal(stack.current(), 'Street');
  stack.push('Room');
  assert.equal(stack.current(), 'Room');
  assert.ok(stack.bindings().grab);                    // Room table live
  stack.push('Room');                                  // no double-push
  assert.equal(stack.depth(), 2);
  stack.pop('Room');
  assert.equal(stack.current(), 'Street');
  stack.pop('Room');                                   // cannot pop base
  assert.equal(stack.current(), 'Street');
});

/* ---- test pass 2026-12-11: full sequences, edges, live harness ---- */

test('full sequence: grab -> strikes -> slam -> grab -> throw -> grab -> release', () => {
  const g = createGrapple();
  const agent = { kind: 'agent' };
  let t = 0;
  assert.equal(grappleStep(g, 'grab', t, agent).type, 'grab');
  for (let i = 1; i <= 3; i++) {
    const ev = grappleStep(g, 'strike', t += 0.2);
    assert.equal(ev.strikes, i);
    assert.equal(ev.dizzy, i >= 3);
    assert.equal(ev.target, agent);
  }
  assert.equal(grappleStep(g, 'slam', t += 0.2).strikes, 3);
  assert.equal(grappleStep(g, 'finish', t + SLAM_TIME_S).type, 'slam-done');
  assert.deepEqual([g.mode, g.target, g.strikes], ['idle', null, 0]);
  grappleStep(g, 'grab', t += 3, agent);
  assert.equal(grappleStep(g, 'throw', t += 0.2).type, 'throw');
  assert.equal(grappleStep(g, 'finish', t + THROW_TIME_S).type, 'throw-done');
  grappleStep(g, 'grab', t += 3, agent);
  const rel = grappleStep(g, 'release', t += 0.2);
  assert.equal(rel.type, 'release');
  assert.equal(rel.target, agent);
  assert.deepEqual([g.mode, g.target, g.strikes], ['idle', null, 0]);
});

test('edge: every action with no target is a no-op in idle', () => {
  const g = createGrapple();
  for (const a of ['strike', 'slam', 'throw', 'release', 'escapeTap', 'tick', 'finish']) {
    assert.equal(grappleStep(g, a, 5), null, a);
  }
  assert.equal(grappleStep(g, 'grab', 5, null), null);
  assert.equal(grappleStep(g, 'agentGrab', 5, undefined), null);
  assert.equal(grappleStep(g, 'bogus', 5, { kind: 'agent' }), null);
  assert.deepEqual([g.mode, g.target], ['idle', null]);
});

test('edge: grab while carrying / second agent while held cannot steal the grapple', () => {
  const g = createGrapple();
  const a1 = { kind: 'agent' }, a2 = { kind: 'agent' };
  grappleStep(g, 'grab', 0, a1);
  grappleStep(g, 'strike', 0.1);
  assert.equal(grappleStep(g, 'grab', 0.2, a2), null);       // already carrying
  assert.equal(grappleStep(g, 'agentGrab', 0.2, a2), null);  // no reversal mid-hold
  assert.equal(g.target, a1);
  assert.equal(g.strikes, 1);                                 // state untouched
  grappleStep(g, 'release', 0.3);
  grappleStep(g, 'agentGrab', 1, a1);                         // a1 grabs Jerica
  assert.equal(grappleStep(g, 'agentGrab', 1.1, a2), null);  // a2 cannot pile on
  assert.equal(grappleStep(g, 'grab', 1.1, a2), null);
  for (const a of ['strike', 'slam', 'throw', 'release']) {
    assert.equal(grappleStep(g, a, 1.2), null, a + ' while held');
  }
  assert.equal(g.target, a1);
});

test('committed moves: slamming/throwing ignore input until finish time', () => {
  const g = createGrapple();
  const agent = { kind: 'agent' };
  grappleStep(g, 'grab', 0, agent);
  grappleStep(g, 'slam', 1);
  for (const a of ['grab', 'agentGrab', 'strike', 'slam', 'throw', 'release', 'escapeTap', 'tick']) {
    assert.equal(grappleStep(g, a, 1.2, agent), null, a + ' during slam');
  }
  assert.equal(grappleStep(g, 'finish', 1 + SLAM_TIME_S - 0.001), null);
  assert.equal(g.mode, 'slamming');                           // early finish not consumed
  assert.equal(grappleStep(g, 'finish', 1 + SLAM_TIME_S).type, 'slam-done');
  grappleStep(g, 'grab', 5, agent);
  grappleStep(g, 'throw', 5.1);
  assert.equal(grappleStep(g, 'finish', 5.1 + THROW_TIME_S - 0.001), null);
  assert.equal(grappleStep(g, 'finish', 5.1 + THROW_TIME_S).type, 'throw-done');
});

test('escape: wiggle count, exact timeout boundary, clean re-grab', () => {
  const g = createGrapple();
  const agent = { kind: 'agent' };
  grappleStep(g, 'agentGrab', 100, agent);
  for (let i = 1; i < ESCAPE_TAPS; i++) {
    const ev = grappleStep(g, 'escapeTap', 100 + i * 0.1);
    assert.deepEqual([ev.type, ev.count, ev.needed], ['wiggle', i, ESCAPE_TAPS]);
  }
  assert.equal(grappleStep(g, 'tick', 100 + ESCAPE_TIMEOUT_S - 0.001), null);
  const out = grappleStep(g, 'tick', 100 + ESCAPE_TIMEOUT_S);
  assert.deepEqual([out.type, out.how, out.target], ['escaped', 'timeout', agent]);
  assert.deepEqual([g.mode, g.target, g.wiggle], ['idle', null, 0]);
  assert.equal(grappleStep(g, 'escapeTap', 104), null);       // nothing to escape
  grappleStep(g, 'agentGrab', 110, agent);                    // wiggle reset for round 2
  assert.equal(grappleStep(g, 'escapeTap', 110.1).count, 1);
});

test('slam onto table and crates: bursts, plural props, wall clamp', () => {
  const table = createDestructible('table', ROOM.cx, ROOM.cz + 1.5);
  const crateA = createDestructible('crate', ROOM.cx + 0.8, ROOM.cz + 1.9);
  const crateB = createDestructible('crate', ROOM.cx - 0.8, ROOM.cz + 1.1);
  const far = createDestructible('crate', ROOM.cx + 6, ROOM.cz + 6);
  const r = slamResolution(ROOM.cx, ROOM.cz, 0, [table, crateA, crateB, far]);
  assert.deepEqual(r.broken, [table, crateA, crateB]);        // table bursts too
  assert.equal(r.onCouch, false);
  assert.equal(r.dizzyS, 2.2);
  for (const p of r.broken) assert.ok(breakDestructible(p, 50));
  assert.equal(stepDestructible(table, 50 + PROP_RESPAWN_S - 0.001), false);
  assert.equal(stepDestructible(table, 50 + PROP_RESPAWN_S), true); // 20 s exactly
  assert.deepEqual([table.x, table.z, table.broken], [ROOM.cx, ROOM.cz + 1.5, false]);
  // slam facing the north wall: landing clamps inside the room
  const wall = slamResolution(ROOM.cx, ROOM.cz + ROOM.halfZ - 0.7, 0, []);
  assert.ok(insideRoom(wall.landX, wall.landZ));
  assert.equal(wall.landZ, ROOM.cz + ROOM.halfZ - 0.8);
  // couch + chair together: soft landing AND the chair still bursts
  const couch = createDestructible('couch', ROOM.cx, ROOM.cz + 1.5);
  const chair = createDestructible('chair', ROOM.cx + 1, ROOM.cz + 1.5);
  const r2 = slamResolution(ROOM.cx, ROOM.cz, 0, [couch, chair]);
  assert.equal(r2.onCouch, true);
  assert.equal(r2.dizzyS, 3.0);
  assert.deepEqual(r2.broken, [chair]);
  assert.equal(breakDestructible(couch, 0), false);           // couch never breaks
});

test('throw agent into props: flight arc lands and bursts what it hits', () => {
  // Scripted flight with the live layer's gravity (14) and landing
  // radius (1.5), driven only by the pure throwVelocity core.
  const chair = createDestructible('chair', 0, 0);            // placed at landing below
  const couch = createDestructible('couch', 0, 0);
  const farCrate = createDestructible('crate', ROOM.cx - 9, ROOM.cz - 7);
  const v = throwVelocity(0, 1);                              // heading +Z
  let x = ROOM.cx, z = ROOM.cz - 4, y = 0.8, vy = v.vy, t = 0;
  const dt = 1 / 240;
  while (y > 0 && t < 3) {
    vy -= 14 * dt; x += v.vx * dt; z += v.vz * dt; y += vy * dt; t += dt;
    const cl = clampToRoom(x, z, 0.8); x = cl.x; z = cl.z;
  }
  assert.ok(t > 0.5 && t < 1.2, 'flight time sane: ' + t);
  assert.ok(z > ROOM.cz, 'travelled forward across the mat');
  assert.ok(insideRoom(x, z));
  chair.x = x + 0.5; chair.z = z;                             // chair at the landing
  couch.x = x - 0.5; couch.z = z;                             // couch beside it
  let smashed = 0;
  for (const p of [chair, couch, farCrate]) {
    if (Math.hypot(p.x - x, p.z - z) <= 1.5 && breakDestructible(p, t)) smashed++;
  }
  assert.equal(smashed, 1);                                   // chair only
  assert.ok(chair.broken && !couch.broken && !farCrate.broken);
  assert.equal(stepDestructible(chair, t + PROP_RESPAWN_S), true);
});

test('throw velocity: cardinal headings, power clamps, junk input', () => {
  const east = throwVelocity(Math.PI / 2, 1);
  assert.ok(east.vx > 7 && Math.abs(east.vz) < 1e-9 && east.vy > 0);
  const south = throwVelocity(Math.PI, 1);
  assert.ok(south.vz < -7);
  assert.equal(throwVelocity(0, 0.01).vz, throwVelocity(0, 0.5).vz);  // low clamp
  assert.equal(throwVelocity(0, NaN).vz, throwVelocity(0, 1).vz);     // junk -> 1
  assert.ok(throwVelocity(0, 1.6).vy > throwVelocity(0, 1).vy);
});

test('destructible matrix: grabbable/breakable per kind, respawn home', () => {
  const want = {
    crate: [true, true], chair: [true, true],
    table: [false, true], couch: [false, false]
  };
  for (const [kind, [grab, brk]] of Object.entries(want)) {
    const d = createDestructible(kind, 3, 4);
    assert.deepEqual([d.grabbable, d.breakable], [grab, brk], kind);
    assert.equal(stepDestructible(d, 9999), false, kind + ' intact never respawns');
  }
  const crate = createDestructible('crate', -9.5, 386);
  breakDestructible(crate, 10);
  crate.x = 0; crate.z = 380;                                 // burst somewhere else
  assert.equal(stepDestructible(crate, 10 + PROP_RESPAWN_S), true);
  assert.deepEqual([crate.x, crate.z], [-9.5, 386]);          // back home
  assert.equal(breakDestructible(null, 0), false);
  assert.equal(stepDestructible(null, 0), false);
});

test('context ownership: Room yields Street/FPS and stack stays integral', () => {
  const stack = createContextStack('Street');
  stack.push('Room');
  assert.equal(stack.current(), 'Room');                      // street-combat yields (!== Street)
  assert.deepEqual(Object.keys(stack.bindings()).sort(),
    ['dodge', 'grab', 'jump', 'slam', 'strike', 'throw']);
  assert.equal(stack.bindings().punch, undefined);            // no Street actions leak in
  stack.push('FPS');                                          // stacked above Room
  assert.equal(stack.current(), 'FPS');
  stack.pop('Room');                                          // cannot pop non-top
  assert.equal(stack.current(), 'FPS');
  stack.pop('FPS');
  assert.equal(stack.current(), 'Room');                      // Room resumes underneath
  stack.pop('Room');
  assert.equal(stack.current(), 'Street');
  stack.push('Bogus');                                        // unknown context ignored
  assert.equal(stack.current(), 'Street');
  assert.equal(stack.depth(), 1);
});

test('touch Room labels/actions map onto the wrestling frame inputs', () => {
  const byLabel = {};
  for (const b of touchButtonsForContext('Room')) byLabel[b.label] = b.action;
  assert.deepEqual(
    [byLabel.GRAB, byLabel.STRIKE, byLabel.SLAM, byLabel.THROW, byLabel.JUMP],
    ['interact', 'punch', 'crouch', 'kick', 'jump']);
  // the same labels are the Room context table's touch column
  for (const [action, label] of [['grab', 'GRAB'], ['strike', 'STRIKE'],
                                 ['slam', 'SLAM'], ['throw', 'THROW']]) {
    assert.ok(CONTEXTS.Room[action].includes(label), action + ' -> ' + label);
  }
  // device state folds into the pressed flags room-wrestling buffers
  const f = frameFromState(
    { interact: true, punch: true, crouch: true, kick: true, grabTap: true },
    { context: 'Room' });
  assert.deepEqual(
    [f.context, f.pressed.interact, f.pressed.punch, f.pressed.crouch,
     f.pressed.kick, f.pressed.grab],
    ['Room', true, true, true, true, true]);
});

test('haptics presets: light/heavy/slam/fire values through playHaptic', () => {
  const calls = [];
  const input = { rumble: (s, w, ms) => calls.push([s, w, ms]) };
  for (const name of ['light', 'heavy', 'slam', 'fire']) {
    assert.equal(playHaptic(input, name), true);
  }
  assert.deepEqual(calls, [[0.2, 0, 60], [0.6, 0.3, 120], [1.0, 0.6, 220], [0, 0.35, 40]]);
  assert.deepEqual(HAPTICS.slam, { strong: 1.0, weak: 0.6, ms: 220 });
  assert.equal(playHaptic(input, 'bogus'), false);
  assert.equal(playHaptic(null, 'light'), false);
  assert.equal(playHaptic({}, 'light'), false);
  assert.equal(playHaptic({ rumble() { throw new Error('no pad'); } }, 'slam'), false);
});

test('input buffer timing holds at 30/60/144 Hz frame rates', () => {
  for (const hz of [30, 60, 144]) {
    const frameMs = 1000 / hz;
    // press just after a frame; consumed on a later frame inside 150 ms
    const buf = createBuffer();
    bufferPress(buf, 'grab', 1000);
    const framesInWindow = Math.floor(150 / frameMs);
    assert.ok(bufferPeek(buf, 'grab', 1000 + framesInWindow * frameMs),
      hz + 'Hz: still buffered at last in-window frame');
    assert.equal(bufferConsume(buf, 'grab', 1000 + framesInWindow * frameMs), true);
    assert.equal(bufferConsume(buf, 'grab', 1000), false, hz + 'Hz: consume-once');
    // a press older than the window is gone at every rate
    const buf2 = createBuffer();
    bufferPress(buf2, 'slam', 0);
    assert.equal(bufferConsume(buf2, 'slam', 151), false, hz + 'Hz: expired');
    // jump window is the shorter 100 ms
    const buf3 = createBuffer();
    bufferPress(buf3, 'jump', 0);
    assert.equal(bufferPeek(buf3, 'jump', 100), true);
    assert.equal(bufferPeek(buf3, 'jump', 101), false);
  }
});

/* Live-layer harness: fake THREE + shared context stack, drive the
   real init()/update() (agents need the browser character builder,
   so agent paths stay on the pure core above; props/pads/context/
   carry/slam/throw/exit run the shipped code). */
function liveRoom() {
  class Vec { constructor() { this.x = 0; this.y = 0; this.z = 0; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; } }
  class Obj { constructor() { this.position = new Vec(); this.rotation = new Vec();
      this.scale = new Vec(); this.scale.set(1, 1, 1); this.children = []; }
    add(c) { this.children.push(c); } }
  class Mesh extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  const THREE = { Group: Obj, Mesh, BoxGeometry: class {},
    CylinderGeometry: class {},
    MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); } } };
  const scene = { added: [], add(o) { this.added.push(o); }, remove() {} };
  const player = { x: ROOM.entryPad.x, z: ROOM.entryPad.z, vx: 0, vz: 0, heading: 0 };
  const state = {}; const rumbles = []; const contexts = createContextStack('Street');
  const ctx = { THREE,
    G: { scene, player, pivots: {},
      input: { state, mode: 'foot', rumble: (s, w, ms) => rumbles.push([s, w, ms]) },
      camera: { position: new Vec(), lookAt() {} } },
    streetCombat: { contexts }, toast() {},
    registerUpdate(fn) { ctx._update = fn; } };
  const api = init(ctx);
  let t = 0;
  const frame = (press = {}, dt = 1 / 60) => {
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, press);
    t += dt; ctx._update(dt, t);
  };
  const frames = (n, press) => { for (let i = 0; i < n; i++) frame(press); };
  return { api, ctx, scene, player, rumbles, contexts, frame, frames, now: () => t };
}

test('live: enter pad pushes Room, grab/carry/slam/respawn/throw/exit', () => {
  const L = liveRoom();
  assert.equal(L.api.inRoom(), false);
  L.frame();                                                  // standing on entry pad
  assert.equal(L.api.inRoom(), true);
  assert.equal(L.contexts.current(), 'Room');
  assert.deepEqual([L.player.x, L.player.z], [ROOM.door.x, ROOM.door.z]);
  // teleport beside the NW crate and grab it (pad cooldown 1.2 s)
  L.player.x = -9.5; L.player.z = 384.8; L.player.heading = 0;
  L.frames(80);
  L.frame({ interact: true });
  assert.equal(L.api.mode(), 'holding');
  assert.deepEqual(L.rumbles.at(-1), [0.2, 0, 60]);           // grab = light
  // carry/drag: one frame of +1 m movement is damped by CARRY_SLOW
  const x0 = L.player.x;
  L.player.x += 1; L.frame();
  assert.ok(Math.abs((L.player.x - x0) - CARRY_SLOW) < 1e-9,
    'carry damping: moved ' + (L.player.x - x0));
  const carried = L.scene.added.find(o => Math.abs(o.position.y - 1.55) < 0.01);
  assert.ok(carried, 'crate rides at carry height');
  assert.ok(Math.abs(carried.position.z - (L.player.z + 0.95)) < 0.01,
    'crate rides 0.95 m in front');
  // slam the crate: bursts, slam haptic, respawns home after 20 s
  L.frame({ crouch: true });
  assert.equal(L.api.mode(), 'slamming');
  assert.deepEqual(L.rumbles.at(-1), [1.0, 0.6, 220]);        // slam preset
  assert.equal(carried.scale.y, 0.35);                        // burst/flattened
  const slamT = L.now();
  while (L.now() < slamT + PROP_RESPAWN_S - 0.1) L.frame({}, 0.05);
  assert.equal(carried.scale.y, 0.35);                        // not yet respawned
  while (L.now() < slamT + PROP_RESPAWN_S + 0.1) L.frame({}, 0.05);
  assert.equal(carried.scale.y, 1);                           // popped back
  assert.deepEqual([carried.position.x, carried.position.y, carried.position.z],
    [-9.5, 0, 386]);                                          // back home
  assert.equal(L.api.mode(), 'idle');
  // grab again and throw it: flies, crashes, bursts, heavy haptic
  L.player.x = -9.5; L.player.z = 384.8; L.player.heading = 0;
  L.frame(); L.frame({ interact: true });
  assert.equal(L.api.mode(), 'holding');
  L.frame({ kick: true });
  assert.equal(L.api.mode(), 'throwing');
  assert.deepEqual(L.rumbles.at(-1), [0.6, 0.3, 120]);        // throw = heavy
  L.frames(120);                                              // flight + crash
  assert.equal(L.api.mode(), 'idle');
  assert.equal(carried.scale.y, 0.35);                        // burst on landing
  // exit pad pops back to Street
  L.player.x = ROOM.exitPad.x; L.player.z = ROOM.exitPad.z;
  L.frame();
  assert.equal(L.api.inRoom(), false);
  assert.equal(L.contexts.current(), 'Street');
});

test('live: exit arena mid-grapple cleans up state and sets the prop down', () => {
  const L = liveRoom();
  L.frame();                                                  // enter
  L.player.x = -9.5; L.player.z = 384.8; L.player.heading = 0;
  L.frames(80);
  L.frame({ interact: true });                                // grab crate
  assert.equal(L.api.mode(), 'holding');
  L.frame();
  const carried = L.scene.added.find(o => Math.abs(o.position.y - 1.55) < 0.01);
  assert.ok(carried);
  L.player.x = ROOM.exitPad.x; L.player.z = ROOM.exitPad.z;   // walk out mid-carry
  L.frame();
  assert.equal(L.api.inRoom(), false);
  assert.equal(L.api.mode(), 'idle');                         // grapple reset
  assert.equal(L.contexts.current(), 'Street');               // context popped
  assert.equal(carried.position.y, 0);                        // prop set down, not floating
  // re-enter: room still works, crate grabbable again
  L.frames(80);                                               // pad cooldown (off-pad)
  L.player.x = ROOM.entryPad.x; L.player.z = ROOM.entryPad.z;
  L.frame();
  assert.equal(L.api.inRoom(), true);
  L.player.x = carried.position.x; L.player.z = carried.position.z - 1.2;
  L.player.heading = 0;
  L.frames(80);
  L.frame({ interact: true });
  assert.equal(L.api.mode(), 'holding');
});
