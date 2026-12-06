/* Jadon's City: rides (2026-12-05 rides expansion). Skateboard, rollerblades
   and street bikes on top of the walk physics: push/carve/ollie, glide,
   pedal tiers/wheelie/bunny hop, ramp air with clean-vs-wipeout landings,
   rail grinds at the Turbo Skate Park, and cartoon tumbles (nobody gets
   hurt: P.ko is borrowed purely as the fall-down pose timer).
   Input follows the CoD layout the controls piece set: RT / FIRE pushes or
   pedals, A / JUMP ollies or hops, LT / AIM wheelies or powerslides,
   B / DOWN brakes, spins or bails. The core (jadon-city) owns the mode
   switch, prompts and avatar; this module owns ride state, models and the
   per-frame ride step. No per-frame allocation: temps are module-level. */
import * as THREE from 'three';
var T = THREE;

var TAU = Math.PI * 2, GRAV = 24;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }

export var RIDE_KINDS = {
  skate: { name: 'Skateboard', lift: 0.13, hint: 'Push with RT / FIRE, carve with the stick, ollie with A / JUMP. Hold LT to powerslide!' },
  blades: { name: 'Rollerblades', lift: 0.09, hint: 'Push forward to glide, tap DOWN / B to spin. Grass is super slow on blades!' },
  bike: { name: 'Street bike', lift: 0, hint: 'Hold RT / FIRE to pedal, hold LT / AIM for a wheelie, A / JUMP bunny hops!' }
};
var RACK_ORDER = ['skate', 'blades', 'bike'];
function isBike(kind) { return kind === 'bike' || kind === 'superbike'; }

/* rolling resistance + grip per surface, per ride. max is the flat-ground
   soft cap where drag takes over. */
var SURF = {
  road: { acc: 1.0, drag: 1.0 }, walk: { acc: 0.95, drag: 1.05 }, park: { acc: 1.05, drag: 0.9 },
  dirt: { acc: 0.75, drag: 1.7 }, grass: { acc: 0.45, drag: 3.2 }
};
var CAPS = { skate: 13.5, blades: 12.5, bike: 17.5 };

