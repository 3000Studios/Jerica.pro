/* City Streets cars (2026-12-02): one procedural sedan shape (extruded side
   profile + greenhouse, beveled), built as plain BufferGeometries so the same
   parts serve the player's car, moving traffic and instanced parked cars.
   Forward is +z, wheels sit on y=0, length ~4.6 m. */
import * as THREE from '/lib/three.module.min.js'; /* JC-P4-00: CSP-safe absolute import (was bare 'three') */
import { mergeGeometries } from '../utils/BufferGeometryUtils.js';
var T = THREE;

function profile(pts) { var s = new T.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); return s; }
function extrudeSide(shape, width, bevel) {
  var g = new T.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6, steps: 1 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);           // profile x (front) -> +z
  g.computeVertexNormals();
  return g;
}

export function carGeometries() {
  var body = extrudeSide(profile([
    [-2.28, 0.34], [-2.32, 0.62], [-2.26, 0.86], [-2.02, 0.97], [-1.25, 1.0], [1.0, 0.99], [1.72, 0.92],
    [2.18, 0.82], [2.34, 0.66], [2.32, 0.42], [2.2, 0.32], [1.75, 0.3], [-1.85, 0.3]
  ]), 1.86, 0.1);
  var cabin = extrudeSide(profile([[-1.32, 0.96], [-0.86, 1.36], [0.36, 1.4], [1.08, 0.97]]), 1.56, 0.07);
  var tires = [], rims = [];
  [[0.83, 1.42], [-0.83, 1.42], [0.83, -1.42], [-0.83, -1.42]].forEach(function (p) {
    var t = new T.CylinderGeometry(0.35, 0.35, 0.26, 12); t.rotateZ(Math.PI / 2); t.translate(p[0], 0.35, p[1]); tires.push(t);
    var r = new T.CylinderGeometry(0.235, 0.235, 0.05, 10); r.rotateZ(Math.PI / 2); r.translate(p[0] + Math.sign(p[0]) * 0.12, 0.35, p[1]); rims.push(r);
  });
  var lights = [];
  [[0.6, 2.27, 0.72], [-0.6, 2.27, 0.72]].forEach(function (p) { var b = new T.BoxGeometry(0.42, 0.11, 0.1); b.translate(p[0], p[2], p[1]); lights.push(b); });
  // full-width rear light bar + two corner clusters, standing proud of the tail
  var tails = [];
  var bar = new T.BoxGeometry(1.5, 0.07, 0.06); bar.translate(0, 0.8, -2.31); tails.push(bar);
  [0.66, -0.66].forEach(function (x) { var b = new T.BoxGeometry(0.4, 0.16, 0.08); b.translate(x, 0.8, -2.3); tails.push(b); });
  var under = new T.BoxGeometry(1.7, 0.16, 4.2); under.translate(0, 0.3, 0);
  return {
    body: body, cabin: cabin, tires: mergeGeometries(tires), rims: mergeGeometries(rims),
    heads: mergeGeometries(lights), tails: mergeGeometries(tails), under: under
  };
}

export function carMaterials(paintHex, player) {
  var paint = player
    ? new T.MeshPhysicalMaterial({ color: paintHex, metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 })
    : new T.MeshStandardMaterial({ color: paintHex, metalness: 0.45, roughness: 0.35 });
  return {
    paint: paint,
    glass: new T.MeshStandardMaterial({ color: 0x0b1016, metalness: 0.9, roughness: 0.06 }),
    tire: new T.MeshStandardMaterial({ color: 0x111214, roughness: 0.92 }),
    rim: new T.MeshStandardMaterial({ color: player ? 0x1a1b1f : 0xB8BEC6, metalness: 1, roughness: player ? 0.32 : 0.25 }),
    head: new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 0.6, roughness: 0.2 }),
    tail: new T.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1a1a, emissiveIntensity: 1.1, roughness: 0.3 }),
    under: new T.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 1 })
  };
}

/* A full car group (player + traffic). Wheels are separate meshes so they can
   spin and steer. */
