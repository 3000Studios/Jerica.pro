// Headless tests for Xbox FPS weapons (game/fps-weapons.js).
// Pure logic: equip machine, camera blend, recoil, ballistics,
// aim assist, ammo HUD, viewmodel pose, hit marker/particles.
// Run: node --test tests/fps-weapons.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEquipState, equipStep, adsStep, isEquipped, canFireState,
  cameraPoseBlend, aimForward, fpsFov, smoothstep,
  createRecoil, recoilKick, recoilStep, RECOIL,
  ballisticStep, simulateBallistic, raySphere, aimAssist,
  ammoHudState, viewmodelPose,
  createHitmarker, triggerHitmarker, hitmarkerStep, particleStep,
  EQUIP_TIME_S, HOLSTER_TIME_S
} from '../game/fps-weapons.js';
import { weaponById } from '../game/weapons.js';
import { frameFromState, createContextStack, AIM_ASSIST } from '../game/input-layer.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('equip machine: holstered -> equipping -> equipped -> holstering -> holstered', () => {
  const st = createEquipState();
  assert.equal(st.mode, 'holstered');
  assert.equal(isEquipped(st), false);
  assert.equal(equipStep(st, 'equip', 0).type, 'equip-start');
  equipStep(st, null, EQUIP_TIME_S / 2);
  assert.equal(st.mode, 'equipping');
  assert.ok(near(st.blend, 0.5, 1e-9));
  assert.equal(canFireState(st, false), true, 'can fire mid-raise past 0.25');
  equipStep(st, null, EQUIP_TIME_S);
  assert.equal(st.mode, 'equipped');
  assert.equal(st.blend, 1);
  assert.equal(equipStep(st, 'holster', 0).type, 'holster-start');
  equipStep(st, null, HOLSTER_TIME_S);
  assert.equal(st.mode, 'holstered');
  assert.equal(st.blend, 0);
  assert.equal(canFireState(st, false), false);
  assert.equal(canFireState(st, true), false, 'blocked never fires');
});

test('equip machine: toggle + snap-holster (drive/fly/cutscene/room)', () => {
  const st = createEquipState();
  equipStep(st, 'toggle', 0);
  assert.equal(st.mode, 'equipping');
  equipStep(st, null, 1);
  equipStep(st, 'toggle', 0);
  assert.equal(st.mode, 'holstering');
  equipStep(st, null, HOLSTER_TIME_S / 2);
  equipStep(st, 'equip', 0); /* re-raise mid-holster */
  assert.equal(st.mode, 'equipping');
  const ev = equipStep(st, 'snap-holster', 0);
  assert.equal(ev.type, 'snap-holster');
  assert.deepEqual([st.mode, st.blend, st.adsBlend], ['holstered', 0, 0]);
});

test('ads blend: only while equipped, timed both ways', () => {
  const st = createEquipState();
  assert.equal(adsStep(st, true, 1), 0, 'holstered cannot ADS');
  equipStep(st, 'equip', 0);
  equipStep(st, null, 1);
  adsStep(st, true, 0.08);
  assert.ok(st.adsBlend > 0.4 && st.adsBlend < 0.6);
  adsStep(st, true, 1);
  assert.equal(st.adsBlend, 1);
  adsStep(st, false, 1);
  assert.equal(st.adsBlend, 0);
});

test('context stack: FPS push/pop over Street, Room stays on top', () => {
  const stack = createContextStack('Street');
  stack.push('FPS');
  assert.equal(stack.current(), 'FPS');
  stack.push('Room');
  assert.equal(stack.current(), 'Room');
  stack.pop('FPS'); /* non-top pop is a no-op: wrestling owns input */
  assert.equal(stack.current(), 'Room');
  stack.pop('Room');
  assert.equal(stack.current(), 'FPS');
  stack.pop('FPS');
  assert.equal(stack.current(), 'Street');
});

