/* Jadon's City — GAME FEEL (Super Builder, Wave 1).
   The juice layer: landing tiers with dust + squash & stretch, jump
   buffering, trauma-based camera shake, FOV punches (sprint / slide /
   turbo), and a tiny hitstop the frame loop can ask for. Everything is
   detected by WATCHING player state once per frame — the movement code
   itself is untouched except for one accel/decel number pair in
   walkStep (see PATCHES / WAVE-1-REPORT).

   House rules honoured: factory createFeel(ctx, hooks); zero allocations
   in frame paths (one pooled Points cloud, module-level scratch); the
   low quality tier gets a smaller dust pool and no confetti; the
   reduced-motion preference disables shake, FOV punches and hitstop
   and halves the squash. Dad is never a feel target: feel only ever
   touches the player, the camera and the dust pool. */
import * as THREE from 'three';
var T = THREE;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }

/* Landing tiers by impact speed (m/s downward at touchdown). */
export var LAND_TIERS = [
  { min: 0, name: 'none' },
  { min: 5.5, name: 'soft', dust: 6, squash: 0.12, trauma: 0, sfx: 'dust' },
  { min: 10, name: 'medium', dust: 12, squash: 0.22, trauma: 0.10, sfx: 'landhard' },
  { min: 15, name: 'hard', dust: 20, squash: 0.34, trauma: 0.26, sfx: 'landhard' }
];
export function landTier(impact) {
  var t = LAND_TIERS[0];
  for (var i = 0; i < LAND_TIERS.length; i++) if (impact >= LAND_TIERS[i].min) t = LAND_TIERS[i];
  return t;
}

