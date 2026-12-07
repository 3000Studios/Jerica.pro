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

- **District structure**: 12 planned districts; District 1 **Diamond Downtown**, District 2
  **Crystal Shopping District**, District 3 **Starlight Beach**, District 4 **Dreamland
  Amusement Park** and District 5 **Rainbow Residential Estates** are playable —
  plaza spawn, tower skyline, street grid with colliders, seven enterable interiors
  (Crystal Café, Jerica's Apartment, the Boutique, the Toy Shop, the Starlight Snack
  Shack, the Dreamland Arcade, Nova's House). Districts are added one at a time behind
  the same boot/collider/save patterns; unbuilt districts are described, never faked
  as playable. The conventions Districts 2–5 were built with are written up in
  "District blueprint conventions" below.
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

## District blueprint conventions (JC-BUILD T3 — how Districts 2–3 were built)

Copy these when a city in the family adds a district. Jerica's Districts 2–3 are each ONE
module (`game/district2.js`, `game/district3.js`) exporting pure layout data, a pure
collider builder, a `labelAt(x, z)` for the HUD status line, a `buildDistrictN(THREE,
helpers)` geometry builder, and an `init(ctx)` for live hooks (prompts, animation) in the
Train-2 module style. The main game file merges the district's colliders + camera-solid
meshes into the District 1 sets at boot, BEFORE the game state exists — so movement, the
Jeep and the camera all see one collision source of truth, and a district that fails to
build fails soft and never kills boot.

- **Layout grid**: districts tile the world in ~48 m blocks adjoining the existing
  street grid (District 2 east: x 52..100; District 3 south: z 50..100, world clamp
  |x|,|z| ≤ 100). Every district declares its bounds as exported data (`DISTRICT2`,
  `DISTRICT3`) and keeps every building footprint inside them.
- **Road connection**: never teleport — a district joins the city by a real road.
  District 2's Crystal Lane (a 10 m asphalt strip with sidewalks + pink dashes) meets
  District 1's east–west street at a crossing; District 3's boardwalk is crossed by
  District 1's north–south street, with a visible gap in the boardwalk where the road
  runs. If the base streets already span the world, say so and build the junction,
  don't duplicate the road.
- **Storefront rows**: solid boxes on a regular pitch (12 m footprint, 2 m gaps) facing
  the street, reusing the District 1 facade skins, a roof setback inside the footprint,
  a striped awning, and a neon sign at eye level on the STREET face — the face the
  arriving player actually sees. Density stays in line with District 1 (box + sign +
  awning + setback ≈ 4 meshes per storefront) so the graphics governor is respected.
- **Interior pattern** (the Crystal Café pattern, reused verbatim): an enterable
  building is real wall segments (0.4 m thick) with a door gap of ±1.1 m around the
  door centre and NO collider in the gap; a lintel over the gap; an upper filler mass +
  roof slab so it reads as a building from outside; floor + ceiling planes; furniture
  colliders that match the furniture meshes; a glowing door trim and an eye-level sign
  over the door on the approach face; one warm interior point light. Interiors earn
  their keep: the Boutique's fitting room opens Dress-Up, the Snack Shack is the beach
  mission's home base.
- **Signage**: canvas-texture text only (fillRect/fillText — harness-stub safe), pink
  `#ff5da2` on the district identity colour (crystal cyan for District 2, sunset gold
  for District 3), at eye level, plus one district entrance sign at the road junction
  facing the arriving player.
- **Water & shore** (District 3): one big low-roughness plane whose colour swells
  slowly between two blues, plus three foam strips that breathe in/out — no shaders,
  a handful of materials, and it reads at the day cycle's low sun. The shoreline is a
  collider line (look-don't-swim) with a gap only where the pier passes; the pier is
  a deck at ground level with rail colliders on both sides and an end stop.
- **Animated structures** (District 4, JC-BUILD T5): a moving landmark (the ferris
  wheel, the carousel) is ONE group rotated in the district's `init` update — shared
  materials, transform writes only, no per-frame allocations, no new shaders. Parts
  that must stay upright (wheel cabins) hang from pivot groups counter-rotated by
  exactly the parent's angle. The structure's footprint is sealed by a fence ring in
  the collider set (four thin walls, unit-tested closed), so players watch the ride
  but can never clip a moving part. Emissive dressing (string lights, street lamps)
  follows the day cycle through one pure function of the graphics day phase —
  bright at night (phase < 0.16 or > 0.9), gentle by day.
- **Interior mini-games** (District 4's Arcade, JC-BUILD T5): an interior earns a
  mini-game when it is small, genuinely playable and economy-honest — a DOM panel of
  real buttons (the game's pointer conventions), SFX through `ctx.audio`, prizes in
  coins through the save at mission scale or below (Balloon Pop: 1 coin per pop in a
  20-second round), and the high score latched in an additive save field
  (`save.dreamland.arcadeBest`) with a pure, unit-tested prize/result helper.
- **People & missions**: one giver per district stands on open ground inside it
  (checked against the district's own collider set in tests), and each district ships
  with one mission written as data in the shared mission system — no district-local
  mission code. A giver may live INSIDE their district's enterable interior (Nova in
  her own house, District 5) — the talk prompt works the same through the door gap.
- **Truth in labelling**: the day a district's geometry lands, its `city.json` status,
  its districts-page badge ("Open now", never before), and its `jerica/districts/*.md`
  page are updated in the same train.

## Story campaign conventions (JC-BUILD T4 — how a campaign is written)

A story campaign is **more mission data, plus a scene script** — no new engine. Copy this
shape when another city adds one:

- **Chain format** (`game/story.js`): story missions are ordinary mission defs in the shared
  system, flagged `story: true`, with a `next` field naming the following def (null at the
  finale). They are NOT in the free-roam `MISSION_DEFS` list — the campaign module registers
  them at boot (`registerMissionDefs`) and installs a **story gate** (`setStoryGate`): a story
  def is offerable only when it is the chain's current link. Free-roam offers never return
  story defs, and both queues share the one `save.missions.active` slot, so a story mission
  and a free-roam mission can never fight over the objective line.
- **Story state**: `save.story = { stage, flags, finished }`, additive like every other field.
  `stage` is DERIVED from `save.missions.completed` (count the chain links completed in
  order) — never incremented by hand, so reloads and older saves always land correctly.
- **Cutscenes** (`game/cutscene.js`): scenes are data — `{ id, title, lines: [{ who, line,
  voice?, fx? }] }`. `who` keys into a speaker table (name + figure colours); figures are the
  shared `buildFigure` people placed in an arc before the player. Presentation contract:
  letterbox bars, speaker-labelled typewriter text box, tap/click/E/Enter/Space advances,
  a labelled SKIP button (`data-testid="cutscene-skip"`) and Esc always available, gameplay
  input locked while a scene plays (`G.cutsceneLock`, zeroed in the main step), and the
  music ducks through the audio module's own volume API. `fx` is a tiny stage-direction
  vocabulary: `pop`, `shoot`, `splat`, `dizzy`, `flare`. Missions bracket themselves with
  scenes via optional def fields `preScene` / `postScene`; the mission engine calls
  `ctx.onMissionAccept` / `ctx.onMissionComplete` and the campaign module plays the scene.
- **Voice clips**: every fixed line is pre-rendered locally with Piper ($0, open voices —
  the Jadon's City cast table is the shared reference: Dad = en_US-ryan-high, Grumble =
  en_US-arctic-medium −5st, Baron = en_GB-northern_english_male −2st; the kid hero is a
  female voice rubberband-shifted to the spec pitch, Jerica 1.4). Naming:
  `assets/jerica/voice/story/<scene-id>-<NN>.mp3` (MP3 mono 64 kbps, silence-trimmed,
  loudnorm −16 LUFS), referenced from the line's `voice` field. Text is ALWAYS shown —
  audio is an enhancement, never required. A headless test asserts every line's clip file
  exists and is non-trivial.
- **Finale consequence**: finishing the campaign must change the world permanently, latched
  in the save — Jerica's is the relit night skyline (`save.story.finished` + the day-cycle
  night phase gates a sparkle layer and Tower-crystal glow), plus a replay entry (plaza
  sign) that replays scenes without touching progress.
- **Content**: PG-13, paint/darts only — conflicts resolve with splats, dizziness and
  apologies, never harm. The villain's defeat is a cutscene outcome, not a combat system.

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