export function makeCar(geo, mats) {
  var g = new T.Group();
  var body = new T.Group(); g.add(body);
  function add(geom, mat, shadow) { var m = new T.Mesh(geom, mat); m.castShadow = !!shadow; m.receiveShadow = false; body.add(m); return m; }
  add(geo.body, mats.paint, true); add(geo.cabin, mats.glass, true); add(geo.under, mats.under, false);
  add(geo.heads, mats.head, false); add(geo.tails, mats.tail, false);
  var wheels = [];
  [[0.83, 1.42, 1], [-0.83, 1.42, 1], [0.83, -1.42, 0], [-0.83, -1.42, 0]].forEach(function (p) {
    var w = new T.Group(); w.position.set(p[0], 0.35, p[1]);
    var spin = new T.Group(); w.add(spin);
    var tire = new T.Mesh(new T.CylinderGeometry(0.35, 0.35, 0.26, 22), mats.tire); tire.rotation.z = Math.PI / 2; tire.castShadow = true; spin.add(tire);
    var rim = new T.Mesh(new T.CylinderGeometry(0.235, 0.235, 0.05, 14), mats.rim); rim.rotation.z = Math.PI / 2; rim.position.x = Math.sign(p[0]) * 0.12; spin.add(rim);
    var spoke = new T.Mesh(new T.BoxGeometry(0.06, 0.4, 0.07), mats.rim); spoke.position.x = Math.sign(p[0]) * 0.135; spin.add(spoke);
    var spoke2 = spoke.clone(); spoke2.rotation.x = Math.PI / 2; spin.add(spoke2);
    w.userData = { front: !!p[2], spin: spin };
    g.add(w); wheels.push(w);
  });
  g.userData = { wheels: wheels, body: body, mats: mats };
  return g;
}

/* Arcade car physics: bicycle model on flat ground. inp: {throttle -1..1, steer -1..1, brake bool,
   boost bool (turbo: higher top speed + harder acceleration), handbrake bool (hard stop + wide steering for drifts)}.
   The missions piece passes an optional spec {maxF, maxR, acc, steerK, turbo, boostMax} for its
   vehicle roster; with no spec the numbers are exactly the controls-piece ones. Spec turbo drains c.boost. */
export function stepCar(c, inp, dt, spec) {
  var MAXF = spec && spec.maxF != null ? spec.maxF : 31, MAXR = spec && spec.maxR != null ? spec.maxR : 9,
    ACC = spec && spec.acc != null ? spec.acc : 9.5, BRK = 22, DRAG = 0.35, ROLL = 1.6, WB = 2.84;
  var steerK = spec && spec.steerK != null ? spec.steerK : 1;
  /* Living Sky grip (Piece: sky): 1 = dry, lower = wet/snowy. Steering
     gets vaguer and acceleration softer; a handbrake drift gets WIDER
     the slipperier it is. Never below the caller's floor (the sky module
     clamps gripFor() at 0.62) — slippery is funny, uncontrollable is not. */
  var GRIP = spec && spec.grip != null ? spec.grip : 1;
  if (spec && spec.boostMax != null && c.boost == null) c.boost = spec.boostMax;
  var boosting = !!(inp.turbo && spec && spec.turbo && (c.boost || 0) > 0);
  if (boosting) { MAXF *= 1.45; ACC *= 1.8; c.boost = Math.max(0, c.boost - 45 * dt); }
  else if (spec && spec.boostMax != null) c.boost = Math.min(spec.boostMax, (c.boost || 0) + 10 * dt);
  if (inp.boost) { MAXF = Math.max(MAXF, 44); ACC = Math.max(ACC, 16); }
  ACC *= (0.82 + 0.18 * GRIP);
  var thr = inp.throttle || 0;
  if (inp.handbrake) { c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), BRK * 1.5 * dt); }
  else if (inp.brake) { c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), BRK * dt); }
  else if (thr > 0) { c.speed += (c.speed < -0.5 ? BRK : ACC * (1 - Math.max(0, c.speed) / MAXF * 0.6)) * thr * dt; }
  else if (thr < 0) { c.speed += (c.speed > 0.5 ? -BRK : -ACC * 0.6) * -thr * dt; }
  else { c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), (ROLL + DRAG * Math.abs(c.speed) * 0.2) * dt); }
  c.speed = Math.max(-MAXR, Math.min(MAXF, c.speed));
  var steerMax = 0.6 / (1 + Math.abs(c.speed) * 0.055) * steerK * (inp.handbrake ? 1.6 + (1 - GRIP) * 0.9 : 0.62 + 0.38 * GRIP);
  var steerIn = inp.steer || 0;
  var steerRate = Math.abs(steerIn) < 0.05 ? 10 : 6;   // hands off = quick self-centre (options forgiveness)
  c.steer += (steerIn * steerMax - c.steer) * Math.min(1, dt * steerRate);  c.heading += (c.speed / WB) * Math.tan(c.steer) * dt;
  c.x += Math.sin(c.heading) * c.speed * dt;
  c.z += Math.cos(c.heading) * c.speed * dt;
  c.wheelRot += c.speed * dt / 0.35;
}
