// Jerica's City V12 — In-Game City Opener (game-opener.js)
// Procedural three.js sunrise city sequence. Static HTML + vanilla ES module.
// Honest scope: this is an INTRO only — the playable game lives at /game/.
// Handoff: end card / Continue goes to /game/; with ?next=game the intro
// auto-redirects to /game/?play=1 when it finishes or is skipped.
// Music: ONLY the verified CC0 jazz loop (/audio/jazz-loop.mp3), optional,
// after user interaction, default silent. No other music exists or is used.

import * as THREE from '/lib/three.module.min.js';

const DURATION = 42; // seconds, full sunrise sequence
const $ = (id) => document.getElementById(id);

const els = {
  canvas: $('scene-canvas'),
  phase: $('phase-label'),
  progress: $('progress-fill'),
  progressText: $('progress-text'),
  skip: $('skip-btn'),
  replay: $('replay-btn'),
  mute: $('mute-btn'),
  volume: $('volume'),
  audio: $('jazz-audio'),
  audioNote: $('audio-note'),
  continueBtn: $('continue-btn'),
  endCard: $('end-card'),
  replay2: $('replay-btn-2'),
  resumeCard: $('resume-card'),
  resumeGo: $('resume-go'),
  resumeWatch: $('resume-watch'),
  hubLink: $('hub-link'),
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  t: 0,
  running: false,
  ended: false,
  muted: true,
  volume: 0.5,
  audioReady: false,
  audioFailed: false,
};

// ---------------------------------------------------------------------------
// JC-P3-03: ?next=game — arrived from /game/ PLAY. The cinematic always
// plays (no resume card) and hands back to /game/?play=1 on finish/skip.
// ---------------------------------------------------------------------------
const nextParam = new URLSearchParams(location.search).get('next');
const nextIsGame = nextParam === 'game';
let redirectTimer = 0;
function armGameRedirect() {
  if (!nextIsGame || redirectTimer) return;
  // animate() calls applyPhase(DURATION) on every frame after finish(),
  // which would overwrite the hand-off label — flag it so applyPhase
  // keeps 'Starting the game…' until the redirect fires. Standalone
  // behaviour is untouched: the flag is only ever set on ?next=game.
  state.handingToGame = true;
  redirectTimer = setTimeout(() => { location.href = '/game/?play=1'; }, 1500);
}
// Rewrite Continue immediately, so even the no-WebGL fallback path goes
// to the game (the fallback shows the end card with this link).
if (nextIsGame && els.continueBtn) els.continueBtn.href = '/game/?play=1';

// ---------------------------------------------------------------------------
// Returning-player behaviour
// If BOTH intros were seen before, offer a one-tap resume straight to /city/.
// Suppressed with ?next=game: the cinematic always plays on PLAY arrival.
// ---------------------------------------------------------------------------
let seenBoth = false;
try {
  seenBoth = Boolean(
    localStorage.getItem('jc-seen-opener') &&
    localStorage.getItem('jc-seen-game-opener')
  );
} catch (e) { /* storage unavailable: just play the intro */ }
if (seenBoth && !nextIsGame && els.resumeCard) els.resumeCard.hidden = false;

function markSeen() {
  try { localStorage.setItem('jc-seen-game-opener', '1'); } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Audio — optional CC0 jazz loop only, after interaction, default silent.
// ---------------------------------------------------------------------------
function applyAudio() {
  els.audio.volume = state.muted ? 0 : state.volume;
  els.mute.textContent = state.muted ? '🔇 Sound: Off' : '🔊 Sound: On';
  els.mute.setAttribute('aria-pressed', String(!state.muted));
  els.mute.setAttribute('aria-label', state.muted ? 'Turn jazz loop on' : 'Mute jazz loop');
}
function setMuted(muted, { play = false } = {}) {
  state.muted = muted;
  if (!muted && state.audioReady) {
    const p = els.audio.play();
    if (p && p.catch) p.catch(() => { /* autoplay blocked: stays silent until a later gesture */ });
  } else if (muted) {
    els.audio.pause();
  }
  applyAudio();
  void play;
}
els.audio.addEventListener('canplay', () => { state.audioReady = true; });
els.audio.addEventListener('error', () => {
  state.audioFailed = true;
  els.mute.disabled = true;
  els.volume.disabled = true;
  if (els.audioNote) els.audioNote.textContent = 'Jazz loop unavailable in this copy.';
});
els.mute.addEventListener('click', () => setMuted(!state.muted));
els.volume.addEventListener('input', () => {
  state.volume = Number(els.volume.value);
  if (state.muted && state.volume > 0) setMuted(false);
  else applyAudio();
});
applyAudio();

// ---------------------------------------------------------------------------
// Three.js scene
// ---------------------------------------------------------------------------
let renderer, scene, camera, clock;
let sun, sunGlow, sunLight, hemi, skyDawn, skyDay;
let cars = [], peds = [], birds = [], dogs = [], signs = [];
let fountain, fountainGeo, train, trainCars = [], plane, planeLight, jeep, jeepWheels = [];
let towerBeacon;
let animId = 0;
let loopAlive = false;

function textTexture(text, { w = 512, h = 128, bg = '#101728', fg = '#00f5ff', font = 'bold 64px system-ui, sans-serif' } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(4, 4, w - 8, h - 8);
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function box(w, h, d, color, { x = 0, y = 0, z = 0, emissive = 0x000000, emissiveIntensity = 1 } = {}) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity })
  );
  m.position.set(x, y, z);
  return m;
}

