# Evidence ledger: jerica.pro against UWS-4.0 (UWS-17.03, UWS-17.04)

- **Site:** jerica.pro, routes `/`, `/city/` (game), `/how-to-play/`, `/board/`, `/parents/`, `/privacy/`, `/terms/`, `404.html`
- **Repo:** 3000Studios/jerica.pro, branch `main` (commit recorded in `release-history.md` at release)
- **Policy:** UWS-4.0, pinned in `WEB-STANDARD.md`
- **Lab environment:** Linux container, Chromium 158.0.8127.91 headless, WebGL on SwiftShader (software), axe-core 4.14.1, `tools/serve.mjs` applying the real `_headers`
- **Date:** 2026-12-03 (UTC)
- **Reviewer:** Claude (AI agent). No independent human review yet.
- **Owner of every open item:** site owner (3000 Studios)
- **Machine results:** `tests/results/site-results.json` (523 checks), `tests/results/city-results.json` (game), screenshots `tests/results/city-*.png`

Statuses follow UWS-17.04. Missing evidence is NOT_TESTED, never PASS. Lab results are not field results.

## Summary

- **PASS:** lab checks for layout, accessibility (automated), security headers, CSP, SEO metadata, budgets, board states, game boot and game features.
- **NOT_TESTED:** live production URL, live board API, Firefox, Safari/WebKit, real phones, screen readers, manual keyboard audit, Lighthouse/field Core Web Vitals, Search Console, uptime monitoring.
- **FAIL:** none found in lab.
- **Release gate (UWS-17.05):** release is blocked by the NOT_TESTED items above unless the owner approves a limited exception. See the end of this file.

## Controls

