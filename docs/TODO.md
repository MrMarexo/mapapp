# Mapventure — open tasks

A single list of everything known to be outstanding, newest work first. Each
item says what it is, why it matters, and where the detail lives.

Last updated 2026-08-19.

---

## Needs a person, not a test

### 1. Finish the device run-through

Most of the app has never been seen working. Three defects have already come
out of a single device session (see "Fixed" at the bottom), all of them
presentation or navigation bugs that unit tests cannot catch.

Setup:

```bash
npm run db:up          # database
npm run dev:backend    # backend on :3002
cd mobile && npx expo run:ios
xcrun simctl location booted set 49.20499298027173,16.62056083612072
```

Log in as `walk@test.dev` / `password123` (free tier). The location above puts
you on the first free mission; the search radius is 150 m.

| Coordinates | Mission | Tier |
|---|---|---|
| `49.20499298027173,16.62056083612072` | The Drop at Špilberk | free |
| `49.1925,16.6096` | Whispers at Zelný trh | free |
| `49.1915,16.6075` | Oath at Petrov | paid |
| `49.2077,16.6131` | Glass House Secrets | paid |

Still unconfirmed by eye:

- [ ] Locked choice tapped → upgrade prompt, and **nothing is recorded**: no
      choice saved, no item granted, no consumable burned, and the remaining
      choices still available after dismissing.
- [ ] Finishing the last free mission → the `run-complete` upgrade prompt.
- [ ] "Story details" drawer item → the mission list, and back again.
- [ ] "Closest to you" marker on the story list.
- [ ] Switching stories keeps separate progress and separate backpacks.
- [ ] Download a story → badge reads "Downloaded".
- [ ] Aeroplane mode → relaunch → story list still shows; downloaded story
      opens and plays. **The map will be blank** — see item 9.
- [ ] Play a mission offline → kill the app → relaunch offline → progress
      survived.
- [ ] Restore signal → progress reaches the server.
- [ ] Edit a mission in the database → story list shows "Update available".

### 2. Read the MapTiler licence

Blocks offline maps entirely. Their free plan likely prohibits storing tiles on
a device, which would mean switching provider. Until this is settled, a
downloaded story played offline shows correct text, distances and progress on a
blank grey background.

Detail: `docs/superpowers/specs/2026-08-11-story-sets-design.md`.

---

## Bugs

### 3. Start/Continue pushes a duplicate game screen

From the game drawer: game → story details → tap Continue → a **second** game
screen is pushed on top of the one already running. Stack grows, state
duplicates.

Fix: have the drawer pass a marker (`from: "game"`) so Continue pops back
instead of pushing. `mobile/app/(stories)/[key].tsx`, `mobile/components/Drawer.tsx`.

### 4. Location never updates as the player walks

There is no `watchPositionAsync` anywhere in the app. `updateLocation()` runs
once when the game screen mounts and once inside `checkPosition` — but only as
a fallback when there is no fix at all:

```ts
let loc = currentLocation;
if (!loc) { loc = await updateLocation(); }   // mobile/app/(game)/index.tsx:204
```

So **Scan measures from whatever fix it already has**. Launch the app at home,
walk two kilometres, press Scan, and it reports the distance from your living
room. Tapping the location-pin button is currently required before every scan,
and nothing says so.

The order here is load-bearing — removing the button first would make every
scan permanently stale:

1. Add watching to `mobile/hooks/useLocation.ts`: `watchPositionAsync` with a
   distance interval of roughly 10 m and `Accuracy.Balanced` (the manual
   `updateLocation` keeps `High` — a one-off scan is where precision matters,
   a continuous watch is where battery is spent). Start it on game-screen
   focus, remove it on blur **and** unmount; a leaked watcher keeps the GPS
   awake after the player leaves.
2. Then remove the location button (`mobile/app/(game)/index.tsx:625`) and drop
   the `MapPin` import.

**Gotcha found while checking:** `isUpdating` drives a full-screen
`LoadingModal` — "Updating your current location…"
(`mobile/app/(game)/index.tsx:572`). Automatic updates must not set it, or the
modal will flash every few metres. The spinner belongs to the manual refresh
only, which is going away.

With item 5 as well, the bottom bar drops from five buttons to three.

