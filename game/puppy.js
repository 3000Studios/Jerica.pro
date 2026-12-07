/* PUPPY COMPANION — Jerica's City V12 (JC-P3-06).
   A small cartoon puppy waits at the summit of the Sky Climb Course.
   Reach it and it is yours: it follows Jerica everywhere, barks all
   the time, and begs "pet me pet me" in a speech bubble on a loop.
   It persists in ctx.save.puppy. The ONLY way to get rid of it is to
   SHOOT it — a paintball or a web hit makes it yelp, scamper off and
   despawn with a cartoon poof (no harm shown). Climb again to win it
   back; it waits at the summit again.

   Summit (from climb.js getSummit()): {x: 64, y: 70.2, z: -21}.
   No collider, no movement blocking — the puppy never touches the
   base game's colliders, boot, entry flow, cafe doorway or HUD.
   Node-safe: THREE comes from ctx.THREE, every document/window
   access is guarded, init() never throws. */

export var SUMMIT_FALLBACK = { x: 64, y: 70.2, z: -21 };
export var WIN_RADIUS = 2.2;      /* metres from the puppy to win it */
export var FOLLOW_DIST = 2.4;     /* metres behind Jerica while following */
export var BARK_MIN = 4;          /* seconds between idle barks (min) */
export var BARK_MAX = 7;          /* seconds between idle barks (max) */
export var BARK_MIN_GAP = 2.5;    /* never bark more often than this */
export var WEB_HIT_RADIUS = 1.2;  /* webs splat radius that counts as a hit */
export var SHOT_RANGE = 45;       /* paintball ray test range (metres) */

var BUBBLE_PHRASES = [
  'pet me pet me!',
  'pet me!',
  'pet me pet me pet me!',
  'woof! pet me!',
  'pet me pleeeease!'
];

