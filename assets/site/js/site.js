/* SISTER_CITIES — the Connected Cities family links (JC-BUILD T1).
   THE single place to edit these for the assets/site/ shell; the
   footer markup on each page mirrors this list. See docs/CONNECTED-CITIES.md. */
export const SISTER_CITIES = Object.freeze([
  { name: "Jadon's City", url: 'https://jadon.pro' },
  { name: 'Dad Town', url: 'https://3000studios.space' }
]);

// Jerica's City site boot: wires the seven Living Web Engine modules. No trackers, no cookies, no third-party code.
import { initPerformance, perf } from './engine/performance.js';
import { initMotion, motion } from './engine/motion.js';
import { initTypography } from './engine/typography.js';
import { initDimension } from './engine/dimension.js';
import { initEnvironment, sceneStatus } from './engine/environment.js';
import { audit } from './engine/compliance.js';
import { initHeader } from './ui/header.js';

const root = document.documentElement;
root.classList.remove('no-js');
root.classList.add('js');

initPerformance();
initMotion();
initTypography();
initHeader();
initDimension();
initEnvironment();

// Read-only diagnostics for tests and reviewers (no data leaves the page).
Object.defineProperty(window, '__jp', {
  value: Object.freeze({ version: 'UWS-4.0/LWE-3', scenes: sceneStatus, audit, perf: () => perf.snapshot(), motion: () => (motion.reduced ? 'reduced' : 'full') }),
  configurable: false
});
