# Budgets and SLOs (UWS-10, UWS-16)

## Page weight budgets (per page, initial load, mobile)

| Budget | Limit | How measured |
|---|---|---|
| Site JS | ≤ 100 KB uncompressed | sum of same-origin JS responses at 390 px |
| HTML + CSS + JS | ≤ 200 KB compressed | gzip estimate of those responses |
| Total transfer incl. fonts and images | ≤ 750 KB compressed | gzip estimate (fonts/PNG counted as served) |
| Each wallpaper scene | ~3 KB JS | file size |

Measured values are written by `tests/site.test.mjs` to `tests/results/site-results.json` (`summary.weights`).

## Measured on 2026-12-03 (local server, Chromium, 390 px)

| Page | JS (raw bytes) | HTML+CSS+JS (gzip bytes) | Total (gzip bytes) | Total (raw bytes) | Result |
|---|---|---|---|---|---|
| home | 26,965 | 25,921 | 96,533 | 162,380 | PASS |
| how-to-play | 26,175 | 25,959 | 96,571 | 167,100 | PASS |
| board | 36,749 | 29,505 | 100,117 | 170,591 | PASS |
| parents | 26,028 | 25,876 | 96,488 | 161,888 | PASS |
| privacy | 25,741 | 24,908 | 95,520 | 156,230 | PASS |
| terms | 25,846 | 24,678 | 95,290 | 155,693 | PASS |
| 404 | 25,728 | 23,961 | 94,573 | 153,547 | PASS |

`/city/` (game build) at page load: 40,399 B JS raw, 106,648 B total gzip; game assets loaded later (3D model, music) are user-initiated and not counted.
Gzip is an estimate made by the test (Cloudflare serves Brotli/gzip); the local server sends uncompressed bytes.

## Runtime

- Wallpapers: 30 fps cap, DPR ≤ 1.5 (≤ 1 on low tier: ≤ 2 GB memory, ≤ 2 cores, Save-Data, or > 12 long tasks), paused offscreen/hidden.
- Core Web Vitals targets (field, p75): LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. Field data: unknown (no analytics by design). Lighthouse: NOT_TESTED.

## Availability

Static hosting on Cloudflare Pages. No uptime SLO measured from this repo. Gamer Board availability depends on the Worker API and is shown truthfully on the page.