var S = null; /* module state, created by init() */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist3(ax, ay, az, bx, by, bz) {
  var dx = ax - bx, dy = ay - by, dz = az - bz;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
function play(ctx, name) {
  try {
    if (ctx && ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play(name);
  } catch (e) { /* audio optional */ }
}
function say(ctx, msg, ms) {
  try {
    if (ctx && typeof ctx.toast === 'function') ctx.toast(msg, ms);
  } catch (e) { /* toast optional */ }
}
function persist(ctx) {
  try {
    if (ctx && typeof ctx.persist === 'function') ctx.persist();
  } catch (e) { /* persist optional */ }
}

/* Summit: prefer the climb module's live value, fall back to the
   exact coordinates the climb worker recorded. */
export function getSummitPos(ctx) {
  try {
    if (ctx && ctx.climb && typeof ctx.climb.getSummit === 'function') {
      var s = ctx.climb.getSummit();
      if (s && isFinite(s.x) && isFinite(s.y) && isFinite(s.z)) {
        return { x: s.x, y: s.y, z: s.z };
      }
    }
  } catch (e) { /* fall through to the fallback */ }
  return { x: SUMMIT_FALLBACK.x, y: SUMMIT_FALLBACK.y, z: SUMMIT_FALLBACK.z };
}

function playerPos(G) {
  if (G && G.player) {
    return {
      x: G.player.x || 0,
      y: G.player.y || 0,
      z: G.player.z || 0,
      heading: G.player.heading || 0,
      speed: Math.sqrt(
        (G.player.vx || 0) * (G.player.vx || 0) +
        (G.player.vz || 0) * (G.player.vz || 0)
      )
    };
  }
  return null;
}

/* ---- procedural cartoon puppy (THREE only; skipped when absent) ---- */
function buildPuppy(T3) {
  var tan = 0xe8b06a, cream = 0xfff2dc, brown = 0x8a5a2b, dark = 0x2b1a12;
  function mat(color, rough) {
    try {
      return new T3.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.9 : rough });
    } catch (e) {
      return new T3.MeshBasicMaterial({ color: color });
    }
  }
  function ball(r, color, sx, sy, sz) {
    var m = new T3.Mesh(new T3.SphereGeometry(r, 14, 10), mat(color));
    m.scale.set(sx || 1, sy || 1, sz || 1);
    m.castShadow = true;
    return m;
  }
  function cyl(rt, rb, h, color) {
    var m = new T3.Mesh(new T3.CylinderGeometry(rt, rb, h, 10), mat(color));
    m.castShadow = true;
    return m;
  }

  var g = new T3.Group();
  g.name = 'puppy';

  /* body: low, chubby, nose points +Z when heading = 0 */
  var body = ball(0.26, tan, 1, 0.85, 1.5);
  body.position.set(0, 0.30, 0);
  g.add(body);
  var chest = ball(0.16, cream, 1, 1, 0.7);
  chest.position.set(0, 0.28, 0.24);
  g.add(chest);

  /* head */
  var head = new T3.Group();
  head.position.set(0, 0.52, 0.30);
  g.add(head);
  var skull = ball(0.20, tan);
  head.add(skull);
  var muzzle = ball(0.10, cream, 1.2, 0.8, 1);
  muzzle.position.set(0, -0.06, 0.15);
  head.add(muzzle);
  var nose = ball(0.045, dark);
  nose.position.set(0, -0.02, 0.25);
  head.add(nose);
  /* big eyes with glints */
  var eyeL = ball(0.045, 0x1a1a1a);
  eyeL.position.set(-0.08, 0.05, 0.16);
  head.add(eyeL);
  var eyeR = ball(0.045, 0x1a1a1a);
  eyeR.position.set(0.08, 0.05, 0.16);
  head.add(eyeR);
  var glintL = ball(0.015, 0xffffff);
  glintL.position.set(-0.065, 0.065, 0.20);
  head.add(glintL);
  var glintR = ball(0.015, 0xffffff);
  glintR.position.set(0.095, 0.065, 0.20);
  head.add(glintR);
  /* floppy ears */
  var earL = ball(0.09, brown, 0.55, 1.3, 0.9);
  earL.position.set(-0.19, 0.02, 0.02);
  earL.rotation.z = 0.35;
  head.add(earL);
  var earR = ball(0.09, brown, 0.55, 1.3, 0.9);
  earR.position.set(0.19, 0.02, 0.02);
  earR.rotation.z = -0.35;
  head.add(earR);

  /* tail (wags) */
  var tail = cyl(0.03, 0.05, 0.28, brown);
  tail.position.set(0, 0.42, -0.36);
  tail.rotation.x = -0.9;
  g.add(tail);

  /* legs */
  var legs = [];
  var legPos = [[-0.13, 0.22], [0.13, 0.22], [-0.13, -0.22], [0.13, -0.22]];
  for (var i = 0; i < 4; i++) {
    var leg = cyl(0.045, 0.05, 0.22, tan);
    leg.position.set(legPos[i][0], 0.11, legPos[i][1]);
    g.add(leg);
    legs.push(leg);
  }

  /* generous invisible hit sphere: paintball/web ray tests aim here,
     so the player only needs to aim AT the puppy, not at a 5 cm ear. */
  var hit = null;
  try {
    hit = new T3.Mesh(
      new T3.SphereGeometry(0.9, 8, 6),
      new T3.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.set(0, 0.35, 0);
    hit.name = 'puppy-hit';
    g.add(hit);
  } catch (e) { /* hit sphere optional */ }

  return { group: g, head: head, tail: tail, legs: legs, hit: hit };
}

/* ---- cartoon poof: white puff that grows and fades ---- */
function spawnPoof(T3, scene, pos) {
  if (!T3 || !scene) return null;
  try {
    var g = new T3.Group();
    g.name = 'puppy-poof';
    var puffs = [];
    for (var i = 0; i < 5; i++) {
      var m = new T3.Mesh(
        new T3.SphereGeometry(0.16 + 0.05 * i, 10, 8),
        new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })
      );
      var a = (i / 5) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.22, 0.15 + 0.12 * ((i % 2) ? 1 : -0.4), Math.sin(a) * 0.22);
      g.add(m);
      puffs.push(m);
    }
    g.position.set(pos.x, pos.y, pos.z);
    scene.add(g);
    return { group: g, puffs: puffs, t: 0 };
  } catch (e) { return null; }
}

