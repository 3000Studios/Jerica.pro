> STUB — NOT YET PLAYABLE: Jerica's City scaffold, ported from Jadon's City (3000Studios/jadon.pro). The game code is not yet ported and this site is not yet a playable game. Pushing to this repo does NOT change live jerica.pro — the Jerica deploy route is UNKNOWN (no Pages project exists yet).

# jerica.pro — Jerica's City

Jerica's City is a free cartoon city game for kids that runs in the browser, plus a small static site around it:
home, How to Play, the Gamer Board (moderated gamertag list), For Grown-ups, Privacy, Terms and a 404 page.
The site follows the 3000 Studios web standard UWS-4.0 / Living Web Engine V3.0 (pinned in `WEB-STANDARD.md`).

- No accounts, ads, analytics, trackers, cookies, third-party scripts or third-party fonts.
- Static HTML, one stylesheet (`assets/site/css/site.css`), small ES modules (`assets/site/js/`).
- The game page `/city/` and the folders `lib/`, `assets/city/`, `assets/models/` belong to the game build.

## Run locally

Node 22, no install needed:

```sh
node tools/serve.mjs 8080      # http://127.0.0.1:8080/  (applies _headers, 404.html, Pages-style redirects)
```

## Shared header/footer and CSP

```sh
node tools/partials.mjs        # copy tools/partials/header.html + footer.html into every page, set aria-current
node tools/csp.mjs             # hash every inline <script> and rewrite the CSP line in _headers
node tools/partials.mjs --check && node tools/csp.mjs --check   # verify nothing is stale
```

Run both after editing any page, the partials, or an inline script (JSON-LD, import maps).

## Test

See `tests/README.md`. Short version:

```sh
CHROME_PATH=/path/to/chrome AXE_CORE_PATH=/path/to/axe-core/axe.min.js node tests/site.test.mjs
```

Results go to `tests/results/site-results.json` (screenshots are git-ignored).

## Deploy route: UNKNOWN (STUB)

> STUB — NOT YET PLAYABLE / NOT DEPLOYED: there is no Cloudflare Pages project for Jerica.pro yet and no deploy route exists. Jadon's project `jaden-pro` is a manual `wrangler pages deploy` direct-upload project with no CI; do NOT deploy this repo to `jaden-pro` (that would overwrite Jadon's live site). Pushing to this repo does NOT change live jerica.pro. Do not run any deploy command until a Jerica Pages project (or other deploy route) is created and recorded here.


## Docs

`docs/routes.md`, `identity.md`, `scenes.md`, `data-sources.md`, `seo.md`, `security.md`, `operations.md`,
`budgets.md`, `release-history.md`.
