// Headless tests for JC-OVERHAUL T2 abilities math (game/abilities.js).
// Run: node --test tests/abilities.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CROUCH_SPEED_MULT, SLIDE_TIME, SLIDE_START_SPEED, SLIDE_END_SPEED,
  SLIDE_MIN_SPEED, slideShouldStart, slideSpeedAt
} from '../game/abilities.js';

test('abilities: slide needs edge + sprint + ground + speed, all of them', () => {
  const base = { crouchEdge: true, sprint: true, grounded: true, sliding: false, speed: 8.6 };
  assert.equal(slideShouldStart(base), true);
  assert.equal(slideShouldStart({ ...base, crouchEdge: false }), false, 'a hold is not an edge');
  assert.equal(slideShouldStart({ ...base, sprint: false }), false, 'no slide from a walk');
  assert.equal(slideShouldStart({ ...base, grounded: false }), false, 'no slide mid-air');
  assert.equal(slideShouldStart({ ...base, sliding: true }), false, 'no re-trigger mid-slide');
  assert.equal(slideShouldStart({ ...base, speed: SLIDE_MIN_SPEED }), false, 'threshold is exclusive');
  assert.equal(slideShouldStart({ ...base, speed: SLIDE_MIN_SPEED + 0.1 }), true);
  assert.equal(slideShouldStart(null), false);
  assert.equal(slideShouldStart({}), false);
});

test('abilities: slide speed decays from start to end across SLIDE_TIME', () => {
  assert.equal(slideSpeedAt(SLIDE_TIME), SLIDE_START_SPEED);
  assert.equal(slideSpeedAt(0), SLIDE_END_SPEED);
  const mid = slideSpeedAt(SLIDE_TIME / 2);
  assert.ok(mid < SLIDE_START_SPEED && mid > SLIDE_END_SPEED);
  assert.equal(slideSpeedAt(99), SLIDE_START_SPEED, 'clamps above');
  assert.equal(slideSpeedAt(-1), SLIDE_END_SPEED, 'clamps below');
  assert.equal(slideSpeedAt(NaN), SLIDE_END_SPEED, 'NaN-safe');
});

test('abilities: crouch is a real slow-down, slide is fast', () => {
  assert.ok(CROUCH_SPEED_MULT > 0 && CROUCH_SPEED_MULT < 0.75);
  assert.ok(SLIDE_START_SPEED > 8.6, 'slide starts faster than sprint speed');
  assert.ok(SLIDE_TIME > 0.3 && SLIDE_TIME < 1, 'slide is a quick move, not a mode');
});
