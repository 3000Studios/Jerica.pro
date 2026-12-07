# Operations: deploy, rollback, maintenance (UWS-16, UWS-17)

## Hosting

## Deploy route: Cloudflare Pages `jerica-pro` (git-connected, auto-deploy ON)

Cloudflare Pages project **`jerica-pro`** (https://jerica-pro.pages.dev), created 2026-12-06, git-connected to `3000Studios/Jerica.pro`, production branch `main`, auto-deploy ON — every push to `main` triggers a production deployment. No build command; repo root is served as a static site. Custom domain `jerica.pro` IS attached to this project and serves this City site (verified live). Jadon's project `jaden-pro` is a separate manual `wrangler pages deploy` direct-upload project with no CI — do NOT deploy this repo to `jaden-pro` (that would overwrite Jadon's live site).

## Release procedure (manual, gated)

1. Start from a clean checkout of `main` at the exact commit to release (`git status` clean, `git log -1` recorded).
2. `node tools/csp.mjs --check` (this repo has no partials tool — headers/footers are inline in the pages).
3. **Boot-smoke gate (mandatory): `node tools/boot-smoke.mjs` must PASS** — it boots the real `/game/` path headlessly and pumps 150+ frames. Never push on a failing or unrun gate.
4. `node --test tests/hud-mode.test.mjs`; all exit 0. `node --check` every JS file you touched.
4. Independent review of the results (UWS-01.04).
5. DEPLOY — AUTOMATIC: pushing to `main` triggers a production deployment of the `jerica-pro` Pages project (git-connected, auto-deploy ON). No manual deploy command; never deploy this repo to Jadon's `jaden-pro` project.
6. Post-deploy smoke check on https://jerica-pro.pages.dev/ and https://jerica.pro/: every route loads, security headers present, Gamer Board status reaches "Live" or shows a truthful error.
7. Add a row to `docs/release-history.md` (date, commit, deployment URL/ID, test summary, reviewer, rollback reference).

## Rollback

Cloudflare dashboard → Pages → **jerica-pro** → Deployments → choose the previous good deployment → **Rollback**.
Then record the incident and the rollback in `release-history.md` and re-verify the site.

## UWS-17.06 limitation (recorded)

The `jerica-pro` project is git-connected with auto-deploy ON, so any push to `main` deploys immediately — there is no provider-side required-checks gate on the deploy itself. Compensating control: GitHub branch protection on `main` (to be configured — required reviews / status checks) plus the manual procedure above (clean checkout of `main`, `--check` tools, full test run, independent review, release receipt). Releases stay manual-gated at the repo level until an enforced gate exists.

## Maintenance

- After adding or editing an inline script (JSON-LD, import map, watchdog): `node tools/csp.mjs`.
- After any game change: `node tools/boot-smoke.mjs` must PASS before pushing.
- Font files are immutable-cached: rename the file if its contents ever change.
- Site CSS/JS are not fingerprinted (5-minute cache + revalidate).
- Monitoring/uptime checks: none set up from this repo (NOT_TESTED).
