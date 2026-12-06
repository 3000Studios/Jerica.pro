/* Jadon's City graphics director (2026-12-05).
   One place that decides how pretty the city is allowed to be:
   - three quality tiers (high / medium / low) instead of the old binary
     switch, auto-detected from the device with a ?q= override in the core;
   - the per-tier renderer table (anti-aliasing, shadow filtering + size,
     bloom, pixel-ratio cap, texture filtering);
   - a runtime governor that sheds load in steps when the frame rate sags
     (pixel ratio -> bloom -> shadow resolution -> shadows) and climbs back
     when there is headroom, so a weak tablet degrades gracefully instead
     of turning into a slideshow;
   - rounded-prism geometry for the beveled building trim (corner
     pilasters, podium ledges, cornices) that replaced the chunky
     hard-edged boxes: smooth stylized-realism, animated-film style. */
import * as THREE from 'three';
import { mergeVertices } from '../utils/BufferGeometryUtils.js';
var T = THREE;

/* Per-tier renderer settings. Texture size / anisotropy live in
   city-tex.js (makeTextures) and mirror the texSize / aniso columns. */
export var TIERS = {
  high:   { dprCap: 2,    antialias: true,  shadows: true,  soft: true,  shadowMap: 2048, shadowHalf: 60, bloom: true,  bloomScale: 1,    texSize: 512, aniso: 8 },
  medium: { dprCap: 1.75, antialias: true,  shadows: true,  soft: true,  shadowMap: 2048, shadowHalf: 55, bloom: true,  bloomScale: 0.7,  texSize: 512, aniso: 4 },
  low:    { dprCap: 1.5,  antialias: false, shadows: false, soft: false, shadowMap: 1024, shadowHalf: 40, bloom: false, bloomScale: 0,    texSize: 256, aniso: 2 }
};

/* Auto-detect. coarse = touch-first device (phone / tablet).
   CSS-pixel screen sizes: phones ~360-430 on the short side, small
   tablets ~600-800, large tablets 900+. deviceMemory is Chrome-only;
   when it is missing we assume the device is fine. */
export function detectTier(coarse) {
  var mem = 0, cores = 4;
  try { mem = navigator.deviceMemory || 0; cores = navigator.hardwareConcurrency || 4; } catch (e) { /* older browser */ }
  if (!coarse) {
    if ((mem && mem <= 2) || cores <= 2) return 'medium';   // weak laptop / old desktop
    return 'high';
  }
  var small = Math.min(screen.width || 9999, screen.height || 9999);
  if (small < 560 || (mem && mem <= 2)) return 'low';       // phones + very weak tablets
  if (small < 900 || (mem && mem <= 4)) return 'medium';    // most tablets, big phones
  return 'high';                                            // large tablets
}

/* Runtime governor. The core calls update(frameAvgMs) on its existing
   ~2.5 s adaptation cadence. Levels:
     0 = everything the build tier allows
     1 = pixel-ratio cap x 0.85
     2 = + bloom off, pixel-ratio cap x 0.7
     3 = + shadow map down to 1024
     4 = + sun shadows off (buildings still ground via baked AO skirts)
   Step-down is eager (one bad window is enough), step-up needs four
   consecutive comfortable windows, and every change starts a 3-window
   cooldown so the game never oscillates. */
export function createGovernor(apply) {
  var level = 0, cool = 0, upStreak = 0;
  return {
    get level() { return level; },
    update: function (frameAvg) {
      if (cool > 0) cool--;
      if (frameAvg > 27 && level < 4) {
        if (cool <= 0) { level++; upStreak = 0; cool = 3; apply(level); }
      } else if (frameAvg < 13.5 && level > 0) {
        upStreak++;
        if (upStreak >= 4 && cool <= 0) { level--; upStreak = 0; cool = 3; apply(level); }
      } else upStreak = 0;
    }
  };
}

/* A box with rounded vertical corners (and a flat top/bottom), built as a
   rounded-rect prism. Used for building corner pilasters, podium ledges,
   cornices and rooftop kit, where the trim materials are untextured so
   extrude UVs do not matter. seg = curve subdivisions per corner:
   more = smoother silhouette. Geometry is merged into the static city
   chunks, so the cost is a few extra vertices, not draw calls. */
export function roundedPrismGeo(w, d, h, r, seg) {
  seg = Math.max(2, seg | 0);
  r = Math.min(r, w / 2, d / 2);
  var x = -w / 2, y = -d / 2;
  var s = new T.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  var g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: seg, steps: 1 });
  g.rotateX(-Math.PI / 2);   // shape plane -> ground plane, extrusion -> +Y, base at y=0
  /* ExtrudeGeometry is non-indexed, but the world builder merges static
     geometry per material and mergeGeometries refuses to mix indexed and
     non-indexed input. Weld it into an indexed geometry and recompute
     normals: the corners shade smooth instead of faceted, which is the
     whole point of the bevel. */
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  return g;
}