function makeBuilding(w, h, d, x, z, color) {
  const g = new THREE.Group();
  g.add(box(w, h, d, color, { x: 0, y: h / 2, z: 0 }));
  // Lit windows: a few emissive panes on the street-facing side.
  const rows = Math.max(2, Math.floor(h / 4));
  const cols = Math.max(2, Math.floor(w / 2.4));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r * 7 + c * 3 + Math.floor(x + z)) % 3 === 0) continue; // some windows dark
      const win = box(0.9, 1.1, 0.08, 0x111111, {
        x: -w / 2 + 1.2 + c * ((w - 2.4) / Math.max(1, cols - 1)),
        y: 2 + r * 3.4,
        z: d / 2 + 0.05,
        emissive: 0xffb000, emissiveIntensity: 0.9,
      });
      win.userData.isWindow = true;
      g.add(win);
      signs.push(win);
    }
  }
  g.position.set(x, 0, z);
  return g;
}

function makeCar(color) {
  const g = new THREE.Group();
  g.add(box(2.2, 0.7, 1.1, color, { y: 0.55 }));
  g.add(box(1.2, 0.6, 1.0, 0x101728, { y: 1.15, x: -0.1 }));
  const hl = box(0.08, 0.18, 0.18, 0xffffff, { x: 1.12, y: 0.6, z: 0.32, emissive: 0xfff2b0, emissiveIntensity: 1.6 });
  g.add(hl);
  g.add(box(0.08, 0.18, 0.18, 0xffffff, { x: 1.12, y: 0.6, z: -0.32, emissive: 0xfff2b0, emissiveIntensity: 1.6 }));
  return g;
}

function makePed(color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.9, 8),
    new THREE.MeshLambertMaterial({ color }));
  body.position.y = 0.75;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xe8c39a }));
  head.position.y = 1.45;
  const legL = box(0.14, 0.5, 0.14, 0x222a3a, { x: 0, y: 0.25, z: 0.11 });
  const legR = box(0.14, 0.5, 0.14, 0x222a3a, { x: 0, y: 0.25, z: -0.11 });
  g.add(body, head, legL, legR);
  g.userData.legL = legL; g.userData.legR = legR;
  return g;
}

function makeBird() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x1a2438, side: THREE.DoubleSide });
  // Wings span sideways (z); each pivots about the flight axis (x) to flap.
  const pivotL = new THREE.Group();
  const pivotR = new THREE.Group();
  const wingGeo = new THREE.PlaneGeometry(0.28, 0.95);
  const wingL = new THREE.Mesh(wingGeo, mat);
  const wingR = new THREE.Mesh(wingGeo, mat);
  wingL.rotation.x = -Math.PI / 2; wingR.rotation.x = -Math.PI / 2;
  wingL.position.z = -0.48; wingR.position.z = 0.48;
  pivotL.add(wingL); pivotR.add(wingR);
  g.add(pivotL, pivotR);
  g.userData.pivotL = pivotL; g.userData.pivotR = pivotR;
  return g;
}

function makeDog(color) {
  const g = new THREE.Group();
  g.add(box(0.9, 0.4, 0.35, color, { y: 0.45 }));
  g.add(box(0.3, 0.32, 0.3, color, { x: 0.55, y: 0.68 }));
  g.add(box(0.22, 0.08, 0.08, color, { x: -0.5, y: 0.6 })); // tail
  for (const [lx, lz] of [[0.32, 0.12], [0.32, -0.12], [-0.32, 0.12], [-0.32, -0.12]]) {
    g.add(box(0.1, 0.3, 0.1, 0x222a3a, { x: lx, y: 0.15, z: lz }));
  }
  return g;
}

