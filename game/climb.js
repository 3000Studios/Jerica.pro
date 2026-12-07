/* SKY CLIMB COURSE — vertical parkour for Jerica's City (JC-P3-06).
   A proper challenge, not a flat walk: 14 stages climbing from the plaza
   to a summit well above Jerica Tower's roofline (58 m), with moving
   platforms, jump gaps, ladders/climbable walls, and checkpoints.
   Plot: free ground east of the district, centre (58, -20), footprint
   x 48..68, z -30..-10 — clear of the cafe (12..28, 14..26), the tower,
   all other buildings, and both streets (x -6..6, z -6..6).
   Layout: landings snake around a central spire through 4 corners
   (52,-13) (64,-13) (64,-27) (52,-27); each leg rises 5 m via a ladder
   (+3.6 m) + a moving platform (+4.5 m) + a jump onto the next landing
   (+5.0 m). Jump math checked against base physics (gravity 24,
   jump vy 8.8 -> max jump height 1.61 m, sprint jump ~5 m far).
   Platforms are ONE-WAY (land on top only; jump up through them) and
   add NO 2D colliders — walking underneath the course at ground level
   stays open, and no base collider is moved.
   Falling: respawn at the last checkpoint (no health loss). Checkpoints
   at stages 0, 2, 4, 6, 8, 10, 12 + the summit; progress persists in
   ctx.save.course (best height/time). The summit position is exported
   for the puppy module: getSummit() -> {x: 64, y: 70.2, z: -21}.
   Node-safe: layout is pure data; THREE comes from ctx.THREE; every
   document/window access is guarded; init() never throws. */
export var COURSE_BASE = { x: 58, z: -20 };
export var SUMMIT = { x: 64, y: 70.2, z: -21 };
export var STAGE_COUNT = 14;        /* landings 0..13, then the summit */
export var STAGE_RISE = 5;          /* metres per stage */
export var LADDER_RISE = 3.6;       /* metres climbed per ladder */
export var CHECKPOINT_STAGES = [0, 2, 4, 6, 8, 10, 12];
export var SUMMIT_CHECKPOINT = 14;

var CORNERS = [[52, -13], [64, -13], [64, -27], [52, -27]];
var S = null; /* module state, created by init() */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function sign(v) { return v < 0 ? -1 : 1; }

