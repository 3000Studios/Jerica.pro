/* ============================================================================
   JERICA'S CITY V12 — Website Opener (opener.js)
   Static HTML + vanilla ES module + vendored three.js r160 (local only).
   No build step, no framework, no external CDNs, no fabricated music.

   Sequence (V12 Part 14A, JC-P3-03):
     1 black screen -> 2 particles -> 3 3000 Studios emblem ->
     4 flyover auto-plays muted on load (no Begin gate; music stays OFF
     until the visitor unmutes — audio still needs a gesture) ->
     5 beat-sync if music on, timed otherwise ->
     6 aerial flight over procedural skyline -> 7 shopping district ->
     8 beach -> 9 amusement park -> 10 concert arena -> 11 Turbo Jeep ->
     12 full-city aerial -> 13 metallic title -> 14 Enter City -> /city/
   ========================================================================== */

import * as THREE from '/lib/three.module.min.js';

/* ------------------------------------------------------------------ DOM */
const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const layers = { emblem: $('emblem'), begin: $('begin'), welcomeBack: $('welcome-back'), title: $('title-layer') };
const captionEl = $('caption');
const progressFill = $('progress-fill');
const statusEl = $('status');
const audio = $('music');
const btnBegin = $('btn-begin');
const btnBeginSilent = $('btn-begin-silent');
const btnSkip = $('btn-skip');
const btnReplay = $('btn-replay');
const btnMute = $('btn-mute');
const volumeEl = $('volume');
const btnEnter = $('enter-city');
const btnWbEnter = $('btn-wb-enter');
const btnWbReplay = $('btn-wb-replay');

const SEEN_KEY = 'jc-seen-opener';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ State */
const state = {
  phase: 'black',        // black | emblem | begin | flight | title | done
  started: false,        // intro has begun (user gesture happened)
  musicOn: false,        // user asked for music AND it is playing
  musicAvailable: true,  // false if the audio file fails to load
  muted: false,
  volume: 0.7,
  flightT: 0,            // seconds into the flight
  beatPulse: 0,          // 0..1, decays after each detected beat
  skipped: false,
};