function makeJeep() {
  const g = new THREE.Group();
  const cyan = 0x00f5ff, magenta = 0xff2daa;
  g.add(box(3.4, 0.7, 1.7, cyan, { y: 0.75 }));            // chassis
  g.add(box(1.0, 0.55, 1.6, cyan, { x: 1.25, y: 1.35 }));  // hood
  g.add(box(1.1, 0.5, 1.5, 0x101728, { x: -0.5, y: 1.3 }));// open cabin + seats
  g.add(box(0.5, 0.5, 0.5, magenta, { x: -0.5, y: 1.85 })); // driver torso
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xe8c39a }));
  head.position.set(-0.5, 2.25, 0);
  g.add(head);
  // Roll bar
  for (const z of [-0.7, 0.7]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8),
      new THREE.MeshLambertMaterial({ color: 0x9d4dff }));
    bar.position.set(-1.1, 1.6, z);
    g.add(bar);
  }
  const topBar = box(0.08, 0.08, 1.5, 0x9d4dff, { x: -1.1, y: 2.15 });
  g.add(topBar);
  // Headlights + wheels
  for (const z of [-0.6, 0.6]) {
    g.add(box(0.08, 0.2, 0.2, 0xffffff, { x: 1.76, y: 0.8, z, emissive: 0xfff2b0, emissiveIntensity: 2 }));
    for (const x of [-1.15, 1.15]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14),
        new THREE.MeshLambertMaterial({ color: 0x0a0d18 }));
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, 0.42, z * 1.05);
      g.add(wheel);
      jeepWheels.push(wheel);
    }
  }
  const flag = box(0.02, 0.7, 0.02, 0xb6ff42, { x: -1.6, y: 1.9, z: 0.7 });
  g.add(flag);
  return g;
}

// Rectangular street loop path; returns {x, z, angle} for distance s.
function loopPoint(s, hw, hd) {
  const per = 2 * (hw + hd) * 2; // perimeter of rectangle half-sizes hw/hd
  let d = ((s % per) + per) % per;
  const seg = [2 * hw, 2 * hd, 2 * hw, 2 * hd];
  const starts = [0, seg[0], seg[0] + seg[1], seg[0] + seg[1] + seg[2]];
  if (d < starts[1]) return { x: -hw + d, z: -hd, angle: 0 };
  if (d < starts[2]) return { x: hw, z: -hd + (d - starts[1]), angle: -Math.PI / 2 };
  if (d < starts[3]) return { x: hw - (d - starts[2]), z: hd, angle: Math.PI };
  return { x: -hw, z: hd - (d - starts[3]), angle: Math.PI / 2 };
}

