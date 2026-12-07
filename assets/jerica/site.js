/* Jerica's City — shared shell behaviour. No dead features. */
/* SISTER_CITIES — the Connected Cities family links (JC-BUILD T1).
   THE single place to edit these for the assets/jerica/ shell; the
   footer markup on each page mirrors this list. See docs/CONNECTED-CITIES.md. */
var SISTER_CITIES = [
  { name: "Jadon's City", url: 'https://jadon.pro' },
  { name: 'Dad Town', url: 'https://3000studios.space' }
];
try { window.SISTER_CITIES = Object.freeze(SISTER_CITIES.slice()); } catch (e) { /* read-only elsewhere */ }
(function () {
  'use strict';
  // Footer year.
  var y = document.getElementById('year');
  if (y) { y.textContent = String(new Date().getFullYear()); }
  // Mobile nav toggle.
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  // "Coming soon" tooltip: elements marked data-soon get an honest tooltip.
  document.querySelectorAll('[data-soon]').forEach(function (el) {
    var tip = document.createElement('span');
    tip.className = 'tip';
    tip.textContent = el.getAttribute('data-soon');
    el.classList.add('soon-tip');
    el.appendChild(tip);
  });
  // Radio volume slider (only present on /radio/).
  var audio = document.getElementById('radio-audio');
  var vol = document.getElementById('radio-volume');
  if (audio && vol) {
    vol.addEventListener('input', function () { audio.volume = Number(vol.value); });
  }
})();
