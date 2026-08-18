# Story sets — open decisions and follow-ups

Written 2026-08-11, at the end of the story-sets implementation
(commits `03cf87c`..`9795f3a`, 19 commits on `main`).

**Updated 2026-08-13.** Every open item in this file has been worked through.
What follows records the decisions made and what was done about them; the two
things still genuinely open are gathered at the bottom under
"Still open".

## Decisions the project owner has now made

### 1. `usageData.clueText` is plot — resolved: withhold it

Decided 2026-08-13. A clue item granted by a *paid* mission now has its
`clueText` withheld from players who have not paid.

`serializeItem` in `backend/src/lib/entitlement.ts` strips `clueText` when no
*unlocked* mission grants the item — checking both `mission.givesItem` and
`choices[].givesItem`, since either can hand an item over. Everything else
about the item still travels, so the teaser survives: a free player sees the
item exists, just not the puzzle text they could not legitimately have.

An item nothing grants at all is treated the same way. It is unobtainable, so
its clue is withheld too, and the authoring mistake stays invisible to players
rather than leaking.

Eight unit tests on the predicate, five route-level tests on
`GET /api/stories/:key` — including one asserting the string never appears
anywhere in the response body.

### 2. `playerItems` validated against the whole story — accepted, unchanged

Still deliberate, for the reason recorded below: a player legitimately holds
items whose use lies in paid missions. No change.

### 3. The upgrade moment — resolved: prompt at both moments

The locked-door prompt shipped earlier (`5902d32`, `58026ee`). The remaining
question was the *other* moment: finishing the last free mission of a story.

Decided 2026-08-13: **prompt, and give a route back.** Both are implemented.

- `classifyCompletion` (`mobile/utils/locking.ts`) names the three ways a
  mission can be the current one's end: `more-to-come`, `paywall-boundary`,
  `story-complete`. The screen's success copy and the upgrade prompt now both
  derive from it, so they cannot disagree.
- Finishing the last free mission of a story with locked missions surfaces
  `UpgradeModal` with a `run-complete` variant — different copy from the
  locked-door case, because there is no single mission to name.
- The drawer gained **Story details**, which pushes to `(stories)/[key]`
  without clearing the selection. That screen is where the greyed locked rows
  and the upgrade prompt live, and it was previously unreachable once playing:
  the only story action was "Change story", which wipes the selection and
  drops you at the story *list*.

Seven unit tests on `classifyCompletion`.

## Resolved decision: free players may hold items for paid content

Decided by the project owner on 2026-08-12.

A free player finding a key for a door they cannot open yet is **intentional** —
it creates desire to buy the full game. So:

- Items are sent to every player regardless of entitlement, and that stays.
  (`clueText` is the one exception, decided later — see above.)
- `playerItems` validation stays permissive, because a player legitimately holds
  items whose use lies in paid missions.
- The earlier recommendation here — validate claims against unlocked missions and
  send only those items — is **withdrawn**. It would have broken the mechanic.

What that requires instead is that hitting a locked door be handled gracefully.
Implemented in `5902d32` and `58026ee`: tapping a choice or using an item that
leads into paid content surfaces the upgrade prompt rather than failing silently,
locked choices are visibly marked with a lock before being tapped, and neither
path mutates anything — no choice recorded, no item granted, no consumable burned,
and the remaining choices stay available once the prompt is dismissed.

The decision logic lives in pure predicates in `mobile/utils/locking.ts`
(`isChoiceLocked`, `isItemEffectLocked`, and now `resolveChoiceStep` and
`classifyCompletion`), deliberately kept out of the screen so it is testable.

One subtlety worth preserving if that file is ever edited: a locked mission is
sent to the client without its `choices`, so when `isItemEffectLocked` cannot find
an `enablesChoiceId` anywhere, that is evidence the choice is *behind the paywall*,
not evidence of a typo — unless the story has no locked missions at all, in which
case everything was searchable and it really is a typo. Both branches are tested.
The first implementation got this backwards and reported "already active" for
exactly the case the predicate exists to catch.

Three bugs blocked the mechanic and were fixed:

- A choice whose `nextMissionKey` named a locked mission silently did nothing,
  after already recording the choice and granting its item. This was live in the
  shipped seed: `butchers_whisper` is granted on the free `zelnak` mission and
  unlocks a choice there that jumps to the paid `market_secret`.
- `enableChoice` items reported "Item effect is already active!" even when their
  door was a paid mission.
- Consumables were removed before their effect was applied, so one could be
  destroyed for nothing.

## Defects — all fixed

### Soft-lock when every choice is gated behind a missing item — fixed

`closePopup` showed the choice modal only when `availableChoices` was
non-empty, and returned without advancing otherwise, so a mission whose
choices were *all* gated behind items the player lacked was a dead end.

The filter moved into `resolveChoiceStep` (`mobile/utils/locking.ts`), which
returns `{kind: "choose"}` or `{kind: "advance"}`. "Choices exist" and
"choices are available" are now different questions, and the screen falls
through to the advance path when nothing is takeable. Seven unit tests.

### The story catalogue survives logout — fixed