function buildScene() {
  renderer = new THREE.WebGLRenderer({ canvas: els.canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene = new THREE.Scene();
  skyDawn = new THREE.Color(0x0a0e24);
  skyDay = new THREE.Color(0x8ec8ee);
  scene.background = skyDawn.clone();
  scene.fog = new THREE.Fog(0x0a0e24, 90, 220);

  camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(46, 12, 46);

  hemi = new THREE.HemisphereLight(0x33415e, 0x0a0d18, 0.5);
  scene.add(hemi);
  sunLight = new THREE.DirectionalLight(0xff9a3c, 0.4);
  sunLight.position.set(40, 4, -20);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x22304d, 0.5));

  // Sun disc — NW of the tower so it stays inside the camera's view for the
  // whole orbit. ROUND-3 FIX (JC-P2-12): the old spot (60, y, -70) sat
  // behind-right of the camera for the entire 42s — NDC x 1.38 -> 5.17,
  // never in frustum, and it started at y=-4 (underground). The new spot
  // (-28, y, -85) was picked by a frustum+occlusion search over the real
  // skyline (ledger/round3/sun-search.mjs): centre visible at 7 of 8 re-test
  // sample times, disc-top visible at 8 of 8 (it peeks over the skyline
  // from the first seconds). Radius 5 so it reads as a disc, fog:false so
  // dawn fog never dims it.
  sun = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffb000, fog: false }));
  sun.name = 'sun-disc';
  sun.position.set(-28, 2, -85);
  scene.add(sun);
  // Glow halo so the disc reads even while small on the horizon.
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128; glowCanvas.height = 128;
  const gg = glowCanvas.getContext('2d');
  const grad = gg.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 190, 60, 0.9)');
  grad.addColorStop(0.35, 'rgba(255, 140, 40, 0.45)');
  grad.addColorStop(1, 'rgba(255, 120, 30, 0)');
  gg.fillStyle = grad; gg.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, depthWrite: false, fog: false,
  }));
  sunGlow.name = 'sun-glow';
  sunGlow.scale.set(44, 44, 1);
  sunGlow.position.copy(sun.position);
  scene.add(sunGlow);

  // Ground + streets
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260),
    new THREE.MeshLambertMaterial({ color: 0x0d1526 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const streetMat = new THREE.MeshLambertMaterial({ color: 0x141c30 });
  for (const z of [-28, -14, 0, 14, 28]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(120, 5), streetMat);
    s.rotation.x = -Math.PI / 2; s.position.set(0, 0.02, z);
    scene.add(s);
  }
  for (const x of [-28, -14, 14, 28]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(5, 120), streetMat);
    s.rotation.x = -Math.PI / 2; s.position.set(x, 0.02, 0);
    scene.add(s);
  }
  // Park (green) with trees
  const park = new THREE.Mesh(new THREE.PlaneGeometry(22, 22),
    new THREE.MeshLambertMaterial({ color: 0x14301f }));
  park.rotation.x = -Math.PI / 2; park.position.set(-21, 0.03, 21);
  scene.add(park);
  for (let i = 0; i < 8; i++) {
    const tx = -30 + (i % 4) * 6, tz = 13 + Math.floor(i / 4) * 7;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.4, 8),
      new THREE.MeshLambertMaterial({ color: 0x4a3220 }));
    trunk.position.set(tx, 0.7, tz);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.2, 8),
      new THREE.MeshLambertMaterial({ color: 0x1f7a3a }));
    top.position.set(tx, 2.8, tz);
    scene.add(trunk, top);
  }

  // City blocks (skip plaza centre + park corner)
  const palette = [0x1b2742, 0x232f4d, 0x2a2140, 0x1c2f33, 0x33263e];
  let bi = 0;
  for (const bx of [-35, -21, 7, 21, 35]) {
    for (const bz of [-35, -21, -7, 7, 21, 35]) {
      if (bx === 7 && bz === 7) continue; // central plaza
      if (bx === -21 && bz === 21) continue; // park
      const h = 5 + ((bi * 37) % 13);
      const b = makeBuilding(8, h, 8, bx, bz, palette[bi % palette.length]);
      scene.add(b);
      bi++;
    }
  }

  // Jerica Tower — tallest, centre-frame, lit crown + beacon
  const tower = new THREE.Group();
  tower.add(box(10, 46, 10, 0x1b2a4a, { y: 23 }));
  tower.add(box(8, 4, 8, 0x9d4dff, { y: 48, emissive: 0x9d4dff, emissiveIntensity: 0.9 }));
  tower.add(box(4, 3, 4, 0x00f5ff, { y: 51.5, emissive: 0x00f5ff, emissiveIntensity: 1.4 }));
  towerBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xff365e }));
  towerBeacon.position.y = 54;
  tower.add(towerBeacon);
  const towerSign = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.6),
    new THREE.MeshBasicMaterial({ map: textTexture('JERICA TOWER', { w: 512, h: 128, bg: '#080b16', fg: '#ff2daa' }) }));
  towerSign.position.set(0, 40, 5.06);
  tower.add(towerSign);
  const towerSign2 = towerSign.clone();
  towerSign2.rotation.y = Math.PI;
  towerSign2.position.z = -5.06;
  tower.add(towerSign2);
  tower.position.set(7, 0, 7);
  scene.add(tower);

  // Storefronts with signs that flick on as morning arrives
  const shopDefs = [
    { text: 'NEON NOODLES', x: -3.5, z: 2.2, fg: '#ff2daa', ry: 0 },
    { text: 'TURBO GARAGE', x: 16.5, z: 2.2, fg: '#00f5ff', ry: 0 },
    { text: 'STARLIGHT ARCADE', x: 2.2, z: -3.5, fg: '#b6ff42', ry: Math.PI / 2 },
    { text: 'AQUA PETS', x: 2.2, z: 16.5, fg: '#ffb000', ry: Math.PI / 2 },
  ];
  for (const s of shopDefs) {
    const shop = box(9, 3.4, 2.4, 0x16223d, { x: s.x, y: 1.7, z: s.z });
    shop.rotation.y = s.ry;
    scene.add(shop);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.6),
      new THREE.MeshBasicMaterial({ map: textTexture(s.text, { w: 512, h: 96, bg: '#080b16', fg: s.fg }), transparent: true, opacity: 0.12 }));
    sign.position.set(s.x, 3.1, s.z + (s.ry === 0 ? 1.25 : 0));
    if (s.ry !== 0) { sign.position.set(s.x + 1.25, 3.1, s.z); sign.rotation.y = s.ry; }
    sign.userData.isSign = true;
    scene.add(sign);
    signs.push(sign);
  }

  // Plaza fountain (basin + animated spray points)
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.9, 24),
    new THREE.MeshLambertMaterial({ color: 0x2a3a5c }));
  basin.position.set(7, 0.45, 7);
  scene.add(basin);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.2, 24),
    new THREE.MeshLambertMaterial({ color: 0x008cff, emissive: 0x008cff, emissiveIntensity: 0.35 }));
  water.position.set(7, 0.85, 7);
  scene.add(water);
  const N = 140;
  const pos = new Float32Array(N * 3);
  const vel = [];
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 1.1, sp = 3 + Math.random() * 3;
    vel.push({ a, r, sp, y: 0, vy: sp });
    pos[i * 3] = 7 + Math.cos(a) * r; pos[i * 3 + 1] = 1; pos[i * 3 + 2] = 7 + Math.sin(a) * r;
  }
  fountainGeo = new THREE.BufferGeometry();
  fountainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  fountain = new THREE.Points(fountainGeo, new THREE.PointsMaterial({ color: 0x9fe8ff, size: 0.35 }));
  fountain.userData.vel = vel;
  scene.add(fountain);

  // Bridge to Jadon's City at the east edge (visual only — no travel built yet)
  const bridge = new THREE.Group();
  bridge.add(box(26, 0.8, 6, 0x2a3a5c, { y: 2 }));
  for (const x of [-9, 9]) {
    bridge.add(box(1.2, 10, 1.2, 0x9d4dff, { x, y: 5 }));
  }
  for (let i = -4; i <= 4; i++) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 9, 6),
      new THREE.MeshLambertMaterial({ color: 0x8a93a8 }));
    cable.position.set(i * 2, 6.5, 2.8);
    cable.rotation.z = i * 0.12;
    bridge.add(cable);
    const cable2 = cable.clone(); cable2.position.z = -2.8;
    bridge.add(cable2);
  }
  const bridgeSign = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.2),
    new THREE.MeshBasicMaterial({ map: textTexture("TO JADON'S CITY", { w: 640, h: 120, bg: '#080b16', fg: '#b6ff42' }) }));
  bridgeSign.position.set(0, 11.5, 0);
  bridge.add(bridgeSign);
  bridge.position.set(58, 0, 7);
  bridge.rotation.y = Math.PI / 2;
  scene.add(bridge);

  // Elevated train loop + train
  for (const [w, d, x, z] of [[96, 0.5, 0, -48], [96, 0.5, 0, 48], [0.5, 96, -48, 0], [0.5, 96, 48, 0]]) {
    const rail = box(w, 0.4, d, 0x3a4666, { x, y: 4, z });
    scene.add(rail);
  }
  train = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const car = box(5.4, 2.2, 2.2, i === 0 ? 0xff2daa : 0x008cff, { x: -i * 6, y: 5.4 });
    car.userData.isTrainCar = true;
    train.add(car);
    trainCars.push(car);
  }
  scene.add(train);

  // Aircraft crossing the sky
  plane = new THREE.Group();
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 6, 10),
    new THREE.MeshLambertMaterial({ color: 0xf4f8ff }));
  fus.rotation.z = Math.PI / 2;
  plane.add(fus);
  plane.add(box(1.6, 0.18, 5.4, 0x008cff, { y: 0 }));
  plane.add(box(1.2, 1.1, 0.18, 0x9d4dff, { x: -2.4, y: 0.6 }));
  planeLight = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff365e }));
  planeLight.position.set(3.1, 0, 0);
  plane.add(planeLight);
  plane.position.set(-80, 42, -30);
  scene.add(plane);

  // Traffic
  const carColors = [0xff365e, 0xffb000, 0x00f5ff, 0xb6ff42, 0xf4f8ff, 0x9d4dff];
  for (let i = 0; i < 10; i++) {
    const c = makeCar(carColors[i % carColors.length]);
    c.name = 'traffic-car';
    const lane = i % 2 === 0 ? { hw: 14, hd: 14 } : { hw: 28, hd: 28 };
    c.userData = { s: i * 17, speed: 5 + (i % 4), hw: lane.hw, hd: lane.hd, dir: i % 3 === 0 ? -1 : 1 };
    scene.add(c);
    cars.push(c);
  }

  // Pedestrians strolling on sidewalks
  const pedColors = [0xff2daa, 0x00f5ff, 0xb6ff42, 0xffb000, 0xf4f8ff, 0x9d4dff];
  for (let i = 0; i < 12; i++) {
    const p = makePed(pedColors[i % pedColors.length]);
    const axis = i % 2 === 0 ? 'x' : 'z';
    // FIX: Object.assign — plain assignment (p.userData = {...}) wiped the
    // legL/legR refs makePed() stored, so animate() threw on the 1st frame.
    Object.assign(p.userData, {
      axis, fixed: i % 2 === 0 ? -17.5 + (i % 4) * 11.6 : -17.5 + (i % 4) * 11.6,
      s: (i * 9) % 60 - 30, speed: 0.9 + (i % 3) * 0.25, dir: i % 3 === 0 ? -1 : 1, phase: i * 1.3,
    });
    scene.add(p);
    peds.push(p);
  }

  // Birds
  for (let i = 0; i < 5; i++) {
    const b = makeBird();
    // FIX: Object.assign — plain assignment wiped pivotL/pivotR from makeBird(),
    // so animate() would throw on the bird flap on the 1st frame too.
    Object.assign(b.userData, { x: -70 + i * 26, y: 26 + (i % 3) * 6, z: -34 + i * 9, speed: 5 + i, phase: i * 1.7 });
    b.position.set(b.userData.x, b.userData.y, b.userData.z);
    scene.add(b);
    birds.push(b);
  }

  // Animals (dogs) wandering the park
  for (let i = 0; i < 3; i++) {
    const d = makeDog([0x8a5a2b, 0x3a3a3a, 0xd8c8a8][i]);
    d.userData = { cx: -21, cz: 21, r: 4 + i * 2, speed: 0.25 + i * 0.1, phase: i * 2.1 };
    scene.add(d);
    dogs.push(d);
  }

  // Jerica's Turbo Jeep on its street loop around the plaza
  jeep = makeJeep();
  jeep.name = 'turbo-jeep';
  scene.add(jeep);

  clock = new THREE.Clock();
}