| ID | Status | Evidence / reason |
|---|---|---|
| 01.01 V3 minimum | PASS (lab) | Live wallpapers on every page, 3D logo, animated nav, drawer, toggles, live board, 3D game. `site-results.json` |
| 01.02 Keep purpose and useful features | PASS | Gamer Board kept (same worker API); game added; URLs `/` kept |
| 01.03 Security, privacy, truth first | PASS (lab) | CSP with hashes, no trackers, no personal data collected beyond a gamertag |
| 01.04 Applies to all agents | PASS | `WEB-STANDARD.md` in repo |
| 01.05 Free resources | PASS | Static Pages hosting, free PeerJS signaling, no paid services |
| 01.06 Versioned policy and design system | PASS | `WEB-STANDARD.md`, `assets/site/css/site.css` tokens, `engine/` modules |
| 02.01 Inventory | PASS | `docs/routes.md`, `docs/data-sources.md` |
| 02.02 Identity manifest | PASS | `docs/identity.md` |
| 02.03 Per-route visual brief | PASS | `docs/scenes.md` |
| 02.04 Clear categories | PASS | Nav: Home, Play, How to play, Gamer Board, Parents |
| 02.05 Correct original copy | PASS (review) | Copy written for this site; game controls checked against the code |
| 03.01-03.04 Live wallpapers | PASS (lab) | 10 scenes, pointer/touch response, DPR-aware canvases, offscreen pause |
| 03.05 Asset provenance | PASS | `LICENSES.md`, `docs/scenes.md` |
| 03.06 Static fallback first | PASS (lab) | `no-js-nav-and-content`; game loads only on Play |
| 04.01-04.05 Depth, contrast, type, headings, fonts | PASS (lab) | axe 0 violations in 49 runs; one H1 per page; self-hosted OFL fonts |
| 05.01-05.07 Header, logo, nav, scroll header, hamburger, transitions | PASS (lab) | header compress/hide/return checks; drawer focus trap, inert, Escape; View Transitions with fallback |
| 06.01-06.06 Cards, dividers, footer, components, cursor | PASS (lab) | `site-results.json`; custom cursor off on touch |
| 07.01-07.04 States, native scroll, reduced motion, rAF throttling | PASS (lab) | motion toggle persists; reduced motion freezes scenes |
| 08.01 Seven modules | PASS | `assets/site/js/engine/` (dimension, environment, motion, typography, live-data, performance, compliance) |
| 08.02-08.05 Semantic HTML, fluid layout, feature detection, UTF-8 | PASS (lab) | no-JS check, no horizontal overflow at 320-1920 |
| 09.01 Mobile first | PASS (lab) | 7 widths; game tested at 390x844 with touch |
| 09.02 Cross-browser | NOT_TESTED | Only Chromium tested. Firefox and Safari/WebKit still needed |
| 09.03 Responsive images | PASS | SVG/vector art; OG image only raster |
| 10.01 Field Core Web Vitals | NOT_TESTED | No field traffic yet. Monitor after release |
| 10.02 Budgets | PASS (lab) | Mobile: initial gzip 24-36 KB, JS 26-40 KB raw, total 95-107 KB per page. The game's 3D files (about 1.4 MB code plus models and music) load only after the player presses Play (user-initiated) |
| 10.03-10.04 Media and caching | PASS (lab) | Fonts immutable; HTML 60 s; game code and media 1 day + revalidate (not fingerprinted yet) |
| 10.05 Profiling | PASS (lab, limited) | Game frame time recorded on software WebGL only; real GPU profiling NOT_TESTED |
| 11.01-11.06 Live data | PASS (lab) | Board: live/loading/error/offline/retry/429 states with intercepted responses |
| 11.07 Auth for private data | NOT_APPLICABLE | No private data. The owner check only gates a game extra |
| 11.08 Real source tested | NOT_TESTED | Live board worker not reachable from the lab network |
| 12.01-12.05 SEO | PASS (lab) | Per-route titles, descriptions, canonicals, OG/Twitter, robots, sitemap, JSON-LD |
| 12.02 Per-route social image | FAIL (minor) | One shared OG image for all routes; titles and descriptions are per route |
| 12.06 Video | NOT_APPLICABLE | No video |
| 12.07 Search Console / Bing | NOT_TESTED | Needs owner sign-in |
| 12.08 AI discovery | PASS | Plain-language content and structured data |
| 13.01-13.03 WCAG 2.2 AA | PASS (automated only) | axe 0 serious/critical; 44 px targets; reflow at 320 |
| 13.04 Manual a11y | NOT_TESTED | No manual keyboard or screen reader pass yet |
| 14.01-14.03 Threat model, HTTPS/HSTS, validation | PASS (lab) | `docs/security.md`; HSTS header; board input checked client side, worker validates server side (worker not changed here) |
| 14.04 Auth | PASS (lab) | Owner-only Google sign-in checked server side; `tests/owner.test.mjs` 11/11, city boss checks. Live Google sign-in NOT_TESTED until the owner creates the OAuth client |
| 14.05 Pinned deps | PASS | three r160 and PeerJS 1.5.5 vendored; no npm runtime deps |
| 14.06 Domains and accounts | NOT_TESTED | Cloudflare account settings not inspected |
| 15.01-15.02 Privacy, terms, help | PASS | `/privacy/`, `/terms/`, `/parents/` |
| 15.03-15.04 Revenue, funnels | NOT_APPLICABLE | No sales, ads or accounts on this kids' site |
| 16.01-16.04 Ops, recovery | PASS (docs) / NOT_TESTED (monitoring) | `docs/operations.md` rollback; no uptime monitor |
| 17.01-17.04 Process, evidence, statuses | PASS | This ledger, tests, results |
| 17.05 Release gate | BLOCKED | NOT_TESTED items remain; needs owner exception to release |
| 17.06 Enforced deploy gate | EXCEPTION NEEDED | Direct-upload Pages project cannot enforce checks; manual gated procedure in `docs/operations.md` |
| 17.07 Release receipt | NOT_TESTED | Written at deploy in `release-history.md` |
| 18.x Fleet work | NOT_APPLICABLE here | Other sites are handled by other agents |
| 19.01 Required docs | PASS | `WEB-STANDARD.md`, `docs/*`, tests, this ledger |
| 19.02 Legal/error pages styled | PASS (lab) | privacy, terms, 404 use the same header, footer and wallpapers |
| 19.03 Game-specific tests | PASS (lab) | `tests/city.test.mjs` 29/29: boot, world, fight-back, health/nuggets, dog ride, car, touch controls, super bonk, ground pound, secret locked for others, forged ticket refused, owner boss mode, chicken hits, CSP, page errors |
| 19.04 Honest about the V3 sample | PASS | This ledger lists what is not proven |

## Release exception request (owner decision)

UWS-17.05 blocks release while controls are NOT_TESTED. The owner can approve a limited exception to publish now, with these
items checked right after release from a real browser: live site loads on a phone and a PC, board API live, Firefox and
Safari check, and a Lighthouse run. Until that approval and those checks, this site must not be called fully V3 compliant.