/* ---- speech bubble (DOM, guarded) ---- */
function createBubble() {
  if (typeof document === 'undefined' || !document.createElement) return null;
  try {
    var el = document.createElement('div');
    el.id = 'puppyBubble';
    el.style.cssText = [
      'position:fixed', 'z-index:60', 'display:none', 'pointer-events:none',
      'background:#fff', 'color:#7a3b12', 'border:3px solid #e8b06a',
      'border-radius:16px', 'padding:6px 12px', 'font:700 15px system-ui,sans-serif',
      'box-shadow:0 4px 14px rgba(0,0,0,.35)', 'white-space:nowrap',
      'transform:translate(-50%,-100%)'
    ].join(';');
    el.textContent = 'pet me pet me!';
    document.body.appendChild(el);
    return el;
  } catch (e) { return null; }
}

function placeBubble() {
  if (!S || !S.bubbleEl || !S.group || !S.T3) return;
  var G = S.ctx && S.ctx.G;
  if (!G || !G.camera) { S.bubbleEl.style.display = 'none'; return; }
  try {
    var v = new S.T3.Vector3(S.pos.x, S.pos.y + 1.0, S.pos.z);
    v.project(G.camera);
    if (v.z > 1 || v.z < -1) { S.bubbleEl.style.display = 'none'; return; }
    var w = (typeof window !== 'undefined' && window.innerWidth) || 800;
    var h = (typeof window !== 'undefined' && window.innerHeight) || 600;
    S.bubbleEl.style.left = ((v.x * 0.5 + 0.5) * w) + 'px';
    S.bubbleEl.style.top = ((-v.y * 0.5 + 0.5) * h - 18) + 'px';
    S.bubbleEl.style.display = S.bubbleOn ? 'block' : 'none';
  } catch (e) { /* bubble is cosmetic */ }
}

/* ---- dismiss: yelp, scamper off, cartoon poof, gone ---- */
function startDismiss(reason) {
  if (!S || !S.following || S.dismissing) return false;
  S.dismissing = true;
  S.following = false;
  S.bubbleOn = false;
  if (S.bubbleEl) S.bubbleEl.style.display = 'none';
  /* yelp: the bark SFX pitched up is not available, so a fast double
     bark reads as a yelp; the poof sound lands with the puff. */
  play(S.ctx, 'bark');
  var p = playerPos(S.ctx && S.ctx.G);
  var dx = S.pos.x - (p ? p.x : 0), dz = S.pos.z - (p ? p.z : 0);
  var len = Math.sqrt(dx * dx + dz * dz) || 1;
  S.scamperDir = { x: dx / len, z: dz / len };
  S.scamperT = 0.7;
  S.dismissReason = reason || 'shot';
  return true;
}

function finishDismiss() {
  if (!S) return;
  S.dismissing = false;
  S.poof = spawnPoof(S.T3, S.scene, S.pos);
  play(S.ctx, 'poof');
  if (S.group) S.group.visible = false;
  if (S.ctx && S.ctx.save) {
    S.ctx.save.puppy = false;
    persist(S.ctx);
  }
  S.winCooldown = 8; /* don't let the summit puppy be re-won instantly */
  S.respawnT = 5;    /* ...then it waits at the summit again, ready */
  say(S.ctx, '💨 Poof! The puppy scampered off... climb the Sky Climb to win it back!', 5000);
}

/* ---- paintball hit test: ray from the camera along the aim line ---- */
function rayHitsPuppy(origin, dir) {
  if (!S || !S.T3 || !S.group || !S.group.visible || !S.following) return false;
  try {
    var T3 = S.T3;
    var rc = new T3.Raycaster();
    rc.set(origin, dir);
    rc.far = SHOT_RANGE;
    var targets = S.hitMesh ? [S.hitMesh] : [];
    if (!targets.length) return false;
    var hits = rc.intersectObjects(targets, false);
    if (!hits.length) return false;
    /* occlusion: a solid wall between camera and puppy blocks the shot */
    var G = S.ctx && S.ctx.G;
    if (G && G.solidMeshes && G.solidMeshes.length) {
      var solidHits = rc.intersectObjects(G.solidMeshes, false);
      if (solidHits.length && solidHits[0].distance < hits[0].distance - 0.2) return false;
    }
    return true;
  } catch (e) { return false; }
}

/* Public helper: the coordinator (or the DAD module) can call this
   directly with a shot's origin + direction instead of relying on the
   projectile-count watch below. Returns true when the shot hit. */