function applyPhase(t) {
  const k = Math.min(1, Math.max(0, t / DURATION));
  // Sky + sun + light: dawn -> sunrise -> morning
  scene.background.copy(skyDawn).lerp(skyDay, k);
  scene.fog.color.copy(scene.background);
  // Sunrise starts at t=2 so the disc is already on the horizon by ~5%;
  // it climbs 2 -> 38 over the next 12s (fast enough to clear the skyline
  // buildings by the 18% sample — see sun-search.mjs).
  const sunK = Math.min(1, Math.max(0, (t - 2) / 12));
  sun.position.y = 2 + sunK * 36;
  if (sunGlow) sunGlow.position.copy(sun.position);
  sun.material.color.setHex(sunK < 0.5 ? 0xff7a2a : 0xffb000);
  sunLight.intensity = 0.4 + k * 1.6;
  sunLight.color.setHex(k < 0.4 ? 0xff9a3c : 0xfff2d8);
  sunLight.position.set(-28, 6 + sunK * 40, -85);
  hemi.intensity = 0.5 + k * 0.7;
  // Storefront signs flick on from ~40% through the sequence
  const signK = Math.min(1, Math.max(0, (t - 16) / 8));
  for (const s of signs) {
    if (s.userData.isSign) s.material.opacity = 0.12 + signK * 0.88;
  }
  // Phase label + progress
  const phases = [
    [0, 'Dawn over Jerica\u2019s City — the tower wakes up'],
    [8, 'Sunrise — the sun climbs over the skyline'],
    [16, 'Morning — traffic rolls, shops flick their signs on'],
    [24, 'The city is alive — trains, planes, fountains, the Turbo Jeep'],
    [34, 'Jerica Tower shines — welcome to the city'],
  ];
  let label = phases[0][1];
  for (const [at, text] of phases) if (t >= at) label = text;
  // JC-P3-03: keep the hand-off label while the game redirect is pending
  // (applyPhase runs every frame, even after finish()).
  if (state.handingToGame) label = 'Starting the game\u2026';
  els.phase.textContent = label;
  els.progress.style.width = `${Math.round(k * 100)}%`;
  els.progressText.textContent = `${Math.round(k * 100)}%`;
  const bar = document.querySelector('.progress');
  if (bar) bar.setAttribute('aria-valuenow', String(Math.round(k * 100)));
  if (towerBeacon) towerBeacon.material.color.setHex(Math.floor(t * 2) % 2 === 0 ? 0xff365e : 0xffffff);
}

