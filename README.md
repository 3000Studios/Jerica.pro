# jerica.pro — Jerica's City

Jerica's City is a free cartoon city game for kids that runs in the browser, plus a small static site around it:
home, How to Play, the Gamer Board (moderated gamertag list), For Grown-ups, Privacy, Terms and a 404 page.
The site follows the 3000 Studios web standard UWS-4.0 / Living Web Engine V3.0 (pinned in `WEB-STANDARD.md`).

**The game is playable now** at [`/game/`](https://jerica-pro.pages.dev/game/) — walk Diamond Downtown
(District 1) as Jerica: the Crystal Café and her Apartment interiors, the shop and dress-up, DAD's
visits, blue webs and the Sky Climb, the puppy, the phone menu, and the 3000 Studios radio.
`/city/` is a hub page (links and status for the whole city), not the game itself.
Districts 2–12, missions, vehicles and multiplayer are still being built and are marked as such in-game.

- No accounts, ads, analytics, trackers, cookies, third-party scripts or third-party fonts.
  (Game media is hosted on the project's own media bucket; see `MEDIA-SOURCES.md`.)
- The save lives on the player's device only, under the localStorage key `jericas-city-save-v1`.
- Site pages are static HTML with local stylesheets and small ES modules (`assets/site/js/`,
  `assets/jerica/`). The game lives in `game/` and imports three.js by absolute path from `lib/`
  (no inline import maps — the CSP in `_headers` blocks them).

## Run locally

Node 22, no install needed:

```sh
node tools/serve.mjs 8080      # http://127.0.0.1:8080/  (applies _headers, 404.html, Pages-style redirects)
```

## Tools

```sh
node tools/boot-smoke.mjs      # RELEASE GATE: boots the real /game/ path headlessly; must PASS before any push
node tools/csp.mjs             # hash every inline <script> and rewrite the CSP line in _headers
node tools/csp.mjs --check     # verify the CSP line is not stale
node tools/serve.mjs           # local dev server (above)
node --test tests/hud-mode.test.mjs   # HUD mode + day-cycle unit tests
```

There is **no partials tool in this repo**: pages carry their header/footer markup inline
(there are no partial markers to expand), so editing a shared header/footer means editing the pages.
Run `node tools/csp.mjs` after editing any inline script (JSON-LD, import maps, the game-opener watchdog).

## Deploy route: Cloudflare Pages `jerica-pro` (git-connected, auto-deploy ON)

Cloudflare Pages project **`jerica-pro`** (https://jerica-pro.pages.dev), created 2026-12-06, git-connected to `3000Studios/Jerica.pro`, production branch `main`, auto-deploy ON — every push to `main` triggers a production deployment. No build command; repo root is served as a static site. The custom domain **jerica.pro IS attached** to this project and serves this City site. Jadon's project `jaden-pro` is a separate manual `wrangler pages deploy` direct-upload project with no CI — do NOT deploy this repo to `jaden-pro` (that would overwrite Jadon's live site).

## Sister Cities

Jerica's City is part of the Connected Cities family — see `docs/CONNECTED-CITIES.md`.
Footer links ("Visit the other cities") point to Jadon's City (https://jadon.pro) and
Dad Town (https://3000studios.space). The link list lives in one place per site shell:
`SISTER_CITIES` in `assets/jerica/site.js` and in `assets/site/js/site.js`.

## Docs

`docs/routes.md`, `identity.md`, `scenes.md`, `data-sources.md`, `seo.md`, `security.md`, `operations.md`,
`budgets.md`, `release-history.md`, `CONNECTED-CITIES.md`.