/* ---- pure layout (no THREE, Node-testable) ---- */
export function buildCourseLayout() {
  var landings = [], ladders = [], ledges = [], movers = [], checkpoints = [];
  var i, c, nx, nz, dirx, dirz, legLen, h;
  for (i = 0; i < STAGE_COUNT; i++) {
    c = CORNERS[i % 4];
    h = 0.2 + i * STAGE_RISE;
    landings.push({ x: c[0], z: c[1], y: h, w: 4, d: 4, stage: i, kind: 'landing' });
    if (CHECKPOINT_STAGES.indexOf(i) >= 0) {
      checkpoints.push({ x: c[0], z: c[1], y: h, stage: i, index: i });
    }
  }
  /* legs 0..12: landing i -> landing i+1 (axis-aligned corner hop) */
  for (i = 0; i < STAGE_COUNT - 1; i++) {
    c = CORNERS[i % 4];
    var n = CORNERS[(i + 1) % 4];
    h = 0.2 + i * STAGE_RISE;
    var axis = (n[0] !== c[0]) ? 'x' : 'z';
    dirx = axis === 'x' ? sign(n[0] - c[0]) : 0;
    dirz = axis === 'z' ? sign(n[1] - c[1]) : 0;
    legLen = Math.abs(n[0] - c[0]) + Math.abs(n[1] - c[1]); /* 12 or 14 */
    /* ladder wall on the landing edge facing the next corner */
    var wallX = c[0] + (axis === 'x' ? dirx * 2.0 : 0);
    var wallZ = c[1] + (axis === 'z' ? dirz * 2.0 : 0);
    ladders.push({
      x: wallX, z: wallZ, y0: h, y1: h + LADDER_RISE, axis: axis,
      dirx: dirx, dirz: dirz, stage: i, kind: 'ladder'
    });
    /* ledge at the top of the ladder, just past the wall */
    var ledgeX = c[0] + dirx * 3.25, ledgeZ = c[1] + dirz * 3.25;
    ledges.push({ x: ledgeX, z: ledgeZ, y: h + LADDER_RISE, w: 2.2, d: 2.2, stage: i, kind: 'ledge' });
    /* moving platform midway between the ledge and the next landing */
    var midOff = (4.35 + (legLen - 2)) / 2;
    movers.push({
      x: c[0] + dirx * midOff, z: c[1] + dirz * midOff, y: h + 4.5,
      w: 2.6, d: 2.6, stage: i, kind: 'mover',
      move: (i % 2 === 0) ? 'slide' : 'bob',
      axis: axis, dirx: dirx, dirz: dirz,
      amp: (i % 2 === 0) ? 2.2 : 0.7,
      period: (i % 2 === 0) ? 3.6 : 3.0,
      phase: i * 1.1,
      cur: null, prev: null /* set below (pure data, so Node works too) */
    });
    var mvRef = movers[movers.length - 1];
    mvRef.cur = { x: mvRef.x, y: mvRef.y, z: mvRef.z };
    mvRef.prev = { x: mvRef.x, y: mvRef.y, z: mvRef.z };
  }
  /* summit leg: ladder up the south edge of landing 13, ledge, then a
     jump onto the summit pad. Landing 13 is corner (64,-13), h = 65.2. */
  var top = landings[STAGE_COUNT - 1];
  ladders.push({
    x: top.x, z: top.z - 2.0, y0: top.y, y1: top.y + LADDER_RISE,
    axis: 'z', dirx: 0, dirz: -1, stage: 13, kind: 'ladder'
  });
  ledges.push({ x: 64, z: -16.25, y: top.y + LADDER_RISE, w: 2.2, d: 2.2, stage: 13, kind: 'ledge' });
  checkpoints.push({ x: SUMMIT.x, z: SUMMIT.z, y: SUMMIT.y, stage: SUMMIT_CHECKPOINT, index: SUMMIT_CHECKPOINT });
  return {
    base: { x: COURSE_BASE.x, z: COURSE_BASE.z },
    landings: landings, ladders: ladders, ledges: ledges, movers: movers,
    checkpoints: checkpoints,
    summitPad: { x: SUMMIT.x, z: SUMMIT.z, y: SUMMIT.y, w: 5, d: 5, kind: 'summit' },
    spire: { x: COURSE_BASE.x, z: COURSE_BASE.z, r: 1.2, y0: 0, y1: 72, kind: 'spire' },
    summit: { x: SUMMIT.x, y: SUMMIT.y, z: SUMMIT.z }
  };
}

export function getSummit() { return { x: SUMMIT.x, y: SUMMIT.y, z: SUMMIT.z }; }
export function getCourseLocation() { return { x: COURSE_BASE.x, z: COURSE_BASE.z, name: 'Sky Climb Course' }; }

export function getAnchors() {
  var layout = buildCourseLayout(), out = [];
  for (var i = 0; i < layout.landings.length; i++) {
    var L = layout.landings[i];
    out.push({ x: L.x, y: L.y + 6, z: L.z, name: 'climb-stage-' + L.stage });
  }
  out.push({ x: COURSE_BASE.x, y: 73.5, z: COURSE_BASE.z, name: 'climb-spire-top' });
  out.push({ x: SUMMIT.x, y: SUMMIT.y + 6, z: SUMMIT.z, name: 'climb-summit' });
  return out;
}

/* ---- visuals (guarded: no-ops when THREE/scene is absent) ---- */
function boxMesh(T3, scene, w, h, d, x, y, z, color, opts) {
  var mat = new T3.MeshStandardMaterial({
    color: color, roughness: 0.7, metalness: 0.1,
    emissive: (opts && opts.emissive) || 0x000000,
    emissiveIntensity: (opts && opts.emissiveIntensity) || 0
  });
  var m = new T3.Mesh(new T3.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  return m;
}

function makeSignTexture() {
  if (typeof document === 'undefined' || !document.createElement) return null;
  try {
    var cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    var g = cv.getContext('2d');
    if (!g) return null;
    g.fillStyle = '#ff5da2'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 18); g.fillRect(0, 238, 512, 18);
    g.fillStyle = '#ffffff';
    g.font = '900 84px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SKY CLIMB', 256, 104);
    g.font = '900 52px system-ui, sans-serif';
    g.fillText('UP  ^  UP  ^', 256, 192);
    return cv;
  } catch (e) { return null; }
}