function animate(now) {
  loopAlive = true;
  animId = requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock ? clock.getDelta() : 0.016);
  const elapsed = (now || 0) / 1000;
  if (state.running && !state.ended) {
    state.t += dt;
    if (state.t >= DURATION) { finish(false); }
  }
  const t = Math.min(state.t, DURATION);
  applyPhase(state.ended ? DURATION : (reducedMotion ? DURATION : t));

  // Ambient motion runs on wall-clock time so the end frame stays alive.
  for (const c of cars) {
    c.userData.s += c.userData.speed * c.userData.dir * dt;
    const p = loopPoint(c.userData.s, c.userData.hw, c.userData.hd);
    c.position.set(p.x, 0, p.z);
    c.rotation.y = p.angle + (c.userData.dir < 0 ? Math.PI : 0);
  }
  for (const p of peds) {
    p.userData.s += p.userData.speed * p.userData.dir * dt;
    if (p.userData.s > 30) { p.userData.s = 30; p.userData.dir = -1; }
    if (p.userData.s < -30) { p.userData.s = -30; p.userData.dir = 1; }
    const bob = Math.abs(Math.sin(elapsed * 6 + p.userData.phase)) * 0.08;
    if (p.userData.axis === 'x') {
      p.position.set(p.userData.s, bob, p.userData.fixed);
      p.rotation.y = p.userData.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      p.position.set(p.userData.fixed, bob, p.userData.s);
      p.rotation.y = p.userData.dir > 0 ? 0 : Math.PI;
    }
    p.userData.legL.rotation.x = Math.sin(elapsed * 6 + p.userData.phase) * 0.5;
    p.userData.legR.rotation.x = -Math.sin(elapsed * 6 + p.userData.phase) * 0.5;
  }
  for (const b of birds) {
    const u = b.userData;
    u.x += u.speed * dt;
    if (u.x > 80) u.x = -80;
    b.position.set(u.x, u.y + Math.sin(elapsed + u.phase) * 1.2, u.z);
    const flap = Math.sin(elapsed * 8 + u.phase) * 0.7;
    b.userData.pivotL.rotation.x = flap;
    b.userData.pivotR.rotation.x = -flap;
  }
  // Fountain spray
  if (fountain) {
    const pos = fountainGeo.attributes.position;
    const vel = fountain.userData.vel;
    for (let i = 0; i < vel.length; i++) {
      const v = vel[i];
      v.y += v.vy * dt;
      v.vy -= 9.8 * dt;
      if (v.y <= 0) { v.y = 0; v.vy = v.sp; v.a = Math.random() * Math.PI * 2; v.r = Math.random() * 1.1; }
      const rr = v.r + v.y * 0.35;
      pos.array[i * 3] = 7 + Math.cos(v.a) * rr;
      pos.array[i * 3 + 1] = 1 + v.y;
      pos.array[i * 3 + 2] = 7 + Math.sin(v.a) * rr;
    }
    pos.needsUpdate = true;
  }
  // Train on its loop
  if (train) {
    const p = loopPoint(elapsed * 9, 48, 48);
    train.position.set(p.x, 0, p.z);
    train.rotation.y = p.angle;
  }
  // Aircraft crossing the sky, looping
  if (plane) {
    plane.position.x += 7 * dt;
    if (plane.position.x > 90) plane.position.x = -90;
    plane.position.y = 42 + Math.sin(elapsed * 0.5) * 1.5;
    planeLight.visible = Math.floor(elapsed * 2) % 2 === 0;
  }
  // Dogs wandering the park
  for (const d of dogs) {
    const u = d.userData;
    const a = elapsed * u.speed + u.phase;
    d.position.set(u.cx + Math.cos(a) * u.r, 0, u.cz + Math.sin(a) * u.r);
    d.rotation.y = -a;
  }
  // Turbo Jeep on its loop around the plaza
  if (jeep) {
    const p = loopPoint(elapsed * 8 + 20, 14, 14);
    jeep.position.set(p.x, 0, p.z);
    jeep.rotation.y = p.angle;
    for (const w of jeepWheels) w.rotation.z += dt * 6;
  }
  // Slow camera orbit ending centred on Jerica Tower, with a street-level
  // beat mid-sequence (t 12-28) so the traffic is actually in frame.
  // ROUND-3 FIX (JC-P2-12): the old orbit aimed at y=16-22, so the streets
  // sat at the very bottom edge — cars measured NDC y -0.4..-1.4, 2-5% of
  // screen height, 1-3 cars below the frame entirely. The beat drops the
  // camera to the SE corner looking NNW across the z=14 / x=14 streets.
  // The street spot (30,6,22) and fast 12-14s swoop were picked with the
  // occlusion search: the swoop path clears building (35,35) by 1.1 units
  // (the (30,6,30) spot's path flew straight through it).
  const ck = reducedMotion ? 1 : Math.min(1, t / DURATION);
  const ang = 0.78 - ck * 0.45;
  const radius = 58 - ck * 14;
  const orbitPos = new THREE.Vector3(7 + Math.cos(ang) * radius, 12 + ck * 10, 7 + Math.sin(ang) * radius);
  const orbitTarget = new THREE.Vector3(7, 16 + ck * 6, 7);
  const streetPos = new THREE.Vector3(30, 6, 22);
  const streetTarget = new THREE.Vector3(2, 2, -6);
  const smooth = (a, b, x) => {
    const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const beat = reducedMotion ? 0 : smooth(12, 14, t) * (1 - smooth(24, 28, t));
  const camPos = orbitPos.lerp(streetPos, beat);
  const camTarget = orbitTarget.lerp(streetTarget, beat);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  // Widen slightly on the street beat so more of the road fits in frame.
  const fov = 55 + beat * 8;
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  renderer.render(scene, camera);
}

