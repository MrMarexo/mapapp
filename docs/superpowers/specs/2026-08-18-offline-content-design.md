# Offline content and offline-first progress — design

Written 2026-08-18. Status: **approved, not yet implemented.**

This is jobs 2 and 5 of the five-job decomposition in
`2026-08-11-story-sets-design.md`: download and cache a story's content on the
device, and play with no signal, reconciling later. Job 1 (stories) is built.
Jobs 3 (offline maps) and 4 (payment) remain separate.

It is being built ahead of findable map items — see
`docs/map-items-parked-decisions.md` — so that map items are offline-capable
the day they ship rather than needing a bespoke cache of their own.

## The request

An app that works offline: fetch content once, then play without needing the
internet. Confirmed to mean **full offline play** — download a story at home,
play it start to finish with no signal, and keep your progress.

## Decisions

| Question | Decision |
|---|---|
| Offline scope | Full offline play: content **and** progress, reconciled later |
| What downloads | An **explicit Download control** per story, with visible state |
| Staleness | A **content version per story**, carried by the catalogue |
| Purchase invalidation | Cache entry records its entitlement; a mismatch is stale |
| Conflicts | **Newest wins**, enforced server-side |
| Cache placement | Explicit cache module + download store; the API layer stays pure network |
| Cache scope | Keyed **per user account** |
| Storage | AsyncStorage — a whole story is ~6KB |

## Why explicit downloads

The value of offline is knowing *before leaving the house* that a story is safe
to walk away with. Only an explicit control gives that confidence. A
read-through cache hidden in the API layer cannot tell the story list "this one
is downloaded", and it blurs pinning: a story that silently refetches whenever
it feels like it is not downloaded in any sense the player would recognise.

## Out of scope

- **Offline map tiles.** Downloaded content covers missions, items, puzzles and
  coordinates. The streets still stream from the map provider, so a downloaded
  story played with no signal shows correct text and distances on a blank grey
  background. Usable for scan-and-walk; poor as an experience. This is job 3,
  and it is blocked on a licence question: MapTiler's free plan likely
  prohibits storing tiles, so it may need a different provider.
- Real in-app purchase (job 4).
- Any authoring or admin interface.
- Multi-device merge beyond newest-wins.

## Architecture

Three pieces, deliberately separate:

1. **`contentCache`** — read/write/remove/list over AsyncStorage. Knows about
   keys and serialisation, nothing about stories or React.
2. **`downloadStore`** — owns each story's download state. The single source
   for what the UI shows.
3. **`storiesApi`** — unchanged, still pure network. It does not know a cache
   exists.

Keeping the cache out of the API layer is what makes download state a
first-class, testable object rather than an emergent side effect.

### Storage layout

```
cache:v1:<userId>:catalogue          → story summaries + fetchedAt
cache:v1:<userId>:story:<storyKey>   → { contentVersion, entitlement, fetchedAt, payload }
progress:v1:<userId>:<storyKey>      → { currentMissionKey, playerItems, playerChoices,
                                         localUpdatedAt, dirty }
```

`v1` is a schema-format version: a future format change is detected and the
entry discarded rather than misread.

**`<userId>` appears in every key.** Cached payloads are entitlement-shaped — a
free player's copy has paid missions stripped — so two accounts on one device
must never read each other's entries. Making the user part of the key means
logout has nothing to clean up. This is deliberate: the story catalogue leaking
across accounts on logout was a real bug in the previous piece of work
(`docs/story-sets-follow-ups.md`), and correctness by construction beats
correctness by cleanup discipline.

Auth is not cached. Tokens stay in `expo-secure-store`. An expired token while
offline leaves the app working from cache; the existing 401 handler only fires
on a real response.

## Content version

**Schema change:** `Mission` and `Item` gain `updatedAt`. Only `Story` has one
today, and Prisma's `@updatedAt` fires only when that row is written — so
editing a mission would not move the story's timestamp and phones would never
notice the change.

A story's content version is the max of its own, its missions' and its items'
`updatedAt`. `GET /api/stories` carries it per story, so a phone can answer
"is my copy stale?" from the catalogue alone without downloading anything. The
catalogue query already loads missions; items are one extra join.

**Entitlement is tracked separately, not folded into the version.** Buying the
full game changes no `updatedAt` but changes what the payload should contain.
The cache entry records whether it was fetched as free or full, and a mismatch
marks it stale on its own. Without this, a player buys the game and their
downloaded stories keep showing locked missions.

## Download lifecycle

Per story, one of five states, all driven from `downloadStore`:

```
not-downloaded → downloading → ready
                            ↘ failed
ready → update-available (when the catalogue reports a different version
                          or the entitlement no longer matches)
```

**Downloading** is one request and one write: fetch the story detail, then
write it to the cache with its content version and entitlement.

**Failure writes nothing.** No partial entry is ever stored — a story is either
fully on the phone or not on it at all. A half-written story that plays for
three missions and then dies in a field is the worst available outcome, so the
cache write happens once, after the whole payload has arrived.