test('camera blend: endpoints exact, midpoint smoothstepped, fov blends', () => {
  const third = { pos: { x: 0, y: 4, z: -6 }, look: { x: 0, y: 1.5, z: 0 }, fov: 64 };
  const first = { pos: { x: 0, y: 1.42, z: 0 }, look: { x: 0, y: 1.42, z: 10 }, fov: 68 };
  const a = cameraPoseBlend(third, first, 0);
  assert.deepEqual(a.pos, third.pos);
  assert.equal(a.fov, 64);
  const b = cameraPoseBlend(third, first, 1);
  assert.deepEqual(b.pos, first.pos);
  assert.equal(b.fov, 68);
  const mid = cameraPoseBlend(third, first, 0.5);
  assert.ok(near(mid.pos.z, -3), 'smoothstep(0.5)=0.5');
  assert.ok(smoothstep(0.25) < 0.25, 'ease-in');
  assert.ok(smoothstep(0.75) > 0.75, 'ease-out');
});

test('aim forward + fps fov: yaw/pitch convention, ADS zoom', () => {
  const f = aimForward(0, 0);
  assert.ok(near(f.x, 0) && near(f.y, 0) && near(f.z, 1));
  assert.ok(aimForward(0, 0.5).y > 0, 'positive pitch looks up');
  assert.ok(aimForward(Math.PI / 2, 0).x > 0.99, 'yaw PI/2 faces +X');
  assert.equal(fpsFov(1.6, 0), 68, 'hip fov');
  assert.ok(near(fpsFov(4, 1), 16), 'sniper ADS fov 64/4');
  assert.ok(fpsFov(1.6, 0.5) < 68 && fpsFov(1.6, 0.5) > 40);
});

test('rawLook spec rates through input layer: deadzone, ADS, assist', () => {
  const full = frameFromState({}, { rawLook: { x: 1, y: 0 }, dt: 0.1, settings: { sensitivity: 6 } });
  assert.ok(near(full.look.x, 240 * Math.PI / 180 * 0.1, 1e-9), '240 deg/s yaw');
  const dead = frameFromState({}, { rawLook: { x: 0.1, y: 0 }, dt: 0.1 });
  assert.equal(dead.look.x, 0, 'inside deadzone = no look');
  const ads = frameFromState({}, { rawLook: { x: 1, y: 0 }, dt: 0.1, ads: true, zoom: 2 });
  assert.ok(near(ads.look.x, full.look.x * 0.275, 1e-9), 'ADS x0.55/zoom');
  const assist = frameFromState({}, { rawLook: { x: 1, y: 0 }, dt: 0.1, assist: true });
  assert.ok(near(assist.look.x, full.look.x * AIM_ASSIST, 1e-9), 'assist x0.65');
});

test('recoil: kick rises, ADS softer, spring recovers to centre', () => {
  const hip = createRecoil();
  recoilKick(hip, 'marker', false);
  recoilStep(hip, 'marker', 1 / 60);
  assert.ok(hip.pitch > 0, 'muzzle climbs');
  const ads = createRecoil();
  recoilKick(ads, 'marker', true);
  recoilStep(ads, 'marker', 1 / 60);
  assert.ok(ads.pitch < hip.pitch, 'ADS kick softer');
  const sniper = createRecoil();
  recoilKick(sniper, 'sniper', false);
  recoilStep(sniper, 'sniper', 1 / 60);
  assert.ok(sniper.pitch > hip.pitch, 'sniper kicks hardest');
  for (let i = 0; i < 240; i++) recoilStep(hip, 'marker', 1 / 60);
  assert.ok(Math.abs(hip.pitch) < 0.001 && Math.abs(hip.yaw) < 0.001, 'recovered');
  assert.ok(RECOIL.shotgun.pitch > RECOIL.pistol.pitch);
});

test('ballistics: gravity drop, ground landing, range cap', () => {
  const marker = weaponById('marker');
  const flat = simulateBallistic({ x: 0, y: 1.42, z: 0 }, { x: 0, y: 0, z: 1 }, marker);
  assert.equal(flat.ground, true, 'flat shot drops to ground');
  assert.ok(flat.z > 10 && flat.z < marker.range, 'lands downrange: ' + flat.z.toFixed(1));
  assert.ok(flat.t > 0.2 && flat.t < 1);
  const up = simulateBallistic({ x: 0, y: 1.42, z: 0 }, aimForward(0, 0.6), weaponById('sniper'));
  assert.ok(up.t <= 90 / 70 + 1e-9, 'range cap by flight time');
  const p = { x: 0, y: 2, z: 0, vx: 0, vy: 0, vz: 10, t: 0 };
  ballisticStep(p, 0.1, 10, 0);
  assert.ok(p.y < 2 && p.z > 0.9, 'step integrates gravity + travel');
});

