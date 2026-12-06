# Security, privacy and accessibility checklist (UWS-13, UWS-14, UWS-15)

## Headers (`_headers`, Cloudflare Pages format; applied locally by `tools/serve.mjs`)

| Header | Value |
|---|---|
| Content-Security-Policy | `default-src 'self'; script-src 'self' <sha256 of each inline script>; connect-src 'self' https://jerica-board.mr-jwswain.workers.dev https://0.peerjs.com wss://0.peerjs.com; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; font-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` |
| Strict-Transport-Security | `max-age=31536000; includeSubDomains` |
| X-Content-Type-Options | `nosniff` |
| Referrer-Policy | `strict-origin-when-cross-origin` |
| Permissions-Policy | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), gamepad=(self), fullscreen=(self), autoplay=(self)` |
| Cross-Origin-Opener-Policy | `same-origin` |
| X-Frame-Options | `DENY` |
| Cache-Control | fonts and `/lib/*`: 1 year immutable; site CSS/JS: 5 min + revalidate; HTML: 60 s + revalidate |

CSP maintenance: `node tools/csp.mjs` rescans all HTML for inline `<script>` blocks (JSON-LD, import maps) and rewrites the
hash list; `--check` fails if stale. No inline `style` attributes or `<style>` blocks (style-src 'self'); dynamic styles
are set through the CSSOM. Note: Cloudflare Pages joins repeated header names with a comma, so each header is set by one rule only.

HSTS `includeSubDomains`: confirm every jerica.pro subdomain serves HTTPS before relying on it (UWS-14.02).

## Owner-only secret (Boss mode)

Threat: a player (or anyone) unlocking the owner's infinite ammo and Chicken Chucker, or faking it in a friend match.

- The button combo only asks for the check; it unlocks nothing by itself.
- Ownership is decided on the server (`server/owner-lib.js`, run by `functions/api/owner/[[route]].js`): a Google ID token
  checked against Google's keys, then the verified email compared with the `OWNER_EMAIL` secret. The email never reaches
  the client code or the repo.
- Sign-in is a full-page redirect to Google (OIDC implicit flow, `response_type=id_token`, random nonce = state kept in
  sessionStorage). No Google script runs on the site; the token is removed from the URL at once.
- The server signs tickets with an ECDSA P-256 key (`OWNER_SIGNING_KEY` secret). Tickets carry role, type and expiry only.
- Multiplayer: the owner sends a 3 h ticket bound to their player id; the host checks the signature with the public key
  before it relays chickens or allows the higher owner damage cap (40 instead of 25). A forged or copied ticket fails.
- Single player: infinite ammo is a local effect gated on a signed ticket. Someone editing their own browser can change
  their own game, which harms no one; the host check keeps matches fair.
- Free plan: Functions run only on `/api/owner/*` (`_routes.json`); everything else stays static.
- Tests: `tests/owner.test.mjs` (11 server cases) and `tests/city.test.mjs` (not-owner, forged ticket, owner).

## Application checklist

- [x] No secrets, keys or credentials in the repo or the frontend (owner check secrets live in Cloudflare only).
- [x] No third-party scripts, fonts, analytics, trackers or cookies.
- [x] All API text rendered with `textContent` (no HTML injection); API entries validated against the allowed platform/game lists.
- [x] Gamer Board client checks (format + link/social blocklist); the server remains the authority (moderation, rate limit). Server-side validation is not in this repo (NOT_TESTED here).
- [x] fetch uses `credentials: 'omit'`, timeouts and abort.
- [x] Only external link: https://3000studios.space (`rel="noopener"`).
- [x] Report action requires confirmation in a modal dialog.
- [x] Data: only localStorage preferences on the device (see `data-sources.md`).

## Accessibility checklist

- [x] One H1 per page, landmarks (header, nav, main, footer), skip link, `lang="en"`.
- [x] Visible focus ring (3 px yellow) on every interactive element; header reappears when it receives focus.
- [x] Nav current page: `aria-current="page"` (set by `tools/partials.mjs`).
- [x] Drawer: `aria-expanded`/`aria-controls`, `role="dialog"` + `aria-modal`, background `inert`, focus trap, Escape, focus restore, scroll lock.
- [x] Toggles use `aria-pressed` with constant names ("Sound effects", "Animations").
- [x] Live board status in a `role="status"` region; text for every state (not color alone).
- [x] Form labels, hints, `aria-invalid` + error text; input kept after recoverable errors.
- [x] Touch targets ≥ 44×44 px for nav, buttons and footer links (tested).
- [x] Reduced motion: OS setting or site toggle stops all animation and freezes wallpapers; forced colors hides decorative layers.
- [x] Custom cursor only on fine pointers with full motion; system cursor never hidden.
- [x] axe-core WCAG 2.0/2.1/2.2 A/AA: 0 serious/critical across all pages and 7 widths (tests).
- [ ] Manual screen reader passes (NVDA, VoiceOver), 200% zoom and real-device checks: NOT_TESTED.
- [ ] Firefox / WebKit / real phones: NOT_TESTED (Chromium only so far).
