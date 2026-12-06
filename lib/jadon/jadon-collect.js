/* Jadon's City: Golden Lunchboxes (Wave 3 Systems).
   25 hidden GOLDEN LUNCHBOXES scattered over the real city: tower roof,
   rooftops, Puppy Park, the park trampolines, the gas stations and sneaky
   spots behind the landmarks. One InstancedMesh (a single draw call) does
   all 25 — gold boxes with a star texture that slowly spin and bob — plus a
   tiny pooled sparkle burst when one is found.

   The collection page is a panel (#collectPanel in the integrator's HTML
   hunk) opened from the HUD button #collectBtn ("Lunchboxes 3/25"): found
   lunchboxes show their name with a check, un-found ones show only their
   hint, and a progress bar tracks the hunt. At 25/25 there is a one-time
   celebration: +50 coins, the 'win' jingle and confetti floatText.

   House rules honoured here:
   - ES module factory: createCollect(ctx, hooks).
   - ctx = { THREE, scene, camera, quality, layout, solids, groundY, audio,
             player (live P), hud: { toast, floatText, bubble }, time() }.
   - hooks (all optional, every call is defensive): save(), markDirty(),
     renderStats(). (Route/input hooks from the shared contract are not
     needed by this module.)
   - Placement is deterministic: it walks ctx.solids + the layout landmarks
     with the layout RNG (ctx.layout.rng(seed)) — the same spots every
     visit, on every machine.
   - Persistent state: SAVE.data.super.found = { lunchboxId: true } plus
     SAVE.data.super.collectCelebrated for the one-time 25/25 party.
     jadon-save.js is never edited; the sub-objects are created defensively.
   - No per-frame allocations in update(): temps are module-scope, found
     boxes are hidden by writing a zero-scale matrix, sparkles are pooled.
   - Collect radius mirrors pickupStep() in jadon-city.js (walk 1.3,
     dog 2.6, drive 2.8, +0.4 slack, same vertical window as gems).
   - Kid-safe: lunchboxes contain only imaginary sandwiches and glory.
*/
import * as THREE from 'three';

var TOTAL = 25;
var CELEBRATION_COINS = 50;
var GOLD = 0xffc93f;

var NAMES = {
  tower: 'The Tower Topper',
  tramp: 'Boing Box',
  park: 'Picnic Bandit',
  gas: 'Gas Station Goldie',
  roof: 'Rooftop Special',
  behind: 'Sneaky Behind-It Box',
  walk: 'Sidewalk Surprise',
  spare: 'Bonus Box'
};
var HINTS = {
  tower: "Somewhere at the very top of Jadon's Tower…",
  tramp: 'Somewhere by a Puppy Park trampoline — boing!',
  park: 'Somewhere over Puppy Park…',
  gas: 'Somewhere around Zoom Gas — check up high…',
  roof: 'Somewhere up on a rooftop — Rocket can help…',
  walk: 'Somewhere along the sidewalks — keep your eyes peeled…',
  spare: 'Somewhere sneaky — listen for the sparkle…'
};
function hintFor(area, lmName) {
  if (area === 'behind') return 'Hiding behind ' + (lmName || 'a famous building') + '…';
  return HINTS[area] || HINTS.spare;
}