function finish(skipped) {
  if (state.ended) return;
  state.ended = true;
  state.running = false;
  markSeen();
  applyPhase(DURATION);
  // JC-P3-03: PLAY arrival always hands back to the game — arm the redirect
  // BEFORE the resume-card early return, so it fires even if the resume
  // card were somehow visible.
  armGameRedirect();
  // If the resume card is up, it owns the screen — don't stack the end card.
  if (els.resumeCard && !els.resumeCard.hidden) {
    els.phase.textContent = nextIsGame
      ? 'Starting the game\u2026'
      : 'Jerica\u2019s City at sunrise — welcome back';
    return;
  }
  els.phase.textContent = skipped
    ? 'Intro skipped — Jerica\u2019s City is waiting'
    : 'Good morning, Jerica\u2019s City — the tower shines, the streets are moving';
  if (nextIsGame) els.phase.textContent = 'Starting the game\u2026';
  els.endCard.hidden = false;
  els.continueBtn.focus();
}

function startSequence() {
  // JC-P3-03: "Watch it again" replay must not be cut off by a pending
  // game redirect armed by a previous finish().
  if (redirectTimer) { clearTimeout(redirectTimer); redirectTimer = 0; }
  state.handingToGame = false;
  // ROUND-3 FIX (JC-P2-12): full restart reset. The old version reset
  // t/ended/running but not the frame clock, not the resume card, and never
  // guaranteed the rAF loop was still alive — and the end-card "Watch it
  // again" button had NO module-side wiring at all (it depended on an inline
  // script synthesising a click on Replay). All three are fixed here.
  state.t = 0;
  state.ended = false;
  state.running = !reducedMotion;
  if (clock) clock.start(); // reset the frame clock so the first dt is ~0
  els.endCard.hidden = true;
  if (els.resumeCard) els.resumeCard.hidden = true;
  if (!loopAlive) { // rAF loop was cancelled (e.g. tab hidden): restart it
    loopAlive = true;
    animId = requestAnimationFrame(animate);
  }
  if (reducedMotion) {
    // Still sunrise frame + Continue, no animated sequence.
    applyPhase(DURATION);
    els.phase.textContent = 'Jerica\u2019s City at sunrise — intro paused for reduced motion';
    finish(false);
    return;
  }
  applyPhase(0);
}

