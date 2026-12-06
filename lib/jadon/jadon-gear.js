/* Jadon's City — NEW GEAR (Piece: gear)
   Three toys that plug into the systems already in the game:

   1. FOAM BASEBALL BAT — a melee weapon on the missions paint rack
      (WEAPONS.bat, added by this piece's jadon-missions.js edit). Once the
      bat is the rack-selected weapon it is IN Jadon's hands: Hands attacks
      and the blaster-slot Fire button both swing it through the melee
      module's combo chain (jadon-melee.js reads BAT_MOVES via
      hooks.batEquipped), with bat-only launch physics and a HOME RUN!
      finisher. Find it in the world first: glowing pickups by the Toy Box
      door and in Puppy Park (skate-park end).

   2. NERF UZI — a rapid-fire FOAM DART blaster on the same rack
      (WEAPONS.uzi, darts: true). The core's fireBlaster() routes dart
      weapons here: pooled foam darts with light trails, suction-cup
      stick-ons where they land, a 40-dart magazine and a reload. Strictly
      foam-dart fiction — darts, never bullets; characters react with the
      peds module's paint giggles (dmg 2, half a paint ball's bonk).
      Unlock: finish ANY 3 missions, or find it hidden at the Baron's
      Puppy Park hideout spot.

   3. SHIELD VEST — a findable vest (rotating glowing beacon spots, the
      jetpack pattern). Once worn, a shimmering bubble blocks the NEXT
      big bonk / knockout / troll mallet: the shield pops (glass-bell +
      sparkles), then recharges over 60 s. HUD ring shows the charge.

   Dad rule (hard): Dad is never a ped, so no dart can target him (the
   core's paintTargets never lists him), and bat swings route through the
   melee module's dad-first check exactly like punches.

   Persistence: vest / shield / dart magazine live under 'jcity.gear.v1'
   (the game's per-key convention) with a serialize()/restore() bridge in
   the missions shape. Bat + Uzi OWNERSHIP lives in the missions save
   (S.weapons) — one source of truth — reached through hooks.addWeapon /
   hooks.hasWeapon.

   Performance: darts are one InstancedMesh (48) + one pooled Points
   trail buffer (320); particles share one pooled Points system (220);
   pickup/bubble animation is the only per-frame work besides live darts,
   and all scratch objects are module-level. */
import * as THREE from 'three';
import { segSphere, segBox } from './jadon-paint.js';

var T = THREE;
var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }

/* ================= tuning (shared: melee reads BAT_MOVES) ================= */
export var GEAR_STATS = {
  bat: {
    name: 'Foam Bat',
    /* The melee chain with a bat in hand. Punches for comparison:
       dmg 8/8/10/8/15, kick launch 6.5/3.2, finisher throwPed power 16.
       The bat hits a little harder and launches MUCH farther. */
    moves: [
      { kind: 'bat',     range: 2.35, dur: 0.34, dmg: 10, whoosh: 0.75, score: 1, lx: 8.0,  ly: 3.8 },
      { kind: 'bat',     range: 2.35, dur: 0.34, dmg: 10, whoosh: 0.8,  score: 1, lx: 8.5,  ly: 4.0 },
      { kind: 'batbig',  range: 2.5,  dur: 0.4,  dmg: 12, whoosh: 0.9,  score: 1, lx: 11.0, ly: 5.0 },
      { kind: 'bat',     range: 2.4,  dur: 0.34, dmg: 11, whoosh: 0.85, score: 1, lx: 9.0,  ly: 4.2 },
      { kind: 'homerun', range: 2.6,  dur: 0.5,  dmg: 15, whoosh: 1.0,  score: 2, power: 22 }
    ],
    chainWindow: 1.1
  },
  uzi: {
    name: 'Nerf Uzi',
    cd: 0.07,            // seconds between darts (~14.3/s, full auto)
    mag: 40,             // darts per magazine
    reload: 1.4,         // seconds
    speed: 55,           // dart flight speed (paint balls fly at 60)
    dmg: 2,              // per-dart bonk on peds (a paint ball is 6)
    remoteDmg: 4,        // paint-match reportHit value (a paint ball is 12)
    spread: 0.045,       // matches WEAPONS.uzi in jadon-missions.js
    life: 1.6,           // dart lifetime, seconds
    pool: 48,            // instanced dart pool
    stickTtl: 5          // seconds a stuck dart stays before it drops
  },
  shield: {
    recharge: 60,        // seconds from pop to ready again
    minDmg: 8,           // onPlayerHit damage at/above this counts as a bonk
    rotate: 45           // unclaimed vest beacon moves spot this often (s)
  }
};
var BAT_MOVES = GEAR_STATS.bat.moves;
var UZI = GEAR_STATS.uzi, SHIELD = GEAR_STATS.shield;

/* ================= pure dart physics (headless-tested) =================
   d: {x,y,z, vx,vy,vz, life, state} — one integration step, no hit tests. */
