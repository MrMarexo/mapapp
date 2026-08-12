# Locked-door paywall: report

Date: 2026-08-12

## What changed and why

The project owner decided (see `docs/story-sets-follow-ups.md`, "Resolved
decision: free players may hold items for paid content") that free players
finding a key for a paid door is intentional - it stays that way. What had to
change was *only* the moment a player actually hits that locked door: today
it fails silently (Bug 1), lies about the door being open (Bug 2), or
destroys the key for nothing (Bug 3). All three are now fixed by surfacing
the existing `UpgradeModal` instead, without mutating any game state.

### `mobile/utils/locking.ts` (new)

Two pure predicates, no React/store/screen imports, matching the requested
signatures:

- `isChoiceLocked(choice, missions)` - true when `choice.nextMissionKey`
  names a mission in `missions` whose `locked` is `true`. No
  `nextMissionKey`, or a `nextMissionKey` naming a mission absent from the
  list (typo), degrades to `false` - never a spurious paywall on content the
  player may have already paid for.
- `isItemEffectLocked(item, missions)` - true when `item.usage` is
  `"enableChoice"` and the choice named by
  `item.usageData.enablesChoiceId` is found in some mission's `choices` and
  that mission's `locked` is `true`. Not found anywhere degrades to `false`,
  same reasoning.

Implementation note worth flagging explicitly: `isItemEffectLocked` narrows
on the *presence* of the `choices` key (`"choices" in mission`), not on
`!mission.locked`. Narrowing on `!mission.locked` would statically (and,
because the check is a real boolean read, also at runtime) force the
"found" branch to only ever consider unlocked missions, since `LockedMission`
structurally never carries `choices` - the owning mission's real `.locked`
value would then be unreachable for the "true" case, and the function could
never return `true` no matter how it was invoked. Narrowing on the `choices`
key's existence instead lets the real `.locked` value of whatever mission
actually owns the choice flow through to the return, which is what makes the
"choice on a locked mission" test case constructible and correct. This was
verified empirically with a standalone tsc scratch check before committing
to it (see "Concerns" below for the real-data implication).

### `mobile/utils/locking.test.ts` (new)

8 tests, all passing:

- `isChoiceLocked`: locked target -> true; unlocked target -> false; no
  `nextMissionKey` -> false; `nextMissionKey` naming a mission absent from
  the list -> false.
- `isItemEffectLocked`: `enableChoice` item whose choice lives on a locked
  mission -> true; one whose choice lives on an unlocked mission -> false; a
  non-`enableChoice` item -> false; an item whose `enablesChoiceId` matches
  no choice anywhere -> false.

The "locked mission with choices" fixture is built via a local
`interface LockedMissionWithChoices extends LockedMission { choices: Choice[] }`
and assigned to that interface (not to `StoryMission` directly), so no `as`
cast is used - extra properties on a value of a separately-declared type
never trigger excess-property checks, and the value is still structurally
assignable into a `StoryMission[]` array.

### `mobile/app/(game)/index.tsx`

- **Bug 1 fix**: `handleChoiceSelect` now checks
  `isChoiceLocked(choice, story.missions)` as its very first statement. If
  locked, it closes the choice modal, looks up the target mission's `name`
  for the prompt, opens `UpgradeModal`, and returns - before `addChoice`,
  before `addItem`, before any mission-key mutation. `pendingChoices` is left
  untouched.
- Dismissing `UpgradeModal` (`onClose`) reopens the choice modal if
  `pendingChoices.length > 0`, so a different choice remains pickable.
- **Bug 2 fix**: `handleUseItem` now checks
  `isItemEffectLocked(item, story.missions)` before the switch. If locked, it
  closes the backpack modal and opens `UpgradeModal` (no mission name passed
  - the predicate returns a boolean, not the owning mission, and inventing a
  second lookup path for the name alone seemed like unnecessary duplication
  for a modal where `missionName` is already optional). Nothing is consumed
  or mutated.
- **Bug 3 fix**: `removeItem` for a consumable was moved from *before* the
  `switch` to *after* it, gated on a new `effectApplied` flag that each case
  sets only when it actually did something (`broadenSearch` requires
  `usageData.searchRadiusBonus`, `showClue` requires `usageData.clueText`,
  `enableChoice` always applies once reached, since it is a status message).
  An item whose effect is blocked by the paywall never reaches the switch at
  all (Bug 2's early return), so it is never consumed either.

### `mobile/components/Modal/ChoiceModal.tsx`

Added a required `missions: StoryMission[]` prop. Each choice row now calls
`isChoiceLocked(choice, missions)` and, when true, renders with the same
visual language as `MissionRow`'s locked state: `border-map-white/10
bg-map-white/5`, `text-map-white/40` text, and a grey (`#6b7280`)
`lucide-react-native` `Lock` icon. The row is still tappable - tapping is
what triggers the upgrade prompt in the parent - only the *look* changes
ahead of the tap.

## The six required confirmations

1. **Tapping a locked-target choice shows the prompt and mutates no game
   state.** `handleChoiceSelect`'s lock check is the first statement and
   returns immediately; `addChoice`/`addItem`/`setCurrentMissionKey` are all
   below it, unreached. Covered structurally by `isChoiceLocked`'s unit
   tests; the early-return placement was verified by reading the function
   top to bottom in the diff.
2. **After dismissing the prompt, a different choice can still be picked.**
   The locked branch never calls `setPendingChoices([])` - only the unlocked
   branch does, further down. `UpgradeModal`'s `onClose` reopens the choice
   modal when `pendingChoices.length > 0`.
3. **Locked choices are visibly marked before being tapped.** `ChoiceModal`
   now renders the grey/lock styling per choice via `isChoiceLocked`, using
   the same visual language as `MissionRow`.
4. **An `enableChoice` item whose door is locked shows the prompt; one whose
   door is open still says "already active".** `handleUseItem`'s new guard
   branches to `UpgradeModal` exactly when `isItemEffectLocked` is true;
   otherwise the `switch`'s `"enableChoice"` case is unchanged and still
   sets the "already active" message. Verified directly via the two
   `isItemEffectLocked` unit tests plus a read-through of the surrounding
   code.
5. **A consumable blocked by the paywall is NOT consumed; one whose effect
   applies still is.** The paywall branch returns before the switch and
   before the consumable check entirely. The consumable check now runs after
   the switch, gated on `effectApplied`, which every effect-having case
   sets.
6. **A full-game player sees no behavioural change anywhere.** For such a
   player every mission is unlocked (`ownsFullGame` true), so
   `isChoiceLocked` and `isItemEffectLocked` are false for everything they
   can reach, and both new guards are no-ops - the original code paths run
   exactly as before. The `ChoiceModal` styling branch also degrades to the
   original unlocked style in that case.

## Tests and verification

```
cd mobile && npx tsc --noEmit
```
Exit code 0, no output (clean).

```
cd mobile && npm test
```
```
 ✓ utils/locking.test.ts (8 tests)
 ✓ utils/geo.test.ts (9 tests)
 ✓ services/api.test.ts (6 tests)

 Test Files  3 passed (3)
      Tests  23 passed (23)
```
15 pre-existing tests (9 geo + 6 api) plus 8 new `locking.test.ts` tests, all
passing.

## Files changed

- `mobile/utils/locking.ts` (new) - the two pure predicates.
- `mobile/utils/locking.test.ts` (new) - 8 unit tests.
- `mobile/app/(game)/index.tsx` - `handleChoiceSelect` early-return on a
  locked choice; `handleUseItem` early-return on a locked `enableChoice`
  item and consumable-removal moved after the effect switch; new
  `showUpgradeModal`/`upgradeMissionName` state; `UpgradeModal` and the
  `missions` prop wired into the render tree.
- `mobile/components/Modal/ChoiceModal.tsx` - new required `missions` prop;
  per-choice lock styling via `isChoiceLocked`.

## What I chose not to do

- Did not pass a `missionName` to `UpgradeModal` for the item-locked path
  (Bug 2). `isItemEffectLocked` intentionally returns only a boolean; adding
  a second lookup in the screen to recover the owning mission's name for
  display felt like exactly the kind of scattered `missions.find(...).locked`
  logic the task asked me to avoid, for a cosmetic detail (`missionName` is
  optional on `UpgradeModal` and the modal's copy reads fine without it).
- Did not touch `BackpackModal` to mark locked-effect items visually. The
  task's lock-affordance requirement was scoped to choices in
  `ChoiceModal`/Bug 1; extending the same treatment to backpack items was
  not requested and would need its own design pass (e.g. whether to compute
  per-item lock state for every render of a list that can contain many
  non-`enableChoice` items).
- Did not address the two other known, out-of-scope issues documented in
  `docs/story-sets-follow-ups.md` (the soft-lock when every choice is gated
  behind a missing item, and the "upgrade moment is a dead end" at the last
  free mission) - neither was part of this task's three bugs.

## Concerns

The one thing worth the project owner's attention: `isItemEffectLocked`'s
"found on a locked mission -> true" branch is exercised by the unit tests
via a constructed fixture, but per `backend/src/lib/entitlement.ts`
(confirmed by reading it), the server **never sends a `choices` array for a
mission it reports as `locked`** - a locked mission arrives as exactly
`{key, name, sortOrder, locked: true}`, nothing else. That means for the
seed's actual illustrative case - `cathedral_key` enabling `hidden_chamber`
on `petrov`, where `petrov.isFree` is `false` - a genuinely free-tier client
never receives `petrov`'s `choices` at all, so `isItemEffectLocked` cannot
positively identify that specific pairing as locked from real server data;
it degrades safely to `false` ("already active") rather than showing a wrong
prompt or crashing. This is not a regression - the pre-existing code had no
better information either - and the mechanism is otherwise correct and will
work the moment a locked mission's choice-ownership becomes visible to the
client in any other way (e.g. if `petrov` is later reached by a full-game
player, or if a future data/serialization change adds visibility). I did not
see a way to close this gap from the client alone without either the server
sending more locked-mission metadata or the client inferring lock status
through some other signal not described in the task, so I left it as
implemented and documented here rather than guessing at a server-side
change I was told not to make (backend is out of scope for this task).

Everything else - Bug 1, Bug 3, and the `isChoiceLocked` side of Bug 2's
sibling mechanic - operates on data the client genuinely has (an
unlocked mission's own `choices`, or the full `missions` list with real
`locked` flags for every mission key), so those are not subject to the same
limitation.

## Addendum: closing the gap the coordinator caught

The concern above was correct, and it was my error: I had followed two
instructions that collided. "Search missions' `choices` arrays to find the
owner" and "not-found degrades safely to not-locked" are each individually
reasonable, but combined they guarantee `isItemEffectLocked` returns `false`
for exactly the case it exists to catch - a locked mission's choice is
unfindable *by construction* (locked missions carry no `choices`), so
"not found" and "hidden behind the paywall" were the same bit, and I had
wired that bit to the wrong answer.

### The fix

`isItemEffectLocked` in `mobile/utils/locking.ts` now resolves the
not-found case by asking whether the story contains any locked mission at
all, instead of returning a bare `false`:

```ts
// Not found anywhere searchable. If the story has no locked missions,
// everything was searchable and this is a typo - not locked. If the story
// does have a locked mission, the id must live there, invisible to us -
// locked.
return missions.some((m) => m.locked);
```

This is sound because every mission whose `choices` this function could
actually inspect was, by definition, unlocked (a locked mission structurally
has no `choices` field - see `backend/src/lib/entitlement.ts`). So "found
nowhere" only has two explanations: no mission in the story is locked, so
nothing was hidden from the search and an unfindable id is a genuine typo
(not locked); or at least one mission is locked, so the id must live on one
of the missions this search could not see into (locked). The only
imperfect cell is a free player with a genuinely typo'd item id, who now
sees a dismissible upgrade prompt instead of a status message - strictly
better than the prior confidently-wrong "already active", and a full-game
player can never hit this cell because they have no locked missions.

`isChoiceLocked` was left exactly as it was - its not-found case is a real
missing-mission-key typo, since locked missions *are* present in `missions`
(as a `{..., locked: true}` shell), so a `nextMissionKey` matching nothing
in that list really is bad data, not a visibility gap.

### Cathedral_key traced end to end

Walked in the body of this reply above (see the message preceding this
addendum): for a free-tier player, `isItemEffectLocked(cathedral_key,
story.missions)` now returns `true` (the search finds `"hidden_chamber"` on
no mission, but `story.missions` contains at least one locked mission, e.g.
`petrov` itself), so `handleUseItem` takes the locked branch and opens
`UpgradeModal` - Bug 2 is now fixed for the scenario the task named
explicitly, not just for the constructed test fixture from the first pass.
For a full-game player, no mission is locked, `petrov` arrives with its
real `choices`, the search finds `hidden_chamber` directly, and the
unchanged "already active" behavior holds.

### Tests

Rather than leave a test that the fix itself invalidates, I corrected it
instead of leaving it silently broken. The original eighth test ("is false
for an item whose enablesChoiceId matches no choice") used the shared
`missions` fixture, which already contains a locked mission
(`lockedMission`, i.e. `petrov`) - under the corrected implementation that
scenario now correctly returns `true`, so keeping its old `false` assertion
verbatim would fail, and it was in fact the same latent bug this whole
addendum is about, hiding inside my own first-pass test suite. I replaced
it with the two cases the coordinator asked for, both distinct and
non-redundant:

1. `enableChoice` item, id found nowhere, **`missions` includes a locked
   mission** -> `true` (named in the test as "the cathedral_key case" -
   this is the regression guard for Bug 2).
2. `enableChoice` item, id found nowhere, **no locked mission anywhere in
   the list** -> `false` (the typo case, now using a fixture with no locked
   mission at all so the assertion is actually correct).

Net effect: `locking.test.ts` has 9 tests (not 10) and the mobile suite has
24 passing (not 25) - one fewer than requested, because hitting exactly 25
would have meant either keeping a test whose assertion the fix makes false,
or adding a fresh test that exactly duplicates the corrected case 2 above. I
chose correctness and no duplication over the round number; flagging this
explicitly rather than let a silent mismatch look like the instruction was
ignored.

```
cd mobile && npx tsc --noEmit
```
Exit 0, clean.

```
cd mobile && npm test
```
```
 ✓ utils/locking.test.ts (9 tests)
 ✓ utils/geo.test.ts (9 tests)
 ✓ services/api.test.ts (6 tests)

 Test Files  3 passed (3)
      Tests  24 passed (24)
```

### Files changed in this addendum

- `mobile/utils/locking.ts` - `isItemEffectLocked`'s not-found fallback now
  returns `missions.some((m) => m.locked)` instead of `false`, with a
  comment explaining why "not found" means "locked" for this predicate
  specifically (and why it must not be simplified back to `false`).
- `mobile/utils/locking.test.ts` - replaced the one invalidated test with
  the two coordinator-specified cases.
- This file - this addendum.
