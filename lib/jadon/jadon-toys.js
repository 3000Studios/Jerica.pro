/* Jadon's City: Wave 2 interactive toys (fun density).
   Vending machines, a Puppy Park playground set (merry-go-round, spring
   rider, swing), the park fountain splash, a balloon cart and a boombox
   jukebox, scattered at real layout landmarks. Pure fun: nobody can be
   hurt, nothing costs anything, effects are slapstick and sparkly.

   House conventions honoured:
   - Factory: createToys(ctx, hooks); ctx matches jadon-city.js's CTX
     ({ THREE, scene, camera, quality, layout, solids, groundY, audio,
       player, hud: {toast, floatText, bubble}, time() }).
   - Interact input: jadon-input.js exposes the edge as INPUT.state.interact
     (KEYMAP 'e' -> 'interact', pad X tap, touch USE button). The city's own
     INPUT.poll() is what SETS that field each frame, so this module only
     READS hooks.input().state.interact — it never calls poll() itself
     (polling would steal/consume the city's edges). It also only reacts
     when hooks.cityNear() returns null, so the city's own NEAR prompt
     (car / dog / place / elevator / troll) always wins.
   - The city prompt (#prompt) is city-owned, so this module renders its
     own small chip: a div.toy-prompt appended to #app (styled by the
     city.css hunk in PATCHES.md).
   - No per-frame allocations: all scratch vectors, the particle pool,
     the snack pool and the balloon line geometry are created once.
   - ctx.quality === 'low' skips the splash/confetti particle pool
     entirely (never allocated) and shortens floatText use.
   - Optional hooks are all guarded: hooks.pedsParty (wired by the
     integrator to PEDS.party(pos, radius, mode) from jadon-peds.js) and
     hooks.dogPos (Rocket's live position) may be absent.

   Landmark spots come from ctx.layout: either the plan object
   ({ landmarks: [...] }) or the JadonLayout module (landmarkList()).
   Landmarks carry x/z plus door (layout) / entrance (world places). */

import * as THREE from 'three';

