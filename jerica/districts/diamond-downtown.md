# District 1 — Diamond Downtown

**Status: STUB — NOT YET PLAYABLE**

District 1 of Jerica's City (V12). This document is a design stub only: no geometry,
no buildings, no missions and no playable content exist for this district yet.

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
