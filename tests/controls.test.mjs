// Headless tests for Train 1 controls settings (game/controls.js).
// Run: node --test tests/controls.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeControls, applyTouchSettings, DEFAULT_CONTROLS } from '../game/controls.js';

function fakeEl() { return { style: {} }; }

test('normalizeControls: defaults for missing/garbage input', () => {
  assert.deepEqual(normalizeControls(undefined), DEFAULT_CONTROLS);
  assert.deepEqual(normalizeControls(null), DEFAULT_CONTROLS);
  assert.deepEqual(normalizeControls('nope'), DEFAULT_CONTROLS);
  assert.deepEqual(normalizeControls(42), DEFAULT_CONTROLS);
  assert.deepEqual(normalizeControls({}), DEFAULT_CONTROLS);
  assert.deepEqual(normalizeControls({ sens: 'fast', btnScale: [], btnOpacity: NaN, layout: 'yes' }), DEFAULT_CONTROLS);
});

test('normalizeControls: sens clamps to 0.4..2', () => {
  assert.equal(normalizeControls({ sens: 0.1 }).sens, 0.4);
  assert.equal(normalizeControls({ sens: 99 }).sens, 2);
  assert.equal(normalizeControls({ sens: 1.25 }).sens, 1.25);
  assert.equal(normalizeControls({ sens: 0.4 }).sens, 0.4);
  assert.equal(normalizeControls({ sens: 2 }).sens, 2);
});

test('normalizeControls: btnScale snaps to nearest of 0.85/1/1.2', () => {
  assert.equal(normalizeControls({ btnScale: 0.85 }).btnScale, 0.85);
  assert.equal(normalizeControls({ btnScale: 0.8 }).btnScale, 0.85);
  assert.equal(normalizeControls({ btnScale: 0.95 }).btnScale, 1);
  assert.equal(normalizeControls({ btnScale: 1.1 }).btnScale, 1.2);
  assert.equal(normalizeControls({ btnScale: 3 }).btnScale, 1.2);
  assert.equal(normalizeControls({ btnScale: 0 }).btnScale, 0.85);
});

test('normalizeControls: btnOpacity clamps to 0.4..1, layout must be boolean', () => {
  assert.equal(normalizeControls({ btnOpacity: 0.1 }).btnOpacity, 0.4);
  assert.equal(normalizeControls({ btnOpacity: 2 }).btnOpacity, 1);
  assert.equal(normalizeControls({ btnOpacity: 0.7 }).btnOpacity, 0.7);
  assert.equal(normalizeControls({ layout: false }).layout, false);
  assert.equal(normalizeControls({ layout: 0 }).layout, true);
});

test('normalizeControls: returns a fresh object with only the five fields', () => {
  const out = normalizeControls({ sens: 1.5, bogus: 'x' });
  assert.deepEqual(Object.keys(out).sort(), ['btnOpacity', 'btnScale', 'layout', 'scheme', 'sens']);
  out.sens = 0.4;
  assert.equal(DEFAULT_CONTROLS.sens, 1);
});

test('applyTouchSettings: opacity lands and legacy transforms are cleared', () => {
  const root = { style: {}, dataset: {} }, stick = fakeEl(), wrap = fakeEl();
  const b1 = fakeEl(), b2 = fakeEl();
  wrap.style.transform = 'scale(1.2)'; stick.style.transform = 'scale(1.2)';
  applyTouchSettings({ root, stick, wrap, btns: [b1, b2] }, { sens: 1, btnScale: 1.2, btnOpacity: 0.7, layout: true, scheme: 'touch' });
  assert.equal(wrap.style.transform, '');
  assert.equal(stick.style.transform, '');
  assert.equal(wrap.style.opacity, '0.7');
  assert.equal(stick.style.opacity, '0.7');
  assert.equal(b1.style.opacity, '0.7');
  assert.equal(b2.style.opacity, '0.7');
  assert.equal(root.dataset.scheme, 'touch');
});

test('applyTouchSettings: scheme normalizes and root visibility stays input-owned', () => {
  const root = { style: { display: 'none' }, dataset: {} };
  applyTouchSettings({ root, stick: null, wrap: null, btns: [] }, { layout: false, scheme: 'bogus' });
  assert.equal(root.style.display, 'none');
  assert.equal(root.dataset.scheme, 'auto');
  assert.equal(normalizeControls({ scheme: 'gamepad' }).scheme, 'gamepad');
  assert.equal(normalizeControls({ scheme: 'keyboard' }).scheme, 'keyboard');
});

test('applyTouchSettings: accepts a name->element btns map', () => {
  const fire = fakeEl(), jump = fakeEl();
  applyTouchSettings({ root: null, stick: null, wrap: null, btns: { tFire: fire, tJump: jump } }, { btnOpacity: 0.5 });
  assert.equal(fire.style.opacity, '0.5');
  assert.equal(jump.style.opacity, '0.5');
});

test('applyTouchSettings: null-safe per element and for garbage input', () => {
  assert.doesNotThrow(() => applyTouchSettings(null, null));
  assert.doesNotThrow(() => applyTouchSettings(undefined, { btnScale: 1.2 }));
  assert.doesNotThrow(() => applyTouchSettings({}, {}));
  assert.doesNotThrow(() => applyTouchSettings({ root: null, stick: undefined, wrap: 42, btns: [null, undefined, {}] }, { btnScale: 0.85 }));
  const stick = fakeEl();
  applyTouchSettings({ root: null, stick, wrap: null, btns: null }, { btnScale: 0.85, btnOpacity: 1 });
  assert.equal(stick.style.transform, '');
  assert.equal(stick.style.opacity, '1');
});

test('applyTouchSettings: settings are normalized before applying', () => {
  const wrap = fakeEl(), stick = fakeEl();
  applyTouchSettings({ root: null, stick, wrap, btns: [] }, { btnScale: 1.13, btnOpacity: 5 });
  assert.equal(wrap.style.transform, '');
  assert.equal(stick.style.opacity, '1');
});