export function stepDart(d, dt) {
  d.vy -= 3 * dt;                       // foam darts barely drop
  d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
  d.life -= dt;
  return d;
}

/* ================= persistent state ================= */
var SAVE_KEY = 'jcity.gear.v1';
function blankState() {
  return {
    vest: false,               // shield vest found + worn
    shieldReady: false,        // bubble charged right now
    rechargeLeft: 0,           // seconds until the bubble is back
    uziMag: UZI.mag            // darts left in the current magazine
  };
}
function loadState() {
  var s = blankState();
  try {
    var raw = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (raw && typeof raw === 'object') for (var k in s) if (raw[k] !== undefined) s[k] = raw[k];
  } catch (e) { /* fresh state */ }
  s.uziMag = clamp(s.uziMag | 0, 0, UZI.mag);
  s.rechargeLeft = clamp(+s.rechargeLeft || 0, 0, SHIELD.recharge);
  if (s.vest && !s.shieldReady && s.rechargeLeft <= 0) s.shieldReady = true;
  return s;
}

export function createGear(ctx, hooks) {
  hooks = hooks || {};
  var scene = ctx.scene, P = ctx.player, audio = ctx.audio;
  var now = 0;
  var S = loadState();

  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
  function sfx(name, o) { if (audio && audio.sfx) { try { audio.sfx(name, o || {}); } catch (e) {} } }
  function toast(msg, ms) { if (ctx.hud && ctx.hud.toast) ctx.hud.toast(msg, ms); }
  function floatText(pos, text, color) { if (ctx.hud && ctx.hud.floatText) ctx.hud.floatText(pos, text, color); }
  function groundY(x, z) { return ctx.groundY ? ctx.groundY(x, z) : 0; }
  function hasWeapon(id) { try { return hooks.hasWeapon ? !!hooks.hasWeapon(id) : false; } catch (e) { return false; } }
  function addWeapon(id) { try { if (hooks.addWeapon) hooks.addWeapon(id); } catch (e) {} }
  function uiBlocked() { try { return hooks.uiBlocked ? !!hooks.uiBlocked() : false; } catch (e) { return false; } }

  /* ================= shared materials ================= */
  function std(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.55 : rough, metalness: 0 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  function ringBase(color) {
    var g = new T.Group();
    var ring = new T.Mesh(new T.TorusGeometry(0.85, 0.055, 8, 28).rotateX(Math.PI / 2),
      new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9, toneMapped: false }));
    ring.position.y = 0.1; g.add(ring);
    var disc = new T.Mesh(new T.CircleGeometry(0.8, 24).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }));
    disc.position.y = 0.06; g.add(disc);
    return g;
  }

  /* ================= models (built here, parented by the core) ==========
     The core's attachGear() parents these exactly like the blaster:
     bat + uzi to the hand holder, vest to the spine, bubble to the
     avatar root. This module only drives their visibility. */
  function buildBat() {
    var g = new T.Group();
    var barrel = new T.Mesh(new T.CylinderGeometry(0.055, 0.042, 0.8, 10), std(0xFFD21F, 0.5));
    barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.28; g.add(barrel);          // foam barrel along +Z
    var grip = new T.Mesh(new T.CylinderGeometry(0.036, 0.036, 0.2, 8), std(0x2456C8, 0.7));
    grip.rotation.x = Math.PI / 2; grip.position.z = -0.18; g.add(grip);
    var knob = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, 0.04, 8), std(0x2456C8, 0.7));
    knob.rotation.x = Math.PI / 2; knob.position.z = -0.29; g.add(knob);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  function buildUzi() {
    var g = new T.Group();
    var bodyM = std(0xFF7A1A, 0.45), darkM = std(0x2B2F36, 0.6), tipM = std(0x2456C8, 0.5);
    var body = new T.Mesh(new T.BoxGeometry(0.15, 0.2, 0.46), bodyM); body.position.z = 0.08; g.add(body);
    var barrel = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.2, 8).rotateX(Math.PI / 2), darkM); barrel.position.z = 0.4; g.add(barrel);
    var tip = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.05, 8).rotateX(Math.PI / 2), tipM); tip.position.z = 0.51; g.add(tip);
    var mag = new T.Mesh(new T.BoxGeometry(0.09, 0.26, 0.12), tipM); mag.position.set(0, -0.2, 0.05); mag.rotation.x = 0.15; g.add(mag);
    var sight = new T.Mesh(new T.BoxGeometry(0.04, 0.07, 0.1), darkM); sight.position.set(0, 0.14, 0.02); g.add(sight);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  function buildVest() {
    var g = new T.Group();
    var shell = new T.Mesh(new T.CapsuleGeometry(0.235, 0.3, 3, 10).scale(1.08, 1, 0.72), std(0xFF7A1A, 0.65));
    g.add(shell);
    var stripeM = std(0xD8DEE6, 0.3, { metalness: 0.35 });
    [-0.08, -0.26].forEach(function (y) {
      var st = new T.Mesh(new T.CylinderGeometry(0.245, 0.245, 0.055, 12).scale(1.08, 1, 0.72), stripeM);
      st.position.y = y; g.add(st);
    });
    var badge = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, 0.02, 5).rotateX(Math.PI / 2), std(0xFFD21F, 0.35));
    badge.position.set(0.09, 0.12, 0.17); g.add(badge);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  var batModel = buildBat(), uziModel = buildUzi(), uzi2Model = buildUzi(), vestModel = buildVest();
  batModel.visible = uziModel.visible = uzi2Model.visible = vestModel.visible = false;
  var bubbleMat = new T.MeshBasicMaterial({ color: 0x7CF7FF, transparent: true, opacity: 0.13, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false });
  var bubble = new T.Mesh(new T.SphereGeometry(1.08, 20, 14), bubbleMat);
  bubble.visible = false; bubble.renderOrder = 4;
  var bubblePopT = -1;   // >= 0 while the pop animation plays

  function models() { return { bat: batModel, uzi: uziModel, uzi2: uzi2Model, vest: vestModel, bubble: bubble }; }
  function batOut() { return hasWeapon('bat') && P.weapon === 'bat' && P.mode === 'walk'; }
  function syncModels() {
    var held = hooks.held ? hooks.held() : null;
    batModel.visible = batOut() && !held;
    uziModel.visible = hasWeapon('uzi') && P.weapon === 'uzi' && P.slot === 2 && P.hasBlaster && P.mode === 'walk';
    uzi2Model.visible = dualT > 0 && P.mode === 'walk' && P.hasBlaster;   /* DADSUMMON PIECE: the gift Uzi in the other hand */
    vestModel.visible = S.vest && P.mode !== 'drive';
    bubble.visible = S.vest && S.shieldReady && P.mode === 'walk' && bubblePopT < 0;
  }

  /* ================= particles (sparkles / foam poofs) ================= */
  var POOL = 220;
  var pGeo = new T.BufferGeometry();
  var pPos = new Float32Array(POOL * 3), pCol = new Float32Array(POOL * 3);
  var pVel = new Float32Array(POOL * 3), pLife = new Float32Array(POOL), pMax = new Float32Array(POOL), pGrav = new Float32Array(POOL);
  for (var i = 0; i < POOL; i++) pPos[i * 3 + 1] = -999;
  pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new T.BufferAttribute(pCol, 3));
  var points = new T.Points(pGeo, new T.PointsMaterial({ size: 0.15, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, sizeAttenuation: true }));
  points.frustumCulled = false;
  scene.add(points);
  var pCursor = 0, _c = new T.Color();
  function burst(x, y, z, count, hex, speed, up, life, grav) {
    _c.set(hex);
    for (var n = 0; n < count; n++) {
      var k = pCursor; pCursor = (pCursor + 1) % POOL;
      var i3 = k * 3, a = Math.random() * TAU, r = (0.3 + Math.random() * 0.7) * speed;
      pPos[i3] = x; pPos[i3 + 1] = y; pPos[i3 + 2] = z;
      pVel[i3] = Math.cos(a) * r; pVel[i3 + 1] = up * (0.4 + Math.random() * 0.8); pVel[i3 + 2] = Math.sin(a) * r;
      var sh = 0.75 + Math.random() * 0.35;
      pCol[i3] = _c.r * sh; pCol[i3 + 1] = _c.g * sh; pCol[i3 + 2] = _c.b * sh;
      pLife[k] = pMax[k] = life * (0.6 + Math.random() * 0.7); pGrav[k] = grav;
    }
  }
  function stepParticles(dt) {
    var any = false;
    for (var k = 0; k < POOL; k++) {
      if (pLife[k] <= 0) continue;
      any = true; pLife[k] -= dt;
      var i3 = k * 3;
      if (pLife[k] <= 0) { pPos[i3 + 1] = -999; continue; }
      pVel[i3 + 1] -= pGrav[k] * dt;
      pPos[i3] += pVel[i3] * dt; pPos[i3 + 1] += pVel[i3 + 1] * dt; pPos[i3 + 2] += pVel[i3 + 2] * dt;
      if (pPos[i3 + 1] < 0.05 && pVel[i3 + 1] < 0) { pPos[i3 + 1] = 0.05; pVel[i3 + 1] *= -0.4; pVel[i3] *= 0.7; pVel[i3 + 2] *= 0.7; }
    }
    if (any) { pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true; }
  }

  /* ================= FOAM BAT — fallback swing =================
     The real path is jadon-melee.js strike() with hooks.batEquipped()
     (same BAT_MOVES table). This fallback only runs on a tree where the
     melee module failed to load, mirroring the core's SUPER BONK
     fallback. Resolution mirrors the melee module's bat branch. */
  var chain = { n: 0, t: -9 };
  function setCombo(n) { if (hooks.setCombo) hooks.setCombo(n); }
  function swingBat() {
    if (P.mode !== 'walk' || P.ko > 0 || P.attack > 0) return false;
    var dad = null;
    try { dad = hooks.dad ? hooks.dad() : null; } catch (e) { dad = null; }
    if (dad && dad.meleeCheck && dad.meleeCheck()) return true;      // Dad catches it, cool as ever
    if (now - chain.t > GEAR_STATS.bat.chainWindow) chain.n = 0;
    var move = BAT_MOVES[chain.n];
    P.attack = move.dur; P.attackArm = -P.attackArm;
    sfx('whoosh', { vol: move.whoosh });
    var PEDS = hooks.peds ? hooks.peds() : null;
    var p = hooks.pedInFront ? hooks.pedInFront(move.range) : null;
    var hit = false;
    if (p && PEDS) {
      hit = true;
      PEDS.slap(p, P.pos);
      var fx = Math.sin(P.heading), fz = Math.cos(P.heading);
      if (move.kind === 'homerun') {
        PEDS.throwPed(p, { x: fx, y: 0.55, z: fz }, move.power);
        sfx('ooh', { vol: 0.9 }); sfx('pop', { vol: 0.9 });
        burst(p.pos.x, p.pos.y + 1.4, p.pos.z, 14, 0xFFD23F, 2.6, 2.4, 0.6, 5);
        floatText(p.pos, 'HOME RUN!', '#FFD23F');
        if (hooks.shake) hooks.shake(0.35);
        if (hooks.rumble) hooks.rumble(1, 1, 200);
      } else {
        PEDS.launch(p, fx * move.lx, move.ly, fz * move.lx, move.dmg, false);
        sfx('punch', { vol: 0.85 });
        floatText(p.pos, move.kind === 'batbig' ? 'WHACK!!' : 'WHACK!', '#FFE14D');
        if (hooks.rumble) hooks.rumble(0.6, 0.8, 120);
      }
      if (hooks.score) hooks.score(move.score);
    } else if (hooks.remoteBonk) hooks.remoteBonk(move);
    chain.n = move.kind === 'homerun' ? 0 : chain.n + 1;
    chain.t = now;
    if (hit) setCombo(chain.n === 0 ? 5 : chain.n);
    return true;
  }

  /* ================= NERF UZI — pooled foam darts ================= */
  var dartGeo = new T.CapsuleGeometry(0.04, 0.2, 2, 6).rotateX(Math.PI / 2);   // long axis = +Z (flight dir)
  var dartMesh = new T.InstancedMesh(dartGeo, new T.MeshBasicMaterial({ color: 0xFF7A1A, toneMapped: false }), UZI.pool);
  dartMesh.frustumCulled = false;
  scene.add(dartMesh);
  var darts = [];
  for (var di = 0; di < UZI.pool; di++) darts.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, state: 'idle', ttl: 0, emit: 0 });
  var dartCursor = 0;
  var _m4 = new T.Matrix4(), _q = new T.Quaternion(), _v = new T.Vector3(), _s = new T.Vector3(1, 1, 1), _zero = new T.Matrix4().makeScale(0, 0, 0);
  var _fwd = new T.Vector3(0, 0, 1), _dp = new T.Vector3();
  function writeDart(i) {
    var d = darts[i];
    if (d.state === 'idle') { dartMesh.setMatrixAt(i, _zero); return; }
    _v.set(d.vx, d.vy, d.vz);
    if (_v.lengthSq() > 0.01) _q.setFromUnitVectors(_fwd, _v.normalize());
    _dp.set(d.x, d.y, d.z);
    _m4.compose(_dp, _q, _s);
    dartMesh.setMatrixAt(i, _m4);
  }
  for (var wi = 0; wi < UZI.pool; wi++) writeDart(wi);
  dartMesh.instanceMatrix.needsUpdate = true;

  /* dart trails: one pooled Points buffer, points fade in 0.22 s */
  var TRAIL = 320;
  var tGeo = new T.BufferGeometry();
  var tPos = new Float32Array(TRAIL * 3), tLife = new Float32Array(TRAIL);
  for (var ti = 0; ti < TRAIL; ti++) tPos[ti * 3 + 1] = -999;
  tGeo.setAttribute('position', new T.BufferAttribute(tPos, 3));
  var trailPts = new T.Points(tGeo, new T.PointsMaterial({ size: 0.11, color: 0xFFB066, transparent: true, opacity: 0.75, depthWrite: false, sizeAttenuation: true }));
  trailPts.frustumCulled = false;
  scene.add(trailPts);
  var trailCursor = 0;
  function trailDrop(x, y, z) {
    var k = trailCursor; trailCursor = (trailCursor + 1) % TRAIL;
    tPos[k * 3] = x; tPos[k * 3 + 1] = y; tPos[k * 3 + 2] = z; tLife[k] = 0.22;
  }
  function stepTrail(dt) {
    var any = false;
    for (var k = 0; k < TRAIL; k++) {
      if (tLife[k] <= 0) continue;
      any = true; tLife[k] -= dt;
      if (tLife[k] <= 0) tPos[k * 3 + 1] = -999;
    }
    if (any) tGeo.attributes.position.needsUpdate = true;
  }

  var dartCd = 0, dartReloadT = 0, thwipAlt = false;
  /* DADSUMMON PIECE: Dad's dual-wield gift. While dualT runs down, BOTH
     Uzis fire (alternating hands), the cadence halves (double fire rate),
     and the darts are gift ammo — the real magazine is never drained and
     never reloads. The gift works even if the Uzi was never unlocked:
     when the timer ends, everything reverts to the normal rack exactly
     as it was (an already-owned Uzi simply stays owned, as before). */
  var dualT = 0, dualAlt = false;
  var _side = null;   /* scratch, allocated lazily on first dual shot */
  function dualActive() { return dualT > 0; }
  function dualGift(seconds) {
    dualT = Math.max(dualT, +seconds || 0);
    dartReloadT = 0;
    hudDirty = true;
    return dualT;
  }
  function reloadDarts() {
    if (dartReloadT > 0 || S.uziMag >= UZI.mag) return false;
    dartReloadT = UZI.reload;
    sfx('reload', { vol: 0.8 });
    return true;
  }
  /* Called by the core's fireBlaster() for WEAPONS entries with darts:true.
     origin/dir are the core's muzzle + aim direction (read-only here). */
  function fireDart(origin, dir) {
    if (dartCd > 0 || dartReloadT > 0) return false;
    var dual = dualT > 0;
    if (!dual && S.uziMag <= 0) { sfx('empty'); reloadDarts(); return false; }
    dartCd = dual ? UZI.cd * 0.5 : UZI.cd;   /* DADSUMMON: two guns, half the wait */
    if (!dual) { S.uziMag--; save(); }
    if (dual) {
      /* alternate hands: nudge the muzzle sideways so the darts visibly
         come from two different Uzis */
      dualAlt = !dualAlt;
      if (!_side) _side = new T.Vector3();
      _side.set(-dir.z, 0, dir.x).normalize().multiplyScalar(dualAlt ? 0.24 : -0.24);
      origin = { x: origin.x + _side.x, y: origin.y, z: origin.z + _side.z };
    }
    var d = darts[dartCursor]; dartCursor = (dartCursor + 1) % UZI.pool;
    var sp = (Math.random() - 0.5) * 2 * UZI.spread;
    var sp2 = (Math.random() - 0.5) * 2 * UZI.spread;
    d.x = origin.x; d.y = origin.y; d.z = origin.z;
    d.vx = (dir.x + sp) * UZI.speed; d.vy = (dir.y + sp2) * UZI.speed; d.vz = (dir.z + sp) * UZI.speed;
    var vl = Math.sqrt(d.vx * d.vx + d.vy * d.vy + d.vz * d.vz) || 1;
    d.vx = d.vx / vl * UZI.speed; d.vy = d.vy / vl * UZI.speed; d.vz = d.vz / vl * UZI.speed;
    d.life = UZI.life; d.state = 'fly'; d.ttl = 0; d.emit = 0;
    thwipAlt = !thwipAlt;
    sfx('thwip', { vol: thwipAlt ? 0.5 : 0.38, pitch: 0.95 + Math.random() * 0.15 });
    if (!dual && S.uziMag <= 0) reloadDarts();          // empty mag: reload starts right away (gift ammo never reloads)
    hudDirty = true;
    return true;
  }
  var _hitP = { x: 0, y: 0, z: 0 }, _hitD = { x: 0, y: 0, z: 0 }, _boxOut = { x: 0, y: 0, z: 0 };
  function dartHit(target, d, hx, hy, hz) {
    _hitP.x = hx; _hitP.y = hy; _hitP.z = hz;
    var vl = Math.sqrt(d.vx * d.vx + d.vy * d.vy + d.vz * d.vz) || 1;
    _hitD.x = d.vx / vl; _hitD.y = d.vy / vl; _hitD.z = d.vz / vl;
    if (hooks.dartHit) { try { hooks.dartHit(target, _hitP, _hitD); } catch (e) {} }
    burst(hx, hy, hz, 3, 0xFFB066, 1.1, 1.0, 0.35, 4);
  }
  function stepDarts(dt) {
    var targets = hooks.paintTargets ? hooks.paintTargets() : null;
    var solids = ctx.solids || [];
    var anyLive = false;
    for (var i = 0; i < UZI.pool; i++) {
      var d = darts[i];
      if (d.state === 'idle') continue;
      anyLive = true;
      if (d.state === 'stuck') {
        d.ttl -= dt;
        if (d.ttl <= 0) { d.state = 'idle'; d.y = -999; writeDart(i); }
        continue;
      }
      var px = d.x, py = d.y, pz = d.z;
      stepDart(d, dt);
      d.emit -= dt;
      if (d.emit <= 0) { d.emit = 0.012; trailDrop(d.x, d.y, d.z); }
      var hitT = null, hitK = 2;   // earliest hit along the segment wins (t in 0..1; misses are -1)
      if (targets) for (var ti2 = 0; ti2 < targets.length; ti2++) {
        var tg = targets[ti2];
        if (!tg || !tg.pos) continue;
        if (Math.abs(tg.pos.x - d.x) > 26 || Math.abs(tg.pos.z - d.z) > 26) continue;
        var kk = segSphere(px, py, pz, d.x - px, d.y - py, d.z - pz, tg.pos.x, tg.pos.y, tg.pos.z, tg.radius || 0.5);
        if (kk >= 0 && kk < hitK) { hitK = kk; hitT = tg; }
      }
      for (var si = 0; si < solids.length; si++) {
        var b = solids[si];
        if (!b || b.h == null) continue;
        if (Math.abs(b.x - d.x) > b.hw + 3 || Math.abs(b.z - d.z) > b.hd + 3) continue;
        var bt = segBox(px, py, pz, d.x - px, d.y - py, d.z - pz, b.x - b.hw, 0, b.z - b.hd, b.x + b.hw, b.h, b.z + b.hd, _boxOut);
        if (bt >= 0 && bt < hitK) { hitK = bt; hitT = null; }
      }
      var gy = groundY(d.x, d.z);
      if (hitK <= 1) {
        var hx = px + (d.x - px) * hitK, hy = py + (d.y - py) * hitK, hz = pz + (d.z - pz) * hitK;
        d.x = hx; d.y = hy; d.z = hz;
        d.state = 'stuck'; d.ttl = UZI.stickTtl;
        dartHit(hitT, d, hx, hy, hz);
        writeDart(i);
        continue;
      }
      if (d.y <= gy + 0.03 && d.vy < 0) {
        d.y = gy + 0.03; d.state = 'stuck'; d.ttl = UZI.stickTtl;
        dartHit(null, d, d.x, d.y, d.z);
        writeDart(i);
        continue;
      }
      if (d.life <= 0) { d.state = 'idle'; d.y = -999; }
      writeDart(i);
    }
    if (anyLive) dartMesh.instanceMatrix.needsUpdate = true;
  }

  /* ================= SHIELD VEST ================= */
  function tryBlock(reason) {
    if (!S.vest || !S.shieldReady || P.ko > 0) return false;
    S.shieldReady = false; S.rechargeLeft = SHIELD.recharge; save();
    bubblePopT = 0;
    sfx('shieldpop', { vol: 0.95 });
    burst(P.pos.x, P.pos.y + 1.1, P.pos.z, 18, 0x7CF7FF, 2.6, 2.0, 0.55, 3);
    burst(P.pos.x, P.pos.y + 1.1, P.pos.z, 8, 0xFFFFFF, 1.8, 1.6, 0.4, 3);
    floatText(P.pos, reason === 'mallet' ? 'SHIELD POP!' : 'BLOCKED!', '#7CF7FF');
    hudDirty = true;
    return true;
  }
  function stepShield(dt) {
    if (!S.vest) return;
    if (bubblePopT >= 0) {
      bubblePopT += dt;
      var k = bubblePopT / 0.32;
      if (k >= 1) { bubblePopT = -1; bubble.visible = false; }
      else { bubble.visible = true; bubble.scale.setScalar(1 + k * 0.55); bubbleMat.opacity = 0.3 * (1 - k); }
    } else if (bubble.visible) {   // idle shimmer
      bubble.position.set(P.pos.x, P.pos.y + 1.02, P.pos.z);
      bubbleMat.opacity = 0.11 + 0.045 * Math.sin(now * 2.4);
      bubble.scale.setScalar(1);
    }
    if (!S.shieldReady && S.rechargeLeft > 0) {
      var before = Math.ceil(S.rechargeLeft);
      S.rechargeLeft -= dt;
      if (S.rechargeLeft <= 0) {
        S.rechargeLeft = 0; S.shieldReady = true; save();
        sfx('ding', { vol: 0.5 });
        floatText(P.pos, 'Shield ready!', '#7CF7FF');
        hudDirty = true;
      } else if (Math.ceil(S.rechargeLeft) !== before) hudDirty = true;
    }
  }

  /* ================= pickups (bat / vest beacon / uzi hideout) ================= */
  function spots() { try { return hooks.spots ? (hooks.spots() || {}) : {}; } catch (e) { return {}; } }
  var batPicks = [], vestPick = null, vestSpotIdx = 0, vestSpotAt = 0, uziPick = null, built = false;
  function buildPickups() {
    built = true;
    var sp = spots();
    var i, g;
    if (!hasWeapon('bat') && sp.bat) for (i = 0; i < sp.bat.length; i++) {
      g = new T.Group();
      var bm = buildBat(); bm.position.y = 0.72; bm.rotation.x = -0.5; g.add(bm);
      g.add(ringBase(0xFFD21F));
      g.position.set(sp.bat[i].x, groundY(sp.bat[i].x, sp.bat[i].z), sp.bat[i].z);
      scene.add(g);
      batPicks.push({ g: g, x: sp.bat[i].x, z: sp.bat[i].z, y: g.position.y });
    }
    if (!hasWeapon('uzi') && sp.hideout) {
      g = new T.Group();
      var um = buildUzi(); um.position.y = 0.62; g.add(um);
      g.add(ringBase(0xFF7A1A));
      g.position.set(sp.hideout.x, groundY(sp.hideout.x, sp.hideout.z), sp.hideout.z);
      g.scale.setScalar(0.9);
      scene.add(g);
      uziPick = { g: g, x: sp.hideout.x, z: sp.hideout.z, y: g.position.y };
    }
    if (!S.vest) placeVestPick();
  }
  function placeVestPick() {
    var sp = spots(), list = sp.vest || [];
    if (!list.length) return;
    if (vestPick) scene.remove(vestPick.g);
    var s = list[vestSpotIdx % list.length];
    var g = new T.Group();
    var vm = buildVest(); vm.position.y = 0.78; g.add(vm);
    g.add(ringBase(0x7CF7FF));
    var beam = new T.Mesh(new T.CylinderGeometry(0.5, 0.85, 30, 12, 1, true),
      new T.MeshBasicMaterial({ color: 0x7CF7FF, transparent: true, opacity: 0.13, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
    beam.position.y = 15; g.add(beam);
    g.position.set(s.x, s.y != null ? s.y : groundY(s.x, s.z), s.z);
    scene.add(g);
    vestPick = { g: g, x: s.x, z: s.z, y: g.position.y };
    vestSpotAt = now;
  }
  function near(x, z, y, r) {
    return P.mode === 'walk' && P.ko <= 0 && Math.abs(P.pos.x - x) < r && Math.abs(P.pos.z - z) < r && Math.abs(P.pos.y - y) < 2.4;
  }
  function stepPickups(dt) {
    if (!built) buildPickups();
    var i;
    if (batPicks.length) for (i = batPicks.length - 1; i >= 0; i--) {
      var bp = batPicks[i];
      bp.g.rotation.y += dt * 1.7;
      bp.g.position.y = bp.y + Math.sin(now * 2.3 + i) * 0.09;
      if (!uiBlocked() && near(bp.x, bp.z, bp.y, 1.5)) {
        addWeapon('bat');
        for (var j = 0; j < batPicks.length; j++) scene.remove(batPicks[j].g);
        batPicks.length = 0;
        sfx('win', { vol: 0.65 });
        toast('FOAM BAT! Pick it on the weapon rack — Hands attacks become BIG swings. Finish a 5-hit chain for a HOME RUN!', 4600);
        floatText(P.pos, 'FOAM BAT!', '#FFD21F');
        break;
      }
    }
    if (uziPick) {
      uziPick.g.rotation.y += dt * 1.1;
      if (!uiBlocked() && near(uziPick.x, uziPick.z, uziPick.y, 1.4)) {
        addWeapon('uzi');
        scene.remove(uziPick.g); uziPick = null;
        sfx('win', { vol: 0.65 });
        toast('NERF UZI! You found the Baron\'s stash. Foam darts, full auto — pick it on the weapon rack!', 4600);
        floatText(P.pos, 'NERF UZI!', '#FF7A1A');
      }
    }
    if (vestPick && !S.vest) {
      vestPick.g.rotation.y += dt * 1.3;
      if (!uiBlocked() && near(vestPick.x, vestPick.z, vestPick.y, 1.7)) {
        S.vest = true; S.shieldReady = true; S.rechargeLeft = 0; save();
        scene.remove(vestPick.g); vestPick = null;
        sfx('win', { vol: 0.7 });
        toast('SHIELD VEST! The bubble blocks the next big bonk, knockout or troll mallet — then it needs 60 s to recharge.', 5000);
        floatText(P.pos, 'SHIELD VEST!', '#7CF7FF');
        hudDirty = true;
      } else if (now - vestSpotAt > SHIELD.rotate) { vestSpotIdx++; placeVestPick(); }
    }
    /* the other Uzi route: any 3 missions finished */
    if (!hasWeapon('uzi') && hooks.missionsDone && hooks.missionsDone() >= 3) {
      addWeapon('uzi');
      if (uziPick) { scene.remove(uziPick.g); uziPick = null; }
      toast('3 MISSIONS DONE — NERF UZI UNLOCKED! Foam darts, full auto. Pick it on the weapon rack!', 4600);
      floatText(P.pos, 'NERF UZI!', '#FF7A1A');
    }
  }

  /* ================= HUD (module-owned, styled in city.css) ================= */
  var hudDirty = true, shieldEl = null, shieldRing = null, shieldTxt = null, dartEl = null, hudKey = '';
  function buildHud() {
    if (typeof document === 'undefined' || !document.body) return;
    shieldEl = document.createElement('div'); shieldEl.id = 'gearShield'; shieldEl.className = 'gear-shield'; shieldEl.hidden = true;
    shieldEl.innerHTML = '<svg viewBox="0 0 40 40" width="40" height="40"><circle class="gr-bg" cx="20" cy="20" r="15.5"/><circle class="gr-fg" cx="20" cy="20" r="15.5"/></svg><span class="gs-txt"></span>';
    document.body.appendChild(shieldEl);
    shieldRing = shieldEl.querySelector('.gr-fg');
    shieldTxt = shieldEl.querySelector('.gs-txt');
    dartEl = document.createElement('div'); dartEl.id = 'gearDarts'; dartEl.className = 'gear-darts'; dartEl.hidden = true;
    document.body.appendChild(dartEl);
  }
  buildHud();
  var RING_C = 2 * Math.PI * 15.5;
  function renderHud() {
    if (!shieldEl) return;
    var showShield = S.vest;
    var frac = !S.vest ? 0 : S.shieldReady ? 1 : 1 - S.rechargeLeft / SHIELD.recharge;
    var showDarts = (hasWeapon('uzi') && P.weapon === 'uzi' && P.slot === 2 && P.hasBlaster) || dualT > 0;
    var key = (showShield ? 'S' + (S.shieldReady ? 'R' : Math.ceil(S.rechargeLeft)) : '-') + '|' + (dualT > 0 ? 'DUAL' + Math.ceil(dualT) : showDarts ? (dartReloadT > 0 ? 'RL' : 'D' + S.uziMag) : '-');
    if (key === hudKey && !hudDirty) return;
    hudKey = key; hudDirty = false;
    shieldEl.hidden = !showShield;
    if (showShield) {
      shieldRing.style.strokeDasharray = RING_C.toFixed(1);
      shieldRing.style.strokeDashoffset = (RING_C * (1 - frac)).toFixed(1);
      shieldEl.classList.toggle('ready', S.shieldReady);
      shieldTxt.textContent = S.shieldReady ? '🛡' : Math.ceil(S.rechargeLeft) + '';
    }
    dartEl.hidden = !showDarts;
    if (showDarts) dartEl.textContent = dualT > 0 ? '🟧🟧 DUAL UZIS! ' + Math.ceil(dualT) + 's' : dartReloadT > 0 ? '🟧 RELOADING…' : '🟧 Darts ' + S.uziMag + ' / ' + UZI.mag;
  }

  /* ================= per-frame ================= */
  function update(dt) {
    now = ctx.time ? ctx.time() : now + dt;
    if (dartCd > 0) dartCd -= dt;
    if (dualT > 0) { dualT -= dt; if (dualT <= 0) { dualT = 0; hudDirty = true; if (hooks.toast) { try { hooks.toast('Dual Uzis put away — back to the rack!'); } catch (e) {} } } }   /* DADSUMMON PIECE */
    if (dartReloadT > 0) { dartReloadT -= dt; if (dartReloadT <= 0) { dartReloadT = 0; S.uziMag = UZI.mag; save(); hudDirty = true; } }
    stepDarts(dt);
    stepTrail(dt);
    stepParticles(dt);
    stepShield(dt);
    stepPickups(dt);
    syncModels();
    renderHud();
  }

  function dispose() {
    scene.remove(points); scene.remove(trailPts); scene.remove(dartMesh);
    batPicks.forEach(function (b) { scene.remove(b.g); });
    if (vestPick) scene.remove(vestPick.g);
    if (uziPick) scene.remove(uziPick.g);
    if (shieldEl) shieldEl.remove();
    if (dartEl) dartEl.remove();
  }

  return {
    update: update, dispose: dispose,
    models: models, syncModels: syncModels,
    batOut: batOut, swingBat: swingBat,
    fireDart: fireDart, reloadDarts: reloadDarts,
    dualGift: dualGift, dualActive: dualActive, dualLeft: function () { return Math.max(0, dualT); },   /* DADSUMMON PIECE */
    tryBlock: tryBlock,
    state: S,
    stats: GEAR_STATS,
    serialize: function () {
      return { gear: { vest: S.vest, shieldReady: S.shieldReady, rechargeLeft: Math.round(S.rechargeLeft * 10) / 10, uziMag: S.uziMag } };
    },
    restore: function (data) {
      if (!data || !data.gear) return;
      S.vest = !!data.gear.vest;
      S.shieldReady = !!data.gear.shieldReady;
      S.rechargeLeft = clamp(+data.gear.rechargeLeft || 0, 0, SHIELD.recharge);
      S.uziMag = clamp(data.gear.uziMag | 0, 0, UZI.mag);
      if (S.vest && vestPick) { scene.remove(vestPick.g); vestPick = null; }
      save(); hudDirty = true;
    },
    /* test/debug surface */
    darts: darts,
    shieldState: function () { return { vest: S.vest, ready: S.shieldReady, rechargeLeft: S.rechargeLeft, mag: S.uziMag, reloading: dartReloadT > 0 }; }
  };
}