export function createFeel(ctx, hooks) {
  hooks = hooks || {};
  var scene = ctx.scene, P = ctx.player, audio = ctx.audio;
  var CAM = hooks.cam || null;
  var low = ctx.quality === 'low';
  var reduced = !!hooks.reduced;
  var now = 0;

  /* ---------------- pooled dust / confetti cloud ---------------- */
  var POOL = low ? 120 : 260;
  var pGeo = new T.BufferGeometry();
  var pPos = new Float32Array(POOL * 3), pCol = new Float32Array(POOL * 3);
  var pVel = new Float32Array(POOL * 3), pLife = new Float32Array(POOL), pMax = new Float32Array(POOL), pGrav = new Float32Array(POOL), pDrag = new Float32Array(POOL);
  for (var i = 0; i < POOL; i++) pPos[i * 3 + 1] = -999;
  pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new T.BufferAttribute(pCol, 3));
  var pTex;
  if (typeof document !== 'undefined' && document.createElement) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 64;
    var g2 = cv.getContext('2d'), grad = g2.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.6, 'rgba(255,255,255,.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = grad; g2.fillRect(0, 0, 64, 64);
    pTex = new T.CanvasTexture(cv);
  } else {
    // headless fallback: the same radial falloff as a data texture
    var px = new Uint8Array(64 * 64 * 4);
    for (var py = 0; py < 64; py++) for (var pxx = 0; pxx < 64; pxx++) {
      var dd = Math.min(1, Math.hypot(pxx - 32, py - 32) / 30), ii = (py * 64 + pxx) * 4;
      px[ii] = px[ii + 1] = px[ii + 2] = 255; px[ii + 3] = Math.round(255 * (1 - dd * dd));
    }
    pTex = new T.DataTexture(px, 64, 64); pTex.needsUpdate = true;
  }
  var pMat = new T.PointsMaterial({ size: 0.34, map: pTex, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, sizeAttenuation: true });
  var points = new T.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  var pCursor = 0;
  var _c = new T.Color();
  /* burst(pos, {colors:[hex..], count, speed, up, life, grav, drag, y}) */
  function burst(pos, o) {
    o = o || {};
    var colors = o.colors || [0xcfc4ae], count = o.count || 8, speed = o.speed == null ? 1.6 : o.speed,
      up = o.up == null ? 0.8 : o.up, life = o.life || 0.7, grav = o.grav == null ? 1.2 : o.grav, drag = o.drag == null ? 1.6 : o.drag;
    var y = pos.y != null ? pos.y : 0;
    for (var n = 0; n < count; n++) {
      var k = pCursor; pCursor = (pCursor + 1) % POOL;
      var i3 = k * 3, a = Math.random() * Math.PI * 2, r = (0.25 + Math.random() * 0.75) * speed;
      pPos[i3] = pos.x + (Math.random() - 0.5) * 0.3; pPos[i3 + 1] = y + 0.12 + Math.random() * 0.15; pPos[i3 + 2] = pos.z + (Math.random() - 0.5) * 0.3;
      pVel[i3] = Math.cos(a) * r; pVel[i3 + 1] = up * (0.35 + Math.random() * 0.85); pVel[i3 + 2] = Math.sin(a) * r;
      _c.set(colors[n % colors.length]);
      var shade = 0.8 + Math.random() * 0.3;
      pCol[i3] = _c.r * shade; pCol[i3 + 1] = _c.g * shade; pCol[i3 + 2] = _c.b * shade;
      pLife[k] = pMax[k] = life * (0.6 + Math.random() * 0.7); pGrav[k] = grav; pDrag[k] = drag;
    }
    pGeo.attributes.color.needsUpdate = true;
  }
  function stepParticles(dt) {
    var any = false;
    for (var k = 0; k < POOL; k++) {
      if (pLife[k] <= 0) continue;
      any = true; pLife[k] -= dt;
      var i3 = k * 3;
      if (pLife[k] <= 0) { pPos[i3 + 1] = -999; continue; }
      var dr = Math.max(0, 1 - pDrag[k] * dt);
      pVel[i3] *= dr; pVel[i3 + 2] *= dr;
      pVel[i3 + 1] = pVel[i3 + 1] * dr - pGrav[k] * dt;
      pPos[i3] += pVel[i3] * dt; pPos[i3 + 1] += pVel[i3 + 1] * dt; pPos[i3 + 2] += pVel[i3 + 2] * dt;
      if (pPos[i3 + 1] < 0.03 && pGrav[k] > 0) { pPos[i3 + 1] = 0.03; pVel[i3 + 1] = 0; }
    }
    if (any) pGeo.attributes.position.needsUpdate = true;
  }

  /* ---------------- state ---------------- */
  var prevOnGround = true, prevVelY = 0, prevMode = 'walk', prevSprint = false, prevSlide = 0, prevBoost = 100, prevSpeed = 0;
  var squash = 0, squashV = 0;                 // spring: >0 compressed, <0 stretched
  var fovKick = 0;
  var trauma = 0;
  var freezeT = 0;
  var jumpBufferAt = -9;
  var launchAt = -9;                            // last hard car launch (FOV punch cooldown)
  var airPeak = 0;                              // fastest fall this airtime

  function sfx(name, o) { if (audio && audio.sfx) audio.sfx(name, o || {}); }
  function inner() { try { return hooks.inner ? hooks.inner() : null; } catch (e) { return null; } }

  /* Ask for a beat of slow motion (ground pounds, finishers, big hits). */
  function freeze(sec) {
    if (reduced) return;
    freezeT = Math.max(freezeT, Math.min(0.09, sec || 0.05));
  }
  /* A physical impact: shake + (for the big ones) a freeze beat. */
  function impact(power) {
    power = clamp(power || 0, 0, 1);
    if (!reduced) trauma = Math.min(1, trauma + power * 0.7);
    if (power >= 0.55) freeze(0.05);
    if (power >= 0.3) squash = Math.max(squash, power * 0.3);
  }
  /* The frame loop calls this FIRST with the raw dt and uses the result. */
  function scaleDt(rawDt) {
    if (freezeT > 0) { freezeT -= rawDt; return rawDt * 0.08; }
    return rawDt;
  }

  function doBufferedJump() {
    P.vel.y = 7.6; P.onGround = false; P.jumps = 1; P.crouch = false;
    if (P.slide > 0) { P.slide = 0; P.vel.x *= 1.15; P.vel.z *= 1.15; }
    squash = -0.16; sfx('jump');
  }

  /* Called once per frame AFTER cameraStep, with the (possibly scaled)
     game dt and the live input state. */
  function frame(dt, inp) {
    now += dt;
    stepParticles(dt);
    var cam = ctx.camera;

    if (P.mode === 'walk' && P.ko <= 0) {
      /* --- landing + jumping, detected from state transitions --- */
      if (!prevOnGround && P.onGround) {
        var impactV = airPeak;
        var tier = landTier(impactV);
        if (tier.name !== 'none') {
          burst(P.pos, { colors: [0xd8cdb4, 0xbfb294, 0xe8dfc8], count: low ? Math.ceil(tier.dust / 2) : tier.dust, speed: 1.4 + impactV * 0.09, up: 0.55, life: 0.65, grav: 1.4 });
          squash = Math.max(squash, tier.squash * (reduced ? 0.5 : 1));
          if (!reduced) trauma = Math.min(1, trauma + tier.trauma);
          sfx(tier.sfx, { vol: clamp(0.35 + impactV / 22, 0.35, 1) });
          if (tier.name !== 'soft') sfx('dust', { vol: 0.5 });
        }
        if (now - jumpBufferAt < 0.14) { jumpBufferAt = -9; doBufferedJump(); }
        airPeak = 0;
      } else if (prevOnGround && !P.onGround) {
        if (P.vel.y > 4) squash = Math.min(squash, -0.15);        // stretch on takeoff
        airPeak = 0;
      }
      if (!P.onGround) airPeak = Math.max(airPeak, -P.vel.y);
      if (inp && inp.jump && !P.onGround && P.vel.y < 2) jumpBufferAt = now;

      /* --- sprint / slide FOV punches --- */
      if (!reduced) {
        if (P.sprint && !prevSprint) fovKick = Math.min(fovKick + 2.6, 4);
        if (!P.sprint && prevSprint) fovKick = Math.max(fovKick - 1.4, -2);
        if (P.slide > 0 && prevSlide <= 0) fovKick = Math.min(fovKick + 1.8, 4);
      }
    }
    prevOnGround = P.onGround; prevVelY = P.vel.y; prevSprint = !!P.sprint; prevSlide = P.slide;

    /* --- driving: turbo-launch punch --- */
    if (P.mode === 'drive' && !reduced) {
      var C = hooks.car ? hooks.car() : null;
      if (C) {
        var dropping = prevBoost - P.boost;
        if (dropping > 1.2 && Math.abs(C.speed) > 5 && now - launchAt > 1.2) { launchAt = now; fovKick = Math.min(fovKick + 3.2, 5); trauma = Math.min(1, trauma + 0.06); }
        prevSpeed = C.speed;
      }
      prevBoost = P.boost;
    } else prevBoost = P.boost;
    prevMode = P.mode;

    /* --- squash & stretch spring on the avatar root --- */
    var inr = inner();
    if (inr && (P.mode === 'walk')) {
      squashV += (-squash * 190 - squashV * 15) * dt;
      squash += squashV * dt;
      if (Math.abs(squash) < 0.0005 && Math.abs(squashV) < 0.0005) { squash = 0; squashV = 0; }
      var sq = clamp(squash, -0.3, 0.42);
      inr.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    } else if (inr && inr.scale.y !== 1) inr.scale.set(1, 1, 1);

    /* --- FOV kick (decays; cameraStep's own lerp settles the rest) --- */
    if (Math.abs(fovKick) > 0.03 && cam) {
      cam.fov += fovKick * Math.min(1, dt * 10);
      cam.updateProjectionMatrix();
      fovKick = lerp(fovKick, 0, Math.min(1, dt * 7));
    } else fovKick = 0;

    /* --- trauma shake (smooth, sin-based; the base CAM.shake stays) --- */
    if (trauma > 0.003 && cam && !reduced) {
      var t2 = trauma * trauma, t = now;
      cam.position.x += Math.sin(t * 91.7) * 0.13 * t2;
      cam.position.y += Math.cos(t * 83.3) * 0.09 * t2;
      cam.rotation.z += Math.sin(t * 79.1) * 0.028 * t2;
      trauma = Math.max(0, trauma - dt * 1.7);
    } else trauma = 0;
  }

  return {
    frame: frame,
    scaleDt: scaleDt,
    freeze: freeze,
    impact: impact,
    burst: burst,
    landTier: landTier,
    get trauma() { return trauma; },
    get frozen() { return freezeT > 0; }
  };
}
