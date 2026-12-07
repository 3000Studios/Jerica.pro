# District 5 — Rainbow Residential Estates

**Status: PLAYABLE (JC-BUILD T5, 2026-12-07)** — live at `/game/`: the city's rainbow neighbourhood north of Diamond Downtown with eight colourful houses along Rainbow Row, a playground park, street lamps, one enterable interior (Nova's house), and a resident mission giver (Neighbor Nova). Districts 6–12 still planned.

District 5 of Jerica's City (V12). First playable version live 2026-12-07: District 1's north–south street crosses Rainbow Row at the district entrance sign — that crossing is the road connection. Every house wears its own rainbow colour, with a pitched roof, a garden fence, flowers and a mailbox.

## What's here

- **Rainbow Row** — the neighbourhood street, with a rainbow-dashed centre line and lamps that brighten at night.
- **Eight rainbow houses** — Rose Cottage, Tangerine House, Sunny Villa, Mint House, Sky House, Lilac Lodge, Blossom House, and Nova's house; each with its own colour scheme, door and windows on the street face.
- **Nova's house** — enterable interior: living room (rug, sofa, TV) and kitchenette, with Neighbor Nova at home inside and a cupcake-delivery mission.
- **Rainbow Park** — a small playground at the east end: a slide, a swing set, a bench and a tree.

## Notes

- Built with the District 1 patterns (see `docs/CONNECTED-CITIES.md`): one
  collision source of truth, door gaps with no collider in them, signs at eye
  level on the face the player actually sees.
- District 5 is built by `game/district5.js`; its colliders and layout data
  are unit-tested in `tests/world2.test.mjs`.