/* ------------------------------------------------------------------ Helpers */
function showLayer(name) {
  for (const [key, el] of Object.entries(layers)) el.classList.toggle('show', key === name);
}
function hideAllLayers() { for (const el of Object.values(layers)) el.classList.remove('show'); }
function setStatus(msg) { statusEl.textContent = msg; }
function setCaption(text) {
  if (!text) { captionEl.classList.remove('show'); return; }
  captionEl.textContent = text;
  captionEl.classList.add('show');
}
function setProgress(frac) { progressFill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`; }
function markSeen() { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode: fine */ } }
function hasSeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ Audio
   ONLY the verified CC0 jazz loop ("Jazz Improvisation" by Alex McCulloch,
   /audio/jazz-loop.mp3). Never autoplayed: play() is called only from a
   click handler. If the file is missing/unplayable, music stays off and
   the intro runs on its timed sequence. */
let audioCtx = null;
let analyser = null;
let freqData = null;

function initAudioGraph() {
  if (audioCtx || !window.AudioContext) return;
  try {
    audioCtx = new AudioContext();
    const src = audioCtx.createMediaElementSource(audio);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    freqData = new Uint8Array(analyser.frequencyBinCount);
    src.connect(analyser);
    analyser.connect(audioCtx.destination);
  } catch { audioCtx = null; analyser = null; }
}

async function startMusic() {
  if (!state.musicAvailable) return false;
  initAudioGraph();
  try {
    if (audioCtx && audioCtx.state === 'suspended') await audioCtx.resume();
    audio.volume = state.muted ? 0 : state.volume;
    await audio.play();
    state.musicOn = true;
    updateMuteButton();
    return true;
  } catch {
    state.musicAvailable = false; // e.g. file missing — stay silent, keep going
    state.musicOn = false;
    updateMuteButton();
    return false;
  }
}

function stopMusic() {
  audio.pause();
  state.musicOn = false;
  updateMuteButton();
}

function updateMuteButton() {
  const on = state.musicOn && !state.muted;
  btnMute.textContent = on ? 'Sound On' : (state.musicAvailable ? 'Sound Off' : 'No Music');
  btnMute.setAttribute('aria-pressed', String(!on && state.musicOn ? true : state.muted));
  btnMute.disabled = !state.musicAvailable && !state.musicOn;
}

/* Beat detection: cheap energy tracker on the analyser's low bins.
   Only used to pulse particles / camera when music is actually playing.
   Falls back silently to the timed sequence when there is no audio. */
let lastEnergy = 0;
function sampleBeat(dt) {
  if (!analyser || !state.musicOn || state.muted) { state.beatPulse = Math.max(0, state.beatPulse - dt * 2); return; }
  analyser.getByteFrequencyData(freqData);
  let energy = 0;
  for (let i = 0; i < 24; i++) energy += freqData[i];
  energy /= 24;
  if (energy > lastEnergy * 1.25 + 8) state.beatPulse = 1; // beat!
  lastEnergy = energy;
  state.beatPulse = Math.max(0, state.beatPulse - dt * 1.8);
}

/* If the audio file 404s, disable music cleanly instead of erroring. */
audio.addEventListener('error', () => {
  state.musicAvailable = false;
  state.musicOn = false;
  updateMuteButton();
});

/* Volume + mute controls */
volumeEl.addEventListener('input', () => {
  state.volume = volumeEl.value / 100;
  if (state.volume > 0) state.muted = false;
  audio.volume = state.muted ? 0 : state.volume;
  updateMuteButton();
});
function toggleMute() {
  if (!state.musicAvailable) return;
  if (!state.musicOn) { startMusic(); return; } // unmuting from silence starts the loop
  state.muted = !state.muted;
  audio.volume = state.muted ? 0 : state.volume;
  updateMuteButton();
}
btnMute.addEventListener('click', toggleMute);

/* ------------------------------------------------------------------ Navigation */
function goCity() {
  markSeen();
  window.location.href = '/city/';
}

/* Skip: jump straight to the title + Enter City. */
function skipIntro() {
  if (state.phase === 'title' || state.phase === 'done') { goCity(); return; }
  state.skipped = true;
  showTitle();
}

function showTitle() {
  state.phase = 'title';
  hideAllLayers();
  setCaption('');
  setProgress(1);
  setStatus('Jerica\u2019s City. Enter City to continue.');
  layers.title.classList.add('show');
  markSeen();
  btnEnter.focus({ preventScroll: true });
}

btnSkip.addEventListener('click', skipIntro);
btnEnter.addEventListener('click', goCity);
btnWbEnter.addEventListener('click', goCity);
btnWbReplay.addEventListener('click', () => { hideAllLayers(); startFlight(false); });

/* Replay: restart the whole sequence from the emblem (keeps music choice). */
btnReplay.addEventListener('click', () => {
  state.skipped = false;
  hideAllLayers();
  startFlight(state.musicOn);
});

/* Keyboard: Esc / Space = skip, M = mute. */
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === ' ') {
    if (state.started && state.phase !== 'title') { e.preventDefault(); skipIntro(); }
  } else if (e.key === 'm' || e.key === 'M') {
    toggleMute();
  }
});

/* Begin buttons — the only places audio is allowed to start. */
btnBegin.addEventListener('click', async () => {
  hideAllLayers();
  await startMusic();
  startFlight(true);
});
btnBeginSilent.addEventListener('click', () => {
  hideAllLayers();
  startFlight(false);
});

/* ============================================================================
   THREE.JS SCENE — fully procedural Jerica. No models, no images.
   Districts laid out on one ground plane:
     north  : downtown skyline (Jerica Tower, tallest)
     east   : shopping district (mall + glowing storefronts)
     south  : beach (sand, ocean, boardwalk)
     west   : amusement park (ferris wheel, coaster) + concert arena
   ========================================================================== */

let renderer, scene, camera, clock;
let particles, particleMat, ferrisWheel, ocean, jeep, jeepLights;
let flightCurve;         // CatmullRom camera path
let titleGroup = null;   // camera-tracked downtown title signs (JC-P2-12)
let titleSigns = [];     // { mesh, mat, fracX, fracY, fracW }
const _titleFwd = new THREE.Vector3();
let flightStartedAt = 0;
const FLIGHT_DURATION = 46; // seconds of flight (timed mode)

/* Phase timeline: [time, caption, camera position on the curve 0..1] */
const PHASES = [
  { t: 0,  at: 0.00, caption: 'Jerica\u2019s City' },
  { t: 4,  at: 0.12, caption: 'Downtown Skyline' },
  { t: 11, at: 0.30, caption: 'Shopping District' },
  { t: 17, at: 0.46, caption: 'The Beach' },
  { t: 23, at: 0.60, caption: 'Amusement Park' },
  { t: 29, at: 0.72, caption: 'Concert Arena' },
  { t: 34, at: 0.84, caption: 'Turbo Jeep' },
  { t: 40, at: 0.96, caption: 'Jerica\u2019s City' },
];

const NEON = [0x00f5ff, 0x008cff, 0x9d4dff, 0xff2daa, 0xb6ff42, 0xffb000, 0xff365e];

function makeWindowTexture(base, lit) {
  // Canvas-generated lit-window texture: cheap, no image assets.
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 64, 128);
  for (let y = 6; y < 122; y += 10) {
    for (let x = 6; x < 58; x += 10) {
      g.fillStyle = Math.random() < 0.55
        ? (Math.random() < 0.7 ? '#ffd98a' : '#9fe8ff')
        : '#0a1226';
      g.fillRect(x, y, 6, 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSignTexture(txt, colorHex) {
  // JC-P2-12: auto-fit the word to its canvas. "OPEN WORLD" at 900-weight
  // 84px Arial needs ~579px but the old canvas was 512px wide, so its
  // final "D" was clipped by the TEXTURE edge in every frame — round 2
  // misread this as tower occlusion (the tower is innocent: the signs sit
  // in front of the tower band AND render with depthTest off). Canvas is
  // now 1024x256 and the font shrinks until the word fits with margin.
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  let px = 168;
  g.font = `900 ${px}px Arial, sans-serif`;
  while (g.measureText(txt).width > 992 && px > 40) {
    px = Math.floor(px * 0.92);
    g.font = `900 ${px}px Arial, sans-serif`;
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = `#${colorHex.toString(16).padStart(6, '0')}`;
  g.shadowBlur = 48;
  g.fillStyle = '#ffffff';
  g.fillText(txt, 512, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCity() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070f);
  scene.fog = new THREE.FogExp2(0x05070f, 0.0038);

  camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 900);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  // --- Lights: night city, moon + neon ambience -------------------------
  scene.add(new THREE.AmbientLight(0x334466, 0.9));
  const moon = new THREE.DirectionalLight(0xbfd4ff, 0.7);
  moon.position.set(-120, 180, 60);
  scene.add(moon);
  const magentaGlow = new THREE.PointLight(0xff2daa, 900, 320);
  magentaGlow.position.set(0, 60, -60);
  scene.add(magentaGlow);

  // --- Ground: dark streets grid -----------------------------------------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    new THREE.MeshStandardMaterial({ color: 0x0a0f1e, roughness: 0.9, metalness: 0.1 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // Street glow strips (emissive lines = roads)
  const roadMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff });
  for (let i = -4; i <= 4; i++) {
    for (const [w, h, x, z] of [
      [440, 0.7, 0, i * 44], [0.7, 440, i * 44, 0],
    ]) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(w, h), roadMat);
      road.material = roadMat.clone();
      road.material.color.setHex(0x0e2a4a);
      road.rotation.x = -Math.PI / 2;
      road.position.set(x, 0.06, z);
      scene.add(road);
    }
  }

  // --- Downtown skyline (north, z < -60): procedural towers -------------
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  const towerMats = [
    new THREE.MeshStandardMaterial({ map: makeWindowTexture('#101a30'), roughness: 0.6, metalness: 0.4, emissive: 0x223355, emissiveIntensity: 0.35 }),
    new THREE.MeshStandardMaterial({ map: makeWindowTexture('#0d1526'), roughness: 0.6, metalness: 0.4, emissive: 0x1a2a44, emissiveIntensity: 0.35 }),
    new THREE.MeshStandardMaterial({ map: makeWindowTexture('#141024'), roughness: 0.6, metalness: 0.4, emissive: 0x2a1a44, emissiveIntensity: 0.35 }),
  ];
  const rand = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 90; i++) {
    const w = rand(10, 20), d = rand(10, 20), h = rand(22, 95);
    const x = rand(-190, 190), z = rand(-210, -70);
    if (Math.abs(x) < 26 && Math.abs(z + 120) < 26) continue; // keep Jerica Tower plot clear
    const t = new THREE.Mesh(towerGeo, towerMats[i % towerMats.length]);
    t.scale.set(w, h, d);
    t.position.set(x, h / 2, z);
    scene.add(t);
    // neon rooftop strip on taller towers
    if (h > 60) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.4, 0.8, d + 0.4),
        new THREE.MeshBasicMaterial({ color: NEON[i % NEON.length] })
      );
      strip.position.set(x, h + 0.4, z);
      scene.add(strip);
    }
  }

  // Jerica Tower — tallest, centre of downtown, cyan crown + beacon
  const jt = new THREE.Mesh(
    new THREE.BoxGeometry(26, 150, 26),
    new THREE.MeshStandardMaterial({ map: makeWindowTexture('#0b1226'), roughness: 0.5, metalness: 0.5, emissive: 0x113355, emissiveIntensity: 0.5 })
  );
  jt.position.set(0, 75, -120);
  scene.add(jt);
  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(20, 26, 4),
    new THREE.MeshBasicMaterial({ color: 0x00f5ff })
  );
  crown.position.set(0, 163, -120);
  crown.rotation.y = Math.PI / 4;
  scene.add(crown);
  const beacon = new THREE.PointLight(0x00f5ff, 1200, 260);
  beacon.position.set(0, 178, -120);
  scene.add(beacon);

  // --- Downtown title signs (JC-P2-12) -------------------------------------
  // The three words ride a camera-tracked group during the downtown sweep.
  // Round 2 moved static signs to z=-58, but the camera flies PAST that
  // plane by u≈0.06 (t≈2.8s): the words rocket out the top of the frame
  // and the camera is underneath/behind them for the rest of the sweep.
  // No fixed placement survives this path (best fixed spot, z=-220, stays
  // in-frame only to u≈0.145 — the camera itself turns away from downtown
  // after that). So the group is re-placed every frame on the view axis,
  // 130 units out, laid out in screen fractions: in-frame by construction
  // for the whole downtown look (u < 0.18), then faded out as the camera
  // turns to the mall. Single implementation — no separate static signs.
  titleGroup = new THREE.Group();
  titleGroup.visible = false;
  scene.add(titleGroup);
  const signDefs = [
    { txt: 'JERICA', color: NEON[1], fracX: -0.38, fracY: 0.20, fracW: 0.32 },
    { txt: 'OPEN WORLD', color: NEON[3], fracX: 0, fracY: 0.28, fracW: 0.40 },
    { txt: '3000', color: NEON[5], fracX: 0.38, fracY: 0.36, fracW: 0.32 },
  ];
  titleSigns = signDefs.map((d) => {
    const mat = new THREE.MeshBasicMaterial({
      map: makeSignTexture(d.txt, d.color),
      transparent: true, side: THREE.DoubleSide, depthTest: false, fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(44, 11), mat);
    mesh.renderOrder = 10;
    titleGroup.add(mesh);
    return { mesh, mat, fracX: d.fracX, fracY: d.fracY, fracW: d.fracW };
  });

  // --- Shopping district (east, x > 70): mall + storefronts --------------
  const mall = new THREE.Mesh(
    new THREE.BoxGeometry(90, 22, 50),
    new THREE.MeshStandardMaterial({ color: 0x1a1430, roughness: 0.5, metalness: 0.5, emissive: 0x9d4dff, emissiveIntensity: 0.25 })
  );
  mall.position.set(130, 11, -20);
  scene.add(mall);
  const mallSign = new THREE.Mesh(
    new THREE.BoxGeometry(92, 4, 52),
    new THREE.MeshBasicMaterial({ color: 0xff2daa })
  );
  mallSign.position.set(130, 23, -20);
  scene.add(mallSign);
  for (let i = 0; i < 10; i++) {
    const hue = NEON[i % NEON.length];
    const shop = new THREE.Mesh(
      new THREE.BoxGeometry(16, rand(8, 14), 12),
      new THREE.MeshStandardMaterial({ color: 0x141c30, roughness: 0.6, emissive: hue, emissiveIntensity: 0.35 })
    );
    shop.position.set(90 + (i % 5) * 22, 6, 20 + Math.floor(i / 5) * 24);
    scene.add(shop);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(17, 1, 13),
      new THREE.MeshBasicMaterial({ color: hue })
    );
    awning.position.set(shop.position.x, shop.position.y + 7, shop.position.z);
    scene.add(awning);
  }

  // --- Beach (south, z > 90): sand, ocean, boardwalk ----------------------
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 130),
    new THREE.MeshStandardMaterial({ color: 0x8a6f4d, roughness: 1 })
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(0, 0.1, 195);
  scene.add(sand);
  ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 140, 40, 8),
    new THREE.MeshStandardMaterial({ color: 0x003a6e, roughness: 0.25, metalness: 0.6, emissive: 0x001a3a, emissiveIntensity: 0.6 })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, 0.15, 330);
  scene.add(ocean);
  // Boardwalk planks
  const boardwalk = new THREE.Mesh(
    new THREE.BoxGeometry(300, 1.2, 10),
    new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.9 })
  );
  boardwalk.position.set(0, 0.7, 128);
  scene.add(boardwalk);
  for (let i = 0; i < 12; i++) {
    const lamp = new THREE.PointLight(0xffb000, 60, 40);
    lamp.position.set(-140 + i * 26, 6, 128);
    scene.add(lamp);
  }

  // --- Amusement park (west, x < -90): ferris wheel + coaster ------------
  ferrisWheel = new THREE.Group();
  const wheelRim = new THREE.Mesh(
    new THREE.TorusGeometry(34, 1.4, 10, 48),
    new THREE.MeshBasicMaterial({ color: 0xff2daa })
  );
  ferrisWheel.add(wheelRim);
  for (let i = 0; i < 8; i++) {
    const spoke = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 68, 6),
      new THREE.MeshBasicMaterial({ color: 0x00f5ff })
    );
    spoke.rotation.z = (i * Math.PI) / 8;
    ferrisWheel.add(spoke);
    const gondola = new THREE.Mesh(
      new THREE.BoxGeometry(6, 5, 5),
      new THREE.MeshStandardMaterial({ color: 0x101728, emissive: NEON[i % NEON.length], emissiveIntensity: 0.9 })
    );
    const a = (i * Math.PI * 2) / 8;
    gondola.position.set(Math.cos(a) * 34, Math.sin(a) * 34, 0);
    ferrisWheel.add(gondola);
  }
  const axle = new THREE.Mesh(
    new THREE.CylinderGeometry(2, 2, 8, 12),
    new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.8, roughness: 0.3 })
  );
  axle.rotation.x = Math.PI / 2;
  ferrisWheel.add(axle);
  ferrisWheel.position.set(-150, 44, 60);
  scene.add(ferrisWheel);
  // Support legs
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.8, 46, 8),
      new THREE.MeshStandardMaterial({ color: 0x333a4a, metalness: 0.6, roughness: 0.5 })
    );
    leg.position.set(-150 + s * 12, 22, 60);
    leg.rotation.z = s * 0.28;
    scene.add(leg);
  }
  // Coaster silhouette: glowing tube along a looped curve
  const coasterCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-190, 8, 130), new THREE.Vector3(-170, 42, 150),
    new THREE.Vector3(-140, 10, 170), new THREE.Vector3(-120, 36, 140),
    new THREE.Vector3(-140, 8, 110), new THREE.Vector3(-175, 26, 120),
    new THREE.Vector3(-190, 8, 130),
  ], true);
  const coaster = new THREE.Mesh(
    new THREE.TubeGeometry(coasterCurve, 120, 0.9, 6, true),
    new THREE.MeshBasicMaterial({ color: 0xb6ff42 })
  );
  scene.add(coaster);

  // --- Concert arena (west-south): dome + stage light cones ---------------
  const arena = new THREE.Mesh(
    new THREE.CylinderGeometry(42, 48, 22, 32, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x181230, roughness: 0.4, metalness: 0.6, emissive: 0x9d4dff, emissiveIntensity: 0.3, side: THREE.DoubleSide })
  );
  arena.position.set(-120, 11, 190);
  scene.add(arena);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x241a44, roughness: 0.3, metalness: 0.7, emissive: 0xff2daa, emissiveIntensity: 0.2 })
  );
  dome.position.set(-120, 22, 190);
  scene.add(dome);
  for (let i = 0; i < 5; i++) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(7, 60, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: NEON[i % NEON.length], transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
    );
    const a = (i / 5) * Math.PI * 2;
    cone.position.set(-120 + Math.cos(a) * 18, 52, 190 + Math.sin(a) * 18);
    cone.rotation.z = Math.cos(a) * 0.35;
    cone.rotation.x = -Math.sin(a) * 0.35;
    scene.add(cone);
  }

  // --- Turbo Jeep: procedural open-top jeep, drives the main street --------
  jeep = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff2daa, metalness: 0.7, roughness: 0.3 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(7, 1.8, 3.4), bodyMat);
  body.position.y = 1.4;
  jeep.add(body);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 3.2), bodyMat);
  hood.position.set(4.2, 1.2, 0);
  jeep.add(hood);
  const rollbar = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.22, 8, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.8, roughness: 0.4 }));
  rollbar.position.set(-1, 2.3, 0);
  jeep.add(rollbar);
  // Speaker wall in the back: glowing cones
  jeepLights = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      const spk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 0.4, 16),
        new THREE.MeshBasicMaterial({ color: r === 0 ? 0x00f5ff : 0xffb000 })
      );
      spk.rotation.z = Math.PI / 2;
      spk.position.set(-3.4, 1.5 + r * 1.2, -1.1 + c * 1.1);
      jeep.add(spk);
      jeepLights.push(spk);
    }
  }
  const wheelGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.6, 16);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });
  for (const [x, z] of [[2.6, 1.7], [2.6, -1.7], [-2.4, 1.7], [-2.4, -1.7]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.85, z);
    jeep.add(w);
  }
  const head = new THREE.PointLight(0xffffff, 200, 60);
  head.position.set(5.5, 1.6, 0);
  jeep.add(head);
  jeep.position.set(-180, 0, 0);
  scene.add(jeep);

  // --- Atmospheric particles (also used in the black-screen phase) ---------
  const count = 900;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 480;
    pos[i * 3 + 1] = Math.random() * 120 + 2;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 480;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  particleMat = new THREE.PointsMaterial({
    color: 0x00f5ff, size: 1.6, sizeAttenuation: true,
    transparent: true, opacity: 0.75, depthWrite: false,
  });
  particles = new THREE.Points(pGeo, particleMat);
  scene.add(particles);

  // --- Camera flight path: downtown -> shops -> beach -> park -> arena ->
  //     jeep street -> high aerial pull-back over the whole city ------------
  flightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 26, 210),      // rising over the beach approach
    new THREE.Vector3(-40, 55, -40),    // downtown sweep
    new THREE.Vector3(60, 40, -90),     // Jerica Tower pass
    new THREE.Vector3(150, 34, -30),    // shopping district
    new THREE.Vector3(120, 26, 110),    // swing south
    new THREE.Vector3(0, 18, 165),      // beach + boardwalk
    new THREE.Vector3(-120, 30, 130),   // amusement park
    new THREE.Vector3(-150, 34, 190),   // concert arena
    new THREE.Vector3(-60, 12, 10),     // drop to street level, jeep
    new THREE.Vector3(40, 14, -10),     // alongside the jeep
    new THREE.Vector3(0, 150, 260),     // pull back
    new THREE.Vector3(0, 230, 330),     // full-city aerial
  ]);
  clock = new THREE.Clock();
}

