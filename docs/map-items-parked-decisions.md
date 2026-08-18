# Findable map items — decisions made, work deferred

Brainstormed 2026-08-13/14, then **deferred**: the owner chose to build offline
content first (job 2 of the original story-sets decomposition), so that map
items are offline-capable the day they ship rather than needing a bespoke
cache of their own.

Nothing here has been implemented. This file exists so the feature can resume
without re-deciding anything.

## The request

"There should be items on the map that are available for the player to find and
take, players should be able to see them on the map when they get very close."

## Decisions

| Question | Decision |
|---|---|
| What the items are | **Both** kinds: existing story items placed in the world, *and* a new world-scoped collectible class |
| Reveal trigger | **Automatic** — the app watches position and reveals as the player moves, no tap required |
| Anchoring | Story items get **story-scoped** placements; collectibles are **world-scoped** and always present |
| Taking | Tap the marker → a "You found X" modal with a Take button |
| Paywall | Free players may **find and take freely**, consistent with the recorded teaser decision |
| What collectibles do | **Flavour and completion** — found, displayed, counted; no effect on play |
| Distance | **Per-placement radius, default 30m** |

## Chosen structure

Two tables, one wire contract.

- `Placement` — belongs to a story, composite FK `[storyId, itemKey]` to
  `Item[storyId, key]` so the database refuses a placement of an item the story
  never defined. Carries `lat`, `lng`, `revealRadius` (default 30), optional
  `note`. The same item may be placed more than once, deliberately.
- `Collectible` — belongs to nothing. Own `key`, `name`, `description`,
  optional `icon`, position, radius.

Rejected: one discriminated table (half the columns null for either kind, and
the schema stops expressing which combinations are legal), and geo fields on
`Item` directly (hard-codes one place per item, and blocks an item being both
findable and mission-granted).

Both flatten to a single wire shape so the client has one pipeline:

```ts
{ id, kind: "item" | "collectible", lat, lng, revealRadius,
  title, description, icon?, collected }
```

Collected things are still sent — the gallery needs them; a taken item
placement is simply hidden by the client.

## Where "taken" is recorded

- Story placements are per-player-per-story, which is what `GameProgress`
  already is: it gains `collectedPlacementIds String[]`.
- Collectibles are per-player and story-independent, so they cannot live there:
  `User` gains `foundCollectibleKeys String[]`. A join table would also give a
  "found on" date for the gallery; left out under YAGNI, clean to add later.

## Endpoints

Mostly ones that already exist:

- `GET /api/stories/:key` gains `placements`.
- `PUT /api/stories/:key/progress` gains `collectedPlacementIds`, validated
  against the story exactly as `playerItems` is, permissive for the same
  recorded reason. **Taking a story item needs no new endpoint.**
- `GET /api/collectibles` and `PUT /api/collectibles/found` are the only
  genuinely new write path, because collectibles are the one thing here that is
  not already story-scoped.

## Client pipeline

- `useLocation` gains `startWatching`/`stopWatching` over
  `watchPositionAsync`, `distanceInterval: 10`, `Accuracy.Balanced` — the
  manual `updateLocation` keeps `High`, since a scan is a one-off where
  precision matters and a watch is where battery is spent. Owned by the game
  screen via `useFocusEffect`; removed on blur *and* unmount. A leaked watcher
  keeping the GPS awake is the main bug risk in the feature.
- Visibility is a pure function in `mobile/utils/pickups.ts`, unit-tested like
  `locking.ts`. It carries **hysteresis**: once revealed, a pickup stays
  revealed within `revealRadius × 1.25`. Without it, ±10m GPS noise flickers a
  marker in and out several times a minute at the boundary. Reveal and
  un-reveal use different thresholds, which is exactly why this belongs in a
  tested function rather than inline in the screen.
- `Map` gains a `pickups` prop and draws a `PointAnnotation` each. The Expo Go
  placeholder lists them as text so the mechanic stays exercisable without a
  native build.
- New `FoundItemModal`. On Take: `addItem` + placement id via the existing
  `saveProgress` for items; key + `PUT /api/collectibles/found` for
  collectibles. Store first, persist after, matching `addItem` — a failed save
  leaves the player holding what they picked up.

## Consequence not to forget

A placement makes an item genuinely reachable without paying. `serializeItem`
currently withholds `usageData.clueText` unless an *unlocked mission* grants
the item — it must also count "granted by a placement", or a free player ends
up holding an item they legitimately own with its clue stripped.

## Still undecided when this resumes

- Whether the collectible gallery is its own screen or part of the backpack.
- Whether collectibles are seeded per city and how an author writes them.
- Offline map tiles remain licence-blocked (see the story-sets spec): item
  hunting with no tiles shows treasure on a blank screen.