**Reading is pinned.** If a story is `ready`, opening it plays from the cache
even with perfect signal, and never silently refetches. The player chooses when
to update.

A story in `update-available` **also plays from cache** — it is still
downloaded, just not the newest copy. Pinning would mean nothing if noticing an
update silently switched the player back to the network mid-walk. The only
thing that replaces cached content is the player choosing to update.

A story that is not downloaded fetches from the network exactly as today.

**The catalogue is cached** on every successful fetch, so launching with no
signal shows the story list rather than an error screen, with downloaded
stories marked and the rest visibly unavailable. `storyStore.restoreSelection`
already has an offline guard for an empty catalogue; this means it will rarely
be empty in the first place.

**Deleting** a download removes cached content but **not progress**. Progress
is small and precious; content is large and re-fetchable.

**Where the controls live.** The story list shows each story's state as a
badge, so "what can I walk away with?" is answerable at a glance. The story
detail screen carries the actions themselves — Download, Update, Delete —
because that is where the player already goes to decide about a story, and it
has room for a failure reason that a list row does not.

## Offline-first progress

Today progress exists only on the server. Every action fires a save, and
offline those fail silently into `console.error`: the session looks fine until
the app restarts and the work is gone. That silent loss is the thing being
fixed.

**The phone becomes the writer.** Every action writes progress to local storage
first, then attempts a push. The local write must succeed; the network is
best-effort. Each entry carries `localUpdatedAt` and a `dirty` flag meaning
"not yet accepted by the server".

Progress is already a **full-state save** — current mission, items and choices
sent together — so there is no need for an operation log or replay queue. The
phone holds the latest state and pushes it. This simplification comes free from
the shape of the existing endpoint.

**Pushes are debounced**, so five actions in a minute are one request. Sync is
attempted when the app foregrounds, when a story opens, and after any
successful network call.

### Conflict rule: newest wins

The save carries `clientUpdatedAt`. If the server's stored progress is newer,
it **rejects the write and returns its own copy**, which the phone adopts. The
reject path returning state rather than an error is what makes the client
converge on something real instead of getting stuck retrying.

### TODO: device clock skew

Newest-wins trusts the phone's clock, which is a real weakness and is
**deliberately left open for a later look**:

- A device with a clock set in the past can push writes that are rejected
  forever, and its offline progress never lands.
- A device with a clock set in the future wins against every other write until
  real time catches up.

**Partial mitigation to build now:** the server clamps a `clientUpdatedAt` that
is far in the future to its own time, so a wildly wrong clock cannot poison the
record permanently.

**Not decided:** whether to replace clock ordering with a monotonic version
counter per progress row, which would remove the dependency on device time
entirely. That is the robust fix and it is not being built in this piece.
Revisit before any multi-device support is promised.

## Dependencies to add

- **`@react-native-async-storage/async-storage`** — required. At ~6KB a story,
  SQLite and the filesystem are both overkill.
- **`@react-native-community/netinfo`** — optional. Gives a proper "signal
  returned" event to trigger sync. Without it, the foreground / story-open /
  after-successful-call triggers cover nearly everything. Recommended, not
  essential.

## Error handling

| Situation | Behaviour |
|---|---|
| Download fails | State `failed` with a reason; nothing written; retry available |
| Open a downloaded story offline | Plays from cache; no error shown |
| Open an undownloaded story offline | Clear "not available offline" message, not a generic error |
| Push fails | Entry stays `dirty`; local state untouched; retried on next trigger |
| Push rejected as stale | Server copy adopted; player told their progress was superseded |
| Cache read returns malformed data | Entry discarded, treated as not downloaded |
| Logout with unsynced progress | Left in place under that user's key; syncs on next login for that account |

## Testing

Following the pattern that has worked in this repo — push decisions into pure
functions and test those, keep untestable edges thin:

**Pure, unit-tested:**
- cache key construction, including the per-user component
- the staleness decision: version mismatch *or* entitlement mismatch
- the conflict rule, including the future-clamp
- cache entry validation (malformed data is discarded)

**Store-level** (`stores/**` is now in the vitest include):
- `downloadStore` state transitions, including failure writing nothing
- progress written locally before any network attempt
- `dirty` surviving a failed push

**Backend:**
- content version reflects a changed mission or item, not just a changed story
- catalogue carries the version
- `clientUpdatedAt` rejection returns server state
- future timestamps are clamped

**Thin wrappers, not unit-tested:** the AsyncStorage adapter and NetInfo
events. Everything above them is testable because they are thin.

**Needs a device:** that a downloaded story genuinely plays in aeroplane mode,
and that progress made there appears on the server afterwards. This cannot be
proven in CI and must be checked by hand.

## Known limitation to communicate

A downloaded story played with no signal has no map tiles. Until job 3 is
resolved, "works offline" means the mission text, items, puzzles, distances and
progress all work, on a blank background. Whether that is shipped as-is or held
until offline maps are sorted is a product call, not a technical one.
