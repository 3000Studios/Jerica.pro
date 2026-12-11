// Headless tests: conference-room wrestling pure logic.
// Run: node --test tests/room-wrestling.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOM, insideRoom, clampToRoom, createGrapple, grappleStep,
  slamResolution, throwVelocity, createDestructible,
  breakDestructible, stepDestructible, roomCameraFrame,
  SLAM_TIME_S, THROW_TIME_S, PROP_RESPAWN_S, ESCAPE_TAPS,
  ESCAPE_TIMEOUT_S
} from '../game/room-wrestling.js';
import { createContextStack } from '../game/input-layer.js';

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
