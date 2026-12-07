/* CRYSTAL SHARDS — District 1 collectibles (JC-BUILD T2).
   25 pink crystal shards scattered around Diamond Downtown, using the
   same visual language as the boundary-shard ring in jerica-game.js
   (pink emissive octahedra) at pocket size. Touch one to collect it:
   sparkle burst + 'coin' SFX, counter persists as save.shards /
   save.shardsFound[], and a HUD chip (💎 n/25) sits under the
   objective, styled like DAD's ammo pill. Collecting all 25 pays a
   one-time completion reward (100 coins + toast), latched by
   save.shardsRewarded so it can never double-pay.
   All spots are reachable on foot at ground level (a few sit up the
   café path / by the Sky Climb base where webs + climb routes shine,
   but none REQUIRE them). Spots avoid every building footprint. */

export var SHARD_TOTAL = 25;
export var SHARD_REWARD = 100;
export var PICKUP_RADIUS = 1.6;

/* {x, z, y?} — y defaults to 0.95 (hover height). */
export var SHARD_SPOTS = [
  { x: 3, z: 18 }, { x: -5, z: 26 }, { x: 6, z: -4 }, { x: -7, z: -14 },
  { x: 0, z: -22 }, { x: 14, z: 8 }, { x: -16, z: -8 }, { x: 20, z: 12 },
  { x: 10, z: 11 },           /* café door path */
  { x: -20, z: 28 }, { x: 24, z: 30 }, { x: -24, z: -28 }, { x: 18, z: -30 },
  { x: 2, z: 52 }, { x: -2, z: -58 }, { x: 52, z: 2 }, { x: -52, z: -2 },
  { x: 34, z: 34 }, { x: -34, z: -34 }, { x: 40, z: -14 }, { x: -40, z: 16 },
  { x: 8, z: -70 }, { x: -12, z: 66 }, { x: 58, z: -16 },  /* Sky Climb base */
  { x: 44, z: 44 }
];

export function ensureShardSave(save) {
  if (!Array.isArray(save.shardsFound)) save.shardsFound = [];
  /* keep only valid indices, de-duped */
  var seen = {}, out = [];
  save.shardsFound.forEach(function (i) {
    if (typeof i === 'number' && i >= 0 && i < SHARD_SPOTS.length && !seen[i]) { seen[i] = true; out.push(i); }
  });
  save.shardsFound = out;
  save.shards = out.length;
  if (typeof save.shardsRewarded !== 'boolean') save.shardsRewarded = false;
  return save;
}

export function allShardsFound(save) {
  return Array.isArray(save.shardsFound) && save.shardsFound.length >= SHARD_SPOTS.length;
}

