# Release history (UWS-17.07)

| Date (UTC) | Commit | Deployment ID / URL | Policy | Tests (pass/fail) | Reviewer | Rollback reference | Notes |
|---|---|---|---|---|---|---|---|
| 2026-12-07 | (this commit) | https://jerica-pro.pages.dev | CSP unchanged (static `_headers`) | Boot smoke PASS — 225 frames pumped via the real game-page.js ?play=1 boot path; save/audio/graphics/dad/webs/climb/puppy/apartment/shop/customize/phone subsystems live; negative test (missing #hudBtn) correctly FAILS | Muse build desk (Train 0) | Cloudflare Pages rollback to previous deployment | Train 0: ported the boot-smoke gate (tools/boot-smoke.mjs + tools/boot-smoke-hooks.mjs) from Jadon's City; gate created, no game code changed |
