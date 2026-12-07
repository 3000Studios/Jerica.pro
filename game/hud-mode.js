/* hud-mode.js — JERICA'S CITY (JC-BUILD T1) — HUD DISPLAY MODES.
 * Pure logic, no DOM / THREE / storage access, so it can be unit-tested
 * headlessly (tests/hud-mode.test.mjs) and shared by jerica-game.js
 * (applies the mode) and phone.js (Settings picker).
 *
 * Modes (mirrors Jadon's City hudMode family):
 *   'show'  — Normal: every HUD element visible.
 *   'hide'  — Hidden: HUD panels/chips hidden; the eye button, prompts
 *             and touch controls stay, so the way back is always visible.
 *   'clean' — 100% hidden — clean view: EVERYTHING overlaying the world
 *             is hidden (panels, chips, minimap, prompts, toasts, touch
 *             buttons + stick, the eye button itself). The game stays
 *             playable. Menus are NEVER hidden in clean mode (the help
 *             panel and the phone stay reachable). Restore paths, all
 *             unbreakable: U key, a quick triple-tap on touch, or Esc
 *             (opens the help/pause panel and restores the HUD).
 */
export var HUD_MODES = ['show', 'hide', 'clean'];
export var HUD_MODE_LABELS = {
  show: 'Normal',
  hide: 'Hidden',
  clean: '100% hidden — clean view'
};

export function normalizeHudMode(v) {
  return HUD_MODES.indexOf(v) >= 0 ? v : 'show';
}

/* U key / eye button: cycle Normal -> Hidden -> Clean -> Normal.
   From clean, one press always lands back on Normal. */
export function cycleHudMode(v) {
  var m = normalizeHudMode(v);
  return m === 'show' ? 'hide' : m === 'hide' ? 'clean' : 'show';
}

export function isHudHidden(v) { return normalizeHudMode(v) !== 'show'; }
export function isHudClean(v) { return normalizeHudMode(v) === 'clean'; }

/* Triple-tap restore tracker (ported behavior from Jadon's
   cleanTapRestore): only touch pointers count, taps must land within
   windowMs of each other and within radiusPx of the first tap in the
   run — a look-drag, mouse click, or taps in different corners can
   never trip it. push() returns true exactly when the run completes. */
export function createTripleTapTracker(opts) {
  var windowMs = (opts && typeof opts.windowMs === 'number') ? opts.windowMs : 900;
  var radiusPx = (opts && typeof opts.radiusPx === 'number') ? opts.radiusPx : 80;
  var needed = (opts && typeof opts.count === 'number') ? opts.count : 3;
  var taps = [];
  return {
    push: function (tap) {
      if (!tap || tap.pointerType !== 'touch') return false;
      var now = typeof tap.t === 'number' ? tap.t : 0;
      taps.push({ t: now, x: tap.x || 0, y: tap.y || 0 });
      while (taps.length && now - taps[0].t > windowMs) taps.shift();
      if (taps.length < needed) return false;
      var first = taps[taps.length - needed], last = taps[taps.length - 1];
      if (last.t - first.t > windowMs) return false;
      if (Math.abs(last.x - first.x) > radiusPx || Math.abs(last.y - first.y) > radiusPx) {
        taps = [];
        return false;
      }
      taps = [];
      return true;
    },
    reset: function () { taps = []; },
    pending: function () { return taps.length; }
  };
}