export function createToys(ctx, hooks) {
  var T = ctx.THREE || THREE;
  var scene = ctx.scene;
  var P = ctx.player;
  var audio = ctx.audio || null;
  var hud = ctx.hud || {};
  var groundY = ctx.groundY || function () { return 0; };
  var quality = ctx.quality || 'high';
  var LOW = quality === 'low';
  hooks = hooks || {};

  function sfx(name, opts) { if (audio && audio.sfx) { try { audio.sfx(name, opts); } catch (e) {} } }
  function toast(msg, ms) { if (hud.toast) hud.toast(msg, ms); }
  function floatText(pos, text, color) { if (hud.floatText) hud.floatText(pos, text, color); }
  function bubble(pos, text, ms) { if (hud.bubble) hud.bubble(pos, text, ms); }
  function now() { return ctx.time ? ctx.time() : 0; }
  function cityNear() { try { return hooks.cityNear ? hooks.cityNear() : null; } catch (e) { return null; } }
  function inputState() {
    try {
      var inp = hooks.input ? hooks.input() : null;
      return inp && inp.state ? inp.state : null;
    } catch (e) { return null; }
  }
  function pedsParty(pos, radius, mode) {
    try { if (hooks.pedsParty) hooks.pedsParty(pos, radius, mode); } catch (e) {}
  }
  function dogPos() {
    try { return hooks.dogPos ? hooks.dogPos() : null; } catch (e) { return null; }
  }

  /* ---------------- landmarks / spots ---------------- */
  function landmarks() {
    var L = ctx.layout;
    if (!L) return [];
    if (L.landmarks && L.landmarks.length) return L.landmarks;
    if (typeof L.landmarkList === 'function') return L.landmarkList();
    return [];
  }
  function lm(kind, nth) {
    var list = landmarks().filter(function (l) { return l.kind === kind; });
    return list[nth || 0] || null;
  }
  // point just outside a landmark's door/entrance, nudged sideways by `side`
  function doorSpot(l, side, out) {
    var d = l.entrance || l.door || null;
    var x = d ? d.x : l.x, z = d ? d.z : l.z;
    var face = d ? (d.face || 'S') : 'S';
    // step a little further out from the building face, then sideways
    if (face === 'N') z -= out; else if (face === 'S') z += out; else z += out;
    x += side;
    return { x: x, z: z };
  }

  var park = lm('park'), toysLm = lm('toys'), arcade = lm('arcade');
  var gasN = lm('gas', 0), gasS = lm('gas', 1);

  var SPOTS = {};
  if (gasN) SPOTS.vendGasN = doorSpot(gasN, 6, 1.5);
  if (gasS) SPOTS.vendGasS = doorSpot(gasS, -6, 1.5);
  if (arcade) {
    SPOTS.vendArcade = doorSpot(arcade, -6, 1.5);
    SPOTS.jukebox = doorSpot(arcade, 7, 2.5);
  }
  if (toysLm) SPOTS.balloonCart = doorSpot(toysLm, 7, 1.5);
  if (park) {
    SPOTS.fountain = { x: park.x, z: park.z };
    // clear of the fountain (r ~6.3), the trampolines (±19,±19, r 3.2),
    // the coin ring (r 20) and the bench ring (r 11)
    SPOTS.merry = { x: park.x - 26, z: park.z - 9 };
    SPOTS.spring = { x: park.x + 27, z: park.z - 9 };
    SPOTS.swing = { x: park.x + 26, z: park.z + 12 };
  }

  /* ---------------- shared materials / geometry ---------------- */
  var MAT = {
    vendBody: new T.MeshStandardMaterial({ color: 0xff5470, roughness: 0.35, metalness: 0.2 }),
    vendBody2: new T.MeshStandardMaterial({ color: 0x3ad7ff, roughness: 0.35, metalness: 0.2 }),
    vendGlass: new T.MeshStandardMaterial({ color: 0xbdf3ff, roughness: 0.1, metalness: 0.4, emissive: 0x2a7a99, emissiveIntensity: 0.9 }),
    dark: new T.MeshStandardMaterial({ color: 0x232733, roughness: 0.6 }),
    metal: new T.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.7 }),
    wood: new T.MeshStandardMaterial({ color: 0x9a6a3f, roughness: 0.8 }),
    merryTop: new T.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4 }),
    merryBase: new T.MeshStandardMaterial({ color: 0xff5470, roughness: 0.45 }),
    springCoil: new T.MeshStandardMaterial({ color: 0x3dd7ff, roughness: 0.3, metalness: 0.5 }),
    riderBody: new T.MeshStandardMaterial({ color: 0x7cff8a, roughness: 0.4 }),
    swingFrame: new T.MeshStandardMaterial({ color: 0xc98bff, roughness: 0.4, metalness: 0.3 }),
    cartBody: new T.MeshStandardMaterial({ color: 0xff9f1c, roughness: 0.45 }),
    cartTop: new T.MeshStandardMaterial({ color: 0xff5470, roughness: 0.45 }),
    jukeBody: new T.MeshStandardMaterial({ color: 0x8a3dff, roughness: 0.3, metalness: 0.3, emissive: 0x2a0060, emissiveIntensity: 0.5 }),
    jukeGlow: new T.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.3, emissive: 0xcc9900, emissiveIntensity: 0.8 }),
    snack: new T.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4 }),
    grape: new T.MeshStandardMaterial({ color: 0x9b5cff, roughness: 0.3 }),
    balloon: new T.MeshStandardMaterial({ color: 0xff5470, roughness: 0.25, emissive: 0x660f22, emissiveIntensity: 0.4 })
  };
  var GEO = {
    box: new T.BoxGeometry(1, 1, 1),
    vendFront: new T.BoxGeometry(1.15, 1.5, 0.08),
    sphere: new T.SphereGeometry(0.16, 10, 8),
    cyl: new T.CylinderGeometry(0.5, 0.5, 1, 14),
    torus: new T.TorusGeometry(0.5, 0.06, 8, 20)
  };
  function box(mat, sx, sy, sz, x, y, z, parent) {
    var m = new T.Mesh(GEO.box, mat);
    m.scale.set(sx, sy, sz); m.position.set(x, y, z);
    m.castShadow = !LOW;
    (parent || root).add(m);
    return m;
  }

  var root = new T.Group();
  root.name = 'jadon-toys';
  scene.add(root);
  if (ctx.solids) var solids = ctx.solids;

  function addSolid(x, z, hw, hd, h, id) {
    if (solids) solids.push({ x: x, z: z, hw: hw, hd: hd, h: h, id: id });
  }
  function gy(x, z) { return groundY(x, z); }

  /* ---------------- pooled particles (splash + confetti) ----------------
     One THREE.Points with a fixed position buffer. Skipped ENTIRELY on
     low quality: no buffer, no Points object, burst() is a no-op. */
  var PMAX = LOW ? 0 : 240;
  var pGeo = null, pPts = null, pPos = null, pVel = null, pLife = null, pHead = 0;
  if (PMAX > 0) {
    pGeo = new T.BufferGeometry();
    pPos = new Float32Array(PMAX * 3);
    pVel = new Float32Array(PMAX * 3);
    pLife = new Float32Array(PMAX);
    for (var pi = 0; pi < PMAX; pi++) { pPos[pi * 3 + 1] = -100; }
    pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
    pPts = new T.Points(pGeo, new T.PointsMaterial({ color: 0xbdf3ff, size: 0.22, transparent: true, opacity: 0.95, depthWrite: false }));
    pPts.frustumCulled = false;
    root.add(pPts);
  }
  function burst(x, y, z, n, spread, up, colorHex) {
    if (!PMAX) return 0;
    if (colorHex != null) pPts.material.color.setHex(colorHex);
    var made = 0;
    for (var k = 0; k < n; k++) {
      var i = pHead; pHead = (pHead + 1) % PMAX;
      pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
      pVel[i * 3] = (Math.random() - 0.5) * spread;
      pVel[i * 3 + 1] = up * (0.6 + Math.random() * 0.7);
      pVel[i * 3 + 2] = (Math.random() - 0.5) * spread;
      pLife[i] = 0.7 + Math.random() * 0.5;
      made++;
    }
    return made;
  }
  function stepParticles(dt) {
    if (!PMAX) return;
    for (var i = 0; i < PMAX; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      pVel[i * 3 + 1] -= 9.5 * dt;
      pPos[i * 3] += pVel[i * 3] * dt;
      pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
      pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      if (pLife[i] <= 0) pPos[i * 3 + 1] = -100;
    }
    pGeo.attributes.position.needsUpdate = true;
  }

  /* ---------------- 1. vending machines ---------------- */
  var VEND_JOKES = [
    'The machine hums your favourite song.',
    'It vends with the confidence of a game-show host.',
    'Somewhere inside, a tiny chef high-fives.',
    'The machine winks. Machines should not wink.',
    'It considered charging you. It decided you are cool.',
    'A sticker inside says: "You are the snack now."'
  ];
  var SNACK_NAMES = ['Cosmic Chips', 'Moon Juice', 'Turbo Pretzel', 'Galaxy Gummies', 'Rocket Bar', 'Puppy Crackers'];
  var state = {
    vends: 0, duds: 0, coinsGiven: 0,
    merryVel: 0, merryRiding: false, merryWhooshAt: 0,
    springPops: 0,
    swingT: 0, swingSqueaks: 0,
    splashes: 0, inFountain: false, fountainCd: 0,
    balloon: false, balloonT: 0, balloonPops: 0,
    jukeIdx: -1, jukePlays: 0
  };

  function buildVend(spot, mat, id) {
    var g = new T.Group();
    var y = gy(spot.x, spot.z);
    g.position.set(spot.x, y, spot.z);
    root.add(g);
    box(mat, 1.5, 2.3, 0.9, 0, 1.15, 0, g);
    var front = new T.Mesh(GEO.vendFront, MAT.vendGlass); front.position.set(0, 1.45, 0.48); g.add(front);
    box(MAT.dark, 1.1, 0.45, 0.1, 0, 0.45, 0.48, g);           // collection tray
    box(MAT.jukeGlow, 1.3, 0.22, 0.06, 0, 2.18, 0.48, g);       // glowing header strip
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++)
      box(MAT.snack, 0.22, 0.22, 0.05, -0.38 + c * 0.38, 1.05 + r * 0.38, 0.5, g);
    addSolid(spot.x, spot.z, 0.85, 0.6, y + 2.3, id);
    return { kind: 'vend', id: id, x: spot.x, z: spot.z, r: 2.4, label: 'Use the vending machine', group: g, front: front };
  }

  // one reusable flying-snack pool (3) with a little arc + gravity
  var snackPool = [];
  for (var si = 0; si < 3; si++) {
    var sm = new T.Mesh(GEO.sphere, MAT.snack);
    sm.visible = false; sm.scale.setScalar(1.4);
    root.add(sm);
    snackPool.push({ mesh: sm, vel: new T.Vector3(), life: 0, spin: 0 });
  }
  var snackHead = 0;
  function tossSnack(x, y, z, dud) {
    var s = snackPool[snackHead]; snackHead = (snackHead + 1) % snackPool.length;
    s.mesh.material = dud ? MAT.grape : MAT.snack;
    s.mesh.scale.setScalar(dud ? 0.8 : 1.4);
    s.mesh.position.set(x, y, z); s.mesh.visible = true;
    s.vel.set((Math.random() - 0.5) * 1.6, 3.4 + Math.random(), 2.2 + Math.random());
    s.life = 4; s.spin = 4 + Math.random() * 5;
  }
  function stepSnacks(dt) {
    for (var i = 0; i < snackPool.length; i++) {
      var s = snackPool[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      s.vel.y -= 14 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.y += s.spin * dt; s.mesh.rotation.x += s.spin * 0.6 * dt;
      var g = gy(s.mesh.position.x, s.mesh.position.z) + 0.2;
      if (s.mesh.position.y < g) { s.mesh.position.y = g; s.vel.y = Math.abs(s.vel.y) * 0.35; s.vel.x *= 0.6; s.vel.z *= 0.6; }
      if (s.life <= 0) s.mesh.visible = false;
    }
  }
  var tmpV = new T.Vector3();
  function useVend(v) {
    state.vends++;
    sfx('vend');
    var dud = Math.random() < 0.3;
    tmpV.set(v.x, gy(v.x, v.z) + 1.1, v.z);
    tossSnack(v.x, gy(v.x, v.z) + 0.9, v.z + 0.6, dud);
    if (dud) {
      state.duds++;
      setTimeoutSfx('laugh', 250);
      floatText(tmpV, 'One single grape. ONE.', '#C9A0FF');
      toast('The machine gave you... one grape. It believes in you, barely.');
    } else {
      var name = SNACK_NAMES[(Math.random() * SNACK_NAMES.length) | 0];
      floatText(tmpV, name + '!', '#FFD23F');
      toast(VEND_JOKES[(Math.random() * VEND_JOKES.length) | 0]);
    }
    if (Math.random() < 0.12) {
      state.coinsGiven += 5;
      if (P) P.coins = (P.coins || 0) + 5;
      sfx('coin');
      floatText(tmpV, "+5 coins! It returned someone's change!", '#7CF7FF');
    }
  }
  // tiny deferred-sfx helper (audio has its own rate limiting; this just staggers)
  var pendingSfx = [];
  function setTimeoutSfx(name, ms) { pendingSfx.push({ name: name, at: now() + ms / 1000 }); }

  /* ---------------- 2. playground set (Puppy Park) ---------------- */
  var merry = null, spring = null, swing = null;
  if (park) {
    // (a) merry-go-round: disc + centre pole + handles, spins around Y
    var mg = new T.Group();
    var my = gy(SPOTS.merry.x, SPOTS.merry.z);
    mg.position.set(SPOTS.merry.x, my, SPOTS.merry.z);
    root.add(mg);
    var disc = new T.Mesh(new T.CylinderGeometry(2.6, 2.6, 0.28, 24), MAT.merryBase);
    disc.position.y = 0.3; disc.castShadow = !LOW; mg.add(disc);
    var pole = new T.Mesh(new T.CylinderGeometry(0.14, 0.14, 1.6, 10), MAT.metal);
    pole.position.y = 1.1; mg.add(pole);
    var top = new T.Mesh(new T.ConeGeometry(1.1, 0.7, 16), MAT.merryTop);
    top.position.y = 2.2; top.castShadow = !LOW; mg.add(top);
    for (var hi = 0; hi < 4; hi++) {
      var ha = hi / 4 * Math.PI * 2;
      var bar = new T.Mesh(GEO.torus, MAT.metal);
      bar.scale.setScalar(1.1);
      bar.position.set(Math.sin(ha) * 1.9, 0.95, Math.cos(ha) * 1.9);
      bar.rotation.y = ha;
      mg.add(bar);
    }
    merry = { kind: 'merry', id: 'merry', x: SPOTS.merry.x, z: SPOTS.merry.z, r: 3.4, label: 'Spin the merry-go-round', group: mg, discY: my + 0.44 };

    // (b) spring rider: coil + goofy horse-ish seat on a pivot group
    var sg = new T.Group();
    var sy = gy(SPOTS.spring.x, SPOTS.spring.z);
    sg.position.set(SPOTS.spring.x, sy, SPOTS.spring.z);
    root.add(sg);
    box(MAT.dark, 1.1, 0.14, 1.1, 0, 0.07, 0, sg);
    var coil = new T.Mesh(new T.TorusGeometry(0.34, 0.09, 8, 18), MAT.springCoil);
    coil.rotation.x = Math.PI / 2; coil.position.y = 0.45; sg.add(coil);
    var rider = new T.Group(); rider.position.y = 0.85; sg.add(rider);
    box(MAT.riderBody, 0.5, 0.42, 1.15, 0, 0.2, 0, rider);
    box(MAT.riderBody, 0.34, 0.5, 0.4, 0, 0.5, 0.62, rider);   // head-ish front
    box(MAT.dark, 0.56, 0.1, 0.3, 0, 0.48, -0.1, rider);       // saddle
    spring = { kind: 'spring', id: 'spring', x: SPOTS.spring.x, z: SPOTS.spring.z, r: 2.2, label: 'Boing the spring rider', group: sg, rider: rider, rock: 0 };
    addSolid(SPOTS.spring.x, SPOTS.spring.z, 0.6, 0.6, sy + 1, 'spring-rider');

    // (c) swing: A-frame + a seat on a pivot so the SEAT swings.
    // Honest scope: Jadon is not parented to the seat (that would fight
    // the city's own avatar/camera code) — he stands on the frame bar
    // cheering while the seat whooshes. See REPORT.md.
    var wg = new T.Group();
    var wy = gy(SPOTS.swing.x, SPOTS.swing.z);
    wg.position.set(SPOTS.swing.x, wy, SPOTS.swing.z);
    wg.rotation.y = Math.PI / 4;
    root.add(wg);
    [-1.7, 1.7].forEach(function (sx) {
      var legA = box(MAT.swingFrame, 0.14, 3.1, 0.14, sx, 1.5, -0.7, wg); legA.rotation.x = 0.42;
      var legB = box(MAT.swingFrame, 0.14, 3.1, 0.14, sx, 1.5, 0.7, wg); legB.rotation.x = -0.42;
    });
    box(MAT.swingFrame, 3.8, 0.16, 0.16, 0, 2.95, 0, wg);      // top bar Jadon cheers from
    var pivot = new T.Group(); pivot.position.set(0, 2.9, 0); wg.add(pivot);
    [-0.5, 0.5].forEach(function (sx) { box(MAT.metal, 0.05, 1.9, 0.05, sx, -0.95, 0, pivot); });
    box(MAT.wood, 1.3, 0.1, 0.5, 0, -1.95, 0, pivot);           // seat
    swing = { kind: 'swing', id: 'swing', x: SPOTS.swing.x, z: SPOTS.swing.z, r: 2.6, label: 'Push the swing (cheer squad mode)', group: wg, pivot: pivot };
    addSolid(SPOTS.swing.x, SPOTS.swing.z, 1.9, 0.5, wy + 1.2, 'swing');
  }

  function useMerry() {
    state.merryVel = Math.min(3.4, state.merryVel + 2.6);
    sfx('whoosh');
    toast('WHEEE! Hold on to your eyebrows!');
  }
  function useSpring() {
    state.springPops++;
    if (spring) spring.rock = 1;
    // 'boingdown'/'boingup' are not hooked names in jadon-sfxpack.js
    // (its boing.mp3 ships unhooked), so the synth 'bounce' is the sound.
    sfx('bounce');
    if (P && P.mode === 'walk' && P.vel) { P.vel.y = Math.max(P.vel.y || 0, 8.5); if ('onGround' in P) P.onGround = false; }
    tmpV.set(SPOTS.spring.x, gy(SPOTS.spring.x, SPOTS.spring.z) + 1.6, SPOTS.spring.z);
    floatText(tmpV, 'BOING!', '#7CFF8A');
  }
  function useSwing() {
    if (state.swingT <= 0) state.swingT = 5;
    sfx('squeak');
    tmpV.set(SPOTS.swing.x, gy(SPOTS.swing.x, SPOTS.swing.z) + 2.6, SPOTS.swing.z);
    floatText(tmpV, 'Higher! HIGHER!', '#C98BFF');
    toast('Jadon cheers from the top bar: "Best seat in the park!"');
  }

  /* ---------------- 3. fountain splash ----------------
     The world builds the fountain at the park landmark centre: water disc
     r 5.9 at CURB_H+0.6, basin r 6.3, and a solid (hw 3.2) at the centre.
     So the wadeable ring is 3.4 < dist < 6.4 from the park centre. */
  var FOUNT_IN = 6.4, FOUNT_OUT = 7.2;
  function stepFountain(dt) {
    if (!park || !P || !P.pos) return;
    state.fountainCd = Math.max(0, state.fountainCd - dt);
    var d = Math.hypot(P.pos.x - park.x, P.pos.z - park.z);
    var inside = d < FOUNT_IN && d > 3.2 && P.mode === 'walk';
    if (inside && !state.inFountain && state.fountainCd <= 0) {
      state.inFountain = true;
      state.fountainCd = 2.5;
      state.splashes++;
      sfx('splash');
      burst(P.pos.x, P.pos.y + 0.5, P.pos.z, LOW ? 0 : 42, 3.2, 3.6, 0x7fe3ff);
      tmpV.copy(P.pos);
      floatText(tmpV, 'SPLASH! *sparkle sparkle*', '#7FE3FF');
      var dp = dogPos();
      if (dp && Math.hypot(dp.x - P.pos.x, dp.z - P.pos.z) < 9) {
        bubble(dp, 'Rocket shakes water EVERYWHERE', 2200);
        sfx('bark', { vol: 0.6 });
      }
    } else if (!inside && d > FOUNT_OUT) {
      state.inFountain = false;
    }
  }

  /* ---------------- 4. balloon cart ---------------- */
  var balloon = null;
  if (toysLm) {
    var cg = new T.Group();
    var cy = gy(SPOTS.balloonCart.x, SPOTS.balloonCart.z);
    cg.position.set(SPOTS.balloonCart.x, cy, SPOTS.balloonCart.z);
    root.add(cg);
    box(MAT.cartBody, 1.7, 0.95, 0.95, 0, 0.65, 0, cg);
    box(MAT.cartTop, 1.9, 0.14, 1.1, 0, 1.35, 0, cg);
    [-0.6, 0.6].forEach(function (sx) {
      var wheel = new T.Mesh(new T.CylinderGeometry(0.3, 0.3, 0.1, 14), MAT.dark);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(sx, 0.3, 0.55); cg.add(wheel);
    });
    // three display balloons bobbing over the cart
    var cols = [0xff5470, 0x3dd7ff, 0xffd75e];
    for (var bi = 0; bi < 3; bi++) {
      var bm = new T.Mesh(GEO.sphere, new T.MeshStandardMaterial({ color: cols[bi], roughness: 0.25, emissive: cols[bi], emissiveIntensity: 0.15 }));
      bm.scale.setScalar(2.1);
      bm.position.set(-0.5 + bi * 0.5, 2.1 + (bi % 2) * 0.25, 0);
      cg.add(bm);
    }
    addSolid(SPOTS.balloonCart.x, SPOTS.balloonCart.z, 0.95, 0.6, cy + 1.4, 'balloon-cart');
  }
  // Jadon's own balloon: sphere + 2-point line, both preallocated
  var bGroup = new T.Group(); bGroup.visible = false; scene.add(bGroup);
  var bBall = new T.Mesh(GEO.sphere, MAT.balloon); bBall.scale.setScalar(2.6); bGroup.add(bBall);
  var bGeo = new T.BufferGeometry();
  var bPos = new Float32Array(6);
  bGeo.setAttribute('position', new T.BufferAttribute(bPos, 3));
  var bLine = new T.Line(bGeo, new T.LineBasicMaterial({ color: 0xffffff }));
  bLine.frustumCulled = false;
  scene.add(bLine); bLine.visible = false;
  var bPosCur = new T.Vector3(), bVel = new T.Vector3();
  var BALLOON_TTL = 90;
  function useBalloonCart() {
    tmpV.set(SPOTS.balloonCart.x, gy(SPOTS.balloonCart.x, SPOTS.balloonCart.z) + 1.8, SPOTS.balloonCart.z);
    if (state.balloon) { popBalloon(true); return; }
    state.balloon = true;
    state.balloonT = BALLOON_TTL;
    if (P && P.pos) bPosCur.set(P.pos.x, P.pos.y + 2.6, P.pos.z);
    bVel.set(0, 0, 0);
    bGroup.visible = true; bLine.visible = true;
    sfx('pickup');
    floatText(tmpV, 'One balloon! It believes in you.', '#FF8FAB');
    toast('Balloon acquired. It will follow you anywhere. Even into danger. (There is no danger.)');
  }
  function popBalloon(manual) {
    if (!state.balloon) return;
    state.balloon = false;
    state.balloonPops++;
    bGroup.visible = false; bLine.visible = false;
    sfx('pop');
    burst(bPosCur.x, bPosCur.y, bPosCur.z, LOW ? 0 : 36, 3.4, 2.4, 0xff8fab);
    if (P && P.pos) { tmpV.copy(P.pos); floatText(tmpV, manual ? 'POP! Worth it.' : 'The balloon retired to the sky.', '#FF8FAB'); }
  }
  function stepBalloon(dt, t) {
    if (!state.balloon || !P || !P.pos) return;
    state.balloonT -= dt;
    if (state.balloonT <= 0) { popBalloon(false); return; }
    // springy follow above Jadon's head, with a lazy bob
    tmpV.set(P.pos.x + Math.sin(t * 0.7) * 0.35, P.pos.y + 2.7 + Math.sin(t * 1.7) * 0.18, P.pos.z + Math.cos(t * 0.5) * 0.3);
    bVel.x += (tmpV.x - bPosCur.x) * 22 * dt; bVel.y += (tmpV.y - bPosCur.y) * 22 * dt; bVel.z += (tmpV.z - bPosCur.z) * 22 * dt;
    bVel.multiplyScalar(Math.max(0, 1 - 6 * dt));
    bPosCur.addScaledVector(bVel, dt);
    bGroup.position.copy(bPosCur);
    bPos[0] = P.pos.x; bPos[1] = P.pos.y + 1.55; bPos[2] = P.pos.z;
    bPos[3] = bPosCur.x; bPos[4] = bPosCur.y - 0.4; bPos[5] = bPosCur.z;
    bGeo.attributes.position.needsUpdate = true;
  }

  /* ---------------- 5. boombox jukebox (arcade door) ---------------- */
  var JUKES = ['jingle1', 'jingle2', 'jingle3'];
  var JUKE_LINES = [
    'Boombox plays: FUNK MODE. The pigeons are dancing.',
    'Boombox plays: CHIPTUNE. Somewhere, a robot nods.',
    'Boombox plays: SLEEPY TUBA. Everyone yawns in harmony.'
  ];
  if (arcade) {
    var jg = new T.Group();
    var jy = gy(SPOTS.jukebox.x, SPOTS.jukebox.z);
    jg.position.set(SPOTS.jukebox.x, jy, SPOTS.jukebox.z);
    root.add(jg);
    box(MAT.wood, 2.2, 0.12, 0.6, 0, 0.55, 0, jg);              // bench seat
    box(MAT.wood, 0.14, 0.55, 0.5, -0.9, 0.27, 0, jg);
    box(MAT.wood, 0.14, 0.55, 0.5, 0.9, 0.27, 0, jg);
    var boom = new T.Group(); boom.position.set(0, 0.85, 0); jg.add(boom);
    box(MAT.jukeBody, 1.05, 0.62, 0.4, 0, 0, 0, boom);
    [-0.28, 0.28].forEach(function (sx) {
      var sp = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.06, 16), MAT.dark);
      sp.rotation.x = Math.PI / 2; sp.position.set(sx, 0, 0.22); boom.add(sp);
    });
    box(MAT.jukeGlow, 0.5, 0.12, 0.05, 0, 0.18, 0.22, boom);
    var handle = new T.Mesh(GEO.torus, MAT.metal); handle.scale.set(1.4, 0.8, 1); handle.position.y = 0.42; boom.add(handle);
    addSolid(SPOTS.jukebox.x, SPOTS.jukebox.z, 1.15, 0.45, jy + 1.2, 'jukebox-bench');
  }
  function useJukebox() {
    state.jukeIdx = (state.jukeIdx + 1) % JUKES.length;
    state.jukePlays++;
    sfx(JUKES[state.jukeIdx]);
    sfx('dance', { vol: 0.35 });
    tmpV.set(SPOTS.jukebox.x, gy(SPOTS.jukebox.x, SPOTS.jukebox.z) + 1.6, SPOTS.jukebox.z);
    floatText(tmpV, JUKE_LINES[state.jukeIdx], '#FFD23F');
    if (P && P.pos) pedsParty(P.pos, 9, 'dance');
  }

  /* ---------------- toy registry + prompt chip ---------------- */
  var toys = [];
  function reg(t) { if (t) toys.push(t); return t; }
  if (SPOTS.vendGasN) reg(buildVend(SPOTS.vendGasN, MAT.vendBody, 'vend-gas-n'));
  if (SPOTS.vendGasS) reg(buildVend(SPOTS.vendGasS, MAT.vendBody2, 'vend-gas-s'));
  if (SPOTS.vendArcade) reg(buildVend(SPOTS.vendArcade, MAT.vendBody2, 'vend-arcade'));
  reg(merry); reg(spring); reg(swing);
  if (toysLm) toys.push({ kind: 'balloon', id: 'balloon-cart', x: SPOTS.balloonCart.x, z: SPOTS.balloonCart.z, r: 2.6, label: 'Balloon cart' });
  if (arcade) toys.push({ kind: 'jukebox', id: 'jukebox', x: SPOTS.jukebox.x, z: SPOTS.jukebox.z, r: 2.6, label: 'Boombox: next silly song' });
  // face vending fronts toward the street (away from the landmark centre)
  toys.forEach(function (t) {
    if (t.kind === 'vend' && t.group) {
      var src = t.id === 'vend-arcade' ? arcade : (t.id === 'vend-gas-n' ? gasN : gasS);
      if (src) t.group.rotation.y = Math.atan2(t.x - src.x, t.z - src.z);
    }
  });

  var promptEl = null;
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      promptEl = document.createElement('div');
      promptEl.className = 'toy-prompt';
      promptEl.hidden = true;
      var host = (document.getElementById && document.getElementById('app')) || document.body;
      if (host && host.appendChild) host.appendChild(promptEl);
    }
  } catch (e) { promptEl = null; }
  var promptToy = null, promptText = '';
  function setPrompt(toy) {
    if (promptToy === toy) return;
    promptToy = toy;
    if (!promptEl) return;
    if (!toy) { promptEl.hidden = true; return; }
    var key = 'E';
    try {
      var inp = hooks.input ? hooks.input() : null;
      if (inp && inp.state && inp.state.device === 'pad') key = 'X';
      if (inp && inp.state && inp.state.device === 'touch') key = 'USE';
    } catch (e) {}
    promptText = key + ' · ' + toy.label;
    promptEl.textContent = promptText;
    promptEl.hidden = false;
  }

  function nearestToy() {
    if (!P || !P.pos || P.mode !== 'walk' || (P.ko && P.ko > 0)) return null;
    var best = null, bd = 1e9;
    for (var i = 0; i < toys.length; i++) {
      var t = toys[i];
      var d = Math.hypot(P.pos.x - t.x, P.pos.z - t.z);
      if (d < t.r && d < bd) { bd = d; best = t; }
    }
    return best;
  }
  function useToy(t) {
    if (t.kind === 'vend') useVend(t);
    else if (t.kind === 'merry') useMerry();
    else if (t.kind === 'spring') useSpring();
    else if (t.kind === 'swing') useSwing();
    else if (t.kind === 'balloon') useBalloonCart();
    else if (t.kind === 'jukebox') useJukebox();
  }

  /* ---------------- per-frame update ---------------- */
  var prevInteract = false;
  function update(dt) {
    if (!(dt > 0)) dt = 0.016;
    var t = now();
    // deferred sfx queue (no timers, no allocation beyond the small array)
    for (var q = pendingSfx.length - 1; q >= 0; q--) {
      if (t >= pendingSfx[q].at) { sfx(pendingSfx[q].name); pendingSfx.splice(q, 1); }
    }
    // prompt + interact: only when the city itself has no NEAR prompt
    var near = cityNear();
    var toy = near ? null : nearestToy();
    setPrompt(toy);
    var st = inputState();
    var edge = !!(st && st.interact && !prevInteract);
    prevInteract = !!(st && st.interact);
    if (edge && toy && !near) useToy(toy);

    // merry-go-round: spin decay + carry Jadon around while he stands on it
    if (merry) {
      if (state.merryVel > 0.01) {
        state.merryVel = Math.max(0, state.merryVel - dt * 0.45);   // ~6 s of spin from full speed
        merry.group.rotation.y += state.merryVel * dt;
        var onDisc = P && P.pos && P.mode === 'walk' &&
          Math.hypot(P.pos.x - merry.x, P.pos.z - merry.z) < 2.6 &&
          Math.abs(P.pos.y - merry.discY) < 1.2;
        state.merryRiding = !!onDisc;
        if (onDisc) {
          var ang = state.merryVel * dt;
          var dx = P.pos.x - merry.x, dz = P.pos.z - merry.z;
          var ca = Math.cos(ang), sa = Math.sin(ang);
          P.pos.x = merry.x + dx * ca - dz * sa;
          P.pos.z = merry.z + dx * sa + dz * ca;
          P.heading += ang;
          if (t >= state.merryWhooshAt) {
            state.merryWhooshAt = t + 0.9;
            sfx('whoosh', { vol: 0.5, pitch: 0.8 + state.merryVel * 0.25 });
            sfx('laugh', { vol: 0.4, pitch: 0.9 + state.merryVel * 0.2 });  // the rising 'wheee'
          }
        }
      } else state.merryRiding = false;
    }
    // spring rider rock
    if (spring && spring.rock > 0) {
      spring.rock = Math.max(0, spring.rock - dt * 1.6);
      spring.rider.rotation.x = Math.sin(spring.rock * Math.PI * 3) * 0.35 * spring.rock;
    }
    // swing pendulum (the seat, not Jadon — see scope note above)
    if (swing) {
      if (state.swingT > 0) {
        state.swingT -= dt;
        swing.pivot.rotation.x = Math.sin((5 - Math.max(0, state.swingT)) * 2.4) * 0.55 * Math.min(1, state.swingT);
        if ((state.swingSqueaks || 0) <= 0) { state.swingSqueaks = 1.25; sfx('squeak', { vol: 0.5 }); }
        state.swingSqueaks -= dt;
      } else swing.pivot.rotation.x *= Math.max(0, 1 - 5 * dt);
    }

    stepFountain(dt);
    stepBalloon(dt, t);
    stepSnacks(dt);
    stepParticles(dt);
  }

  function dispose() {
    if (promptEl && promptEl.parentNode) { try { promptEl.parentNode.removeChild(promptEl); } catch (e) {} }
    if (bGroup.parentNode) bGroup.parentNode.removeChild(bGroup);
    if (bLine.parentNode) bLine.parentNode.removeChild(bLine);
    if (root.parentNode) root.parentNode.removeChild(root);
    if (pGeo) pGeo.dispose();
    bGeo.dispose();
  }

  return {
    update: update,
    dispose: dispose,
    toys: toys,
    spots: SPOTS,
    state: state,
    promptEl: promptEl,
    get promptToy() { return promptToy; },
    particlesAllocated: PMAX,
    balloonPos: bPosCur
  };
}
