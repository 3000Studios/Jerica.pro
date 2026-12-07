# District 1 — Diamond Downtown

**Status: PLAYABLE SLICE (JC-P3-01, 2026-12-06)** — live at `/game/`: Jerica on foot, third-person camera, streets, skyline, and the Crystal Café interior. Districts 2–12 still planned.

District 1 of Jerica's City (V12). First playable slice live 2026-12-06: procedural terrain, plaza and streets, 9 exterior buildings + Jerica Tower, and one enterable interior (the Crystal Café). No missions, shops, vehicles or multiplayer yet.

## Planned contents (per the V12 spec)

- Skyscrapers
- Luxury hotels
- Boutiques
- Rooftop gardens

## Notes

- District 1 is the first playable slice target (see `ARCHITECTURE-PLAN.md` §5):
  character + movement + camera + terrain + District 1 + one interior.
- Districts 2–12 are listed as "planned" in `jerica/city.json`. Their names and
  contents are not yet specified.
- The city world is procedural-first, following the jadon.pro pattern
  (`jadon-world.js`, `city-car.js`, `city-tex.js`): geometry is generated in code,
  not loaded from model files.
