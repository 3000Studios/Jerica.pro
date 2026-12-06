/* Jadon's City: the Chicken Chucker 3000 (owner's secret weapon).
   A giant cartoon launcher that lobs squeaky rubber chickens. Chickens tumble, bounce, squeak and burst into
   feathers. Hits knock people flying like every other slapstick hit in the game: no blood, no injuries, they get up
   grumpy. Shared geometry/material and a fixed pool keep it cheap. */

export function createChickens(ctx) {
  var T = ctx.THREE, scene = ctx.scene, groundY = ctx.groundY || function () { return 0; }, audio = ctx.audio;
  var MAX = 14, FEATHERS = 90, GRAV = 20;

  var mats = {
    body: new T.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.35, metalness: 0.05, emissive: 0x3a2a00, emissiveIntensity: 0.25 }),
    comb: new T.MeshStandardMaterial({ color: 0xff3b5c, roughness: 0.4 }),
    beak: new T.MeshStandardMaterial({ color: 0xff8a1c, roughness: 0.45 }),
    eye: new T.MeshBasicMaterial({ color: 0x111111 }),
    tube: new T.MeshStandardMaterial({ color: 0x8a3dff, roughness: 0.3, metalness: 0.35, emissive: 0x2a0060, emissiveIntensity: 0.5 }),
    gold: new T.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.25, metalness: 0.8, emissive: 0x4a3000, emissiveIntensity: 0.3 }),
    feather: new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: T.DoubleSide, depthWrite: false })
  };
  var geo = {
    body: new T.SphereGeometry(0.32, 14, 10).scale(1, 0.85, 1.35),
    head: new T.SphereGeometry(0.17, 12, 8),
    comb: new T.SphereGeometry(0.07, 8, 6),
    beak: new T.ConeGeometry(0.06, 0.16, 8).rotateX(Math.PI / 2),
    eye: new T.SphereGeometry(0.028, 6, 4),
    leg: new T.CylinderGeometry(0.025, 0.025, 0.26, 6),
    foot: new T.BoxGeometry(0.12, 0.02, 0.1),
    feather: new T.PlaneGeometry(0.12, 0.05)
  };

  function chickenMesh(scale) {
    var g = new T.Group();
    var body = new T.Mesh(geo.body, mats.body); body.castShadow = true; g.add(body);
    var head = new T.Mesh(geo.head, mats.body); head.position.set(0, 0.22, 0.4); head.castShadow = true; g.add(head);
    for (var i = 0; i < 3; i++) { var c = new T.Mesh(geo.comb, mats.comb); c.position.set(0, 0.36 + (i === 1 ? 0.03 : 0), 0.34 + i * 0.06); g.add(c); }
    var beak = new T.Mesh(geo.beak, mats.beak); beak.position.set(0, 0.2, 0.6); g.add(beak);
    var w = new T.Mesh(geo.comb, mats.comb); w.scale.set(0.7, 1.2, 0.7); w.position.set(0, 0.1, 0.56); g.add(w);
    [-1, 1].forEach(function (sx) {
      var e = new T.Mesh(geo.eye, mats.eye); e.position.set(sx * 0.09, 0.28, 0.53); g.add(e);
      var l = new T.Mesh(geo.leg, mats.beak); l.position.set(sx * 0.1, -0.35, 0.05); g.add(l);
      var f = new T.Mesh(geo.foot, mats.beak); f.position.set(sx * 0.1, -0.48, 0.09); g.add(f);
    });
    if (scale) g.scale.setScalar(scale);
    return g;
  }

  // the held launcher: chunky purple tube, gold rings, a chicken peeking out the front
  function launcherModel() {
    var g = new T.Group();
    var tube = new T.Mesh(new T.CylinderGeometry(0.11, 0.13, 0.62, 16, 1, true).rotateX(Math.PI / 2), mats.tube); tube.position.z = 0.22; g.add(tube);
    var back = new T.Mesh(new T.SphereGeometry(0.13, 12, 8), mats.tube); back.position.z = -0.08; g.add(back);
    [0.0, 0.26, 0.5].forEach(function (z) { var r = new T.Mesh(new T.TorusGeometry(0.13, 0.025, 8, 18), mats.gold); r.position.z = z; g.add(r); });
    var grip = new T.Mesh(new T.BoxGeometry(0.06, 0.16, 0.08), mats.gold); grip.position.set(0, -0.14, 0.02); grip.rotation.x = -0.25; g.add(grip);
    var peek = chickenMesh(0.32); peek.position.set(0, 0.0, 0.5); g.add(peek);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  var pool = [], live = [];
  for (var i = 0; i < MAX; i++) { var m = chickenMesh(1); m.visible = false; scene.add(m); pool.push({ mesh: m, vel: new T.Vector3(), spin: new T.Vector3(), life: 0, bounces: 0, owner: '', hitSet: null }); }
  var fpool = [];
  for (var j = 0; j < FEATHERS; j++) { var fm = new T.Mesh(geo.feather, mats.feather); fm.visible = false; scene.add(fm); fpool.push({ mesh: fm, vel: new T.Vector3(), life: 0, spin: 0 }); }
  var fi = 0;

  function feathers(pos, n) {
    for (var k = 0; k < n; k++) {
      var f = fpool[fi++ % FEATHERS];
      f.mesh.position.copy(pos); f.mesh.visible = true;
      f.vel.set((Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5);
      f.life = 1.2 + Math.random() * 0.8; f.spin = (Math.random() - 0.5) * 10;
    }
  }

  function fire(origin, dir, owner) {
    var c = pool.length ? pool.pop() : live.shift();
    if (!c) return null;
    c.mesh.position.copy(origin); c.mesh.visible = true;
    c.vel.copy(dir).normalize().multiplyScalar(24); c.vel.y += 3.5;
    c.spin.set(4 + Math.random() * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4);
    c.life = 3.2; c.bounces = 0; c.owner = owner || 'me'; c.hitSet = new Set();
    live.push(c);
    if (audio) audio.sfx('squawk', { vol: 0.9 });
    return c;
  }
  function retire(c, idx) { c.mesh.visible = false; live.splice(idx, 1); pool.push(c); }

  // targets: [{pos, radius, kind, ref}]; onHit(target, chicken) is called once per target per chicken
  function update(dt, targets, onHit) {
    for (var i = live.length - 1; i >= 0; i--) {
      var c = live[i], p = c.mesh.position;
      c.life -= dt;
      c.vel.y -= GRAV * dt;
      p.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt; c.mesh.rotation.y += c.spin.y * dt; c.mesh.rotation.z += c.spin.z * dt;
      var g = groundY(p.x, p.z) + 0.3;
      if (p.y < g) {
        p.y = g; c.bounces++;
        c.vel.y = Math.abs(c.vel.y) * 0.55; c.vel.x *= 0.7; c.vel.z *= 0.7;
        if (audio) audio.sfx('squawk', { vol: 0.5, pitch: 1.2 + c.bounces * 0.15 });
        if (c.bounces > 3) { feathers(p, 10); retire(c, i); continue; }
      }
      if (targets && onHit) {
        for (var t = 0; t < targets.length; t++) {
          var tg = targets[t];
          if (!tg || !tg.pos || c.hitSet.has(tg)) continue;
          var r = (tg.radius || 0.5) + 0.45;
          if (Math.abs(tg.pos.y - p.y) > 1.6) continue;
          var dx = tg.pos.x - p.x, dz = tg.pos.z - p.z;
          if (dx * dx + dz * dz > r * r) continue;
          c.hitSet.add(tg);
          feathers(p, 14);
          if (audio) audio.sfx('squawk', { vol: 1, pitch: 0.8 });
          onHit(tg, c);
          c.vel.multiplyScalar(-0.35); c.vel.y = 5;   // boing back off them
        }
      }
      if (c.life <= 0) { feathers(p, 8); retire(c, i); }
    }
    for (var k = 0; k < FEATHERS; k++) {
      var f = fpool[k]; if (f.life <= 0) continue;
      f.life -= dt;
      f.vel.y = Math.max(-1.2, f.vel.y - 6 * dt); f.vel.x *= 0.97; f.vel.z *= 0.97;
      f.mesh.position.addScaledVector(f.vel, dt);
      f.mesh.rotation.z += f.spin * dt; f.mesh.rotation.y += f.spin * 0.6 * dt;
      if (f.life <= 0) f.mesh.visible = false;
    }
  }

  return { fire: fire, update: update, launcherModel: launcherModel, chickenMesh: chickenMesh, feathers: feathers, get live() { return live.length; } };
}
