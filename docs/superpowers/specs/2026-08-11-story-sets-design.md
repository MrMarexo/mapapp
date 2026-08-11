# Story sets with free/paid gating

**Date:** 2026-08-11
**Status:** Reviewed and approved by the project owner; ready for implementation planning

Both open judgment calls were accepted as written: all story items are sent
(including items granted only by locked missions), and locked mission names are
visible in the list.

## Goal

Turn Mapventure from a single fixed story into a catalogue of stories, each set in
its own city. A few missions of every story are free; one purchase unlocks all
stories everywhere.

This is the foundation the offline work sits on top of, and it is the only piece
specified here.

## Why this is its own piece of work

The request — downloadable offline story packs with paid gating — is five
separate jobs:

1. **Stories** — stories own missions and items; progress becomes per story
2. **Offline content** — download and cache a story's missions on the device
3. **Offline maps** — a downloaded map region per story
4. **Payment** — real purchase through Apple and Google, receipt validation
5. **Offline-first progress** — play with no signal, reconcile later

Jobs 2 through 5 all need to know what a story *is*, so stories come first. Each
later job gets its own spec.

## Decisions

| Question | Decision |
|---|---|
| Free tier | The first few missions of **every** story are free, marked per mission |
| Purchase | A single "full game" unlock covering all stories; no per-story purchases |
| Progress | Remembered separately per story; switching stories loses nothing |
| Backpack | Per story; every story starts with an empty bag |
| Locked missions | Visible in the list, greyed out with a lock |
| Locked content | Withheld by the server — name and position only |
| Payment in this piece | Gating is real; the purchase is faked by a hand-flipped account switch |
| Search radius | Moves from one global value to per story |
| Story start | New players land on the story list, not straight into a map |
| Existing data | Database is reset and reseeded; nothing is preserved |

The database currently holds no real users or data, so there is no migration to
write. The schema is rebuilt in the shape we want and reseeded.

## Out of scope

Deliberately not in this piece of work:

- Downloading story content or map tiles for offline use
- Real in-app purchase, receipt validation, restore purchases
- Syncing progress made while offline
- Any authoring or admin interface for writing stories
- A stored map region per story. Offline map downloads will need to know which
  patch of city to fetch, but that can be derived from mission coordinates or
  added when the offline work happens. Adding it now would be guessing at
  requirements we do not have yet.

## Data model

`GameConfig` is removed — its single `allowedDiffMeters` value moves onto `Story`.

```prisma
model Story {
  id                String   @id @default(uuid())
  key               String   @unique   // "brno-noir"
  title             String
  city              String
  blurb             String             // one line for the story list
  centerLat         Float              // set by hand; drives "nearest story"
  centerLng         Float
  initialZoom       Float    @default(13)
  allowedDiffMeters Int      @default(150)
  sortOrder         Int      @default(0)
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  missions Mission[]
  items    Item[]
  progress GameProgress[]
}

model Mission {
  id             String  @id @default(uuid())
  storyId        String
  story          Story   @relation(fields: [storyId], references: [id], onDelete: Cascade)
  key            String            // unique within the story, not globally
  name           String
  lng            Float
  lat            Float
  initialZoom    Float   @default(17.5)
  content        String
  puzzleNote     String?
  choices        Json?
  requiresChoice Boolean @default(false)
  givesItem      String?           // an Item.key inside the same story
  isFree         Boolean @default(false)
  sortOrder      Int     @default(0)

  @@unique([storyId, key])
  @@index([storyId, sortOrder])
}

model Item {
  id          String  @id @default(uuid())
  storyId     String
  story       Story   @relation(fields: [storyId], references: [id], onDelete: Cascade)
  key         String            // "magnifying_glass", unique within the story
  name        String
  description String
  type        String            // "consumable" | "permanent"
  usage       String?           // "broadenSearch" | "showClue" | "enableChoice"
  usageData   Json?

  @@unique([storyId, key])
}

model GameProgress {
  id                String   @id @default(uuid())
  userId            String
  user              User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  storyId           String
  story             Story    @relation(fields: [storyId], references: [id], onDelete: Cascade)
  currentMissionKey String            // replaces currentMissionIndex
  playerItems       String[] @default([])  // Item.key values within this story
  playerChoices     String[] @default([])
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  @@unique([userId, storyId])
}

model User {
  id           String         @id @default(uuid())
  email        String         @unique
  passwordHash String
  ownsFullGame Boolean        @default(false)
  createdAt    DateTime       @default(now())
  updatedAt    DateTime       @updatedAt
  gameProgress GameProgress[]         // was a single optional row
}
```

