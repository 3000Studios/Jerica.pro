# JericaLog event API — how the game feeds the Adventure Log

The Adventure Log (`/blog/`) writes itself. The game reports what Jerica did;
`assets/site/js/jericalog.js` stores the event in a localStorage journal and the
blog page renders it as a dated, auto-written story. No server, no accounts —
the journal lives in the player's browser on this origin, shared by `/city/`
and `/blog/` because localStorage is per-origin.

## The one call

```js
window.JericaLog?.post(type, data);
```

- Load the module once on the game page (`<script type="module" src="/assets/site/js/jericalog.js">`
  or an `import`) — it registers `window.JericaLog` itself. The `?.` means a
  missing module can never break the game.
- Fire the call at the moment the thing happens (mission WRAP banner, quest
  reward, troll branch resolution, slam impact, dance-party threshold, outfit
  unlock, record check). Do not batch or delay.
- Returns the stored entry, or `null` for an unknown type or a double-fire
  (identical type+data within 10 s is ignored on purpose).
- `data` values are strings/numbers, written for a kid reading level. Every
  slot has a sensible default, so a partial `data` still posts a clean story —
  but pass the real names; the jokes are better with them.

## Event types and their data slots

| type | Fire when | data slots |
| --- | --- | --- |
| `mission_complete` | A bad-guy mission's WRAP step finishes | `mission` (name), `villain`, `place`, `reward` |
| `quest_done` | A quest's final step completes and the reward lands | `quest` (name), `giver`, `place`, `reward` |
| `troll_helped` | Grumble's HELP branch resolves (REWARD state) | `reward` (default "+100 paintballs") |
| `troll_thrown` | Grumble's THROW branch lands Jerica by the turbo car | `vehicle` (default "Comet GT"), `place` (what he flew over) |
| `car_slam` | A body slam lands on a car (crush + alarm) | `vehicle`, `place`, `who` (who got slammed) |
| `dance_party` | A dance pulls in a crowd (suggested threshold: 5+ dancers) | `place`, `count` (dancers, words or number), `song` (radio track/station playing) |
| `outfit_unlocked` | An outfit unlock fires | `outfit` (name), `how` (short clause, e.g. "finishing the Paint the Town quest") |
| `new_record` | Any tracked record is beaten | `record` (what), `value` (the new mark), `place` |

## Journal storage format

localStorage key `jericalog.journal.v1`, newest first, capped at 200 entries:

```json
[{ "v": 1, "id": "jl-…", "ts": 1764972000000, "type": "mission_complete",
   "data": { "mission": "Peel Out!", "villain": "Slippery Pete",
             "place": "the plaza", "reward": "+100 paintballs" } }]
```

The auto-save (RADIO-OUTFITS-SAVE.md) does **not** own this key; the journal is
its own store so blog history survives save-slot rotation. A `jericalog:posted`
CustomEvent fires on `window` after each stored post, and the blog page also
listens for cross-tab `storage` events, so an open log page updates live.

## Rules for callers

- One post per real event. The 10-second dedupe is a safety net, not a strategy.
- Never post sample/fake events to the real key. Previews use
  `JericaLog.configure({ storageKey: 'jericalog.journal.PREVIEW' })`.
- Names come from the game's own data (mission/quest/vehicle/outfit tables) —
  the same strings the HUD shows, so the log and the game never disagree.