test('raySphere + aim assist cone/slowdown', () => {
  const origin = { x: 0, y: 1.42, z: 0 };
  const dir = aimForward(0, 0);
  assert.ok(near(raySphere(origin, dir, { x: 0, y: 1.42, z: 10 }, 0.48), 9.52, 1e-9));
  assert.equal(raySphere(origin, dir, { x: 5, y: 1.42, z: 10 }, 0.48), null);
  const hit = aimAssist(origin, dir, [{ x: 0.4, y: 1.42, z: 12, ref: 'ped' }], 38, 0.085);
  assert.equal(hit.ref, 'ped');
  assert.equal(hit.scale, AIM_ASSIST);
  assert.equal(aimAssist(origin, dir, [{ x: 6, y: 1.42, z: 12 }], 38, 0.085), null,
    'outside cone = no slowdown');
  assert.equal(aimAssist(origin, dir, [{ x: 0, y: 1.42, z: 60 }], 38, 0.085), null,
    'beyond weapon range = no slowdown');
});

test('ammo HUD state: low/empty/reload flags, clamped counts', () => {
  const marker = weaponById('marker');
  const full = ammoHudState(marker, 20, 30, false, 0);
  assert.deepEqual([full.mag, full.pool, full.low, full.empty, full.canReload],
    [20, 30, false, false, false]);
  assert.equal(ammoHudState(marker, 5, 30, false, 0).low, true);
  assert.equal(ammoHudState(marker, 0, 30, false, 0).empty, true);
  assert.equal(ammoHudState(marker, 0, 0, false, 0).canReload, false);
  const rel = ammoHudState(marker, 3, 30, true, 0.5);
  assert.equal(rel.reloading, true);
  assert.equal(rel.reloadFrac, 0.5);
  assert.equal(ammoHudState(marker, -4, -1, false, 9).mag, 0);
});

test('viewmodel pose: hip vs ADS, equip raise, reload/swap dip, bob', () => {
  const hip = viewmodelPose({ adsBlend: 0, equipBlend: 1 });
  assert.ok(near(hip.x, 0.26) && near(hip.y, -0.22));
  const ads = viewmodelPose({ adsBlend: 1, equipBlend: 1 });
  assert.ok(near(ads.x, 0) && near(ads.y, -0.145), 'ADS centred on sight');
  const raising = viewmodelPose({ adsBlend: 0, equipBlend: 0 });
  assert.ok(raising.y < hip.y - 0.3, 'holstered pose sits low');
  const reload = viewmodelPose({ adsBlend: 0, equipBlend: 1, reloading: true, reloadFrac: 0.5 });
  assert.ok(reload.y < hip.y && reload.rotX < 0, 'reload dips + tilts');
  const swap = viewmodelPose({ adsBlend: 0, equipBlend: 1, swapFrac: 1 });
  assert.ok(swap.y < hip.y, 'swap dips');
  const bob = viewmodelPose({ adsBlend: 0, equipBlend: 1, speed: 4.2, grounded: true, bobPhase: Math.PI / 2 });
  assert.ok(Math.abs(bob.x - hip.x) > 0.005, 'movement bob offsets viewmodel');
  const kick = viewmodelPose({ adsBlend: 0, equipBlend: 1, recoilPitch: 0.1 });
  assert.ok(kick.z > hip.z && kick.rotX > 0, 'recoil kicks back/up');
});

test('hit marker + particles: timed, gravity, ground bounce, death', () => {
  const hm = createHitmarker();
  triggerHitmarker(hm, 'resident');
  assert.equal(hitmarkerStep(hm, 0.1), true);
  assert.equal(hitmarkerStep(hm, 0.2), false);
  assert.equal(hm.kind, null);
  const p = { x: 0, y: 1, z: 0, vx: 1, vy: 2, vz: 0, life: 0.5 };
  assert.equal(particleStep(p, 0.1), true);
  assert.ok(p.x > 0 && p.vy < 2, 'gravity acts');
  const g = { x: 0, y: 0.04, z: 0, vx: 1, vy: -3, vz: 0, life: 0.5 };
  particleStep(g, 0.05);
  assert.equal(g.y, 0.03, 'floored at ground');
  assert.ok(g.vy > 0, 'bounces');
  assert.equal(particleStep(p, 1), false, 'life expires');
});