export function checkShot(origin, dir) {
  if (!S || !S.following || S.dismissing) return false;
  if (!origin || !dir) return false;
  try {
    var T3 = S.T3;
    var o = new T3.Vector3(origin.x, origin.y, origin.z);
    var d = new T3.Vector3(dir.x, dir.y, dir.z);
    if (typeof d.normalize === 'function') d.normalize();
    if (rayHitsPuppy(o, d)) {
      startDismiss('shot');
      return true;
    }
  } catch (e) { /* never break the game */ }
  return false;
}

/* ---- win ---- */
function winPuppy() {
  if (!S) return;
  S.following = true;
  S.winCooldown = 0;
  if (S.ctx && S.ctx.save) {
    S.ctx.save.puppy = true;
    persist(S.ctx);
  }
  play(S.ctx, 'checkpoint'); /* fanfare ding */
  play(S.ctx, 'bark');
  say(S.ctx, '🐶 You found a puppy! It follows you everywhere now — pet me pet me!', 6000);
  S.barkT = 2; /* a happy bark right away, then the idle loop */
  S.bubbleIdx = 0;
  S.bubbleT = 0;
  S.bubbleOn = true;
  if (S.bubbleEl) S.bubbleEl.textContent = BUBBLE_PHRASES[0];
}

/* ---- per-frame ---- */
export function update(dt, t) {
  if (!S) return;
  try {
    if (!(dt > 0)) dt = 0.016;
    if (S.winCooldown > 0) S.winCooldown -= dt;
    var G = S.ctx && S.ctx.G;
    var p = playerPos(G);
    if (!p) return;

    /* lazy webs registration (handles webs initing after puppy) */
    if (S.ctx && S.ctx.webs && !S.websRegistered && S.group) {
      try {
        if (typeof S.ctx.webs.registerTarget === 'function') {
          S.ctx.webs.registerTarget(S.group, { kind: 'puppy' }, WEB_HIT_RADIUS);
        }
        if (typeof S.ctx.webs.onHit === 'function' && !S.websHooked) {
          S.websHooked = true;
          S.ctx.webs.onHit(function (info) {
            /* webs reportHit sets info.target from registerTarget; the
               data.onHit callback on the target never fires (webs stores
               it under tg.data), so this info.target check is the hit path. */
            if (info && info.target && info.target.kind === 'puppy') startDismiss('web');
          });
        }
        S.websRegistered = true;
      } catch (e) { /* webs optional */ }
    }

    /* paintball watch: DAD exposes only a projectile COUNT, not their
       positions, so a count rise means a shot was fired — ray-test the
       camera aim line against the puppy at that moment. */
    if (S.ctx && S.ctx.dad && S.following && !S.dismissing && G && G.camera) {
      try {
        var n = S.ctx.dad.state ? S.ctx.dad.state.projectiles : 0;
        if (typeof n === 'number' && n > S.prevProjCount) {
          var dir = null;
          try {
            dir = new S.T3.Vector3();
            G.camera.getWorldDirection(dir);
          } catch (e) { dir = null; }
          if (dir && S.T3) {
            var o = new S.T3.Vector3(G.camera.position.x, G.camera.position.y, G.camera.position.z);
            if (rayHitsPuppy(o, dir)) startDismiss('paintball');
          }
        }
        S.prevProjCount = (typeof n === 'number') ? n : S.prevProjCount;
      } catch (e) { /* dad optional */ }
    }

    /* poof animation */
    if (S.poof) {
      S.poof.t += dt;
      var k = S.poof.t / 0.8;
      try {
        S.poof.group.scale.setScalar(1 + k * 1.6);
        S.poof.puffs.forEach(function (m) { m.material.opacity = Math.max(0, 0.95 * (1 - k)); });
        if (k >= 1 && S.scene) {
          S.scene.remove(S.poof.group);
          S.poof = null;
        }
      } catch (e) { S.poof = null; }
    }

    /* respawn at the summit after a dismissal, ready to be re-won */
    if (!S.following && !S.dismissing && S.respawnT > 0) {
      S.respawnT -= dt;
      if (S.respawnT <= 0) {
        var sm = getSummitPos(S.ctx);
        S.pos.x = sm.x; S.pos.y = sm.y; S.pos.z = sm.z;
        if (S.group) { S.group.visible = true; S.group.position.set(sm.x, sm.y, sm.z); }
      }
    }

    /* dismiss scamper: run away from Jerica, fast tail, then poof */
    if (S.dismissing) {
      S.scamperT -= dt;
      S.pos.x += S.scamperDir.x * 8 * dt;
      S.pos.z += S.scamperDir.z * 8 * dt;
      S.wag = (S.wag || 0) + dt * 22;
      if (S.scamperT <= 0) finishDismiss();
    } else if (S.following) {
      /* follow: trot to a spot just behind Jerica, catch up at a run */
      var fx = Math.sin(p.heading), fz = Math.cos(p.heading);
      var tx = p.x - fx * FOLLOW_DIST + fz * 0.4;
      var tz = p.z - fz * FOLLOW_DIST - fx * 0.4;
      var ty = p.y;
      var dx = tx - S.pos.x, dz = tz - S.pos.z, dy = ty - S.pos.y;
      var d = Math.sqrt(dx * dx + dz * dz);
      if (d > 25) { /* teleport / respawn / apartment hop: snap to her */
        S.pos.x = tx; S.pos.z = tz; S.pos.y = ty;
      } else if (d > 0.25) {
        var sp = d > 6 ? 9 : 4.5; /* run to catch up, trot when close */
        var step = Math.min(d, sp * dt);
        S.pos.x += (dx / d) * step;
        S.pos.z += (dz / d) * step;
        S.heading = Math.atan2(dx, dz);
        S.moving = true;
        S.walkPhase = (S.walkPhase || 0) + dt * step * 6;
      } else {
        S.moving = false;
      }
      /* hop up/down with her (climb course, jumps): smooth, cartoonish */
      S.pos.y += clamp(dy, -1, 1) * Math.min(1, 6 * dt);
      if (Math.abs(dy) < 0.05) S.pos.y = ty;
      S.wag = (S.wag || 0) + dt * (S.moving ? 10 : 6);

      /* barks: idle loop every few seconds + one bark when she stops */
      var now = (typeof t === 'number') ? t : 0;
      if (now - (S.lastBarkT || -99) >= BARK_MIN_GAP) {
        S.barkT -= dt;
        if (S.barkT <= 0) {
          play(S.ctx, 'bark');
          S.lastBarkT = now;
          S.barkT = BARK_MIN + Math.random() * (BARK_MAX - BARK_MIN);
        }
      } else {
        S.barkT -= dt;
        if (S.barkT <= 0) S.barkT = BARK_MIN + Math.random() * (BARK_MAX - BARK_MIN);
      }
      if (p.speed > 0.5) {
        S.wasMoving = true;
        S.stopT = 0;
      } else if (S.wasMoving) {
        S.stopT += dt;
        if (S.stopT > 1.2 && now - (S.lastBarkT || -99) >= BARK_MIN_GAP) {
          play(S.ctx, 'bark'); /* she stopped — the puppy pipes up */
          S.lastBarkT = now;
          S.wasMoving = false;
        }
      }

      /* speech bubble: "pet me pet me" over and over, on a loop */
      S.bubbleT -= dt;
      if (S.bubbleT <= 0) {
        S.bubbleOn = !S.bubbleOn;
        if (S.bubbleOn) {
          S.bubbleIdx = (S.bubbleIdx + 1) % BUBBLE_PHRASES.length;
          if (S.bubbleEl) S.bubbleEl.textContent = BUBBLE_PHRASES[S.bubbleIdx];
          S.bubbleT = 3.2; /* shown */
        } else {
          S.bubbleT = 1.6; /* hidden breather, then it begs again */
        }
      }
    } else {
      /* waiting at the summit: idle wag, watch for Jerica */
      S.wag = (S.wag || 0) + dt * 4;
      S.bubbleOn = false;
      if ((!S.group || S.group.visible) && S.winCooldown <= 0) {
        if (dist3(p.x, p.y, p.z, S.pos.x, S.pos.y, S.pos.z) <= WIN_RADIUS) winPuppy();
      }
    }

    /* pose the mesh */
    if (S.group) {
      S.group.position.set(S.pos.x, S.pos.y + (S.moving ? Math.abs(Math.sin((S.walkPhase || 0))) * 0.06 : 0), S.pos.z);
      S.group.rotation.y = S.heading || 0;
      if (S.tail) S.tail.rotation.z = Math.sin(S.wag || 0) * 0.6;
      if (S.legs) {
        for (var i = 0; i < S.legs.length; i++) {
          S.legs[i].rotation.x = S.moving ? Math.sin((S.walkPhase || 0) + (i % 2 ? Math.PI : 0)) * 0.6 : 0;
        }
      }
      if (S.head) S.head.rotation.z = Math.sin((S.wag || 0) * 0.5) * 0.06;
    }
    placeBubble();
  } catch (err) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[puppy] update failed (soft):', err && err.message ? err.message : err);
    }
  }
}