### Two naming notes

**Missions and items are keyed within a story, not globally.** Mission keys are
currently unique across the whole database, so two stories could not both have an
`intro` mission. Items have the same problem, and worse: an item's referenced
name *is* its primary key today. Both now get an internal id separate from the
key that mission text refers to.

**`givesItem`, `playerItems` and `playerChoices` keep their existing names** to
limit changes on the app side. They hold `Item.key` values scoped to the story.

**`currentMissionIndex` becomes `currentMissionKey`.** Storing a position breaks
the moment a story is edited: insert a mission at position three and everyone
mid-story silently moves to the wrong place. Storing which mission you are on
makes inserting and reordering safe, which matters because these stories will be
edited constantly while being written.

## API

All routes require authentication, as today. The existing `/api/missions` and
`/api/progress` routes are replaced by the routes below and removed.

### `GET /api/stories`

The catalogue. No mission content whatsoever.

```json
[
  {
    "key": "brno-noir",
    "title": "The Brno Files",
    "city": "Brno",
    "blurb": "An envelope changed hands near the old fortress walls.",
    "centerLat": 49.1951,
    "centerLng": 16.6068,
    "missionCount": 7,
    "freeMissionCount": 2,
    "started": true,
    "currentMissionKey": "zelnak"
  }
]
```

Ordered by `sortOrder`. `started` is true when a progress row exists for this
user and story. `currentMissionKey` is absent when the story has not been
started, and is clamped by the same rule as the progress route below — the list
and the story itself never disagree about where a player is.

### `GET /api/stories/:key`

One story's playable detail. Returns 404 for an unknown key.

```json
{
  "key": "brno-noir",
  "title": "The Brno Files",
  "city": "Brno",
  "centerLat": 49.1951,
  "centerLng": 16.6068,
  "initialZoom": 13,
  "allowedDiffMeters": 150,
  "items": [ /* every item belonging to this story */ ],
  "missions": [
    { "key": "spilberk", "name": "The Drop at Špilberk", "sortOrder": 0,
      "locked": false, "lat": 49.205, "lng": 16.6206, "content": "…",
      "puzzleNote": "…", "choices": [], "requiresChoice": false,
      "givesItem": "magnifying_glass", "initialZoom": 17.5 },

    { "key": "cathedral", "name": "The Cathedral Key", "sortOrder": 4,
      "locked": true }
  ]
}
```

A mission is **unlocked** when `mission.isFree` is true **or** the user's
`ownsFullGame` is true. A locked mission returns only `key`, `name`, `sortOrder`
and `locked: true` — no coordinates, text, puzzle note, choices or item grant.

**All of the story's items are sent, including items only granted by locked
missions.** Items are tools rather than plot, and the backpack needs to render
any item the player holds. This leaks a little about later mechanics; if that
becomes unwanted, the rule to switch to is "items the player holds, plus items
granted by unlocked missions".

**Locked mission names are visible by design** — that is what makes the upgrade
legible. Mission names therefore need to be written to avoid spoiling their own
plot; that is an authoring constraint, not something the server can enforce.

### `GET /api/stories/:key/progress`

Returns the user's progress for that story. When the story has not been started,
returns a fresh default whose `currentMissionKey` is the first unlocked mission
in `sortOrder` order, with an empty bag.

When a stored `currentMissionKey` refers to a mission that is now locked — the
free set was reduced, or the account switch was turned off — the server returns
the **last unlocked mission** instead of an error. Progress degrades to somewhere
playable rather than failing.

When a story has no unlocked missions at all, `currentMissionKey` is `null` and
the app shows the upgrade prompt.

### `PUT /api/stories/:key/progress`

Body: `{ currentMissionKey, playerItems, playerChoices }`.

Rejected with 400 when:

- `currentMissionKey` is not a mission in this story
- `currentMissionKey` is a mission the user has not unlocked
- any entry in `playerItems` is not an `Item.key` in this story

This is the write-side guard that stops a modified client from unlocking paid
missions by simply claiming to be on one.

## App

**New story list screen**, and the initial route when no story is selected. Shows
every story with its title, city, blurb, mission count and free-mission count,
plus your position if started. Reachable at any time from the existing hamburger
drawer via "Change story".

**The nearest story is highlighted**, not reordered — "Closest to you · 2 km
away" on one entry, with the list otherwise in `sortOrder`. Distance is computed
**on the device** by comparing each story's centre against the current location,
using the same distance maths the search button already uses. The user's location
is never sent to the server, and it works with no signal.