Detail: `docs/map-items-parked-decisions.md` already specifies this watch —
distance interval, Balanced accuracy, focus-scoped teardown, and the
hysteresis that stops GPS noise flickering markers. Build it once and both
this and findable map items are served.

---

## Changes requested

### 5. Move the search-area toggle into settings

The rightmost button in the game's bottom bar (the `Radar` icon) toggles the
search-radius circle on the map. Remove it: the bar is for actions, and this is
a preference the player sets once and forgets.

- Remove the button from `mobile/app/(game)/index.tsx` (around line 633) and
  drop the `Radar` import.
- Keep the circle **on by default** — `showRadiusCircle` already defaults to
  `true`, so removing the button preserves today's behaviour.
- Move the toggle into a settings screen, persisted so it survives a relaunch.

There is no settings screen yet. The drawer already has a Settings item but it
is **commented out** and its `onPress` is a no-op
(`mobile/components/Drawer.tsx`, around line 213). So this needs:

- a settings screen under `mobile/app/(game)/settings.tsx`, alongside the
  existing `profile.tsx`
- the drawer entry uncommented and pointed at it
- a small preferences store persisting through the existing storage adapter
  (`mobile/services/storage.ts`), keyed per user like the content cache

Worth deciding when it is built: whether any other preferences belong there at
the same time, so the screen is not built twice.

---

## Test gaps

### 6. No component testing at all

The app has no React Testing Library setup, so nothing that lives in a screen
or component is tested. Every defect found on device so far has been in that
untested layer.

Two specific things waiting on it:

- The client-side item grant: that completing the final free mission grants its
  `givesItem` **before** the advance decision. The server half is tested; the
  ordering in `closePopup` is not.
- Modal and navigation layout, which is where all three device bugs lived.

---

## Deferred by decision

### 7. NetInfo for sync triggers

Sync currently fires on app-foreground, story-open, and after any successful
network call. A real "signal returned" event would sync sooner. Add it if the current
triggers feel slow in practice.

### 8. Device clock skew under newest-wins

Progress conflicts are resolved by the phone's clock. A device set in the past
can have its writes rejected forever; the future case is already clamped
server-side. The robust fix is a monotonic version counter per progress row
instead of timestamps.

Detail: `backend/src/lib/progressConflict.ts` and the offline spec's
"TODO: device clock skew".

### 9. Offline map tiles

Job 3 of the original five-job decomposition. Gated on item 2 above.

### 10. Cache eviction

Nothing prunes old cached stories. At ~6 KB a story this is not a problem yet;
it becomes one at a few hundred.

---

## Features not started

### 11. Findable map items

Your original request, deliberately deferred so it could be built on top of the
offline cache rather than needing its own. **All seven design decisions are
already made** and the structure is chosen — it can resume without
re-deciding anything.

Detail: `docs/map-items-parked-decisions.md`.

Two things still to decide when it resumes:

- Whether the collectible gallery is its own screen or part of the backpack.
- Whether collectibles are seeded per city, and how an author writes them.

One consequence not to forget: a placement makes an item genuinely reachable
without paying, so `serializeItem` must count it when deciding whether to send
`usageData.clueText` — or free players get an item they legitimately own with
its clue stripped.

### 12. Payment

Job 4. Real in-app purchase through Apple and Google, receipt validation,
restore purchases. Gating is already real and enforced server-side; only the
purchase itself is faked, by flipping `ownsFullGame` by hand.

---

## Recently fixed — for context

Found during the 2026-08-18 device session, all pushed:

- **Story detail was inescapable** (`2f0682a`) — reachable from the game drawer
  with no back control, forcing Start/Continue as the only exit.
- **Card modals slid under the status bar** (`f95b239`) — `ChoiceModal` and
  `ChoiceActionModal` were laid out from y=0 instead of centred.
- **`spilberk` renamed in the dev database** — collateral from a
  `contentVersion` test; fixed by reseeding.

Earlier, from the story-sets follow-ups: the soft-lock, the catalogue
surviving logout, the broken backend build, `clueText` leaking to free
players, seed validation gaps, and `seed.ts` deleting every user. All fixed and
recorded in `docs/story-sets-follow-ups.md`.
