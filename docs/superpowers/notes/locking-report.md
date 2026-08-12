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
