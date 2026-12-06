# Route inventory (UWS-02.01, UWS-19.01)

| Route | File | Purpose | Indexable | Wallpaper scene | Owner |
|---|---|---|---|---|---|
| `/` | `index.html` | Home: hero, Play button, cards to the main sections | yes | `skyline` | site shell |
| `/city/` | `city/index.html` | The game | yes | (game page) | game build |
| `/how-to-play/` | `how-to-play/index.html` | Controls for keyboard+mouse, Xbox controller, touch; health and fun facts | yes | `buttons` | site shell |
| `/board/` | `board/index.html` | Gamer Board: moderated gamertag list + submit form | yes | `trophies` | site shell |
| `/parents/` | `parents/index.html` | For Grown-ups: safety and data facts | yes | `clouds` | site shell |
| `/privacy/` | `privacy/index.html` | Privacy policy (dated 2026-12-02) | yes | `bubbles` | site shell |
| `/terms/` | `terms/index.html` | Terms of use (dated 2026-12-02) | yes | `planes` | site shell |
| `/the-city/` | `the-city/index.html` | The City: districts, vehicle roster, characters (Grumble, Funny Five, Baron von Bubbles), outfits showcase | yes | `skyline` | site shell |
| `/radio/` | `radio/index.html` | City Radio: 3000 FM Boss Beats, Cruise Mix, City Talk 101; radio controls | yes | `starfield` | site shell |
| `/blog/` | `blog/index.html` | Jerica's Adventure Log: auto-written posts from the localStorage journal (assets/site/js/blog.js + jericalog.js) | yes | `trophies` | site shell |
| any missing URL | `404.html` | Friendly "page floated away" with links home; served with HTTP 404 | no (`noindex`) | `balloons` | site shell |

Primary navigation (header and drawer): Home, Play (`/city/`), How to Play, Gamer Board, Grown-ups.
Footer: Play the City, How to Play, Gamer Board, Safety info (`/parents/`), Privacy, Terms, "Made by 3000 Studios" (https://3000studios.space).

Every navigation item is a real page (no anchor navigation). The only in-page link is the "Skip to content" link.

Hosting behaviour (Cloudflare Pages, mirrored by `tools/serve.mjs`): `/board` 308 to `/board/`, `/x/index.html` 308 to `/x/`,
`/404.html` 308 to `/404`, unknown paths return `404.html` with status 404.
