// Headless tests for residents (game/residents.js) — Shift 2026-12-10 T1.
// Run: node --test tests/residents.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  residentProfile, dialogueFor, reactionFor, canGreet,
  RESIDENT_NAMES, RESIDENT_ROLES, GREET_COOLDOWN_MS, GLOBAL_GREET_COOLDOWN_MS
} from '../game/residents.js';

test('residentProfile: stable identity per seed, all 44 peds named', () => {
  const names = new Set();
  for (let seed = 1; seed <= 44; seed++) {
    const a = residentProfile(seed);
    const b = residentProfile(seed);
    assert.deepEqual(a, b);
    assert.ok(RESIDENT_NAMES.includes(a.name));
    assert.ok(RESIDENT_ROLES.includes(a.role));
    assert.ok(a.friendliness >= 0.4 && a.friendliness <= 1);
    names.add(a.name);
  }
  assert.equal(names.size, 44);
});

test('residentProfile: garbage seed still yields a resident', () => {
  for (const bad of [undefined, null, NaN, 0, -3, 'x']) {
    const p = residentProfile(bad);
    assert.ok(p.name && p.role);
  }
});

test('dialogueFor: fills name/role, rotates with turn, falls back', () => {
  const p = residentProfile(1);
  const line = dialogueFor(1, 'greet', 0);
  assert.ok(!line.includes('{name}') && !line.includes('{role}'));
  const lines = new Set([0, 1, 2, 3].map(t => dialogueFor(1, 'greet', t)));
  assert.ok(lines.size > 1);
  assert.equal(dialogueFor(1, 'no-such-situation', 0), dialogueFor(1, 'greet', 0));
  assert.ok(dialogueFor(2, 'startled', 0).length > 0);
  assert.ok(dialogueFor(3, 'hint', 1).length > 0);
  void p;
});

test('reactionFor: greet in range, step-aside when close, ignore far', () => {
  assert.equal(reactionFor(1, 50, 0).action, 'ignore');
  assert.equal(reactionFor(1, 2.0, 0).action, 'greet');
  assert.equal(reactionFor(1, 0.5, 0).action, 'step-aside');
  assert.equal(reactionFor(1, NaN, 0).action, 'ignore');
  // A sprinting player widens the dodge radius.
  assert.equal(reactionFor(1, 2.0, 8).action, 'step-aside');
  assert.equal(reactionFor(1, 2.0, 0).action, 'greet');
});

test('canGreet: per-resident and global cooldowns both bind', () => {
  const now = 1000000;
  assert.equal(canGreet(now, 0, 0), true);
  assert.equal(canGreet(now, now - 1000, 0), false);
  assert.equal(canGreet(now, 0, now - 1000), false);
  assert.equal(canGreet(now, now - GREET_COOLDOWN_MS - 1, now - GLOBAL_GREET_COOLDOWN_MS - 1), true);
});