`storyStore` gained `reset()`, which clears the catalogue, the selection, the
derived `nearestStoryKey` and the persisted key. `authStore.logout` calls it
instead of `clearSelection()`.

`clearSelection` still exists and still keeps the catalogue — "Change story"
needs the list it is about to display. Both are tested, against each other.

### `npm run build:backend` is broken — fixed

`backend/src/routes/auth.ts` cast `expiresIn` to `jwt.SignOptions['expiresIn']`.
`JWT_EXPIRES_IN` is an unconstrained string at runtime while the types narrow
it to a template-literal union, so only a cast can bridge it.

This also uncovered a second problem: `prisma/seed.ts` sits outside
`tsconfig.json`'s `include`, so **the build never typechecked it**. A real
type error was sitting there. `backend/tsconfig.typecheck.json` now covers
`src/` and `prisma/`, wired to `npm run typecheck`.

## Documentation and tooling drift — all fixed

- `backend/README.md` now documents the four `/api/stories` routes that exist,
  the entitlement rules, and how to run the tests. The `/api/missions`,
  `/api/progress` and `currentMissionIndex` sections are gone.
- Root `test`, `test:backend`, `test:mobile` scripts exist, plus `typecheck`,
  `typecheck:backend` and `typecheck:mobile`.
- `mobile/vitest.config.ts` now includes `stores/**`. It previously covered
  only `utils/**` and `services/**`, so a store test would have been silently
  ignored — which mattered, because the stores were where the untested logic
  was.
- `public/mission-data.json`'s dead top-level `branches` block is deleted, and
  a test asserts the file has no top-level key the seeder does not read.
- The plan's quote constraint now says app *source* uses double quotes, and
  that app config files use single quotes. `mobile/vitest.config.ts` was
  correct as written; the constraint was wrong.

## Test gaps — closed

Backend 60 → 76 tests, app 15 → 62.

1. **`gameStore.advanceToNextMission`** — twelve tests. Verified honest by
   reintroducing the paywall regression (`filter(m => !m.locked)` removed):
   four tests fail, including the boundary one.
2. **`storyStore.restoreSelection`** — seven tests. Verified the same way by
   deleting the empty-catalogue guard: the two offline-launch tests fail.
3. **The item-grant bug** — covered server-side: the last free mission is sent
   with its `givesItem` intact, its choice into paid content visible, and the
   paid target reduced to metadata. See "Still open" for the client-side half.
4. **Seed validation** — `backend/src/lib/seedValidation.ts` now checks all
   four reference kinds (`givesItem`, `requiresItem`, `choices[].nextMissionKey`,
   `usageData.enablesChoiceId`) and that free missions form a contiguous
   prefix, since with `free, paid, free` a free player skips the paid mission
   and plays on out of narrative order. It reports every problem at once, runs
   before anything is written, and is tested against crafted stories (13 tests)
   as well as against the shipped data.
5. **`seed.ts` deleted every user** — it no longer touches accounts. It clears
   stories, missions, items and progress only.

`createStory` in the test helpers now takes per-mission `lat`/`lng` (and
`choices`, and items with `usage`/`usageData`), so a future geofence test can
place a mission at a controlled distance.

## Still open

### The client-side item grant is still untested

The server sends the final free mission's `givesItem`, and that is tested. The
*client* behaviour — that `closePopup` grants the item before deciding whether
to advance — still is not, because it lives in the screen and the app has no
component-test setup. Everything reachable as a pure function has been pulled
out of that screen; this last piece needs React Testing Library to go further.

### Nothing has been verified by eye

Unchanged from the original note, and now with more to look at. The greyed-out
locked rows, both upgrade prompts (locked door and end-of-run), the new
"Story details" drawer item, the "Closest to you" marker, and switching
stories preserving separate progress and backpacks have not been confirmed on
a device.

To do it: start the backend, run `cd mobile && npx expo run:ios`, and log in as
a free-tier account (`walk@test.dev` / `password123` exists in the local
database, deliberately without the full game).

### ~~The DB-backed backend tests have not been run~~ — resolved 2026-08-18

Docker Desktop stopped responding partway through the 2026-08-13 session, so
the four suites needing PostgreSQL could not be run after the `clueText` and
boundary tests were added.

Docker was restarted on 2026-08-18 and the whole suite ran green: 78 backend
tests at that point, all four DB-backed suites included. The `clueText`
withholding and paywall-boundary work is confirmed against a real database.
Nothing outstanding here.

## A process note

Three of the four significant defects the final review found lived in files no
implementation task owned — `authStore.logout`, the two auth screens, and the
seam between the story detail screen and the game store. The plan enumerated
*files to change* but never *invariants that must still hold afterwards*. The two
that broke were "logging out returns the app to a clean slate" and "there is
exactly one answer to which story am I in".

A short cross-cutting-invariants section, checked once at the end rather than per
task, would have caught all three. Worth carrying into the offline and payment
plans, both of which touch more shared state than this one did.

The 2026-08-13 pass adds a second note: the backend build silently excluded
`prisma/seed.ts`, so "the build passes" was never the guarantee it looked like.
Worth asking of any new workspace what its typecheck actually covers.