export function isFollowing() {
  return !!(S && S.following);
}

export function dismiss() {
  return startDismiss('api');
}

/* ---- init ---- */
export function init(ctx) {
  try {
    ctx = ctx || {};
    if (!ctx.save) ctx.save = {};
    if (typeof ctx.save.puppy !== 'boolean') ctx.save.puppy = false;

    var T3 = ctx.THREE || null;
    var G = ctx.G || null;
    var scene = (G && G.scene) || null;
    var summit = getSummitPos(ctx);

    S = {
      ctx: ctx,
      T3: T3,
      scene: scene,
      group: null,
      tail: null,
      legs: null,
      head: null,
      hitMesh: null,
      bubbleEl: null,
      following: false,
      dismissing: false,
      dismissReason: null,
      scamperT: 0,
      scamperDir: { x: 1, z: 0 },
      poof: null,
      respawnT: 0,
      winCooldown: 0,
      pos: { x: summit.x, y: summit.y, z: summit.z },
      heading: 0,
      walkPhase: 0,
      wag: 0,
      moving: false,
      barkT: BARK_MIN + 2,
      lastBarkT: -99,
      wasMoving: false,
      stopT: 0,
      bubbleT: 1,
      bubbleOn: false,
      bubbleIdx: 0,
      websRegistered: false,
      websHooked: false,
      prevProjCount: 0
    };

    /* mesh (only when THREE + scene exist; logic still runs without) */
    if (T3 && scene) {
      try {
        var built = buildPuppy(T3);
        S.group = built.group;
        S.tail = built.tail;
        S.legs = built.legs;
        S.head = built.head;
        S.hitMesh = built.hit;
        S.group.position.set(S.pos.x, S.pos.y, S.pos.z);
        scene.add(S.group);
      } catch (e) {
        S.group = null;
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[puppy] mesh build failed (soft):', e && e.message ? e.message : e);
        }
      }
    }

    S.bubbleEl = createBubble();

    /* already won in a previous session: it is already following her */
    if (ctx.save.puppy) {
      var p0 = playerPos(G);
      if (p0) {
        S.pos.x = p0.x - Math.sin(p0.heading) * FOLLOW_DIST;
        S.pos.z = p0.z - Math.cos(p0.heading) * FOLLOW_DIST;
        S.pos.y = p0.y;
      }
      S.following = true;
      S.bubbleOn = true;
      if (S.bubbleEl) S.bubbleEl.textContent = BUBBLE_PHRASES[0];
      if (S.group) S.group.position.set(S.pos.x, S.pos.y, S.pos.z);
    }

    if (ctx.registerUpdate) {
      try { ctx.registerUpdate(update); } catch (e) { /* hook optional */ }
    }

    var api = {
      update: update,
      isFollowing: isFollowing,
      dismiss: dismiss,
      checkShot: checkShot,
      getSummit: function () { return getSummitPos(ctx); },
      get state() {
        return {
          following: S.following,
          dismissing: S.dismissing,
          pos: { x: S.pos.x, y: S.pos.y, z: S.pos.z }
        };
      }
    };
    ctx.puppy = api;
    return api;
  } catch (err) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[puppy] init failed (soft):', err && err.message ? err.message : err);
    }
    var noop = {
      update: function () {},
      isFollowing: function () { return false; },
      dismiss: function () { return false; },
      checkShot: function () { return false; },
      getSummit: function () { return { x: 64, y: 70.2, z: -21 }; },
      get state() { return { following: false, dismissing: false, pos: { x: 64, y: 70.2, z: -21 } }; }
    };
    try { if (ctx) ctx.puppy = noop; } catch (e) { /* ignore */ }
    return noop;
  }
}
