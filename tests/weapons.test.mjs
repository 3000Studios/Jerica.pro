// Headless tests for JC-OVERHAUL T3 paintball weapons (game/weapons.js).
// Pure logic only: the WEAPONS table + spread / reload / swap helpers.
// Run: node --test tests/weapons.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEAPONS, weaponById, effectiveSpread, deviationAtRange,
  reloadTransfer, nextWeaponId
} from '../game/weapons.js';

var NUMERIC_FIELDS = ['pellets', 'spreadHip', 'spreadAds', 'range', 'interval',
  'magSize', 'reloadTime', 'projSpeed', 'projGravity', 'zoom', 'splatR'];

test('weapons: table sanity — 4 weapons, unique ids, every stat present + positive', () => {
  assert.equal(WEAPONS.length, 4);
  assert.deepEqual(WEAPONS.map((w) => w.id), ['marker', 'shotgun', 'pistol', 'sniper'], 'swap order');
  var seen = new Set();
  for (const w of WEAPONS) {
    assert.ok(!seen.has(w.id), 'duplicate id ' + w.id);
    seen.add(w.id);
    assert.equal(typeof w.name, 'string');
    assert.ok(w.name.length > 0, w.id + ' needs a name');
    for (const f of NUMERIC_FIELDS) {
      assert.equal(typeof w[f], 'number', w.id + '.' + f + ' must be a number');
      assert.ok(Number.isFinite(w[f]) && w[f] > 0, w.id + '.' + f + ' must be positive + finite, got ' + w[f]);
    }
    assert.ok(Number.isInteger(w.magSize) && w.magSize >= 1, w.id + ' magSize >= 1');
    assert.ok(Number.isInteger(w.pellets) && w.pellets >= 1, w.id + ' pellets >= 1');
    assert.ok(w.zoom >= 1, w.id + ' zoom >= 1');
    assert.equal(typeof w.auto, 'boolean', w.id + '.auto');
    assert.equal(weaponById(w.id), w, 'weaponById round-trips ' + w.id);
  }
  assert.equal(weaponById('sniper').scope, true, 'only the sniper is scoped');
  assert.equal(weaponById('marker').auto, true, 'marker is the full-auto default');
});

test('weapons: ADS spread is tighter than hip spread for EVERY weapon', () => {
  for (const w of WEAPONS) {
    assert.ok(w.spreadAds < w.spreadHip, w.id + ': spreadAds < spreadHip');
    assert.equal(effectiveSpread(w, true), w.spreadAds);
    assert.equal(effectiveSpread(w, false), w.spreadHip);
    assert.ok(effectiveSpread(w, true) < effectiveSpread(w, false), w.id);
  }
});

test('weapons: ADS accuracy at rated range meets the class target radius', () => {
  var target = { marker: 0.35, pistol: 0.30, sniper: 0.35, shotgun: 1.2 };
  for (const w of WEAPONS) {
    var adsDev = deviationAtRange(w, true, w.range);
    assert.ok(adsDev <= target[w.id],
      w.id + ' ADS deviation at ' + w.range + 'm is ' + adsDev.toFixed(3) + 'm, target <= ' + target[w.id] + 'm');
    var hipDev = deviationAtRange(w, false, w.range);
    assert.ok(hipDev > adsDev, w.id + ': hip deviation must exceed ADS deviation at range');
  }
});

test('weapons: reloadTransfer math — full / partial / empty pool, never creates ammo', () => {
  assert.deepEqual(reloadTransfer(0, 20, 42), { mag: 20, pool: 22, moved: 20 }, 'full reload from a deep pool');
  assert.deepEqual(reloadTransfer(3, 6, 2), { mag: 5, pool: 0, moved: 2 }, 'partial: pool runs dry first');
  assert.deepEqual(reloadTransfer(0, 5, 0), { mag: 0, pool: 0, moved: 0 }, 'empty pool moves nothing');
  assert.deepEqual(reloadTransfer(20, 20, 42), { mag: 20, pool: 42, moved: 0 }, 'full mag moves nothing');
  assert.deepEqual(reloadTransfer(0, 20, 7), { mag: 7, pool: 0, moved: 7 }, 'pool smaller than the mag');
  for (const [mag, size, pool] of [[0, 20, 10], [7, 10, 3], [1, 5, 100], [4, 6, 0], [0, 6, 6]]) {
    var r = reloadTransfer(mag, size, pool);
    assert.equal(r.mag + r.pool, mag + pool, 'mag+pool conserved for ' + [mag, size, pool]);
    assert.ok(r.mag <= size, 'mag never overfills');
    assert.ok(r.pool >= 0 && r.moved >= 0, 'nothing goes negative');
  }
});

test('weapons: nextWeaponId cycles through all 4 and wraps', () => {
  var order = [];
  var id = 'marker';
  for (var i = 0; i < 4; i++) { id = nextWeaponId(id); order.push(id); }
  assert.deepEqual(order, ['shotgun', 'pistol', 'sniper', 'marker'], 'full cycle returns to marker');
  assert.equal(nextWeaponId('sniper'), 'marker', 'wraps at the end');
  assert.equal(nextWeaponId('bogus'), 'marker', 'unknown id falls back to the first weapon');
});
