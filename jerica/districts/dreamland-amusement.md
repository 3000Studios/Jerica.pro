# District 4 — Dreamland Amusement Park

**Status: PLAYABLE (JC-BUILD T5, 2026-12-07)** — live at `/game/`: the city fairground west of Diamond Downtown with a turning ferris wheel, a carousel, fairground stalls, string lights, one enterable interior (the Arcade, with a playable Balloon Pop cabinet), and a mission giver (Fifi). Districts 6–12 still planned.

District 4 of Jerica's City (V12). First playable version live 2026-12-07: District 1's east–west street runs straight under the Dreamland entrance arch to the Midway — that street is the road connection. The ferris wheel and carousel really turn, and the string lights brighten as the day cycle rolls into night.

## What's here

- **The entrance arch** — over the street at the district edge, sign facing the arriving player.
- **The ferris wheel** — eight cabins that stay upright as the wheel turns; a fence ring lets you watch without ever clipping the moving parts.
- **The carousel** — six horses riding a spinning platform, fenced the same way.
- **Fairground stalls** — games, prizes and popcorn along the Midway.
- **The Arcade** — enterable interior: three cabinets and a prize counter. The middle cabinet runs **Balloon Pop**: 20 seconds of tap-the-balloon, one coin per pop, best score saved.
- **Fifi** — the fairground host, standing by the wheel fence with a lost-balloons mission.

## Notes

- Built with the District 1 patterns (see `docs/CONNECTED-CITIES.md`): one
  collision source of truth, door gaps with no collider in them, signs at eye
  level on the face the player actually sees. Animated structures follow the
  T5 convention there: shared materials, transforms only, no per-frame
  allocations.
- District 4 is built by `game/district4.js`; its colliders and layout data
  are unit-tested in `tests/world2.test.mjs`.