/* ------------------------------------------------------------------ */
/* placement (also exported for tests)                                 */
/* ------------------------------------------------------------------ */
export function computeSpots(ctx) {
  var L = (ctx && ctx.layout) || null;
  var solids = (ctx && ctx.solids) || [];
  function groundY(x, z) {
    try { return ctx && ctx.groundY ? (ctx.groundY(x, z) || 0) : 0; } catch (e) { return 0; }
  }
  function landmarks() {
    var list = null;
    if (ctx && ctx.places) list = ctx.places;
    if (!list && L) {
      try {
        if (typeof L.landmarkList === 'function') list = L.landmarkList();
        else if (typeof L.plan === 'function') list = L.plan().landmarks;
        else if (L.landmarks) list = L.landmarks;
      } catch (e) { list = null; }
    }
    return list || [];
  }
  function entranceOf(pl) {
    if (!pl) return null;
    var e = pl.entrance || pl.door || null;
    if (e && typeof e.x === 'number') return e;
    if (typeof pl.x === 'number') return { x: pl.x, z: pl.z };
    return null;
  }
  /* the layout RNG is the deterministic source; Math.random is only a
     last-resort fallback for a layout stub that forgot one */
  var rng = null;
  if (L && typeof L.rng === 'function') { try { rng = L.rng(20251205); } catch (e) { rng = null; } }
  if (!rng) rng = function () { return Math.random(); };

  var spots = [];
  var usedKeys = {};
  function farEnough(x, z) {
    for (var i = 0; i < spots.length; i++) {
      var dx = spots[i].x - x, dz = spots[i].z - z;
      if (dx * dx + dz * dz < 25) return false;   // 5 m minimum separation
    }
    return true;
  }
  function add(area, x, y, z, lmName) {
    if (spots.length >= TOTAL) return false;
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return false;
    if (!farEnough(x, z)) return false;
    var n = spots.length + 1;
    var id = 'lb' + (n < 10 ? '0' : '') + n;
    var key = Math.round(x) + ',' + Math.round(z);
    if (usedKeys[key]) return false;
    usedKeys[key] = true;
    spots.push({
      id: id, n: n, area: area,
      name: (NAMES[area] || NAMES.spare) + ' ' + n,
      hint: hintFor(area, lmName),
      x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, z: Math.round(z * 10) / 10
    });
    return true;
  }

  var lms = landmarks();
  var byKind = {};
  lms.forEach(function (lm) { if (lm && lm.kind && !byKind[lm.kind]) byKind[lm.kind] = lm; });
  var tower = byKind.tower || null, park = byKind.park || null;

  /* 1 — the tower roof (the crown jewel) */
  var towerDone = false;
  if (tower && tower.roof && typeof tower.roof.x === 'number') {
    towerDone = add('tower', tower.roof.x + 2.5, tower.roof.y + 0.9, tower.roof.z + 2.5, tower.name);
  }
  if (!towerDone) {
    for (var ti = 0; ti < solids.length && !towerDone; ti++) {
      var ts = solids[ti];
      if (ts && ts.id === 'tower') towerDone = add('tower', ts.x + 2.5, ts.h + 0.9, ts.z + 2.5, tower ? tower.name : null);
    }
  }

  /* 2 — the Puppy Park trampolines */
  var tramps = [];
  try { if (L && typeof L.trampolines === 'function') tramps = L.trampolines() || []; } catch (e) { tramps = []; }
  for (var q = 0; q < tramps.length; q++) {
    add('tramp', tramps[q].x, groundY(tramps[q].x, tramps[q].z) + 1.6, tramps[q].z, park ? park.name : null);
  }

  /* 3 — Puppy Park picnic spots */
  if (park && typeof park.x === 'number') {
    for (var pi = 0; pi < 8 && spots.length < 12; pi++) {
      var pa = rng() * Math.PI * 2, pr = 10 + rng() * 17;
      var px = park.x + Math.cos(pa) * pr, pz = park.z + Math.sin(pa) * pr;
      add('park', px, groundY(px, pz) + 0.9, pz, park.name);
    }
  }

  /* 4 — gas stations: a roof solid near the landmark if there is one,
        otherwise a sneaky ground spot just behind the pumps */
  lms.forEach(function (lm) {
    if (!lm || lm.kind !== 'gas' || spots.length >= TOTAL) return;
    var best = null;
    for (var gi = 0; gi < solids.length; gi++) {
      var gs = solids[gi];
      if (gs && gs.roof && Math.abs(gs.x - lm.x) < 26 && Math.abs(gs.z - lm.z) < 26 && gs.h > 2 && gs.h < 20) { best = gs; break; }
    }
    if (best) add('gas', best.x, best.h + 0.9, best.z, lm.name);
    else {
      var ge = entranceOf(lm);
      if (ge) {
        var dx = ge.x - lm.x, dz = ge.z - lm.z, dl = Math.hypot(dx, dz) || 1;
        var bx = lm.x - dx / dl * 14, bz = lm.z - dz / dl * 14;
        add('gas', bx, groundY(bx, bz) + 0.9, bz, lm.name);
      }
    }
  });

  /* 5 — rooftops (the gem logic from initPickups, widened a touch):
        roof solids of middling height with room to land, shuffled by rng */
  var roofs = [];
  for (var ri = 0; ri < solids.length; ri++) {
    var s = solids[ri];
    if (s && s.roof && s.h > 8 && s.h < 90 && s.hw > 2.5 && s.hd > 2.5) roofs.push(s);
  }
  for (var si = roofs.length - 1; si > 0; si--) {   // Fisher–Yates with the layout rng
    var sj = Math.floor(rng() * (si + 1)) % (si + 1);
    var tmp = roofs[si]; roofs[si] = roofs[sj]; roofs[sj] = tmp;
  }
  for (var rk = 0; rk < roofs.length && spots.length < TOTAL; rk++) {
    var rs = roofs[rk];
    var ox = (rng() * 2 - 1) * Math.max(0, rs.hw - 1.2);
    var oz = (rng() * 2 - 1) * Math.max(0, rs.hd - 1.2);
    add('roof', rs.x + ox, rs.h + 0.9, rs.z + oz, null);
  }

  /* 6 — behind every landmark that has a door */
  lms.forEach(function (lm) {
    if (!lm || spots.length >= TOTAL) return;
    var e = entranceOf(lm);
    if (!e || typeof lm.x !== 'number') return;
    var dx2 = e.x - lm.x, dz2 = e.z - lm.z, dl2 = Math.hypot(dx2, dz2);
    if (dl2 < 4) return;
    var bx2 = lm.x - dx2 / dl2 * 20, bz2 = lm.z - dz2 / dl2 * 20;
    add('behind', bx2, groundY(bx2, bz2) + 0.9, bz2, lm.name);
  });

  /* 7 — sidewalk fill from the layout's own loop points */
  var guard = 0;
  while (spots.length < TOTAL && guard++ < 240) {
    var fx = 0, fz = 0, ok = false;
    if (L && typeof L.sidewalkPoint === 'function' && typeof L.blockAt === 'function') {
      var bi = Math.floor(rng() * (L.N || 7)), bj = Math.floor(rng() * (L.N || 7));
      try {
        var sp = L.sidewalkPoint(bi, bj, rng() * (L.LOOP_LEN || 288));
        fx = sp.x + (rng() * 2 - 1) * 3; fz = sp.z + (rng() * 2 - 1) * 3; ok = true;
      } catch (e) { ok = false; }
    }
    if (!ok) { var a2 = rng() * Math.PI * 2, r2 = 30 + rng() * 160; fx = Math.cos(a2) * r2; fz = Math.sin(a2) * r2; }
    add('walk', fx, groundY(fx, fz) + 0.9, fz, null);
  }

  /* 8 — last-resort deterministic spiral (tiny stubs / empty worlds):
        guarantees exactly TOTAL finite, above-ground spots */
  var cx = tower && typeof tower.x === 'number' ? tower.x : 0;
  var cz = tower && typeof tower.z === 'number' ? tower.z : 48;
  guard = 0;
  while (spots.length < TOTAL && guard++ < TOTAL * 4) {
    var k = spots.length + guard;
    var a3 = k * 2.39996, r3 = 14 + k * 4.5;   // golden-angle spiral
    var sx = cx + Math.cos(a3) * r3, sz = cz + Math.sin(a3) * r3;
    add('spare', sx, groundY(sx, sz) + 0.9, sz, null);
  }
  return spots;
}

