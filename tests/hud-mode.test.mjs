// Headless tests for JC-BUILD T1 HUD mode logic + day-cycle palette math.
// Run: node --test tests/hud-mode.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { HUD_MODES, normalizeHudMode, cycleHudMode, isHudClean, createTripleTapTracker } from '../game/hud-mode.js';
import { dayCycleState } from '../game/graphics.js';

test('modes are show/hide/clean with labels covering all', () => {
  assert.deepEqual(HUD_MODES, ['show', 'hide', 'clean']);
});
test('normalize falls back to show', () => {
  assert.equal(normalizeHudMode('clean'), 'clean');
  assert.equal(normalizeHudMode('bogus'), 'show');
  assert.equal(normalizeHudMode(undefined), 'show');
});
test('U cycles show -> hide -> clean -> show (clean restores in one press)', () => {
  assert.equal(cycleHudMode('show'), 'hide');
  assert.equal(cycleHudMode('hide'), 'clean');
  assert.equal(cycleHudMode('clean'), 'show');
});
test('isHudClean only for clean', () => {
  assert.equal(isHudClean('clean'), true);
  assert.equal(isHudClean('hide'), false);
});
test('triple-tap: three close touch taps within 900ms restore', () => {
  const tr = createTripleTapTracker({});
  assert.equal(tr.push({ t: 0, x: 100, y: 100, pointerType: 'touch' }), false);
  assert.equal(tr.push({ t: 200, x: 110, y: 105, pointerType: 'touch' }), false);
  assert.equal(tr.push({ t: 400, x: 105, y: 110, pointerType: 'touch' }), true);
});
test('triple-tap: mouse never trips it', () => {
  const tr = createTripleTapTracker({});
  tr.push({ t: 0, x: 1, y: 1, pointerType: 'mouse' });
  tr.push({ t: 100, x: 1, y: 1, pointerType: 'mouse' });
  assert.equal(tr.push({ t: 200, x: 1, y: 1, pointerType: 'mouse' }), false);
});
test('triple-tap: slow taps never trip it', () => {
  const tr = createTripleTapTracker({});
  tr.push({ t: 0, x: 1, y: 1, pointerType: 'touch' });
  tr.push({ t: 1000, x: 1, y: 1, pointerType: 'touch' });
  assert.equal(tr.push({ t: 2000, x: 1, y: 1, pointerType: 'touch' }), false);
});
test('triple-tap: taps in different corners never trip it', () => {
  const tr = createTripleTapTracker({});
  tr.push({ t: 0, x: 0, y: 0, pointerType: 'touch' });
  tr.push({ t: 100, x: 10, y: 10, pointerType: 'touch' });
  assert.equal(tr.push({ t: 200, x: 900, y: 700, pointerType: 'touch' }), false);
});
test('day cycle: midday is brighter than night and sun is floored', () => {
  const day = dayCycleState(0.5), night = dayCycleState(0.0);
  assert.ok(day.sunI > night.sunI);
  assert.ok(day.sunY >= 14 && night.sunY >= 14);
  assert.equal(dayCycleState(1.5).t, 0.5);
});