export function createRides(ctx, api) {
  var JL = ctx.layout, P = ctx.player, scene = ctx.scene;
  var F = JL.skateParkFeatures();

  /* ---------------- models ---------------- */
  function std(color, rough) { return new T.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.5 : rough, metalness: 0.05 }); }
  function shadowed(g) { g.traverse(function (o) { if (o.isMesh) o.castShadow = ctx.quality === 'high'; }); return g; }

  var skateG = new T.Group();
  {
    var deck = new T.Mesh(new T.BoxGeometry(0.26, 0.04, 0.88), std(0xE8343E, 0.4)); deck.position.y = 0.1; skateG.add(deck);
    var stripe = new T.Mesh(new T.BoxGeometry(0.18, 0.014, 0.8), std(0x22242a, 0.7)); stripe.position.y = 0.127; skateG.add(stripe);
    [-0.3, 0.3].forEach(function (z) {
      var kick = new T.Mesh(new T.BoxGeometry(0.26, 0.03, 0.12), std(0xE8343E, 0.4));
      kick.position.set(0, 0.125, z + (z > 0 ? 0.06 : -0.06)); kick.rotation.x = z > 0 ? -0.35 : 0.35; skateG.add(kick);
      var truck = new T.Mesh(new T.BoxGeometry(0.2, 0.04, 0.08), std(0x9aa2ad, 0.35)); truck.position.set(0, 0.055, z); skateG.add(truck);
    });
  }
  var skateWheels = [];
  [[-0.11, -0.3], [0.11, -0.3], [-0.11, 0.3], [0.11, 0.3]].forEach(function (w) {
    var wm = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.03, 12), std(0xFFF3D6, 0.4));
    wm.rotation.z = Math.PI / 2; wm.position.set(w[0], 0.045, w[1]); skateG.add(wm); skateWheels.push(wm);
  });
  shadowed(skateG); skateG.visible = false; scene.add(skateG);

  function bladeUnit(color) {
    var g = new T.Group();
    var boot = new T.Mesh(new T.BoxGeometry(0.11, 0.15, 0.3), std(color, 0.45)); boot.position.y = 0.13; g.add(boot);
    var toe = new T.Mesh(new T.BoxGeometry(0.11, 0.09, 0.08), std(color, 0.45)); toe.position.set(0, 0.1, 0.18); g.add(toe);
    var bar = new T.Mesh(new T.BoxGeometry(0.03, 0.03, 0.38), std(0xb9c2cc, 0.3)); bar.position.y = 0.035; g.add(bar);
    for (var i = 0; i < 4; i++) { var w = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, 0.02, 10), std(0x2b2e35, 0.6)); w.rotation.z = Math.PI / 2; w.position.set(0, 0.028, -0.14 + i * 0.093); g.add(w); }
    return shadowed(g);
  }
  var bladeL = bladeUnit(0x3DC8FF), bladeR = bladeUnit(0xFF5CE1);
  bladeL.visible = bladeR.visible = false; scene.add(bladeL); scene.add(bladeR);

  var bikeG = new T.Group(), bikeWheels = [], crank;
  {
    var frameM = std(0x12B5A5, 0.35), darkM = std(0x23252b, 0.6), rimM = std(0xc8ced6, 0.3);
    function tube(ax, ay, az, bx, by, bz, r, m) {
      var a = new T.Vector3(ax, ay, az), b = new T.Vector3(bx, by, bz), d = new T.Vector3().subVectors(b, a);
      var len = d.length(), g = new T.CylinderGeometry(r, r, len, 8);
      var mesh = new T.Mesh(g, m || frameM);
      mesh.position.copy(a).addScaledVector(d, 0.5);
      mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
      bikeG.add(mesh); return mesh;
    }
    function wheel(z) {
      var g = new T.Group(); g.position.set(0, 0.34, z);
      var tire = new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 0.05, 20), darkM); tire.rotation.z = Math.PI / 2; g.add(tire);
      var rim = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.056, 14), rimM); rim.rotation.z = Math.PI / 2; g.add(rim);
      bikeG.add(g); bikeWheels.push(g); return g;
    }
    wheel(0.55); wheel(-0.55);
    tube(0, 0.34, -0.55, 0, 0.8, -0.3, 0.035);            // seat stay
    tube(0, 0.8, -0.3, 0, 0.84, 0.42, 0.035);              // top tube
    tube(0, 0.84, 0.42, 0, 0.34, 0.55, 0.03);              // fork
    tube(0, 0.84, 0.42, 0, 0.34, -0.02, 0.04);             // down tube
    tube(0, 0.34, -0.02, 0, 0.34, -0.55, 0.03);            // chain stay
    tube(0, 0.8, -0.3, 0, 0.34, -0.02, 0.035);             // seat tube
    var bars = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 0.44, 8), rimM); bars.rotation.z = Math.PI / 2; bars.position.set(0, 0.97, 0.44); bikeG.add(bars);
    var seat = new T.Mesh(new T.BoxGeometry(0.16, 0.05, 0.24), darkM); seat.position.set(0, 0.85, -0.3); bikeG.add(seat);
    crank = new T.Group(); crank.position.set(0, 0.34, -0.02);
    [-1, 1].forEach(function (s) { var pd = new T.Mesh(new T.BoxGeometry(0.03, 0.2, 0.05), darkM); pd.position.y = s * 0.1; crank.add(pd); });
    bikeG.add(crank);
  }
  shadowed(bikeG); bikeG.visible = false; scene.add(bikeG);

  /* ---------------- state ---------------- */
  var R = {
    kind: null, speed: 0, vy: 0, slopeVy: 0, grounded: true, air: 0,
    pushCd: 0, pedal: 0, wheelie: 0, wheelieCheered: false,
    spin: 0, spinVel: 0, trickDone: false, spinT: 0,
    grind: null, tumble: 0, rackNext: 0, parked: null, rollSnd: 0
  };
  var tmpObj = { x: 0, z: 0 };

  function surfAt(x, z) {
    var s = JL.surfaceAt(x, z);
    if (s !== 'city') return s;
    var b = JL.blockAt(x, z);
    return (Math.abs(x - JL.blockCenter(b.i)) <= JL.BLOCK_HALF && Math.abs(z - JL.blockCenter(b.j)) <= JL.BLOCK_HALF) ? 'walk' : 'road';
  }
  /* ground rule is the core's groundAt: terrain + rolled curbs + solids +
     skate ramp surfaces all live there, shared with walking and the dog */
  function ground(x, z, y) { return api.groundAt(x, z, y); }
  function showModel(kind, show) {
    if (kind === 'skate') skateG.visible = show;
    else if (isBike(kind)) { bikeG.visible = show; if (show) frameM.color.set(kind === 'superbike' ? 0xFFD21F : 0x12B5A5); }
    else if (kind === 'blades') { bladeL.visible = show; bladeR.visible = show; }
  }
  function placeParked() {
    if (!R.parked) return;
    var pk = R.parked;
    showModel(pk.kind, true);
    if (pk.kind === 'skate') { skateG.position.set(pk.x, api.groundAt(pk.x, pk.z, 99), pk.z); skateG.rotation.set(0, pk.heading, 0); }
    else if (isBike(pk.kind)) { bikeG.position.set(pk.x, api.groundAt(pk.x, pk.z, 99), pk.z); bikeG.rotation.set(0, pk.heading, 0); }
    else { bladeL.position.set(pk.x - 0.15, api.groundAt(pk.x, pk.z, 99), pk.z); bladeR.position.set(pk.x + 0.15, api.groundAt(pk.x, pk.z, 99), pk.z); bladeL.rotation.y = bladeR.rotation.y = pk.heading; }
  }

  function mount(kind) {
    if (R.parked && R.parked.kind !== kind) showModel(R.parked.kind, false);   // the old ride goes back in the rack
    R.parked = null;
    R.kind = kind; R.speed = 0; R.vy = 0; R.grounded = true; R.grind = null; R.spinVel = 0; R.spin = 0; R.wheelie = 0; R.pedal = 0;
    P.mode = 'ride'; P.rideKind = kind; P.crouch = false; P.slide = 0;
    showModel(kind, true);
    api.sfx('pickup');
  }
  function dismount() {
    if (!R.kind) return;
    R.parked = { kind: R.kind, x: P.pos.x, z: P.pos.z, heading: P.heading };
    R.kind = null; R.speed = 0; R.grind = null;
    P.mode = 'walk'; P.rideKind = null; P.vel.set(0, 0, 0);
    placeParked();
    api.sfx('ui', { vol: 0.4 });
  }
  function wipeout(msg) {
    R.tumble = 0.9; R.speed = 0; R.vy = 0; R.grind = null; R.wheelie = 0; R.spinVel = 0; R.spin = 0;
    P.ko = 0.9;
    api.sfx('thud', { vol: 0.8 }); api.sfx('ko', { vol: 0.35 });
    api.floatText(P.pos, msg, '#FF7A7A'); api.rumble(0.7, 0.5, 200);
  }

  /* ---------------- grinds ---------------- */
  var grindTmp = { t: 0, d: 0, x: 0, z: 0 };
  function projGrind(gr, x, z) {
    var dx = gr.x1 - gr.x0, dz = gr.z1 - gr.z0, L2 = dx * dx + dz * dz;
    var t = L2 ? ((x - gr.x0) * dx + (z - gr.z0) * dz) / L2 : 0;
    t = clamp(t, 0, 1);
    grindTmp.t = t; grindTmp.x = gr.x0 + dx * t; grindTmp.z = gr.z0 + dz * t;
    grindTmp.d = Math.hypot(x - grindTmp.x, z - grindTmp.z);
    return grindTmp;
  }
  function tryGrind() {
    if (R.speed < 2.5) return false;
    for (var i = 0; i < F.grinds.length; i++) {
      var gr = F.grinds[i], pr = projGrind(gr, P.pos.x, P.pos.z), railY = F.padH + gr.dy + 0.1;
      if (pr.d < 0.42 && P.pos.y <= railY + 0.5 && P.pos.y >= railY - 0.35 && R.vy <= 2) {
        var dx = gr.x1 - gr.x0, dz = gr.z1 - gr.z0, len = Math.hypot(dx, dz);
        var dir = (Math.sin(P.heading) * dx + Math.cos(P.heading) * dz) >= 0 ? 1 : -1;
        R.grind = { gr: gr, t: pr.t, dir: dir, len: len };
        R.spinVel = 0; R.spin = 0; R.trickDone = false;
        P.pos.x = pr.x; P.pos.z = pr.z; P.pos.y = railY; R.vy = 0;
        P.heading = Math.atan2(dx * dir, dz * dir);
        api.sfx('skid', { vol: 0.5 }); api.floatText(P.pos, 'Grind!', '#7CFF8A');
        return true;
      }
    }
    return false;
  }
  function grindStep(dt, inp) {
    var gd = R.grind, gr = gd.gr;
    R.speed = Math.max(1.2, R.speed - dt * 0.7);                    // rails are slippery
    gd.t += gd.dir * R.speed * dt / gd.len;
    if (inp.jump) { R.grind = null; R.vy = 5.4; R.grounded = false; api.sfx('jump'); return; }
    if (gd.t < 0 || gd.t > 1) { R.grind = null; R.grounded = false; R.vy = 0; R.air = 0; return; }
    P.pos.x = gr.x0 + (gr.x1 - gr.x0) * gd.t; P.pos.z = gr.z0 + (gr.z1 - gr.z0) * gd.t;
    P.pos.y = F.padH + gr.dy + 0.1;
    if (Math.random() < dt * 6) api.sfx('skid', { vol: 0.25 });
  }

  /* ---------------- landing ---------------- */
  function land(g) {
    var fall = -R.vy;
    P.pos.y = g; R.grounded = true;
    if (R.kind === 'skate' && tryGrind()) { R.air = 0; R.vy = 0; return; }
    R.vy = 0;
    var spun = false;
    if (R.spinVel !== 0 || R.trickDone) {
      var rem = ((R.spin % TAU) + TAU) % TAU;
      spun = R.trickDone || rem < 0.7 || rem > TAU - 0.7;
      if (!spun) { wipeout('Landed sideways!'); R.air = 0; return; }
      if (R.air > 0.3) { api.floatText(P.pos, '360!', '#FFD23F'); api.sfx('pop', { vol: 0.7 }); }
    }
    R.spinVel = 0; R.spin = 0; R.trickDone = false;
    if (fall > 16) { wipeout('Wipeout!'); }
    else if (fall > 11) { R.speed *= 0.55; api.sfx('skid', { vol: 0.7 }); api.floatText(P.pos, 'Sketchy!', '#FF9F1C'); }
    else if (R.air > 0.85) { api.floatText(P.pos, 'Big air!', '#3DD7FF'); api.sfx('win', { vol: 0.35 }); }
    else if (fall > 4) api.sfx('land', { vol: Math.min(1, fall / 14) });
    R.air = 0;
  }

  /* ---------------- the step ---------------- */
  function step(dt, inp) {
    if (!R.kind) return;
    var kind = R.kind, surf = SURF[surfAt(P.pos.x, P.pos.z)] || SURF.road;
    if (R.pushCd > 0) R.pushCd -= dt;
    if (P.ridePush > 0) P.ridePush -= dt;

    if (R.tumble > 0) {
      R.tumble -= dt; P.ko = Math.max(0, R.tumble);
      R.speed = Math.max(0, R.speed - dt * 10);
    }

    var steer = clamp(inp.moveX, -1, 1), fwd = clamp(inp.moveY, -1, 1);
    var fx = Math.sin(P.heading), fz = Math.cos(P.heading);

    /* slope: ground rise per metre along the heading */
    var gA = ground(P.pos.x + fx * 1.3, P.pos.z + fz * 1.3, P.pos.y + 0.6);
    var gB = ground(P.pos.x - fx * 1.3, P.pos.z - fz * 1.3, P.pos.y + 0.6);
    var slope = (gA - gB) / 2.6;

    if (R.grind) { grindStep(dt, inp); }
    else {
      /* ---- propulsion + drag, per kind ---- */
      var acc = 0;
      if (R.grounded && R.tumble <= 0) {
        if (kind === 'skate') {
          if ((inp.fire || fwd > 0.3) && R.pushCd <= 0 && R.speed < CAPS.skate) {
            R.speed = Math.min(R.speed + (inp.sprint ? 3.1 : 2.4), 7.2); R.pushCd = 0.48; P.ridePush = 0.3; api.sfx('step', { vol: 0.35 });
          }
          if (inp.crouchHeld) R.speed -= Math.sign(R.speed) * Math.min(Math.abs(R.speed), 13 * dt);   // foot brake
          else if (fwd < -0.3) R.speed -= Math.sign(R.speed) * Math.min(Math.abs(R.speed), 7 * dt);
        } else if (kind === 'blades') {
          if (fwd > 0.12) { acc = 8.5 * fwd; P.ridePhase += dt * (5 + R.speed * 0.9); }
          if (inp.sprint && fwd > 0.3) acc *= 1.35;
          if (inp.crouchHeld) acc += -slope * 20;                 // tuck: let the hill do it
          if (fwd < -0.25) R.speed -= Math.sign(R.speed) * Math.min(Math.abs(R.speed), 9 * dt);
        } else { // bike
          var pedalling = (inp.fireHeld || fwd > 0.25) && R.tumble <= 0;
          R.pedal = clamp(R.pedal + (pedalling ? dt * 1.8 : -dt * 1.1), 0, 1);
          var gear = R.speed < 4 ? 1.3 : R.speed < 8 ? 1.0 : 0.68;   // speed tiers
          acc = R.pedal * 7.5 * gear;
          if (R.wheelie > 0.6) acc *= 1.12;
          P.ridePhase += R.speed * dt * 1.9;
          if (inp.crouchHeld || fwd < -0.35) R.speed -= Math.sign(R.speed) * Math.min(Math.abs(R.speed), 15 * dt);
          var wantWheelie = inp.aimHeld && R.pedal > 0.3 && R.speed > 3;
          R.wheelie = clamp(R.wheelie + (wantWheelie ? dt * 2.6 : -dt * 3.2), 0, 1);
          if (R.wheelie > 0.75 && !R.wheelieCheered) { R.wheelieCheered = true; api.floatText(P.pos, 'Wheelie!', '#FFD23F'); api.sfx('pop', { vol: 0.5 }); }
          if (R.wheelie < 0.2) R.wheelieCheered = false;
        }
      }
      acc *= surf.acc;
      if (R.grounded) acc += -slope * (isBike(kind) ? 17 : 14);   // hills pull every ride
      R.speed += acc * dt;
      /* drag: rolling resistance, grows past the soft cap */
      var over = Math.max(0, Math.abs(R.speed) - CAPS[kind] * (slope < -0.04 ? 1.35 : 1));
      var drag = (0.22 + Math.abs(R.speed) * 0.014 + over * 0.09) * surf.drag;
      R.speed -= Math.sign(R.speed) * Math.min(Math.abs(R.speed), drag * dt * (Math.abs(R.speed) > 0.2 ? 1 : 0.3));
      if (kind === 'skate' && inp.aimHeld && R.grounded && Math.abs(R.speed) > 4) {   // powerslide
        R.speed -= Math.sign(R.speed) * Math.abs(R.speed) * 1.4 * dt;
        if (Math.random() < dt * 8) api.sfx('skid', { vol: 0.4 });
      }

      /* ---- steering / carve ---- */
      var rate = kind === 'skate' ? 2.3 : kind === 'blades' ? 1.9 : 2.1;
      if (kind === 'skate' && inp.aimHeld) rate *= 1.8;
      var spdK = clamp(R.speed / 3, -1, 1) * (1 - Math.min(0.45, Math.abs(R.speed) * 0.02));
      P.heading += steer * rate * spdK * dt * (R.grounded ? 1 : 0.45);
      P.rideLean = lerp(P.rideLean || 0, steer * clamp(Math.abs(R.speed) * 0.055, 0, 0.5) * Math.sign(R.speed || 1), Math.min(1, dt * 8));

      /* ---- tricks ---- */
      if (R.grounded && R.tumble <= 0) {
        if (inp.jump) {
          R.vy = kind === 'skate' ? 5.4 + Math.min(1.5, Math.abs(R.speed) * 0.08) : kind === 'bike' ? 4.8 : 5.0;
          R.grounded = false; R.air = 0; R.slopeVy = 0;
          api.sfx('jump', { vol: 0.7 });
        } else if (kind === 'skate' && inp.crouch && Math.abs(R.speed) > 8.5) { wipeout('Bailed!'); }
        else if (kind === 'blades' && inp.crouch && Math.abs(R.speed) > 2 && R.spinT <= 0) { R.spinT = 0.45; api.sfx('whoosh', { vol: 0.5 }); }
      } else if (!R.grounded) {
        if ((inp.slotNext || inp.slotPrev || inp.grenade) && R.spinVel === 0) {
          R.spinVel = (inp.slotPrev ? -1 : 1) * TAU / 0.55; R.spin = 0; R.trickDone = false;
          api.sfx('flip', { vol: 0.5 });
        }
      }
      if (R.spinVel !== 0) {
        R.spin += R.spinVel * dt;
        if (Math.abs(R.spin) >= TAU) { R.spin = 0; R.spinVel = 0; R.trickDone = true; }
      }
      if (R.spinT > 0) R.spinT -= dt;

      /* ---- move + ground ---- */
      fx = Math.sin(P.heading); fz = Math.cos(P.heading);
      P.pos.x += fx * R.speed * dt; P.pos.z += fz * R.speed * dt;
      tmpObj.x = P.pos.x; tmpObj.z = P.pos.z;
      api.pushOut(tmpObj, 0.33, P.pos.y);
      P.pos.x = tmpObj.x; P.pos.z = tmpObj.z;
      var g = ground(P.pos.x, P.pos.z, P.pos.y);
      if (R.grounded) {
        if (g < P.pos.y - 0.04) { R.grounded = false; R.air = 0; R.vy = clamp(R.slopeVy, -6, 13); P.pos.y += R.vy * dt; }
        else { R.slopeVy = clamp((g - P.pos.y) / Math.max(dt, 0.001), -8, 15); P.pos.y = g; R.vy = 0; }
      }
      if (!R.grounded) {
        R.vy -= GRAV * dt; P.pos.y += R.vy * dt; R.air += dt;
        // rails catch the board mid-fall, before the ground does
        if (!(R.kind === 'skate' && R.vy <= 2 && tryGrind()) && P.pos.y <= g) land(g);
      }
    }

    /* ---- shared state + models ---- */
    P.vel.set(Math.sin(P.heading) * R.speed, R.grounded ? 0 : R.vy, Math.cos(P.heading) * R.speed);
    P.onGround = R.grounded || !!R.grind;
    P.moving = Math.abs(R.speed) > 0.4;
    if (kind === 'blades' && R.grounded && Math.abs(R.speed) > 0.3 && fwd <= 0.12) P.ridePhase += dt * (3 + R.speed * 0.7);
    var spinY = R.spin + (R.spinT > 0 ? (1 - R.spinT / 0.45) * TAU : 0);
    var gy = P.pos.y;
    if (kind === 'skate') {
      skateG.position.set(P.pos.x, gy + 0.02, P.pos.z);
      skateG.rotation.set(clamp(-R.slopeVy * 0.03, -0.35, 0.35), P.heading + spinY, (P.rideLean || 0) * 0.7);
      skateWheels.forEach(function (w) { w.rotation.x += R.speed * dt / 0.045; });
    } else if (isBike(kind)) {
      bikeG.position.set(P.pos.x, gy + 0.02 + R.wheelie * 0.2, P.pos.z);
      bikeG.rotation.set(-R.wheelie * 0.45 + clamp(-R.slopeVy * 0.02, -0.2, 0.2), P.heading + spinY, 0);
      bikeWheels.forEach(function (w) { w.rotation.x += R.speed * dt / 0.34; });
      if (crank) crank.rotation.x = P.ridePhase;
    } else {
      var rx = Math.cos(P.heading), rz = -Math.sin(P.heading);
      var sc = Math.sin(P.ridePhase) * 0.2 * clamp(Math.abs(R.speed) / 6, 0, 1);
      bladeL.position.set(P.pos.x + rx * 0.17 + Math.sin(P.heading) * sc, gy + 0.02, P.pos.z + rz * 0.17 + Math.cos(P.heading) * sc);
      bladeR.position.set(P.pos.x - rx * 0.17 - Math.sin(P.heading) * sc, gy + 0.02, P.pos.z - rz * 0.17 - Math.cos(P.heading) * sc);
      bladeL.rotation.y = bladeR.rotation.y = P.heading + spinY;
    }
  }

  /* ---- vehicle registry (train #3, QA2 SPEC-5): Dad's registerSuperBike
     lands here. Registered vehicles join the rack cycle as selectable kinds. */
  var VEHICLES = [];
  function registerVehicle(v, force) {
    if (!v || !v.id) return false;
    for (var i = 0; i < VEHICLES.length; i++) if (VEHICLES[i].id === v.id) return true;
    VEHICLES.push(v);
    if (v.kind === 'bike') {
      RIDE_KINDS.superbike = { name: v.name || 'Super Bike', lift: 0, hint: 'The fastest bike in the city — hold RT / FIRE to pedal, LT / AIM wheelies!' };
      CAPS.superbike = v.topSpeed || 46;
    }
    return true;
  }
  function rackOrder() { return VEHICLES.some(function (v) { return v.id === 'super-bike'; }) ? RACK_ORDER.concat(['superbike']) : RACK_ORDER; }

  return {
    step: step,
    mount: mount,
    dismount: dismount,
    vehicles: VEHICLES,
    registerVehicle: registerVehicle,
    addVehicle: registerVehicle,
    hasVehicle: function (id) { return VEHICLES.some(function (v) { return v.id === id; }); },
    cycleRack: function () { var order = rackOrder(); var k = order[R.rackNext % order.length]; R.rackNext++; mount(k); return k; },
    mountParked: function () { if (R.parked) { var k = R.parked.kind; mount(k); return k; } return null; },
    parkedAt: function () { return R.parked; },
    kind: function () { return R.kind; },
    speed: function () { return R.speed; },
    spinY: function () { return R.spin + (R.spinT > 0 ? (1 - R.spinT / 0.45) * TAU : 0); },
    lift: function () { return R.kind ? RIDE_KINDS[R.kind].lift : 0; },
    bounce: function (v) { if (R.kind && R.grounded) { R.vy = v; R.grounded = false; R.air = 0; api.sfx('bounce'); } },
    wipeout: wipeout
  };
}
