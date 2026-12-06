/* Jadon's City video screens (2026-12-05).
   Real stock-video clips playing on the city itself:
   - big video billboards on the landmark buildings (tower, arcade, shops)
   - a drive-in movie screen in Puppy Park
   - rooftop billboards on tall filler buildings
   - storefront TVs and glowing window TVs on filler buildings
   The clips are LOCAL files (assets/city/screens/*.mp4) fetched at build
   time from free stock libraries — the game makes no network calls and
   embeds no API keys. Every screen has a poster frame (same name, .jpg):
   - quality 'low': posters only, no <video> is ever created
   - otherwise only the nearest few clips actually play (MAXPLAY), screens
     farther than VIDEO_DIST show their poster, and a screen whose clip is
     paused shows its poster too, so nothing is ever a black rectangle.
   A couple of placements keep the funny static sign planes from the world
   builder — this module only adds screens, it changes nothing else.
   buildScreens(scene, JL, quality, base) -> { group, update, setNight, count }
   update(t, dt, camPos) is called once per frame from the core loop. */
import * as THREE from 'three';
import { signTexture, FLOOR_M } from '../city/city-tex.js';
var T = THREE;

var CLIPS = [
  { name: 'dance', label: 'Dance Party' },
  { name: 'dog', label: 'Funny Dogs' },
  { name: 'skate', label: 'Skate Tricks' },
  { name: 'traffic', label: 'City Zoom' },
  { name: 'confetti', label: 'Party Time' },
  { name: 'ocean', label: 'Ocean Waves' },
  { name: 'space', label: 'Space Trip' },
  { name: 'cat', label: 'Silly Cats' },
  { name: 'city', label: 'Sky City' },
  { name: 'carnival', label: 'Carnival Lights' },
  { name: 'skatepark', label: 'Skate Park' },
  { name: 'bmx', label: 'BMX Tricks' },
  { name: 'drone-city', label: 'Drone City' },
  { name: 'fireworks', label: 'Fireworks' },
  { name: 'rocket', label: 'Rocket Launch' },
  { name: 'puppies', label: 'Puppy Play' },
  { name: 'marching-band', label: 'Marching Band' },
  { name: 'storm', label: 'Storm Watch' },
  { name: 'lighthouse', label: 'Lighthouse' },
  { name: 'dancing-animal', label: 'Dancing Animals' }
];
var PLAY_DIST = 95;    // a clip only plays if one of its screens is this close
var VIDEO_DIST = 120;  // a screen only shows live video inside this range
var DECIDE_EVERY = 0.2;

function faceRot(face) { return face === 'N' ? Math.PI : face === 'E' ? Math.PI / 2 : face === 'W' ? -Math.PI / 2 : 0; }
function faceSign(face) { return face === 'N' ? -1 : 1; } // only N/S used here

