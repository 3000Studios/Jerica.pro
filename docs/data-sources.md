# Data source registry (UWS-11.01)

## Gamer Board API (mutable, live)

- **Base URL**: `https://jerica-board.mr-jwswain.workers.dev` (one constant, `BOARD_API`, in `assets/site/js/board.js`). Cross-origin; CORS must allow `https://jerica.pro`. Not verified from this repo.
- **Owner**: 3000 Studios (moderation by a grown-up).
- **Endpoints used** (no others):
  - `GET /api/board` → `{ ok, entries: [{ id, gamertag, platform, game, ts }] }` (approved tags only)
  - `POST /api/submit` JSON `{ gamertag, platform, game }` → `{ ok: true, pending: true }` or `{ ok: false, error }`; `429` when sent faster than once per 45 s per IP
  - `POST /api/report` JSON `{ id }`
- **Data classification**: public, user-chosen gamertag + platform + game. No names, ages, places or contact details accepted (client check `^[A-Za-z0-9][A-Za-z0-9 _.\-]{2,15}$` and blocklist http, www., .com, @, discord, snap, insta, tiktok). The server uses the network address briefly for rate limiting.
- **Cadence**: poll every 60 s while the tab is visible; refresh on return to the tab; exponential backoff with jitter (5 s → 120 s) on errors; 8 s timeout.
- **Client states** (`engine/live-data.js`): Loading → "Live · updated <time>" (time of the last successful fetch) / "Can't reach the board right now" + Retry / "Offline". Last good list is kept and labelled with its time when a later refresh fails. Never shows fake or placeholder entries; entries failing validation are dropped.
- **Tests**: `tests/site.test.mjs` intercepts the API (success with 2 test-only fixture entries, 500, network failure, offline, 429, report). No live API call is made by tests. Live production behaviour is NOT_TESTED here.

## PeerJS signaling (game multiplayer, owned by the game build)

- Free public PeerJS server `0.peerjs.com` (HTTPS + WSS), used only to connect two browsers; game data is peer-to-peer. Allowed in CSP `connect-src`. Blocked in site tests.

## Browser storage (localStorage, this device only; no cookies)

| Key | Written by | Values | Purpose |
|---|---|---|---|
| `jp.sound` | site header | `on` / `off` (default off) | branded sound effects |
| `jp.motion` | site header | `full` / `reduced` (unset = follow OS) | animation preference |
| `jcity.radio.idx` | game | number | current radio song |
| `jcity.radio.muted` | game | boolean | radio muted |
| `jcity.voices` | game | setting | character voices setting |
| `jcity.bonk` | game | number | best score |
| `jcity.owner` | game, owner only | signed ticket | owner pass from `/api/owner/session`: role and expiry only, no email; 12 h |

## Static content

Copy, legal pages and design are versioned in git and published on change; they do not pretend to be live.

## Owner check API (`/api/owner/*`, Cloudflare Pages Function)

- `GET /api/owner/config`: public Google client id and the public half of the ticket signing key. No email.
- `POST /api/owner/session`: takes a Google ID token and the nonce the browser made. The function checks the token with
  Google's published keys (signature, issuer, audience, expiry, nonce, verified email) and compares the email with the
  `OWNER_EMAIL` secret. The email is not stored or logged. Only the owner gets a ticket.
- `POST /api/owner/bind`: swaps the owner's session ticket for a 3 h ticket tied to one multiplayer player id, so the match
  host can check it.
- Secrets live only in Cloudflare (`OWNER_EMAIL`, `OWNER_SIGNING_KEY`, `GOOGLE_CLIENT_ID`), never in the repo.