function onResize() {
  if (!renderer) return;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', onResize);

/* ------------------------------------------------------------------ Flight */
let rafId = 0;
let lastCaption = '';

function lookTargetFor(u) {
  // Camera looks slightly ahead along the path, with district focus points.
  if (u < 0.18) return new THREE.Vector3(0, 60, -120);       // Jerica Tower
  if (u < 0.34) return new THREE.Vector3(130, 12, -20);      // mall
  if (u < 0.50) return new THREE.Vector3(0, 2, 330);         // ocean
  if (u < 0.64) return new THREE.Vector3(-150, 44, 60);      // ferris wheel
  if (u < 0.76) return new THREE.Vector3(-120, 30, 190);     // arena
  if (u < 0.90) return jeep.position.clone();                 // the jeep
  return new THREE.Vector3(0, 0, 0);                          // whole city
}

function animate() {
  rafId = requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const now = clock.elapsedTime;

  sampleBeat(dt);

  // Particles drift upward, twinkle; beat pulse brightens them.
  particles.rotation.y += dt * 0.008;
  particleMat.opacity = 0.55 + state.beatPulse * 0.35 + Math.sin(now * 0.8) * 0.08;

  // Ocean swell (gentle vertex wave via position.y on the plane's z-axis
  // is expensive; scale the emissive shimmer instead — cheap and safe).
  ocean.material.emissiveIntensity = 0.5 + Math.sin(now * 0.9) * 0.18 + state.beatPulse * 0.3;

  // Ferris wheel turns; gondolas stay upright by counter-rotating the group
  // (gondolas are children, so they rotate with it — acceptable stylisation:
  // the wheel reads as turning; cabins are fixed to the rim).
  ferrisWheel.rotation.z -= dt * 0.25;

  // Turbo Jeep cruises the main east-west street, looping with a U-turn.
  const jeepX = -180 + ((now * 14) % 360);
  jeep.position.x = jeepX;
  jeep.position.z = Math.sin(now * 0.4) * 1.2; // slight lane sway
  jeep.rotation.y = jeepX > 170 ? Math.PI : 0;  // face travel direction
  const spkPulse = 0.6 + state.beatPulse * 0.9 + Math.sin(now * 6) * 0.25;
  jeepLights.forEach((s, i) => {
    s.material.color.setHex(i % 2 === 0 ? 0x00f5ff : 0xffb000);
    s.scale.setScalar(Math.max(0.4, spkPulse));
  });

  // Camera flight
  if (state.phase === 'flight' && !state.skipped) {
    state.flightT += dt;
    const t = state.flightT;
    const u = Math.min(1, t / FLIGHT_DURATION);
    const pos = flightCurve.getPoint(u);
    // Beat adds a subtle camera bob; reduced-motion never reaches here.
    pos.y += state.beatPulse * 1.2;
    camera.position.copy(pos);
    camera.lookAt(lookTargetFor(u));

    // JC-P2-12: title signs ride the view axis during the downtown look
    // (u < 0.18). Placed 130 units out, 8 above the look axis, laid out in
    // screen fractions so all three words stay in-frame at any aspect
    // ratio; faded out as the camera turns toward the mall.
    if (titleGroup) {
      const fade = u < 0.02 ? u / 0.02 : u > 0.15 ? Math.max(0, (0.18 - u) / 0.03) : 1;
      if (fade > 0.01 && u < 0.18) {
        camera.getWorldDirection(_titleFwd);
        titleGroup.position.copy(camera.position).addScaledVector(_titleFwd, 130);
        titleGroup.position.y += 8;
        titleGroup.quaternion.copy(camera.quaternion);
        const halfH = 130 * Math.tan(THREE.MathUtils.degToRad(31)); // FOV 62 / 2
        const halfW = halfH * camera.aspect;
        for (const s of titleSigns) {
          const w = s.fracW * halfW;
          s.mesh.position.set(s.fracX * halfW, s.fracY * halfH, 0);
          const k = w / 44;
          s.mesh.scale.set(k, k, 1);
          s.mat.opacity = fade;
        }
        titleGroup.visible = true;
      } else {
        titleGroup.visible = false;
      }
    }

    setProgress(0.15 + u * 0.8);

    // Phase captions
    let cap = PHASES[0].caption;
    for (const p of PHASES) if (t >= p.t) cap = p.caption;
    if (cap !== lastCaption) { lastCaption = cap; setCaption(cap); }

    if (t >= FLIGHT_DURATION) showTitle();
  } else if (titleGroup) {
    titleGroup.visible = false;
  }

  renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ Sequence */
async function startFlight(withMusic) {
  state.started = true;
  state.skipped = false;
  state.flightT = 0;
  lastCaption = '';
  setProgress(0.05);

  // Reduced motion: no flight — render one static aerial frame, then
  // title + Enter City immediately.
  if (reducedMotion) {
    if (!renderer) {
      buildCity();
      camera.position.set(0, 230, 330);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      canvas.classList.add('on');
    }
    showTitle();
    return;
  }

  // Emblem beat (skipped on Replay — replay goes straight to the flight).
  if (!state._replayed) {
    state.phase = 'emblem';
    showLayer('emblem');
    setStatus('3000 Studios presents Jerica\u2019s City.');
    await sleep(2600);
    if (state.skipped) return;
    hideAllLayers();
  }
  state._replayed = true;

  // Lazy-start 3D after first paint (canvas fades in from black).
  if (!renderer) buildCity();
  canvas.classList.add('on');
  state.phase = 'flight';
  flightStartedAt = performance.now();
  setStatus('Flying over Jerica\u2019s City. Press Escape to skip.');
  // Start the render loop once; on Replay it is already running and the
  // flightT reset above restarts the flight.
  if (rafId === 0) animate();
}

/* ------------------------------------------------------------------ Boot
   JC-P3-03: the flyover auto-plays muted on load — no Begin gate, no
   Welcome-back card. Music stays OFF (audio needs a gesture; the mute
   toggle still starts it on click). The Begin / Welcome-back layers stay
   in the DOM, dead but harmless, with their buttons still wired. The 3D
   scene builds on first paint now (startFlight builds it lazily). */
function boot() {
  updateMuteButton();
  volumeEl.value = String(Math.round(state.volume * 100));
  hideAllLayers();
  startFlight(false);
  btnSkip.focus({ preventScroll: true });
}

boot();