export function buildScreens(scene, JL, quality, base, opts) {
  opts = opts || {};
  var low = quality === 'low';
  var maxPlay = low ? 0 : (quality === 'high' ? 4 : 3);
  var group = new T.Group(); group.name = 'screens';
  scene.add(group);
  var plan = JL.plan();
  var lmByKind = {};
  plan.landmarks.forEach(function (lm) { lmByKind[lm.kind] = lmByKind[lm.kind] || lm; });

  var loader = (typeof document !== 'undefined') ? new T.TextureLoader() : null;
  function posterTex(name) {
    if (!loader) return null;
    var t = loader.load(base + 'assets/city/screens/' + name + '.jpg');
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  var trimMats = [];
  function trimMat(color) {
    var m = new T.MeshBasicMaterial({ color: color, toneMapped: false });
    m.userData.base = new T.Color(color);
    trimMats.push(m);
    return m;
  }
  var frameMat = new T.MeshStandardMaterial({ color: 0x14161c, roughness: 0.5, metalness: 0.6 });

  var screens = [];   // { mesh, clip, pos:Vector3, posterMat, videoMat }
  var clipSeq = 0;
  function addScreen(x, y, z, face, w, h, accent) {
    var clip = CLIPS[clipSeq % CLIPS.length]; clipSeq += 2; // stride 2: neighbours differ
    var g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = faceRot(face);
    var trim = new T.Mesh(new T.PlaneGeometry(w + 0.5, h + 0.5), trimMat(accent));
    trim.position.z = -0.04;
    g.add(trim);
    var frame = new T.Mesh(new T.BoxGeometry(w + 0.24, h + 0.24, 0.1), frameMat);
    frame.position.z = -0.03;
    g.add(frame);
    var pt = posterTex(clip.name);
    var posterMat = new T.MeshBasicMaterial({ map: pt, color: pt ? 0xffffff : 0x222233, toneMapped: false });
    var mesh = new T.Mesh(new T.PlaneGeometry(w, h), posterMat);
    mesh.name = 'screen:' + clip.name;
    g.add(mesh);
    group.add(g);
    var s = { mesh: mesh, clip: clip.name, pos: new T.Vector3(x, y, z), posterMat: posterMat, videoMat: null };
    screens.push(s);
    return s;
  }

  /* ---------- landmark billboards ---------- */
  var BIG = [
    { kind: 'tower', y: 16.5, w: 17, h: 9.6 },
    { kind: 'arcade', y: 13.5, w: 13, h: 7.3 },
    { kind: 'toys', y: 9.5, w: 11, h: 6.2 },
    { kind: 'pizza', y: 9.0, w: 11, h: 6.2 },
    { kind: 'icecream', y: 7.8, w: 10, h: 5.6 }
  ];
  BIG.forEach(function (b) {
    var lm = lmByKind[b.kind]; if (!lm || !lm.door) return;
    var face = lm.door.face;
    var off = 22.45;
    var x = lm.x, z = lm.z + faceSign(face) * off;
    addScreen(x, b.y, z, face, b.w, b.h, parseInt(String(lm.color).slice(1), 16) || 0xffd75e);
  });

  /* ---------- Puppy Park drive-in ---------- */
  var park = lmByKind['park'];
  if (park) {
    var dx = park.x, dz = park.z - 29;
    var postMat = frameMat;
    [-8.6, 8.6].forEach(function (px) {
      var post = new T.Mesh(new T.CylinderGeometry(0.28, 0.34, 7.4, 10), postMat);
      post.position.set(dx + px, 3.7, dz - 0.4);
      post.castShadow = true;
      group.add(post);
    });
    var back = new T.Mesh(new T.BoxGeometry(19.6, 11.3, 0.3), postMat);
    back.position.set(dx, 8.6, dz - 0.35);
    group.add(back);
    addScreen(dx, 8.6, dz, 'S', 19, 10.7, 0x7cff8a);
    try {
      var st = signTexture('PUPPY PARK DRIVE-IN', { color: '#E9F2DA', glow: '#7CFF8A', h: 96 });
      var sm = new T.Mesh(new T.PlaneGeometry(0.95 * st.aspect, 0.95), new T.MeshBasicMaterial({ map: st.tex, transparent: true, toneMapped: false, side: T.DoubleSide }));
      sm.position.set(dx, 15.1, dz);
      group.add(sm);
    } catch (e) { /* sign needs a canvas; the screen still stands */ }
  }

  /* ---------- filler buildings: rooftops, storefront TVs, window TVs ---------- */
  var fills = plan.fillers.map(function (p) {
    return { p: p, spec: JL.fillerSpec(p) };
  });
  function roofH(f) { return 4.5 + f.spec.floors * FLOOR_M + 0.6; }

  var roofCands = fills.filter(function (f) {
    return f.spec.floors >= 12 && Math.hypot(f.p.x, f.p.z) < 240;
  }).sort(function (a, b) { return JL.hashStr('scr' + a.p.i + ',' + a.p.j + ',' + a.p.q) - JL.hashStr('scr' + b.p.i + ',' + b.p.j + ',' + b.p.q); });
  roofCands.slice(0, 5).forEach(function (f) {
    var p = f.p, h = roofH(f), sgn = faceSign(p.face);
    var g = new T.Group();
    g.position.set(p.x, h, p.z + sgn * (f.spec.d - 1.5));
    g.rotation.y = faceRot(p.face);
    [-4.4, 4.4].forEach(function (px) {
      var post = new T.Mesh(new T.BoxGeometry(0.22, 3.0, 0.22), frameMat);
      post.position.set(px, 1.2, -0.2);
      g.add(post);
    });
    group.add(g);
    addScreen(p.x, h + 4.6, p.z + sgn * (f.spec.d - 1.5), p.face, 11, 6.2, 0x3dd7ff);
  });

  var tvCands = fills.filter(function (f) { return Math.hypot(f.p.x, f.p.z) < 260; });
  var tvs = [], wins = [];
  tvCands.forEach(function (f, i) {
    if (i % 8 === 3 && tvs.length < 12) tvs.push(f);
  });
  fills.filter(function (f) { return f.spec.style === 'glass' && Math.hypot(f.p.x, f.p.z) < 280; })
    .forEach(function (f, i) { if (i % 4 === 1 && wins.length < 5) wins.push(f); });
  tvs.forEach(function (f, i) {
    var p = f.p, sgn = faceSign(p.face);
    addScreen(p.x + (i % 2 ? 5.5 : -5.5), 2.35, p.z + sgn * (f.spec.d + 0.1), p.face, 2.8, 1.6, 0xff6b9e);
  });
  wins.forEach(function (f) {
    var p = f.p, sgn = faceSign(p.face);
    addScreen(p.x - 3.5, 4.5 + 2 * FLOOR_M, p.z + sgn * (f.spec.d + 0.08), p.face, 1.7, 1.0, 0xffd75e);
  });

  /* ---------- video plumbing (created lazily, never on low) ---------- */
  var vids = null;   // name -> { el, tex, playing, near }
  function ensureVideos() {
    if (vids || low || typeof document === 'undefined' || !document.createElement) return;
    vids = {};
    CLIPS.forEach(function (c) {
      var el = document.createElement('video');
      el.src = base + 'assets/city/screens/' + c.name + '.mp4';
      el.muted = true; el.loop = true; el.playsInline = true;
      el.preload = 'metadata';
      el.crossOrigin = 'anonymous';
      var tex = new T.VideoTexture(el);
      tex.colorSpace = T.SRGBColorSpace;
      tex.minFilter = T.LinearFilter;
      tex.generateMipmaps = false;
      vids[c.name] = { el: el, tex: tex, playing: false, near: 1e12 };
    });
    screens.forEach(function (s) {
      s.videoMat = new T.MeshBasicMaterial({ map: vids[s.clip].tex, toneMapped: false });
    });
  }
  function setPlaying(v, on) {
    if (v.playing === on) return;
    v.playing = on;
    try {
      if (on) { var pr = v.el.play(); if (pr && pr.catch) pr.catch(function () {}); }
      else v.el.pause();
    } catch (e) { /* autoplay policies: muted+inline is allowed; ignore races */ }
  }

  var decideAt = -1;
  var camV = new T.Vector3();
  function update(t, dt, camPos) {
    if (!camPos || low) return;
    if (t - decideAt < DECIDE_EVERY) return;
    decideAt = t;
    ensureVideos();
    if (!vids) return;
    camV.copy(camPos);
    // nearest screen distance per clip
    CLIPS.forEach(function (c) { vids[c.name].near = 1e12; });
    var dists = screens.map(function (s) {
      var d = s.pos.distanceTo(camV);
      if (d < vids[s.clip].near) vids[s.clip].near = d;
      return d;
    });
    // play the nearest maxPlay clips that have a screen in range
    var ranked = CLIPS.map(function (c) { return c.name; }).sort(function (a, b) { return vids[a].near - vids[b].near; });
    var onSet = {};
    var n = 0;
    ranked.forEach(function (name) {
      if (n < maxPlay && vids[name].near < PLAY_DIST) { onSet[name] = true; n++; }
    });
    CLIPS.forEach(function (c) { setPlaying(vids[c.name], !!onSet[c.name]); });
    screens.forEach(function (s, i) {
      var want = (vids[s.clip].playing && dists[i] < VIDEO_DIST) ? s.videoMat : s.posterMat;
      if (s.mesh.material !== want) s.mesh.material = want;
    });
  }

  return {
    group: group,
    screens: screens,
    count: screens.length,
    clips: CLIPS.map(function (c) { return c.name; }),
    update: update,
    setNight: function (k) {
      trimMats.forEach(function (m) { m.color.copy(m.userData.base).multiplyScalar(0.8 + 0.55 * k); });
    },
    dispose: function () {
      if (vids) Object.keys(vids).forEach(function (k2) { setPlaying(vids[k2], false); });
      if (group.parent) group.parent.remove(group);
    }
  };
}