function buildVisuals() {
  var T3 = S.T3, G = S.ctx.G;
  if (!T3 || !G || !G.scene) return;
  var scene = G.scene, layout = S.layout;
  S.meshes = [];
  var palette = ['#19c2ff', '#ff5da2', '#9d4dff', '#ffb000'];
  var i, L, m;
  /* landings: slab + bright top plate */
  for (i = 0; i < layout.landings.length; i++) {
    L = layout.landings[i];
    var col = palette[L.stage % palette.length];
    m = boxMesh(T3, scene, L.w, 0.5, L.d, L.x, L.y - 0.25, L.z, '#3a2a4a');
    m.userData.platform = L; S.meshes.push(m);
    var plate = boxMesh(T3, scene, L.w - 0.2, 0.08, L.d - 0.2, L.x, L.y + 0.02, L.z, col, { emissive: col, emissiveIntensity: 0.25 });
    plate.userData.platform = L; S.meshes.push(plate);
    L.mesh = m;
  }
  /* ledges */
  for (i = 0; i < layout.ledges.length; i++) {
    var lg = layout.ledges[i];
    m = boxMesh(T3, scene, lg.w, 0.4, lg.d, lg.x, lg.y - 0.2, lg.z, '#7fd4ff', { emissive: '#19c2ff', emissiveIntensity: 0.3 });
    m.userData.platform = lg; S.meshes.push(m);
    lg.mesh = m;
  }
  /* summit pad: gold, bigger */
  var sp = layout.summitPad;
  m = boxMesh(T3, scene, sp.w, 0.6, sp.d, sp.x, sp.y - 0.3, sp.z, '#ffb000', { emissive: '#ff9d00', emissiveIntensity: 0.5 });
  m.userData.platform = sp; S.meshes.push(m);
  sp.mesh = m;
  /* movers: bright + pulsing emissive */
  for (i = 0; i < layout.movers.length; i++) {
    var mv = layout.movers[i];
    m = boxMesh(T3, scene, mv.w, 0.45, mv.d, mv.x, mv.y - 0.22, mv.z, mv.move === 'slide' ? '#00e5a0' : '#ff7fd4',
      { emissive: mv.move === 'slide' ? '#00e5a0' : '#ff7fd4', emissiveIntensity: 0.45 });
    m.userData.platform = mv; S.meshes.push(m);
    mv.mesh = m;
    mv.cur = { x: mv.x, y: mv.y, z: mv.z };
    mv.prev = { x: mv.x, y: mv.y, z: mv.z };
  }
  /* ladder walls: tall thin climbable walls with rungs */
  for (i = 0; i < layout.ladders.length; i++) {
    var ld = layout.ladders[i];
    var wallH = ld.y1 - ld.y0 + 0.6;
    var w = ld.axis === 'x' ? 0.3 : 1.7, d = ld.axis === 'x' ? 1.7 : 0.3;
    m = boxMesh(T3, scene, w, wallH, d, ld.x, ld.y0 + wallH / 2 - 0.3, ld.z, '#2a2438');
    S.meshes.push(m);
    ld.mesh = m;
    /* rungs: thin bars across the wall face */
    for (var r = 0; r < 9; r++) {
      var ry = ld.y0 + 0.3 + r * 0.42;
      var rung = boxMesh(T3, scene, ld.axis === 'x' ? 0.1 : 1.5, 0.07, ld.axis === 'x' ? 1.5 : 0.1,
        ld.x + (ld.axis === 'x' ? (ld.dirx || 1) * 0.2 : 0), ry, ld.z + (ld.axis === 'z' ? (ld.dirz || 1) * 0.2 : 0),
        '#ffd23f', { emissive: '#ffb000', emissiveIntensity: 0.4 });
      S.meshes.push(rung);
    }
  }
  /* central spire: the course's spine + swing anchor mast */
  var spire = layout.spire;
  var spireMesh = new T3.Mesh(
    new T3.CylinderGeometry(spire.r, spire.r * 1.6, spire.y1 - spire.y0, 10),
    new T3.MeshStandardMaterial({ color: '#ff5da2', roughness: 0.5, metalness: 0.2, emissive: '#ff2bd1', emissiveIntensity: 0.25 })
  );
  spireMesh.position.set(spire.x, (spire.y0 + spire.y1) / 2, spire.z);
  spireMesh.castShadow = true;
  scene.add(spireMesh);
  S.meshes.push(spireMesh);
  /* checkpoint rings + beams */
  S.checkpointVisuals = [];
  for (i = 0; i < layout.checkpoints.length; i++) {
    var cp = layout.checkpoints[i];
    var ringMat = new T3.MeshBasicMaterial({ color: 0x19c2ff, transparent: true, opacity: 0.9 });
    var ring = new T3.Mesh(new T3.TorusGeometry(1.6, 0.12, 8, 28), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(cp.x, cp.y + 0.15, cp.z);
    scene.add(ring);
    var beamMat = new T3.MeshBasicMaterial({ color: 0x19c2ff, transparent: true, opacity: 0.14, blending: T3.AdditiveBlending, depthWrite: false });
    var beam = new T3.Mesh(new T3.CylinderGeometry(0.55, 0.55, 6, 10, 1, true), beamMat);
    beam.position.set(cp.x, cp.y + 3, cp.z);
    scene.add(beam);
    S.checkpointVisuals.push({ cp: cp, ring: ring, beam: beam, ringMat: ringMat, beamMat: beamMat, lit: false });
  }
  /* anchor glow orbs (web-swing targets) */
  S.orbs = [];
  var anchors = getAnchors();
  for (i = 0; i < anchors.length; i++) {
    var orb = new T3.Mesh(
      new T3.SphereGeometry(0.22, 10, 8),
      new T3.MeshBasicMaterial({ color: 0x66d9ff, transparent: true, opacity: 0.85 })
    );
    orb.position.set(anchors[i].x, anchors[i].y, anchors[i].z);
    orb.name = 'web-anchor-' + anchors[i].name;
    scene.add(orb);
    S.orbs.push(orb);
  }
  /* base beacon beam + sign so the course can be found from the plaza */
  var beaconMat = new T3.MeshBasicMaterial({ color: 0x19c2ff, transparent: true, opacity: 0.12, blending: T3.AdditiveBlending, depthWrite: false });
  var beacon = new T3.Mesh(new T3.CylinderGeometry(0.6, 0.6, 80, 10, 1, true), beaconMat);
  beacon.position.set(COURSE_BASE.x, 40, COURSE_BASE.z);
  scene.add(beacon);
  S.meshes.push(beacon);
  var signCv = makeSignTexture();
  if (signCv && T3.CanvasTexture) {
    try {
      var tex = new T3.CanvasTexture(signCv);
      tex.colorSpace = T3.SRGBColorSpace;
      var board = new T3.Mesh(new T3.BoxGeometry(6, 3, 0.25),
        new T3.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
      board.position.set(COURSE_BASE.x, 2.6, -8.5);
      board.castShadow = true;
      scene.add(board);
      S.meshes.push(board);
      var post1 = boxMesh(T3, scene, 0.25, 1.4, 0.25, COURSE_BASE.x - 2.4, 0.7, -8.5, '#2a2438');
      var post2 = boxMesh(T3, scene, 0.25, 1.4, 0.25, COURSE_BASE.x + 2.4, 0.7, -8.5, '#2a2438');
      S.meshes.push(post1, post2);
    } catch (e) { /* sign optional */ }
  }
  /* camera raycast: let the camera rest on the big course masses instead
     of clipping through them (movers excluded — they move). */
  if (G.solidMeshes) {
    try {
      for (i = 0; i < S.meshes.length; i++) {
        var mm = S.meshes[i];
        if (mm.userData && mm.userData.platform && mm.userData.platform.kind === 'mover') continue;
        if (mm.geometry && mm.geometry.type === 'TorusGeometry') continue;
        G.solidMeshes.push(mm);
      }
    } catch (e) { /* optional */ }
  }
}

/* ---- save helpers ---- */
function ensureSave() {
  var save = (S.ctx && S.ctx.save) || {};
  if (!save.course) save.course = { bestHeight: 0, bestTime: null, checkpoint: 0, completions: 0, summit: false };
  else {
    if (save.course.bestHeight == null) save.course.bestHeight = 0;
    if (save.course.bestTime === undefined) save.course.bestTime = null;
    if (save.course.checkpoint == null) save.course.checkpoint = 0;
    if (save.course.completions == null) save.course.completions = 0;
    if (save.course.summit == null) save.course.summit = false;
  }
  if (S.ctx) S.ctx.save = save;
  return save.course;
}

function persist() {
  if (S.ctx && typeof S.ctx.persist === 'function') {
    try { S.ctx.persist(); } catch (e) { /* ignore */ }
  }
}

function play(name) {
  if (S.ctx && S.ctx.audio) { try { S.ctx.audio.play(name); } catch (e) { /* audio optional */ } }
}

function toast(msg) {
  if (S.ctx && S.ctx.toast) { try { S.ctx.toast(msg); } catch (e) { /* ignore */ } }
}

/* ---- course logic ---- */
function moverPos(mv, t) {
  var ph = (2 * Math.PI * t) / mv.period + mv.phase;
  var s = Math.sin(ph);
  if (mv.move === 'slide') {
    if (mv.axis === 'x') return { x: mv.x + mv.dirx * mv.amp * s, y: mv.y, z: mv.z };
    return { x: mv.x, y: mv.y, z: mv.z + mv.dirz * mv.amp * s };
  }
  return { x: mv.x, y: mv.y + mv.amp * s, z: mv.z }; /* bob */
}

function allPlatforms() {
  var out = [];
  var i;
  for (i = 0; i < S.layout.landings.length; i++) out.push(S.layout.landings[i]);
  for (i = 0; i < S.layout.ledges.length; i++) out.push(S.layout.ledges[i]);
  out.push(S.layout.summitPad);
  for (i = 0; i < S.layout.movers.length; i++) {
    var mv = S.layout.movers[i];
    out.push({ x: mv.cur.x, y: mv.cur.y, z: mv.cur.z, w: mv.w, d: mv.d, kind: 'mover', ref: mv });
  }
  return out;
}

function checkpointByIndex(index) {
  for (var i = 0; i < S.layout.checkpoints.length; i++) {
    if (S.layout.checkpoints[i].index === index) return S.layout.checkpoints[i];
  }
  return S.layout.checkpoints[0];
}

function respawnToCheckpoint() {
  var G = S.ctx.G, p = G.player;
  var cp = checkpointByIndex(S.course.checkpoint);
  p.x = cp.x; p.z = cp.z; p.y = cp.y + 0.15;
  p.vx = 0; p.vz = 0; p.vy = 0; p.grounded = true;
  S.standing = null;
  if (S.ctx.webs && typeof S.ctx.webs.releaseSwing === 'function') {
    try { S.ctx.webs.releaseSwing(); } catch (e) { /* ignore */ }
  }
  toast('💫 Back to checkpoint ' + (cp.index === SUMMIT_CHECKPOINT ? 'SUMMIT' : 'stage ' + cp.index) + ' — no harm done!');
}

function activateCheckpoint(cp, t) {
  var isSummit = cp.index === SUMMIT_CHECKPOINT;
  if (cp.index > S.course.checkpoint) {
    S.course.checkpoint = cp.index;
    if (cp.y > S.course.bestHeight) S.course.bestHeight = cp.y;
    if (isSummit) {
      S.course.summit = true;
      S.course.completions = (S.course.completions || 0) + 1;
      if (S.startT != null) {
        var elapsed = Math.max(0, t - S.startT);
        if (S.course.bestTime == null || elapsed < S.course.bestTime) S.course.bestTime = Math.round(elapsed * 10) / 10;
      }
      toast('🏆 SUMMIT! You climbed the whole Sky Climb Course!');
    } else {
      toast('✅ Checkpoint — stage ' + cp.index + ' saved!');
    }
    play('checkpoint');
    persist();
  } else if (isSummit && !S.course.summit) {
    /* summit touched again after a save reset edge — still counts */
    S.course.summit = true;
    persist();
  }
  /* light the ring */
  if (S.checkpointVisuals) {
    for (var i = 0; i < S.checkpointVisuals.length; i++) {
      var cv = S.checkpointVisuals[i];
      if (cv.cp.index === cp.index && !cv.lit) {
        cv.lit = true;
        try {
          cv.ringMat.color.setHex(0xffd23f);
          cv.beamMat.color.setHex(0xffd23f);
          cv.beamMat.opacity = 0.22;
        } catch (e) { /* ignore */ }
      }
    }
  }
}

function update(dt, t) {
  if (!S || !S.ctx || !S.ctx.G || !S.ctx.G.player) return;
  var G = S.ctx.G, p = G.player;
  dt = clamp(dt || 0.016, 0, 0.05);
  var i, st = (G.input && G.input.state) || {};
  var course = S.course;

  /* 1. movers: advance + remember deltas */
  for (i = 0; i < S.layout.movers.length; i++) {
    var mv = S.layout.movers[i];
    mv.prev.x = mv.cur.x; mv.prev.y = mv.cur.y; mv.prev.z = mv.cur.z;
    var np = moverPos(mv, t);
    mv.cur.x = np.x; mv.cur.y = np.y; mv.cur.z = np.z;
    if (mv.mesh) {
      try { mv.mesh.position.set(np.x, np.y - 0.22, np.z); } catch (e) { /* ignore */ }
    }
  }
  /* ride the mover you're standing on */
  if (S.standing && S.standing.kind === 'mover' && S.standing.ref) {
    var rm = S.standing.ref;
    p.x += rm.cur.x - rm.prev.x;
    p.y += rm.cur.y - rm.prev.y;
    p.z += rm.cur.z - rm.prev.z;
  }

  /* 2. ladders: hold FORWARD (or jump) to climb, BACKWARD to climb down.
     Climbing pins you to the ladder line and overrides gravity for the
     frame (base step re-applies gravity next frame; net climb ~3 m/s). */
  var climbing = false;
  for (i = 0; i < S.layout.ladders.length; i++) {
    var ld = S.layout.ladders[i];
    var dxl, dzl;
    if (ld.axis === 'x') { dxl = Math.abs(p.x - ld.x); dzl = Math.abs(p.z - ld.z); }
    else { dxl = Math.abs(p.x - ld.x); dzl = Math.abs(p.z - ld.z); }
    var inZone = dxl < 0.9 && dzl < 1.0 && p.y > ld.y0 - 0.6 && p.y < ld.y1 + 0.3;
    if (!inZone) continue;
    var fwd = (st.moveY || 0) > 0.3 || !!st.jumpHeld;
    var back = (st.moveY || 0) < -0.3;
    if (fwd || back) {
      climbing = true;
      p.vy = fwd ? 3.4 : -2.6;
      p.grounded = false;
      /* pin to the ladder line so you can't drift off mid-climb */
      var k = Math.min(1, 8 * dt);
      if (ld.axis === 'x') { p.x += (ld.x - p.x) * k; }
      else { p.z += (ld.z - p.z) * k; }
      break;
    }
  }

  /* 3. one-way platform landing (skip while climbing) */
  var supported = null;
  if (!climbing && p.vy <= 0.1) {
    var plats = allPlatforms(), best = null;
    for (i = 0; i < plats.length; i++) {
      var pl = plats[i];
      if (Math.abs(p.x - pl.x) > pl.w / 2 + 0.3) continue;
      if (Math.abs(p.z - pl.z) > pl.d / 2 + 0.3) continue;
      if (p.y < pl.y - 0.7 || p.y > pl.y + 0.35) continue;
      if (!best || pl.y > best.y) best = pl;
    }
    if (best) {
      p.y = best.y; p.vy = 0; p.grounded = true;
      supported = best;
    }
  }
  S.standing = supported;
  /* walking off a platform edge must un-ground you (base step never
     clears grounded on its own — flat ground never had edges). Without
     this, mid-air jumps and a wrong "Walking" pill follow a fall. */
  if (!supported && !climbing && p.y > 0.05) p.grounded = false;

  /* 4. course timer + best height (only while on/near the course) */
  var inPlot = p.x > 44 && p.x < 72 && p.z > -34 && p.z < -6;
  if (inPlot || supported) {
    if (S.startT == null && (supported || p.y > 0.5)) S.startT = t;
    if (p.y > course.bestHeight) {
      course.bestHeight = Math.round(p.y * 10) / 10;
      if (t - (S.lastPersistT || 0) > 5) { S.lastPersistT = t; persist(); }
    }
  }
  if (p.y > 2) S.lastHighT = t;

  /* 5. checkpoints */
  for (i = 0; i < S.layout.checkpoints.length; i++) {
    var cp = S.layout.checkpoints[i];
    if (Math.abs(p.x - cp.x) < 2.4 && Math.abs(p.z - cp.z) < 2.4 && Math.abs(p.y - cp.y) < 2.6) {
      try { activateCheckpoint(cp, t); } catch (e) { /* never break the frame */ }
    }
  }
  /* re-light checkpoints already earned in a loaded save */
  if (!S.litApplied) {
    S.litApplied = true;
    if (S.checkpointVisuals) {
      for (i = 0; i < S.checkpointVisuals.length; i++) {
        var cv = S.checkpointVisuals[i];
        if (cv.cp.index <= course.checkpoint && cv.cp.index > 0) {
          cv.lit = true;
          try { cv.ringMat.color.setHex(0xffd23f); cv.beamMat.opacity = 0.22; } catch (e) { /* ignore */ }
        }
      }
    }
  }

  /* 6. falling off the course -> respawn at the last checkpoint.
     Only when the fall was recent (walked in at ground level on purpose
     after finishing is NOT yanked back) and inside the course plot. */
  if (course.checkpoint > 0 && p.grounded && p.y <= 0.05 && inPlot &&
      S.lastHighT != null && (t - S.lastHighT) < 2.0) {
    try { respawnToCheckpoint(); } catch (e) { /* never break the frame */ }
    return;
  }
  /* safety net: never fall through the world */
  if (p.y < -1) {
    if (course.checkpoint > 0) { try { respawnToCheckpoint(); } catch (e) { /* ignore */ } }
    else { p.y = 0; p.vy = 0; p.grounded = true; }
  }

  /* 7. checkpoint ring + anchor orb pulse (visual only) */
  if (S.T3) {
    try {
      var pulse = 1 + 0.2 * Math.sin(t * 3);
      if (S.checkpointVisuals) {
        for (i = 0; i < S.checkpointVisuals.length; i++) {
          var cv2 = S.checkpointVisuals[i];
          if (!cv2.lit) cv2.ring.scale.set(pulse, pulse, 1);
        }
      }
      if (S.orbs) {
        for (i = 0; i < S.orbs.length; i++) S.orbs[i].scale.set(pulse, pulse, pulse);
      }
    } catch (e) { /* ignore */ }
  }
}

export function init(ctx) {
  try {
    ctx = ctx || {};
    S = {
      ctx: ctx,
      T3: ctx.THREE || null,
      layout: buildCourseLayout(),
      standing: null,
      startT: null,
      lastHighT: null,
      lastPersistT: 0,
      litApplied: false,
      meshes: [],
      checkpointVisuals: null,
      orbs: null
    };
    S.course = ensureSave();
    buildVisuals();
    if (ctx.registerUpdate) {
      try { ctx.registerUpdate(update); } catch (e) { /* hook optional */ }
    }
    ctx.climb = {
      getSummit: getSummit,
      getCourseLocation: getCourseLocation,
      getAnchors: getAnchors,
      getMeshes: function () { return S.meshes || []; },
      getLayout: function () { return S.layout; },
      getProgress: function () {
        return {
          checkpoint: S.course.checkpoint,
          bestHeight: S.course.bestHeight,
          bestTime: S.course.bestTime,
          completions: S.course.completions,
          summit: S.course.summit,
          height: (S.ctx && S.ctx.G && S.ctx.G.player) ? S.ctx.G.player.y : 0
        };
      },
      resetToCheckpoint: function () { try { respawnToCheckpoint(); } catch (e) { /* ignore */ } }
    };
    return ctx.climb;
  } catch (err) {
    if (typeof console !== 'undefined' && console.warn) console.warn('[climb] init failed (soft):', err && err.message ? err.message : err);
    return null;
  }
}

export { update };
export default { init: init, update: update };
