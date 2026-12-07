# Connected Cities — the family blueprint

This document describes the **Connected Cities** family so any city in the family can copy the
shared conventions. It is written to be copied: replace the city-specific tokens (name, palette,
hero) and keep the structure, patterns and component contracts.

## The family

| City | URL | Notes |
|---|---|---|
| Jadon's City | https://jadon.pro | The first city; the engine/HUD/save patterns below were proven there. |
| Jerica's City | https://jerica.pro | This repo. Playable at `/game/`; District 1 (Diamond Downtown) open. |
| Dad Town | https://3000studios.space | The 3000 Studios home base. Password-protected, a separate build — link to it, do not try to embed or mirror it. |

Cities link to each other; they do not share saves, accounts or code deployments. Each city is
its own repo and its own deploy.

## Shared conventions (copy these)

- **Engine family**: browser WebGL city (three.js), third-person character, orbit camera,
  unified keyboard + mouse + touch + gamepad input, procedural buildings/characters where
  possible, media slots with procedural fallbacks.
- **Controls family**: WASD move · mouse look (click to capture) · Space jump · Shift sprint ·
  Tab phone/menu · U cycles HUD modes · Esc opens the pause/help panel · touch stick + buttons
  on coarse pointers.
- **HUD family — three display modes**, chosen in Settings and cycled with U:
  `Normal` · `Hidden` · `100% hidden — clean view`. Clean view hides everything overlaying the
  world (panels, chips, minimap, prompts, toasts, touch controls, the eye button) while the
  game stays playable; menus are never hidden. Restore paths are unbreakable and identical in
  every city: **U key**, **quick triple-tap on touch** (3 taps < 1 s, close together, touch
  pointers only), **Esc** (opens the menu). The mode persists in the save.
- **Save family**: one localStorage save object per city, additive fields with defaults applied
  on load (old saves keep working), a stable versioned key that never changes once shipped
  (Jerica's: `jericas-city-save-v1`). In-game currency only — never real money.
- **Settings family** (on the in-game phone/menu): graphics quality, HUD display mode,
  day-cycle on/pause, SFX on/off + volume, music on/off + volume — every control wired to a
  live API and persisted in the save; no dead controls.
- **Day cycle**: a gentle sun/sky progression (full cycle ≈ 10 minutes of play), on by
  default, pausable in Settings, never so dark the city is unplayable.
- **Safety/content**: PG-13, family-friendly, no accounts/ads/trackers for kids' cities,
  honest "coming soon" marking for unbuilt content, a headless boot-smoke release gate that
  must PASS before any push.

## Jerica's City blueprint (as built)

- **District structure**: 12 planned districts; District 1 **Diamond Downtown** is playable —
  plaza spawn, tower skyline, street grid with colliders, two enterable interiors
  (Crystal Café, Jerica's Apartment). Districts are added one at a time behind the same
  boot/collider/save patterns; unbuilt districts are described, never faked as playable.
- **Roads**: ground-plane street/sidewalk/plaza materials from the media-slot table; colliders
  are axis-aligned boxes collected at build time; module-added solids (apartment furniture)
  merge through a single `refreshColliders()` so there is one collision source of truth.
- **Interiors**: a building is enterable only when it has a real interior, a door gap in its
  colliders, and a sign at eye level on the face the spawn camera actually sees.
- **Style tokens (Jerica's)**: pink/crystal palette — accent pink `#ff5da2`, crystal magenta
  `#ff2bd1`, cyan `#00f5ff`, night-navy base `#080b16`, success green `#b6ff42`; glass/crystal
  materials get a generated environment map (no per-frame planar reflections); signage is
  canvas-texture text at eye level on visible faces, with a glowing ground path to doors.
- **Mission patterns**: a single objective line in the HUD ("⭐ Find the Crystal Café") that
  flips to a done state; visits/rewards run on timers in the save (e.g. DAD visits every
  5 minutes, talk-for-coins once per visit); course challenges (Sky Climb) persist best
  height/time/checkpoint in the save. Rewards are granted once, in the save, never duplicated.

## Mission patterns (JC-BUILD T2 — the data-driven system)

Missions are **data, not code** (`game/missions.js`). One definition drives the giver NPC,
the HUD objective line, the target ring, progression and the reward, so a story campaign
(Train 4) is written as new definitions, not new systems:

```js
{ id, giver, title, text, pattern, target | targets | items, seconds?, reward }
```

- `giver` keys into the cast table (`GIVERS`): name, role, home position, colours. Talk to a
  giver by walking close and pressing E / tapping USE (the DAD prompt convention) — if they
  have the next uncompleted mission, talking accepts it.
- **Patterns** (implement once, re-skin forever):
  - `goto` — walk to `target {x, z, r?}`; a glowing ring + beam marks it; arrival completes.
  - `collect` — `items: [{x, z}…]` spawn as pickups only while the mission is active; touch
    each; the objective counts `n/N`.
  - `deliver` — two-stage: `targets[0]` is the pickup point, `targets[1]` the recipient.
  - `escort` — the giver figure follows the player; completion is checked at the GIVER's
    position against `target` (escort-lite: no enemies, no fail state).
  - `timed` — `targets[]` in order against one shared countdown (`seconds`); running out
    fails soft — talk to the giver to retry, no penalty.
- **State** lives in the save: `missions: { active, progress: {stage, count, tLeft},
  completed[] }`. Completion pushes the id into `completed[]` and pays `reward` coins into
  `save.coins` exactly once — a completed mission can never be re-offered or re-paid.
- **Objective ownership**: the active mission owns the shared `#objective` line; with no
  mission active it advertises the next giver ("New mission: talk to …"). Borrowers (the
  Jeep race) may take the line while active; the mission system checks before re-asserting
  and never overwrites a borrower mid-event.
- **Vehicles/races**: a race is a mission-shaped loop of its own — ordered checkpoint rings,
  a timer, best time in the save (`jeep.raceBest`), first-finish vs repeat coin rewards —
  reusing the same objective line and coin pool rather than inventing parallel UI.
- **Collectibles**: world pickups (crystal shards) persist as a found-id list in the save
  (`shardsFound[]`, counter derived, never stored twice) with a one-time, latched
  full-collection reward (`shardsRewarded`) — the same grant-once discipline as missions.
- **Timed world events** (Tower Light-Up): a visit state machine like DAD's — trigger,
  arrival, celebration, gift, departure — with the cooldown persisted in the save
  (`towerEvent.lastAt`) and the gift expressed as a save unlock flag (`decks.crystalBoard`)
  that the owning system (the skateboard) reads. Events never fire during a race or an
  escort; they check the other systems' live state, not copies of it.

## The Sister Cities component (copy this)

One constant per site shell is the single place to edit the family links; page footers/nav
mirror it with the shared wording **"Visit the other cities"**.

```js
const SISTER_CITIES = [
  { name: "Jadon's City", url: "https://jadon.pro" },
  { name: "Dad Town", url: "https://3000studios.space" }
];
```

Footer pattern (adapt markup to your shell, keep the wording and both links):

```html
<span class="sister-cities">Visit the other cities:</span>
<a href="https://jadon.pro" target="_blank" rel="noopener">Jadon's City</a>
<a href="https://3000studios.space" target="_blank" rel="noopener">Dad Town</a>
```

Rules: links only — a city never changes another city's site; Dad Town is password-protected
and separate, so link to its front door only; when a new city joins the family, add it to the
constant and to each city's footers in that city's own repo.
