# SEO and indexability inventory (UWS-12)

| Route | Title | Canonical | Robots | Structured data |
|---|---|---|---|---|
| `/` | Jerica's City \| A free cartoon city game for kids | https://jerica.pro/ | index, follow | WebSite (JSON-LD, publisher 3000 Studios) |
| `/city/` | (game build) | https://jerica.pro/city/ | (game build) | VideoGame (game build) |
| `/how-to-play/` | How to Play Jerica's City \| Keyboard, controller and touch controls | https://jerica.pro/how-to-play/ | index, follow | none |
| `/board/` | Gamer Board \| Jerica's City | https://jerica.pro/board/ | index, follow | none |
| `/parents/` | For Grown-ups: safety information \| Jerica's City | https://jerica.pro/parents/ | index, follow | none |
| `/privacy/` | Privacy Policy \| Jerica's City | https://jerica.pro/privacy/ | index, follow | none |
| `/terms/` | Terms of Use \| Jerica's City | https://jerica.pro/terms/ | index, follow | none |
| 404 | Page not found \| Jerica's City | none | noindex, follow | none |

- Every page: unique title and meta description, `lang="en"`, `theme-color`, Open Graph (type, site_name, title, description, url, image 1200×630 + alt) and Twitter `summary_large_image`.
- One shared OG image (`/assets/site/og.png`); route-specific titles/descriptions. Route-specific share images are a possible later improvement.
- `robots.txt`: allow all, sitemap `https://jerica.pro/sitemap.xml`.
- `sitemap.xml`: the 7 indexable routes, lastmod 2026-12-02 (update on substantive change only).
- Icons: `favicon.svg`, `apple-touch-icon.png`, `manifest.webmanifest` (192/512 PNG + SVG).
- Search Console / Bing Webmaster: not set up from this repo (NOT_TESTED).