function noopApi() {
  return { update: function () {}, get state() { return { found: 0, total: SHARD_TOTAL }; }, dispose: function () {} };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.THREE || !ctx.G) return noopApi();
    var T = ctx.THREE, G = ctx.G, save = ctx.save || {};
    ensureShardSave(save);
    var scene = G.scene || null;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;

    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }
    function say(msg, ms) { try { if (ctx.toast) ctx.toast(msg, ms); } catch (e) {} }
    function persist() { try { if (ctx.persist) ctx.persist(); } catch (e) {} }
    function dist3(ax, ay, az, bx, by, bz) {
      var dx = ax - bx, dy = ay - by, dz = az - bz;
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    /* HUD chip — dad.js pill pattern, hosted in .hud--tl */
    var chipEl = null;
    if (hasDom) {
      try {
        chipEl = document.createElement('div');
        chipEl.id = 'shardHud';
        chipEl.setAttribute('aria-live', 'polite');
        chipEl.style.cssText = 'margin-top:6px;display:inline-block;background:rgba(10,16,34,.72);color:#fff;border:1px solid rgba(255,143,208,.55);border-radius:999px;padding:4px 12px;font:600 14px/1.4 system-ui,sans-serif;pointer-events:none';
        var host = document.querySelector('.hud--tl') || document.getElementById('hud') || document.body;
        if (host) host.appendChild(chipEl);
      } catch (e) { chipEl = null; }
    }
    var lastChip = '';
    function refreshChip() {
      if (!chipEl) return;
      var txt = '💎 ' + save.shards + '/' + SHARD_TOTAL + (save.shardsRewarded ? ' ✓' : '');
      if (txt !== lastChip) { lastChip = txt; chipEl.textContent = txt; }
    }

    /* shard meshes + sparkle pool */
    var shardMat = null, meshes = [];
    var sparkles = [];
    try {
      if (scene) {
        shardMat = new T.MeshStandardMaterial({ color: '#ff8fd0', emissive: '#ff2bd1', emissiveIntensity: 0.85, roughness: 0.2, metalness: 0.3 });
        SHARD_SPOTS.forEach(function (s, i) {
          if (save.shardsFound.indexOf(i) >= 0) { meshes.push(null); return; }
          var m = new T.Mesh(new T.OctahedronGeometry(0.42), shardMat);
          m.position.set(s.x, s.y || 0.95, s.z);
          m.name = 'crystal-shard-' + i;
          m.castShadow = true;
          scene.add(m);
          meshes.push(m);
        });
      }
    } catch (e) { meshes = []; }

    function sparkle(x, y, z) {
      if (!scene) return;
      try {
        for (var i = 0; i < 7; i++) {
          var s = new T.Mesh(new T.OctahedronGeometry(0.09),
            new T.MeshBasicMaterial({ color: 0xffd9f2, transparent: true, opacity: 0.95, fog: false }));
          var a = (i / 7) * Math.PI * 2;
          s.position.set(x, y, z);
          s.userData.vel = { x: Math.cos(a) * 1.6, y: 2.2 + (i % 3) * 0.5, z: Math.sin(a) * 1.6 };
          s.userData.life = 0.55;
          scene.add(s);
          sparkles.push(s);
        }
      } catch (e) { /* sparkles are garnish */ }
    }

    var S = { age: 0 };
    function step(dt) {
      S.age += dt;
      var pp = G.player;
      if (!pp) return;
      var py = (pp.y || 0) + 0.95;
      for (var i = 0; i < meshes.length; i++) {
        var m = meshes[i];
        if (!m) continue;
        m.rotation.y += dt * 1.8;
        var spot = SHARD_SPOTS[i];
        m.position.y = (spot.y || 0.95) + Math.sin(S.age * 2.4 + i * 1.7) * 0.1;
        if (dist3(pp.x, py, pp.z, spot.x, m.position.y, spot.z) <= PICKUP_RADIUS) {
          meshes[i] = null;
          try { scene.remove(m); } catch (e) {}
          if (save.shardsFound.indexOf(i) < 0) save.shardsFound.push(i);
          save.shards = save.shardsFound.length;
          sparkle(spot.x, m.position.y, spot.z);
          play('coin');
          if (allShardsFound(save) && !save.shardsRewarded) {
            save.shardsRewarded = true;
            save.coins = (typeof save.coins === 'number' ? save.coins : 0) + SHARD_REWARD;
            play('jingle');
            say('💎 ALL ' + SHARD_TOTAL + ' CRYSTAL SHARDS! +' + SHARD_REWARD + ' coins — the city sparkles because of you!', 6500);
          } else {
            say('💎 Crystal shard ' + save.shards + '/' + SHARD_TOTAL);
          }
          refreshChip();
          persist();
        }
      }
      /* sparkles */
      for (var j = sparkles.length - 1; j >= 0; j--) {
        var s2 = sparkles[j];
        s2.userData.life -= dt;
        if (s2.userData.life <= 0) {
          try { scene.remove(s2); } catch (e) {}
          sparkles.splice(j, 1);
          continue;
        }
        s2.position.x += s2.userData.vel.x * dt;
        s2.position.y += s2.userData.vel.y * dt;
        s2.position.z += s2.userData.vel.z * dt;
        s2.userData.vel.y -= 6 * dt;
        s2.material.opacity = Math.max(0, s2.userData.life / 0.55);
        s2.rotation.y += dt * 6;
      }
      refreshChip();
    }

    /* a save that somehow holds all 25 without the reward (older
       build, hand-edited) gets paid once, here, instead of never */
    if (allShardsFound(save) && !save.shardsRewarded) {
      save.shardsRewarded = true;
      save.coins = (typeof save.coins === 'number' ? save.coins : 0) + SHARD_REWARD;
      setTimeout(function () { say('💎 All ' + SHARD_TOTAL + ' crystal shards — completion bonus +' + SHARD_REWARD + ' coins!', 6000); }, 2500);
      persist();
    }

    refreshChip();
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      update: step,
      get state() { return { found: save.shards || 0, total: SHARD_TOTAL, rewarded: !!save.shardsRewarded }; },
      dispose: function () {
        try {
          meshes.forEach(function (m) { if (m && scene) scene.remove(m); });
          sparkles.forEach(function (s) { if (scene) scene.remove(s); });
          if (chipEl && chipEl.parentNode) chipEl.parentNode.removeChild(chipEl);
        } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[shards] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
