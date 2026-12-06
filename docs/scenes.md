# Scene and asset manifest (UWS-03.01, UWS-03.05)

All artwork is original, authored in this repo (Canvas 2D code, inline SVG, CSS gradients). No stock art, no third-party media.
Canvas scenes live in `assets/site/js/scenes/` and are run by `engine/environment.js`: DPR capped (1.5, or 1 on the low tier),
30 fps cap via `requestAnimationFrame`, paused when offscreen (IntersectionObserver) or the tab is hidden, one static frame
under reduced motion. Each surface has a static CSS gradient fallback for no-JS.

## Page backgrounds

| Route | Scene file | Composition | Pointer/touch response | Fallback |
|---|---|---|---|---|
| `/` | `skyline.js` | 3 parallax layers of cartoon buildings, flickering windows, moon glow, cars with headlights on the boulevard | layers parallax, moon follows pointer | purple night gradient |
| `/how-to-play/` | `buttons.js` | floating controller face buttons (A/B/X/Y) and W/A/S/D keycaps drifting upward | buttons drift away from the pointer | teal gradient |
| `/board/` | `trophies.js` | stage spotlight rays, falling confetti, twinkling stars | ray origin follows pointer | magenta stage gradient |
| `/parents/` | `clouds.js` | calm sky, puffy clouds in 3 depths, flapping birds, sun | sun leans toward pointer, clouds parallax | blue sky gradient |
| `/privacy/` | `bubbles.js` | rising glass bubbles, some carrying a padlock | bubbles move away from pointer | sea-teal gradient |
| `/terms/` | `planes.js` | ruled-paper lines, paper airplanes with dotted trails | flight line tilts with pointer height | violet gradient |
| 404 | `balloons.js` | balloons floating away with strings | balloons nudged by pointer | dusk gradient |

## Shared surfaces

| Surface | Scene | Notes |
|---|---|---|
| Header bar | `neon-road.js` | neon traffic streaks + headlight glow following the pointer |
| Footer | `fireflies.js` | swaying grass and fireflies drifting toward the pointer; footer slides in when it enters view |
| Drawer | `starfield.js` | parallax starfield with an occasional comet |

## Cards (CSS scenes in `site.css`, `.scene-*`, plus an inline SVG illustration each)

| Card | Class | Composition |
|---|---|---|
| Play the City | `scene-road` | sunset sky, skyline band, moving lane stripes, cartoon car |
| How to Play | `scene-pad` | dotted grid with drifting glows, white controller |
| Gamer Board | `scene-trophy` | rotating sunburst rays, trophy with star |
| For Grown-ups | `scene-shield` | drifting clouds in blue sky, check shield |
| No accounts | `scene-noaccount` | sliding diagonal stripes, crossed-out person |
| No ads | `scene-noads` | green glows, crossed-out megaphone |
| No tracking | `scene-notrack` | sonar rings, crossed-out eye |
| No chat | `scene-nochat` | sunset bubbles, crossed-out speech bubble |
| Direct multiplayer | `scene-p2p` | two glowing screens with data packets moving between them |
| Checked board | `scene-moderated` | rotating rainbow cone, check badge |

Cards tilt toward the pointer and show a pointer-following specular highlight on fine pointers (`engine/dimension.js`),
and press down on tap/click.

## Raster assets

| File | Size | Made with | Alt / use |
|---|---|---|---|
| `assets/site/og.png` | 1200×630 | Playwright screenshot of an original HTML/SVG layout (skyline + J badge + title) | "Jerica's City: a bright cartoon city skyline with a big yellow J badge" (og/twitter alt) |
| `apple-touch-icon.png` | 180×180 | Playwright render of the J badge | app icon |
| `assets/site/icon-192.png`, `icon-512.png` | 192, 512 | same | manifest icons |
| `favicon.svg` | vector | hand-written SVG | site icon |

Fonts: Baloo 2 and Nunito from @fontsource 5.3.0 (SIL OFL 1.1), latin subset only.