/* ------------------------------------------------------------------ */
/* the module                                                          */
/* ------------------------------------------------------------------ */
function starTexture(T) {
  try {
    if (typeof document === 'undefined' || !document.createElement) return null;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext && c.getContext('2d');
    if (!g) return null;
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#fff3b0';
    g.strokeStyle = '#b97e00'; g.lineWidth = 5; g.lineJoin = 'round';
    g.beginPath();
    for (var k = 0; k < 10; k++) {
      var r = k % 2 ? 22 : 46, a = k / 10 * Math.PI * 2 - Math.PI / 2;
      var x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
      if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath(); g.fill(); g.stroke();
    var t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  } catch (e) { return null; }
}

export function createCollect(ctx, hooks) {
  hooks = hooks || {};
  var T = (ctx && ctx.THREE) || THREE;
  var scene = ctx ? ctx.scene : null;
  var P = ctx ? ctx.player : null;
  var hud = (ctx && ctx.hud) || {};
  var audio = (ctx && ctx.audio) || null;

  function sfx(name, opts) {
    if (!audio || !audio.sfx) return false;
    try { return audio.sfx(name, opts) !== false; } catch (e) { return false; }
  }
  function toast(msg, ms) { if (hud.toast) { try { hud.toast(msg, ms); } catch (e) {} } }
  function floatText(pos, text, color) { if (hud.floatText) { try { hud.floatText(pos, text, color); } catch (e) {} } }
  function markDirty() {
    try { if (hooks.markDirty) { hooks.markDirty(); return; } } catch (e) {}
    try { var s = saveObj(); if (s && s.markDirty) s.markDirty(); } catch (e) {}
  }
  function renderStats() { try { if (hooks.renderStats) hooks.renderStats(); } catch (e) {} }
  function saveObj() { try { return hooks.save ? hooks.save() : null; } catch (e) { return null; } }
  function el(id) {
    try {
      if (typeof document === 'undefined' || !document.getElementById) return null;
      return document.getElementById(id);
    } catch (e) { return null; }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- persistent state: SAVE.data.super.found ---------- */
  var fallbackSuper = null;
  function superBag() {
    var s = saveObj();
    var d = s && s.data;
    if (!d || typeof d !== 'object') {
      if (!fallbackSuper) fallbackSuper = {};
      return fallbackSuper;
    }
    if (!d.super || typeof d.super !== 'object') d.super = {};
    return d.super;
  }
  function foundMap() {
    var sup = superBag();
    if (!sup.found || typeof sup.found !== 'object') sup.found = {};
    return sup.found;
  }

  /* ---------- spots + instanced rendering ---------- */
  var spots = computeSpots(ctx);
  var found = foundMap();
  var count = 0;
  for (var ci = 0; ci < spots.length; ci++) if (found[spots[ci].id]) count++;

  var mesh = null;
  if (scene) {
    var geo = new T.BoxGeometry(0.58, 0.42, 0.58);
    var matOpts = {
      color: GOLD, metalness: 0.85, roughness: 0.28,
      emissive: 0x7a5200, emissiveIntensity: 0.7
    };
    var starTex = starTexture(T);
    if (starTex) matOpts.map = starTex;
    var mat = new T.MeshStandardMaterial(matOpts);
    mesh = new T.InstancedMesh(geo, mat, spots.length);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.name = 'goldenLunchboxes';
    if (ctx.quality !== 'low') mesh.castShadow = true;
    scene.add(mesh);
  }

  /* sparkle burst pool (preallocated) */
  var SPARKS = 12;
  var sparks = [];
  if (scene) {
    var sGeo = new T.TetrahedronGeometry(0.1);
    var sMat = new T.MeshBasicMaterial({ color: 0xffe98a, toneMapped: false });
    for (var si = 0; si < SPARKS; si++) {
      var sm = new T.Mesh(sGeo, sMat);
      sm.visible = false; sm.renderOrder = 4;
      scene.add(sm);
      sparks.push({ m: sm, vx: 0, vy: 0, vz: 0, life: 0 });
    }
  }
  function burst(x, y, z) {
    for (var i = 0; i < sparks.length; i++) {
      var s = sparks[i];
      s.m.position.set(x, y, z);
      var a = i / Math.max(1, sparks.length) * Math.PI * 2;
      s.vx = Math.cos(a) * (1.2 + (i % 3) * 0.5);
      s.vz = Math.sin(a) * (1.2 + (i % 3) * 0.5);
      s.vy = 2.2 + (i % 4) * 0.55;
      s.life = 0.85;
      s.m.visible = true;
    }
  }

  /* frame temps (module-scope: the update path allocates nothing) */
  var M4 = new T.Matrix4(), Q4 = new T.Quaternion(), E4 = new T.Euler(),
      V3a = new T.Vector3(), S3 = new T.Vector3(1, 1, 1), Z3 = new T.Vector3(0, 0, 0);
  var now = 0;
  var btnAt = -99;
  var celebT = 0, celebStep = 0;
  var CELEB_COLORS = ['#FFD23F', '#FF7AC6', '#7CFF8A', '#3DD7FF', '#FFA24A'];
  var panelIsOpen = false;

  function nearestUnfound() {
    if (!P || !P.pos) return null;
    var best = null, bd = Infinity;
    for (var i = 0; i < spots.length; i++) {
      if (found[spots[i].id]) continue;
      var dx = spots[i].x - P.pos.x, dz = spots[i].z - P.pos.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = spots[i]; }
    }
    return best;
  }

  function collectSpot(spot) {
    if (!spot || found[spot.id]) return false;
    found[spot.id] = true;
    count++;
    markDirty();
    /* 'sparkle' arrives with the audio patch; fall back to 'gem' until then */
    if (!sfx('sparkle')) sfx('gem');
    burst(spot.x, spot.y, spot.z);
    floatText(V3a.set(spot.x, spot.y, spot.z), 'Lunchbox ' + count + '/' + TOTAL + '!', '#FFD23F');
    if (count >= TOTAL) {
      celebrate();
    } else if (count % 5 === 0) {
      var next = nearestUnfound();
      toast('That\'s ' + count + ' lunchboxes! Next hint: ' + (next ? next.hint : 'keep looking…'), 3800);
    } else {
      toast('Golden Lunchbox ' + count + ' of ' + TOTAL + '!', 2200);
    }
    refreshBtn();
    if (panelIsOpen) renderPanel();
    return true;
  }

  function celebrate() {
    var sup = superBag();
    if (sup.collectCelebrated) return;   // one-time only, ever
    sup.collectCelebrated = true;
    if (P) P.coins = (P.coins | 0) + CELEBRATION_COINS;
    markDirty(); renderStats();
    sfx('win');
    celebT = 2.4; celebStep = 0;
    toast('GOLDEN LUNCHBOX LEGEND! All ' + TOTAL + ' found! +' + CELEBRATION_COINS + ' coins!', 5000);
  }

  /* ---------- collection page (DOM, guarded) ---------- */
  function refreshBtn() {
    var b = el('collectBtn');
    if (b) b.textContent = 'Lunchboxes ' + count + '/' + TOTAL;
  }
  function renderPanel() {
    var list = el('collectList');
    if (list) {
      var html = '';
      for (var i = 0; i < spots.length; i++) {
        var sp = spots[i], got = !!found[sp.id];
        html += '<li class="collect-item' + (got ? ' got' : '') + '">' +
          '<span class="collect-item__box" aria-hidden="true">' + (got ? '★' : '?') + '</span>' +
          '<span class="collect-item__txt"><b>' + esc(got ? sp.name : 'Lunchbox #' + sp.n) + '</b>' +
          '<small>' + esc(got ? 'Found it!' : sp.hint) + '</small></span>' +
          '<span class="collect-item__check" aria-hidden="true">' + (got ? '✓' : '') + '</span></li>';
      }
      list.innerHTML = html;
    }
    var c = el('collectCount'); if (c) c.textContent = count + ' / ' + TOTAL;
    var f = el('collectBarFill'); if (f) f.style.width = (count / TOTAL * 100) + '%';
    refreshBtn();
  }
  function openPanel() {
    panelIsOpen = true;
    renderPanel();
    var p = el('collectPanel'); if (p) p.hidden = false;
  }
  function closePanel() {
    panelIsOpen = false;
    var p = el('collectPanel'); if (p) p.hidden = true;
  }
  function togglePanel() { if (panelIsOpen) closePanel(); else openPanel(); }

  /* ---------- per-frame ---------- */
  function update(dt) {
    if (!(dt > 0)) return;
    now += dt;
    var t = now;

    /* spin + bob the un-found boxes; hide the found ones (zero scale) */
    if (mesh) {
      E4.set(0, t * 1.7, 0); Q4.setFromEuler(E4);
      for (var i = 0; i < spots.length; i++) {
        var sp = spots[i];
        if (found[sp.id]) { M4.compose(V3a.set(sp.x, -60, sp.z), Q4, Z3); }
        else M4.compose(V3a.set(sp.x, sp.y + Math.sin(t * 2.1 + i * 1.37) * 0.14, sp.z), Q4, S3);
        mesh.setMatrixAt(i, M4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    /* sparkles */
    for (var si2 = 0; si2 < sparks.length; si2++) {
      var sk = sparks[si2];
      if (sk.life <= 0) continue;
      sk.life -= dt;
      sk.vy -= 5.5 * dt;
      sk.m.position.x += sk.vx * dt;
      sk.m.position.y += sk.vy * dt;
      sk.m.position.z += sk.vz * dt;
      sk.m.rotation.x += dt * 5; sk.m.rotation.z += dt * 4;
      if (sk.life <= 0) sk.m.visible = false;
    }

    /* celebration confetti: floatText spam on a timer, no allocation */
    if (celebT > 0 && P && P.pos) {
      celebT -= dt;
      var step = Math.floor((2.4 - celebT) / 0.3);
      if (step !== celebStep) {
        celebStep = step;
        floatText(P.pos, celebStep % 2 ? '★ LEGEND ★' : '★ 25/25 ★', CELEB_COLORS[celebStep % CELEB_COLORS.length]);
      }
    }

    /* collection check — pickupStep's radius logic, by mode */
    if (P && P.pos && !(P.ko > 0)) {
      var rad = P.mode === 'dog' ? 2.6 : P.mode === 'drive' ? 2.8 : 1.3;
      rad += 0.4;
      var px = P.pos.x, py = P.pos.y, pz = P.pos.z;
      for (var ci2 = 0; ci2 < spots.length; ci2++) {
        var s2 = spots[ci2];
        if (found[s2.id]) continue;
        if (Math.abs(px - s2.x) < rad && Math.abs(pz - s2.z) < rad && Math.abs(py + 0.6 - s2.y) < 2.5) {
          collectSpot(s2);
          break;   // one lunchbox per frame is plenty
        }
      }
    }

    if (now - btnAt > 1) { btnAt = now; refreshBtn(); }
  }

  refreshBtn();

  return {
    update: update,
    spots: spots,
    total: TOTAL,
    foundCount: function () { return count; },
    isFound: function (id) { return !!found[id]; },
    collectSpot: collectSpot,
    spotById: function (id) {
      for (var i = 0; i < spots.length; i++) if (spots[i].id === id) return spots[i];
      return null;
    },
    nearestUnfound: nearestUnfound,
    /* collection page */
    openPanel: openPanel,
    closePanel: closePanel,
    togglePanel: togglePanel,
    panelOpen: function () { return panelIsOpen; },
    renderPanel: renderPanel,
    mesh: mesh
  };
}
