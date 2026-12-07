# District 3 — Starlight Beach

**Status: PLAYABLE (JC-BUILD T3, 2026-12-07)** — live at `/game/`: the city shoreline south of Diamond Downtown with a boardwalk, sand, animated water, a walkable pier, beach props, one enterable interior (the Starlight Snack Shack), and a mission giver (Sandy). Districts 4–12 still planned.

District 3 of Jerica's City (V12). First playable version live 2026-12-07: District 1's north–south street runs straight down to the boardwalk — that street is the road connection. The water's colour swells gently and the foam line breathes, and the low sun from the day cycle glints off it at sunset.

## What's here

- **The boardwalk** — two plank runs (the street crosses between them) with ice-cream stalls and the Starlight Beach entrance sign.
- **The sand** — umbrellas, towels, beach balls, and a lifeguard stand.
- **Starlight Pier** — walk it end to end; rails keep you on the deck, and the shoreline is look-don't-swim everywhere else.
- **Starlight Snack Shack** — enterable interior: counter, tables, and a menu board, with its door on the boardwalk side.
- **Sandy** — the beach keeper, standing by the boardwalk with a shell-sweep mission.

## Notes

- Built with the District 1 patterns (see `docs/CONNECTED-CITIES.md`): one
  collision source of truth, door gaps with no collider in them, signs at eye
  level on the face the player actually sees.
- District 3 is built by `game/district3.js`; its colliders and layout data
  are unit-tested in `tests/expansion.test.mjs`.
