# District 2 — Crystal Shopping District

**Status: PLAYABLE (JC-BUILD T3, 2026-12-07)** — live at `/game/`: a shopping street east of Diamond Downtown with ten storefronts, two enterable shop interiors (the Boutique and the Toy Shop), a market square, and a mission giver (Marla). Districts 4–12 still planned.

District 2 of Jerica's City (V12). First playable version live 2026-12-07: Crystal Lane runs north–south and joins District 1's east–west street at the crossing — that junction is the road connection between the districts. Procedural storefronts line both sides of the lane under pink/crystal signage.

## What's here

- **Crystal Lane** — the shopping street: asphalt, sidewalks, pink lane dashes, lamps, and the district entrance sign.
- **Storefronts** — Crystal Market, Sweets & Bakery, Pet Palace, Book Nook, Flower Shop, Shoe Box, Gem & Jewel, Music Store, Candy Corner, Hat House (exteriors).
- **The Boutique** — enterable interior: clothing racks, counter, and a fitting room whose prompt opens Dress-Up, so you can change Jerica's outfit right in the shop.
- **The Toy Shop** — enterable interior: shelves of toys, a play table, and a very large teddy.
- **Crystal Market Square** — four market stalls at the south end of the lane; Marla the market keeper stands here with a delivery mission.

## Notes

- Built with the District 1 patterns (see `docs/CONNECTED-CITIES.md`): one
  collision source of truth, door gaps with no collider in them, signs at eye
  level on the face the player actually sees.
- District 2 is built by `game/district2.js`; its colliders and layout data
  are unit-tested in `tests/expansion.test.mjs`.