When location permission is refused or unavailable, no story is suggested and the
list shows in its set order. This is a normal state, not an error.

**The selected story key is persisted on the device**, so returning players go
straight back to their story rather than the list. If that story no longer exists
— renamed or removed while the app was closed — the stored key is discarded and
the player lands on the story list instead of an error.

**Locked mission rows are greyed with a lock icon.** Tapping one opens an upgrade
prompt explaining that the full game unlocks every story. For now that prompt is
a dead end with no purchase button — the payment work replaces its contents and
nothing else.

**One small refactor this needs:** `calculateDistance` currently lives in
`hooks/useLocation.ts`, which imports `expo-location` and so cannot be loaded in
a plain test. It moves to a pure `utils/geo.ts` and is re-exported from its
current home, so existing imports keep working. The "which story is nearest"
logic is a pure function in the same module.

## Seed data

`public/mission-data.json` currently describes one unnamed story. It becomes
story-shaped: a `stories` array, each entry carrying its own missions, items,
centre point and search radius, with `isFree` on each mission.

**The seed contains two stories**, not one. Multi-story behaviour — separate
bookmarks, separate bags, nearest-story selection — cannot be tested or seen with
a single story. The existing seven Brno missions become the first story with its
first two missions free; a short second story in another city exercises the rest.

The seed warns when a story has no free missions, since such a story is
completely locked to a new player. It warns rather than fails, because a fully
paid bonus story is a legitimate choice.

## Testing

Vitest, with Supertest for the API. This adds test infrastructure to a repo that
currently has none: one Vitest config and the test files below, with no CI setup
and no coverage thresholds.

Tests run against a **separate `mapventure_test` database** in the existing
Postgres container, with the schema pushed before the run and tables truncated
between tests. `DATABASE_URL` is overridden by `backend/.env.test`.

Scripts: `npm test` at the root runs both sides; `test:backend` and `test:mobile`
run them individually.

### Entitlement — the part that must not silently break

If this filter regresses, nothing looks wrong: the app renders, rows still grey
out, and paid mission text quietly ships to people who have not paid.

- Story detail without the full game: every locked mission has no `content`,
  `lat`, `lng`, `puzzleNote`, `choices` or `givesItem` anywhere in the response
- Story detail with the full game: all missions complete
- A story whose free missions were reduced: previously-readable content is now
  absent
- `PUT` progress naming a locked mission: rejected with 400, stored progress
  unchanged
- `PUT` progress naming a mission from a different story: rejected with 400
- `PUT` progress with an item key from another story: rejected with 400

### Stories and progress

- `GET /api/stories` returns stories in `sortOrder` with correct mission and
  free-mission counts, and no mission content
- `started` and `currentMissionKey` reflect the requesting user, not another user
- `GET /api/stories/:key` returns 404 for an unknown key
- Progress in one story leaves another story's position and bag untouched
- Two users' progress in the same story stay independent
- Fresh progress defaults to the first unlocked mission with an empty bag
- Stored progress pointing at a now-locked mission returns the last unlocked one
- A story with no unlocked missions returns `currentMissionKey: null`
- Reordering a story's missions leaves existing progress resolving to the same
  mission
- The `currentMissionKey` in the story list matches the progress route's, both
  before and after clamping
- A persisted selection of a story that no longer exists falls back to the list
- Every route rejects an absent or invalid token with 401

### Seed

- Seeding produces two stories with the expected mission counts, free-mission
  counts and per-story search radii
- Every `givesItem` and `requiresItem` reference resolves to an item in the same
  story

### App

- The nearest story is selected correctly from a set of story centres
- No story is suggested when location is unavailable
- Distance maths agrees with known city-to-city distances

### Checked by hand

First run landing on the story list; the nearest story highlighted with a real
distance; greyed rows with locks; switching stories preserving separate bookmarks
and bags; the upgrade prompt appearing on a locked mission.

## Known limitations

**Arrival cannot be verified.** Distance checks run on the device today and must
continue to, since the whole point is offline play. A modified client can claim
to have reached anywhere. Accepted.

**Paid content reaches the device once unlocked**, and after the offline work it
is stored there. Withholding locked content limits this to what a paying player
has, which is the practical ceiling for an offline game.

**Offline map tiles are not settled.** MapTiler's terms likely prohibit bulk
downloading and storing tiles on their free plan. Since offline maps are a hard
requirement, the tile source may have to change — self-hosted tiles, or a
provider whose licence permits offline regions. This needs someone to read the
licence, and it gates the offline maps job, not this one.