// Direct restart entry point for the end-card button (see game-opener.html).
window.__gameOpenerRestart = startSequence;

// Controls — every one wired, none dead.
els.skip.addEventListener('click', () => finish(true));
els.replay.addEventListener('click', () => { startSequence(); });
// ROUND-3 FIX: the end-card "Watch it again" button is wired directly in the
// module now (it used to depend on an inline script synthesising a click on
// Replay — a single fragile hop; if that delegation missed, the button was dead).
if (els.replay2) els.replay2.addEventListener('click', () => { startSequence(); });
els.continueBtn.addEventListener('click', () => markSeen());
if (els.resumeGo) els.resumeGo.addEventListener('click', () => markSeen());
if (els.resumeWatch) els.resumeWatch.addEventListener('click', () => {
  els.resumeCard.hidden = true;
  startSequence();
});

document.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === 'Escape') { e.preventDefault(); finish(true); }
  else if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'A') { e.preventDefault(); finish(true); }
  else if (e.key === 'm' || e.key === 'M') { setMuted(!state.muted); }
});

window.addEventListener('resize', () => {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

document.addEventListener('visibilitychange', () => {
  if (!clock) return;
  if (document.hidden) { cancelAnimationFrame(animId); loopAlive = false; }
  else { clock.getDelta(); loopAlive = true; animId = requestAnimationFrame(animate); }
});

// Boot
try {
  buildScene();
  window.__gameOpenerReady = true;
  startSequence(); // requests the first frame itself (see loopAlive guard)
} catch (err) {
  document.body.classList.add('no-webgl');
  els.phase.textContent = '3D preview unavailable here — the city is still waiting below';
  els.endCard.hidden = false;
  // Continue / Skip still work: they are plain links/buttons, not 3D-dependent.
  console.error('game-opener scene failed:', err);
}
