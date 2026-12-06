# Jerica's City — Operations

**Status: STUB — NOT YET PLAYABLE. This document describes the intended operations
process for Jerica's City (V12). The deploy route is UNKNOWN — see below.**

## Deploy route: UNKNOWN

- **No Cloudflare Pages project exists for jerica.pro yet.** Pushing files to this
  repo does NOT change the live site at jerica.pro.
- The live site currently serves the aquarium / fluid-toy experience; it is NOT
  served from this repo.
- Jadon's precedent: Cloudflare Pages direct-upload project `jaden-pro`
  (note the spelling), deployed manually with
  `npx wrangler pages deploy <dist> --project-name jaden-pro --branch main`
  after copying the repo to a temp `dist` without `.git`, `tests`, `docs`,
  `tools`, `server`, `functions`, `README.md`, `WEB-STANDARD.md`, `.gitignore`
  (keeping `_headers` and `_routes.json`). See `jadon.pro/docs/operations.md`.
- **Do not copy Jadon's project name.** Jerica's Pages project must be named
  deliberately and recorded here the day it is created.

## $0 rule

- $0.00 unauthorized incremental spending. Free tier / local / existing
  infrastructure only. No paid APIs, hosting or subscriptions.
- Never renew or purchase a paid service automatically.

## Release process (manual verification, no CI)

There is no CI in this repo (no `.github/workflows`), same as jadon.pro.
Releases are gated manually, following Jadon's compensating control
(`docs/operations.md` UWS-17.06 in jadon.pro):

1. Clean checkout of `main`.
2. Run the available `--check` tools and the full test run (once `tests/` exists).
3. Independent review of the change.
4. Manual deploy (once a deploy route exists) + verify live with a fresh check.
5. Record a release receipt — do NOT repeat Jadon's empty release-history table.

**Never trust "committed" as "live."** Jadon's ads.txt was in the repo and live-404
until a manual re-deploy; verify live after every change.

## Template

This document mirrors `jadon.pro/docs/operations.md` — that file is the template
for the full operations doc (headers/CSP, routes, secrets, monitoring) once the
Jerica deploy route exists. Until then, the sections that depend on a live deploy
(secrets, `_headers`, `_routes.json`, monitoring) are intentionally absent here.

## Monitoring

None set up from this repo. No uptime SLO. (Same starting position as jadon.pro.)
