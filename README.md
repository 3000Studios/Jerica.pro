> STUB — NOT YET PLAYABLE: Jerica's City scaffold, ported from Jadon's City (3000Studios/jadon.pro). The game code is not yet ported and this site is not yet a playable game. Deploy: Cloudflare Pages project `jerica-pro` (https://jerica-pro.pages.dev), git-connected, auto-deploy ON — every push to `main` triggers a production deployment. Custom domain jerica.pro is NOT yet attached (do not attach until the scaffold is verified and the first deploy is confirmed).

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

## Deploy route: Cloudflare Pages `jerica-pro` (git-connected, auto-deploy ON)

Cloudflare Pages project **`jerica-pro`** (https://jerica-pro.pages.dev), created 2026-12-06, git-connected to `3000Studios/Jerica.pro`, production branch `main`, auto-deploy ON — every push to `main` triggers a production deployment. No build command; repo root is served as a static site. Custom domain `jerica.pro` is NOT yet attached to this project (do not attach until the scaffold is verified and the first deploy is confirmed); jerica.pro still serves the previous aquarium site until then. Jadon's project `jaden-pro` is a separate manual `wrangler pages deploy` direct-upload project with no CI — do NOT deploy this repo to `jaden-pro` (that would overwrite Jadon's live site).


## Docs

`docs/routes.md`, `identity.md`, `scenes.md`, `data-sources.md`, `seo.md`, `security.md`, `operations.md`,
`budgets.md`, `release-history.md`.
