# Story sets — open decisions and follow-ups

Written 2026-08-11, at the end of the story-sets implementation
(commits `03cf87c`..`9795f3a`, 19 commits on `main`).

The feature is complete and reviewed: 47 backend tests, 15 app tests, clean
typecheck in both workspaces, iOS bundle builds. A final whole-branch review
traced the paywall adversarially — across routes, error messages, logs and the
client — and found no path by which a locked mission's content, coordinates,
puzzle note or item grant reaches a client that has not paid.

This file records what was deliberately left open, so none of it is lost.

## Decisions waiting on the project owner

### 1. `usageData.clueText` is plot, and it is sent to everyone

The design spec approved sending all of a story's items to every player, on the
reasoning that items are tools rather than plot. That reasoning does not hold for
`usageData.clueText`: it is puzzle text, the same class of content `puzzleNote` is
withheld for.

No story is affected today — both clue-bearing items (`encrypted_note`,
`shortwave_radio`) are granted by free missions. It will leak silently the first
time a clue item is authored for a paid mission, and nothing in the code or the
seed will complain.

**Narrower than it first appeared, and not to be "fixed" by restricting items —
see the resolved decision below.** The remaining question is only whether a clue
item granted by a *paid* mission should have its `clueText` withheld from players
who have not paid. Everything else about sending items to everyone is now
deliberate.

### 2. `playerItems` is validated against the whole story, not against what you own

`PUT /api/stories/:key/progress` checks that each claimed item key belongs to the
story, not that the player could have obtained it. A free player can therefore
claim an item only a paid mission grants, self-granting its ability
(`broadenSearch`, `showClue`, `enableChoice`). No paid content leaks.

**Accepted, not a defect.** See the resolved decision below: the permissive
validation is what makes the intended teaser mechanic work. Tightening it would
break legitimate play.

## Resolved decision: free players may hold items for paid content

Decided by the project owner on 2026-08-12, reversing an earlier recommendation
in this file.

A free player finding a key for a door they cannot open yet is **intentional** —
it creates desire to buy the full game. So:

- Items are sent to every player regardless of entitlement, and that stays.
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

The decision logic lives in two pure predicates in `mobile/utils/locking.ts`
(`isChoiceLocked`, `isItemEffectLocked`) with nine unit tests, deliberately kept
out of the screen so it is testable.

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

### 3. The upgrade moment is a dead end

A free player who finishes their last free mission now gets honest copy ("that
was the last of this story's free missions"), but no upgrade prompt, and the game
screen offers no route back to the story detail that would show the locked rows.
The drawer's only story action is "Change story", which clears the selection.

`UpgradeModal` is built and wired into the story detail screen. Whether to
surface it at this moment, and how insistent it should be, is a product decision
that was deliberately not made by an agent.

**Partly answered.** The owner has decided the prompt should appear when a player
hits a locked door — a choice or item leading into paid content — on the reasoning
that a player who has just discovered the door themselves is the most earned sales
moment available. Still open is the *other* moment: finishing the last free mission
of a story, which remains honest copy with no prompt and no route back to the
locked mission list.

### 4. Two smaller ones

- `mobile/vitest.config.ts` uses single quotes against a plan constraint saying
  app code uses double quotes. Every existing mobile config (babel, tailwind,
  metro) uses single quotes, so the recommendation is to fix the constraint's
  wording — "app *source* uses double quotes" — not the file.
- The `createStory` test helper hardcodes mission coordinates, so a future
  geofence test cannot place a mission at a controlled distance. Harmless today:
  the server computes no distances. Add `lat`/`lng` to `SeedMission` when the
  first such test needs it.

## Known defects, not fixed

### Soft-lock when every choice is gated behind a missing item

In `mobile/app/(game)/index.tsx`, `closePopup` shows the choice modal only when
`availableChoices` is non-empty, and returns without advancing otherwise. A
mission whose choices are *all* gated behind items the player lacks therefore
leaves them stuck on a completed mission with no way forward.

Pre-existing — the code before this work had the identical shape — and
unreachable with the current two stories. It is a live trap for authoring: one
`requiresItem` a player can plausibly miss and that mission becomes a dead end.
Fix: if choices exist but none are available, fall through to the advance path.

### The story catalogue survives logout

`authStore.logout` now clears the token, the user, the story selection and the
game state, but not `storyStore.stories`. Since `StorySummary` carries per-player
`started` / `currentMissionKey`, the next account to log in on the same device
sees the previous player's "In progress" badges until `fetchStories()` resolves —
and indefinitely if that call is slow or fails, which an offline launch makes a
normal case. No story can be entered (the selection is cleared) and no server
data crosses accounts.

### `npm run build:backend` is broken

`backend/src/routes/auth.ts:31` has a long-standing `jwt.sign` / `expiresIn`
overload error, unrelated to this work and predating it. `tsx` runs fine, so
development is unaffected, but the backend cannot be deployed from a compiled
build until this is fixed.

## Documentation and tooling drift

- `backend/README.md` still documents the deleted `/api/missions`,
  `/api/progress` and `DELETE /api/progress` routes, and a `currentMissionIndex`
  payload. It is the backend's API reference and now describes routes that do not
  exist.
- The design spec promised root `test`, `test:backend` and `test:mobile` scripts.
  None exist; the suites must be run from each workspace directory.
- `mobile/vitest.config.ts` includes only `utils/**` and `services/**`. A
  `stores/*.test.ts` file would be silently ignored — which matters, because the
  stores are where the untested logic is.
- `public/mission-data.json` still carries a top-level `branches` block that no
  code reads.

## Test gaps worth closing, in priority order

1. **`gameStore.advanceToNextMission` has no coverage** — and a paywall-boundary
   regression already happened there and was fixed during implementation.
2. **`storyStore.restoreSelection` has no coverage** — it took two fix rounds,
   one of them a destructive bug that discarded a valid story selection on an
   offline launch. The highest-churn function in the app is the least tested.
3. **Nothing would catch the item-grant bug** fixed in `9795f3a`: a test that a
   free player completing their final free mission still receives that mission's
   `givesItem`.
4. **Seed validation covers one of four reference kinds.** It checks
   `givesItem`/`requiresItem` but not `choices[].nextMissionKey` or
   `usageData.enablesChoiceId`, and nothing asserts that free missions form a
   contiguous prefix (with `free, paid, free`, a free player skips the paid
   mission and continues out of narrative order). These are the mistakes an
   author will actually make.
5. `seed.ts` deletes every user. Fine while there are no accounts; a foot-gun
   once there are, and `npm run db:seed` is a documented command.

The 47/15 split flatters the app side: the backend is well covered, while the app
is covered only where it was easy (pure geo functions, `fetchWithAuth`).
Everything stateful on the app side is untested, and that is where every app-side
bug in this work lived.

## Not yet verified by eye

Every layer is covered by tests or a live API check except how it *looks*. The
greyed-out locked rows, the upgrade prompt, the "Closest to you" marker, and
switching stories preserving separate progress and backpacks have not been
confirmed on a device.

To do it: start the backend, run `cd mobile && npx expo run:ios`, and log in as a
free-tier account (`walk@test.dev` / `password123` exists in the local database,
deliberately without the full game).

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
