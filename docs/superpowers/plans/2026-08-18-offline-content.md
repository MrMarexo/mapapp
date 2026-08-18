# Offline Content and Offline-First Progress Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a player download a story to their phone, play it start to finish with no signal, and have their progress reconcile with the server when signal returns.

**Architecture:** Three separate pieces on the client — a thin AsyncStorage adapter, a pure cache module owning keys and staleness rules, and a `downloadStore` owning each story's download state. `storiesApi` stays pure network and never learns a cache exists. On the server, three additive changes: tell the client its entitlement, stamp missions and items with `updatedAt` so a content version can be computed, and accept a client timestamp on progress saves so the newer write wins.

**Tech Stack:** TypeScript throughout. Backend: Express, Prisma, PostgreSQL, Vitest, Supertest. App: React Native (Expo), expo-router, Zustand, Vitest. New dependency: `@react-native-async-storage/async-storage`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-08-18-offline-content-design.md`. Read it before starting.
- **The database must be running** for backend tests and Prisma migrations: `npm run db:up` from the repo root. At the time of writing Docker Desktop was unresponsive and the DB-backed suites could not run; get `npm test` green before starting.
- Prettier is NOT configured. Match surrounding style by hand. Backend uses single quotes; app *source* uses double quotes; app *config* files use single quotes.
- Backend imports use `.js` extensions even for `.ts` files (NodeNext resolution). Follow the existing pattern.
- Every cache key includes the user id. This is a correctness requirement, not a preference — cached payloads are entitlement-shaped and the catalogue has already leaked across accounts once.
- Run `npm run typecheck` (root, covers both workspaces) before every commit.
- Tests live beside the code in the app (`utils/x.test.ts`) and in `backend/tests/` on the server.
- `mobile/vitest.config.ts` includes `utils/**`, `services/**` and `stores/**`. A test outside those is silently ignored.
- NetInfo is deliberately **not** in this plan. Sync triggers are app-foreground, story-open, and after any successful network call. Revisit if those prove too slow in practice.

---

### Task 1: Tell the client its entitlement

The client has no idea whether the player owns the full game — `ownsFullGame` is read from the database server-side and never sent. The cache needs it to detect that a download made as a free player is stale after a purchase.

**Files:**
- Modify: `backend/src/routes/auth.ts` (the three places a user object is returned)
- Modify: `mobile/types/index.ts` (the `User` interface)
- Test: `backend/tests/auth.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `User` gains `ownsFullGame: boolean`, returned by `POST /api/auth/register`, `POST /api/auth/login` and `GET /api/auth/me`. Tasks 7, 8 and 12 read it via `useAuthStore.getState().user?.ownsFullGame`.

- [ ] **Step 1: Write the failing test**

Append to `backend/tests/auth.test.ts`:

```typescript
describe('entitlement reaches the client', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('reports ownsFullGame false for a new account', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'free@test.dev', password: 'password123' });

    expect(res.status).toBe(201);
    expect(res.body.user.ownsFullGame).toBe(false);
  });

  it('reports ownsFullGame true for an owner on login', async () => {
    const user = await createUser('owner@test.dev', true);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.user.ownsFullGame).toBe(true);
  });

  it('reports ownsFullGame from /me', async () => {
    const user = await createUser('owner2@test.dev', true);

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.status).toBe(200);
    expect(res.body.user.ownsFullGame).toBe(true);
  });
});
```

Check the imports at the top of that file already include `createUser` and `tokenFor` from `./helpers/db.js`; add them if not.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npx vitest run tests/auth.test.ts`
Expected: FAIL — `expected undefined to be false`.

- [ ] **Step 3: Add the field to every user response**

In `backend/src/routes/auth.ts`, find each place that builds a response user object (register, login, and the `/me` handler). Each currently looks like `{ id: user.id, email: user.email }`. Add the field:

```typescript
        user: { id: user.id, email: user.email, ownsFullGame: user.ownsFullGame },
```

There are three. Do not change the JWT payload — the token stays `{ userId, email }`, because entitlement can change and a token must not carry a stale copy of it.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npx vitest run tests/auth.test.ts`
Expected: PASS, and the existing auth tests still pass.

- [ ] **Step 5: Add the field to the app's User type**

In `mobile/types/index.ts`:

```typescript
export interface User {
  id: string;
  email: string;
  ownsFullGame: boolean;
}
```

Check `mobile/stores/authStore.ts` — it declares its own local `User` interface. Update that one to match too, or import from `@/types`.

- [ ] **Step 6: Typecheck and commit**

```bash
npm run typecheck
git add backend/src/routes/auth.ts backend/tests/auth.test.ts mobile/types/index.ts mobile/stores/authStore.ts
git commit -m "Send the player's entitlement to the client"
```

---

### Task 2: Stamp missions and items, and expose a content version

A story's content version is the newest `updatedAt` among the story, its missions and its items. Only `Story` has one today, and Prisma's `@updatedAt` fires only when that row is written — so editing a mission would not move the story's timestamp and phones would never notice.

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/src/lib/contentVersion.ts`
- Create: `backend/tests/contentVersion.test.ts`
- Modify: `backend/src/routes/stories.ts` (the `GET /` handler)
- Modify: `backend/tests/stories.test.ts`
- Modify: `mobile/types/index.ts` (`StorySummary`)

**Interfaces:**
- Consumes: nothing.
- Produces: `contentVersionOf(story, missions, items): string` — an ISO-8601 string. `GET /api/stories` returns `contentVersion` on each summary. `StorySummary` gains `contentVersion: string`. Tasks 5, 7 and 8 compare against it.

- [ ] **Step 1: Write the failing test for the pure function**

Create `backend/tests/contentVersion.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { contentVersionOf } from '../src/lib/contentVersion.js';

const t = (iso: string) => ({ updatedAt: new Date(iso) });

describe('contentVersionOf', () => {
  it('uses the story timestamp when it is the newest', () => {
    expect(
      contentVersionOf(t('2026-03-02T10:00:00.000Z'), [t('2026-01-01T00:00:00.000Z')], [])
    ).toBe('2026-03-02T10:00:00.000Z');
  });

  it('uses a mission timestamp when a mission is newer than the story', () => {
    expect(
      contentVersionOf(t('2026-01-01T00:00:00.000Z'), [t('2026-05-05T12:00:00.000Z')], [])
    ).toBe('2026-05-05T12:00:00.000Z');
  });

  it('uses an item timestamp when an item is newest', () => {
    expect(
      contentVersionOf(
        t('2026-01-01T00:00:00.000Z'),
        [t('2026-02-01T00:00:00.000Z')],
        [t('2026-06-01T00:00:00.000Z')]
      )
    ).toBe('2026-06-01T00:00:00.000Z');
  });

  it('handles a story with no missions or items', () => {
    expect(contentVersionOf(t('2026-01-01T00:00:00.000Z'), [], [])).toBe(
      '2026-01-01T00:00:00.000Z'
    );
  });

  it('changes when any one row changes, which is the whole point', () => {
    const before = contentVersionOf(t('2026-01-01T00:00:00.000Z'), [t('2026-01-01T00:00:00.000Z')], []);
    const after = contentVersionOf(t('2026-01-01T00:00:00.000Z'), [t('2026-01-02T00:00:00.000Z')], []);
    expect(after).not.toBe(before);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npx vitest run tests/contentVersion.test.ts`
Expected: FAIL — cannot find module `../src/lib/contentVersion.js`.

- [ ] **Step 3: Write the pure function**

Create `backend/src/lib/contentVersion.ts`:

```typescript
/**
 * A story's content version: the newest updatedAt across the story itself,
 * its missions and its items.
 *
 * Prisma's @updatedAt fires only when that row is written, so a story's own
 * timestamp does not move when one of its missions is edited. Taking the max
 * across all three is what makes "has this story changed?" answerable from
 * the catalogue alone, without sending any content.
 */

export interface VersionedRow {
  updatedAt: Date;
}

export function contentVersionOf(
  story: VersionedRow,
  missions: VersionedRow[],
  items: VersionedRow[]
): string {
  let newest = story.updatedAt.getTime();

  for (const row of [...missions, ...items]) {
    const t = row.updatedAt.getTime();
    if (t > newest) newest = t;
  }

  return new Date(newest).toISOString();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && npx vitest run tests/contentVersion.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Add the schema columns and migrate**

In `backend/prisma/schema.prisma`, add to **both** `Mission` and `Item`:

```prisma
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
```

Then run (the database must be up — `npm run db:up` from the repo root):

```bash
cd backend && npx prisma migrate dev --name add_content_timestamps
```

- [ ] **Step 6: Write the failing route test**

Append to `backend/tests/stories.test.ts`:

```typescript
describe('GET /api/stories content version', () => {
  beforeEach(async () => {
    await resetDb();
    await seedTwoStories();
  });

  it('carries a content version for every story', async () => {
    const user = await createUser('version@test.dev');
    const res = await request(app)
      .get('/api/stories')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.status).toBe(200);
    for (const story of res.body) {
      expect(typeof story.contentVersion).toBe('string');
      expect(Number.isNaN(Date.parse(story.contentVersion))).toBe(false);
    }
  });

  // The reason the timestamps went onto Mission and Item rather than relying
  // on Story.updatedAt: editing one mission must move the story's version.
  it('changes the version when a single mission is edited', async () => {
    const user = await createUser('version2@test.dev');
    const token = tokenFor(user);

    const before = await request(app)
      .get('/api/stories')
      .set('Authorization', `Bearer ${token}`);
    const versionBefore = before.body.find((s: { key: string }) => s.key === 'brno')
      .contentVersion;

    const story = await prisma.story.findUnique({ where: { key: 'brno' } });
    await prisma.mission.updateMany({
      where: { storyId: story!.id, key: 'a' },
      data: { name: 'First, revised' },
    });

    const after = await request(app)
      .get('/api/stories')
      .set('Authorization', `Bearer ${token}`);
    const versionAfter = after.body.find((s: { key: string }) => s.key === 'brno')
      .contentVersion;

    expect(versionAfter).not.toBe(versionBefore);
  });
});
```

Add `import { prisma } from '../src/lib/prisma.js';` at the top of the file if it is not already imported.

- [ ] **Step 7: Run test to verify it fails**

Run: `cd backend && npx vitest run tests/stories.test.ts`
Expected: FAIL — `expected undefined to be 'string'`.

- [ ] **Step 8: Return the version from the catalogue**

In `backend/src/routes/stories.ts`, the `GET /` handler already includes `missions` in its query. Add items to the include:

```typescript
        include: {
          missions: { orderBy: { sortOrder: 'asc' } },
          items: true,
          progress: { where: { userId: user.id } },
        },
```

Import the helper alongside the existing entitlement imports:

```typescript
import { contentVersionOf } from '../lib/contentVersion.js';
```

And add the field to the object the handler maps each story to, next to `freeMissionCount`:

```typescript
            contentVersion: contentVersionOf(story, story.missions, story.items),
```

- [ ] **Step 9: Run tests to verify they pass**

Run: `cd backend && npx vitest run tests/stories.test.ts`
Expected: PASS, existing tests included.

- [ ] **Step 10: Add the field to the app type**

In `mobile/types/index.ts`, add to `StorySummary`:

```typescript
  contentVersion: string;
```

Fix the resulting type errors in `mobile/stores/storyStore.test.ts` and `mobile/stores/authStore.test.ts`, whose `story()` helpers build `StorySummary` objects — add `contentVersion: "2026-01-01T00:00:00.000Z"` to each.

- [ ] **Step 11: Typecheck and commit**

```bash
npm run typecheck
git add backend/prisma backend/src/lib/contentVersion.ts backend/tests/contentVersion.test.ts backend/src/routes/stories.ts backend/tests/stories.test.ts mobile/types/index.ts mobile/stores
git commit -m "Expose a per-story content version from mission and item timestamps"
```

---

### Task 3: Accept a client timestamp on progress saves

Offline progress is pushed when signal returns. If the server's copy is newer — another device, or an older write arriving late — the newer one must win, and the loser must be told what the server holds so it can converge instead of retrying forever.

**Files:**
- Create: `backend/src/lib/progressConflict.ts`
- Create: `backend/tests/progressConflict.test.ts`
- Modify: `backend/src/routes/stories.ts` (the `PUT /:key/progress` handler)
- Modify: `backend/tests/progress.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `decideProgressWrite(clientUpdatedAt, serverUpdatedAt, now, maxSkewMs?): ConflictDecision` where `ConflictDecision = { accept: boolean; effectiveUpdatedAt: Date }`. `PUT /api/stories/:key/progress` accepts an optional `clientUpdatedAt` ISO string and responds `409` with the server's progress when it rejects. Task 11 consumes the 409 body.

- [ ] **Step 1: Write the failing test**

Create `backend/tests/progressConflict.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { decideProgressWrite } from '../src/lib/progressConflict.js';

const now = new Date('2026-08-18T12:00:00.000Z');
const d = (iso: string) => new Date(iso);

describe('decideProgressWrite', () => {
  it('accepts when the server has no progress yet', () => {
    const result = decideProgressWrite(d('2026-08-18T11:00:00.000Z'), null, now);
    expect(result.accept).toBe(true);
  });

  it('accepts a client write newer than the server copy', () => {
    const result = decideProgressWrite(
      d('2026-08-18T11:30:00.000Z'),
      d('2026-08-18T11:00:00.000Z'),
      now
    );
    expect(result.accept).toBe(true);
  });

  it('rejects a client write older than the server copy', () => {
    const result = decideProgressWrite(
      d('2026-08-18T10:00:00.000Z'),
      d('2026-08-18T11:00:00.000Z'),
      now
    );
    expect(result.accept).toBe(false);
  });

  it('accepts an exactly equal timestamp, so a retry of the same write lands', () => {
    const same = d('2026-08-18T11:00:00.000Z');
    expect(decideProgressWrite(same, same, now).accept).toBe(true);
  });

  // Older clients send nothing; they must keep working.
  it('accepts and stamps now when the client sends no timestamp', () => {
    const result = decideProgressWrite(null, d('2026-08-18T11:00:00.000Z'), now);
    expect(result.accept).toBe(true);
    expect(result.effectiveUpdatedAt).toEqual(now);
  });

  // A phone with a wildly wrong clock must not be able to poison the record
  // with a timestamp nothing can ever beat.
  it('clamps a timestamp far in the future to now', () => {
    const result = decideProgressWrite(d('2027-01-01T00:00:00.000Z'), null, now);
    expect(result.effectiveUpdatedAt).toEqual(now);
  });

  it('allows small clock skew without clamping', () => {
    const slightlyAhead = d('2026-08-18T12:01:00.000Z');
    const result = decideProgressWrite(slightlyAhead, null, now);
    expect(result.effectiveUpdatedAt).toEqual(slightlyAhead);
  });

  it('does not clamp timestamps in the past, however old', () => {
    const ancient = d('2020-01-01T00:00:00.000Z');
    const result = decideProgressWrite(ancient, null, now);
    expect(result.effectiveUpdatedAt).toEqual(ancient);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npx vitest run tests/progressConflict.test.ts`
Expected: FAIL — cannot find module.

- [ ] **Step 3: Write the pure function**

Create `backend/src/lib/progressConflict.ts`:

```typescript
/**
 * Decides whether an incoming progress write wins.
 *
 * Newest wins, judged by when the change happened on the phone. A rejected
 * write is answered with the server's own copy so the client converges on
 * something real rather than retrying forever.
 *
 * TODO (see the spec's "device clock skew" section): this trusts the phone's
 * clock. A device set in the past can have its writes rejected forever. The
 * clamp below only defends against the future case. The robust fix is a
 * monotonic version counter per progress row, deliberately not built yet.
 */

export interface ConflictDecision {
  accept: boolean;
  effectiveUpdatedAt: Date;
}

/** How far ahead of the server a phone's clock may be before we distrust it. */
const DEFAULT_MAX_SKEW_MS = 5 * 60 * 1000;

export function decideProgressWrite(
  clientUpdatedAt: Date | null,
  serverUpdatedAt: Date | null,
  now: Date,
  maxSkewMs: number = DEFAULT_MAX_SKEW_MS
): ConflictDecision {
  // No timestamp at all: an older client. Accept and stamp it ourselves.
  if (!clientUpdatedAt) {
    return { accept: true, effectiveUpdatedAt: now };
  }

  const effectiveUpdatedAt =
    clientUpdatedAt.getTime() > now.getTime() + maxSkewMs ? now : clientUpdatedAt;

  if (!serverUpdatedAt) {
    return { accept: true, effectiveUpdatedAt };
  }

  return {
    accept: effectiveUpdatedAt.getTime() >= serverUpdatedAt.getTime(),
    effectiveUpdatedAt,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && npx vitest run tests/progressConflict.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Write the failing route test**

Append to `backend/tests/progress.test.ts` (match the existing file's setup helpers — it already has a story seeded per test):

```typescript
describe('PUT /api/stories/:key/progress conflict handling', () => {
  beforeEach(async () => {
    await resetDb();
    await createStory({
      key: 'conflict',
      missions: [
        { key: 'a', name: 'First', isFree: true, sortOrder: 0 },
        { key: 'b', name: 'Second', isFree: true, sortOrder: 1 },
      ],
    });
  });

  async function save(token: string, body: Record<string, unknown>) {
    return request(app)
      .put('/api/stories/conflict/progress')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  it('accepts a write with no clientUpdatedAt, as before', async () => {
    const user = await createUser('c1@test.dev');
    const res = await save(tokenFor(user), {
      currentMissionKey: 'a',
      playerItems: [],
      playerChoices: [],
    });

    expect(res.status).toBe(200);
  });

  it('rejects a write older than the stored copy and returns the server state', async () => {
    const user = await createUser('c2@test.dev');
    const token = tokenFor(user);

    await save(token, {
      currentMissionKey: 'b',
      playerItems: ['lamp'],
      playerChoices: [],
      clientUpdatedAt: '2026-08-18T12:00:00.000Z',
    });

    const stale = await save(token, {
      currentMissionKey: 'a',
      playerItems: [],
      playerChoices: [],
      clientUpdatedAt: '2026-08-18T11:00:00.000Z',
    });

    expect(stale.status).toBe(409);
    expect(stale.body.currentMissionKey).toBe('b');
  });

  it('accepts a write newer than the stored copy', async () => {
    const user = await createUser('c3@test.dev');
    const token = tokenFor(user);

    await save(token, {
      currentMissionKey: 'a',
      playerItems: [],
      playerChoices: [],
      clientUpdatedAt: '2026-08-18T11:00:00.000Z',
    });

    const fresh = await save(token, {
      currentMissionKey: 'b',
      playerItems: [],
      playerChoices: [],
      clientUpdatedAt: '2026-08-18T12:00:00.000Z',
    });

    expect(fresh.status).toBe(200);
    expect(fresh.body.currentMissionKey).toBe('b');
  });

  it('rejects a malformed clientUpdatedAt rather than guessing', async () => {
    const user = await createUser('c4@test.dev');
    const res = await save(tokenFor(user), {
      currentMissionKey: 'a',
      playerItems: [],
      playerChoices: [],
      clientUpdatedAt: 'not-a-date',
    });

    expect(res.status).toBe(400);
  });
});
```

Add `createStory` to the imports from `./helpers/db.js` if it is not already there. Note the `itemKeys` for `lamp` are not needed here because `playerItems: ['lamp']` is only used in the rejected-write test — if validation complains, add `itemKeys: ['lamp']` to the `createStory` call.

- [ ] **Step 6: Run test to verify it fails**

Run: `cd backend && npx vitest run tests/progress.test.ts`
Expected: FAIL — the stale write returns 200, not 409.

- [ ] **Step 7: Wire the decision into the route**

In `backend/src/routes/stories.ts`, extend the schema at the top of the file:

```typescript
const updateProgressSchema = z.object({
  currentMissionKey: z.string().min(1),
  playerItems: z.array(z.string()).default([]),
  playerChoices: z.array(z.string()).default([]),
  clientUpdatedAt: z.string().datetime().optional(),
});
```

`z.string().datetime()` is what makes a malformed timestamp a 400 rather than a silent `Invalid Date`.

Import the helper:

```typescript
import { decideProgressWrite } from '../lib/progressConflict.js';
```

In the `PUT /:key/progress` handler, after the existing item validation and before the `upsert`, read the stored row and decide:

```typescript
      const stored = await prisma.gameProgress.findUnique({
        where: { userId_storyId: { userId: user.id, storyId: story.id } },
      });

      const decision = decideProgressWrite(
        parsed.data.clientUpdatedAt ? new Date(parsed.data.clientUpdatedAt) : null,
        stored?.updatedAt ?? null,
        new Date()
      );

      // A rejected write is answered with what the server holds, so the client
      // can adopt it and converge instead of retrying a write that can never win.
      if (!decision.accept) {
        res.status(409).json({
          message: 'Progress superseded by a newer save',
          currentMissionKey: stored!.currentMissionKey,
          playerItems: stored!.playerItems,
          playerChoices: stored!.playerChoices,
          updatedAt: stored!.updatedAt,
        });
        return;
      }
```

Then set `updatedAt` explicitly in both branches of the existing upsert so the accepted client time is what gets stored:

```typescript
        update: {
          currentMissionKey,
          playerItems,
          playerChoices,
          updatedAt: decision.effectiveUpdatedAt,
        },
        create: {
          userId: user.id,
          storyId: story.id,
          currentMissionKey,
          playerItems,
          playerChoices,
          updatedAt: decision.effectiveUpdatedAt,
        },
```

Prisma's `@updatedAt` yields to an explicitly supplied value, which is what makes this work.

- [ ] **Step 8: Run tests to verify they pass**

Run: `cd backend && npx vitest run`
Expected: PASS — the whole backend suite, including the existing progress tests.

- [ ] **Step 9: Typecheck and commit**

```bash
npm run typecheck
git add backend/src/lib/progressConflict.ts backend/tests/progressConflict.test.ts backend/src/routes/stories.ts backend/tests/progress.test.ts
git commit -m "Let the newer progress write win, and answer the loser with server state"
```

---

### Task 4: Storage adapter

A deliberately thin wrapper over AsyncStorage. It exists so everything above it is testable by swapping one module, and so a future move to another store touches one file.

**Files:**
- Modify: `mobile/package.json` (dependency)
- Create: `mobile/services/storage.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `readString(key): Promise<string | null>`, `writeString(key, value): Promise<void>`, `removeKey(key): Promise<void>`, `allKeys(): Promise<string[]>`. Task 6 is the only consumer.

- [ ] **Step 1: Install the dependency**

```bash
cd mobile && npx expo install @react-native-async-storage/async-storage
```

`expo install` rather than `npm install` — it picks the version matching the Expo SDK.

- [ ] **Step 2: Write the adapter**

Create `mobile/services/storage.ts`:

```typescript
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * The only module that talks to AsyncStorage.
 *
 * Deliberately thin and deliberately untested: everything worth testing lives
 * above it in contentCache, which can be pointed at a fake. Keeping the
 * untestable edge this small is the point.
 */

export async function readString(key: string): Promise<string | null> {
  return AsyncStorage.getItem(key);
}

export async function writeString(key: string, value: string): Promise<void> {
  await AsyncStorage.setItem(key, value);
}

export async function removeKey(key: string): Promise<void> {
  await AsyncStorage.removeItem(key);
}

export async function allKeys(): Promise<string[]> {
  return [...(await AsyncStorage.getAllKeys())];
}
```

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add mobile/package.json mobile/package-lock.json mobile/services/storage.ts
git commit -m "Add a thin AsyncStorage adapter"
```

---

### Task 5: Cache keys and staleness rules

The pure heart of the cache: what a key looks like, when an entry is stale, and how to read an entry back without trusting it.

**Files:**
- Create: `mobile/utils/cache.ts`
- Create: `mobile/utils/cache.test.ts`

**Interfaces:**
- Consumes: `StoryDetail`, `StorySummary` from `@/types`.
- Produces:
  - `CACHE_SCHEMA_VERSION = "v1"`
  - `type Entitlement = "free" | "full"`
  - `entitlementOf(ownsFullGame: boolean): Entitlement`
  - `catalogueKey(userId): string`, `storyCacheKey(userId, storyKey): string`, `progressKey(userId, storyKey): string`
  - `interface CachedStory { contentVersion: string; entitlement: Entitlement; fetchedAt: string; payload: StoryDetail }`
  - `interface CachedProgress { currentMissionKey: string | null; playerItems: string[]; playerChoices: string[]; localUpdatedAt: string; dirty: boolean }`
  - `isStoryStale(entry, serverVersion, entitlement): boolean`
  - `parseCachedStory(raw): CachedStory | null`, `parseCachedProgress(raw): CachedProgress | null`, `parseCachedCatalogue(raw): StorySummary[] | null`
- Tasks 6, 7, 8, 10 and 11 all consume these.

- [ ] **Step 1: Write the failing test**

Create `mobile/utils/cache.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  CACHE_SCHEMA_VERSION,
  entitlementOf,
  catalogueKey,
  storyCacheKey,
  progressKey,
  isStoryStale,
  parseCachedStory,
  parseCachedProgress,
  type CachedStory,
} from "./cache";

const entry: Pick<CachedStory, "contentVersion" | "entitlement"> = {
  contentVersion: "2026-08-01T00:00:00.000Z",
  entitlement: "free",
};

describe("cache keys", () => {
  it("namespaces by schema version and user", () => {
    expect(storyCacheKey("user-1", "brno")).toBe(
      `cache:${CACHE_SCHEMA_VERSION}:user-1:story:brno`
    );
  });

  it("gives different users different keys for the same story", () => {
    expect(storyCacheKey("user-1", "brno")).not.toBe(storyCacheKey("user-2", "brno"));
  });

  it("keeps catalogue, story and progress in separate namespaces", () => {
    const keys = [
      catalogueKey("user-1"),
      storyCacheKey("user-1", "brno"),
      progressKey("user-1", "brno"),
    ];
    expect(new Set(keys).size).toBe(3);
  });
});

describe("entitlementOf", () => {
  it("maps ownership onto the cached entitlement", () => {
    expect(entitlementOf(true)).toBe("full");
    expect(entitlementOf(false)).toBe("free");
  });
});

describe("isStoryStale", () => {
  it("is fresh when version and entitlement both match", () => {
    expect(isStoryStale(entry, "2026-08-01T00:00:00.000Z", "free")).toBe(false);
  });

  it("is stale when the server content version differs", () => {
    expect(isStoryStale(entry, "2026-09-01T00:00:00.000Z", "free")).toBe(true);
  });

  // Buying the full game changes no timestamp but changes what the payload
  // should contain. Without this the player pays and keeps seeing locks.
  it("is stale when the player has bought the game since downloading", () => {
    expect(isStoryStale(entry, "2026-08-01T00:00:00.000Z", "full")).toBe(true);
  });

  it("is stale when both differ", () => {
    expect(isStoryStale(entry, "2026-09-01T00:00:00.000Z", "full")).toBe(true);
  });
});

describe("parseCachedStory", () => {
  const valid: CachedStory = {
    contentVersion: "2026-08-01T00:00:00.000Z",
    entitlement: "free",
    fetchedAt: "2026-08-01T00:00:00.000Z",
    payload: {
      key: "brno",
      title: "The Brno Files",
      city: "Brno",
      blurb: "A story.",
      centerLat: 49.2,
      centerLng: 16.6,
      initialZoom: 13,
      allowedDiffMeters: 150,
      items: [],
      missions: [],
    },
  };

  it("round-trips a valid entry", () => {
    expect(parseCachedStory(JSON.stringify(valid))).toEqual(valid);
  });

  it("returns null for a missing entry", () => {
    expect(parseCachedStory(null)).toBeNull();
  });

  it("returns null for malformed JSON rather than throwing", () => {
    expect(parseCachedStory("{not json")).toBeNull();
  });

  it("returns null when required fields are missing", () => {
    expect(parseCachedStory(JSON.stringify({ contentVersion: "x" }))).toBeNull();
  });

  it("returns null when the payload is not a story", () => {
    expect(parseCachedStory(JSON.stringify({ ...valid, payload: 42 }))).toBeNull();
  });
});

describe("parseCachedProgress", () => {
  it("round-trips a valid entry", () => {
    const p = {
      currentMissionKey: "a",
      playerItems: ["lamp"],
      playerChoices: [],
      localUpdatedAt: "2026-08-01T00:00:00.000Z",
      dirty: true,
    };
    expect(parseCachedProgress(JSON.stringify(p))).toEqual(p);
  });

  it("returns null for malformed data", () => {
    expect(parseCachedProgress("nonsense")).toBeNull();
    expect(parseCachedProgress(JSON.stringify({ playerItems: "not an array" }))).toBeNull();
  });

  it("accepts a null currentMissionKey, which is a real state", () => {
    const p = {
      currentMissionKey: null,
      playerItems: [],
      playerChoices: [],
      localUpdatedAt: "2026-08-01T00:00:00.000Z",
      dirty: false,
    };
    expect(parseCachedProgress(JSON.stringify(p))).toEqual(p);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx vitest run utils/cache.test.ts`
Expected: FAIL — cannot find module `./cache`.

- [ ] **Step 3: Write the module**

Create `mobile/utils/cache.ts`:

```typescript
/**
 * Keys and staleness rules for on-device content.
 *
 * Pure by design - no storage, no React - so every rule here is unit-tested
 * directly. The storage adapter below it is thin enough not to need tests;
 * this is where the thinking lives.
 */

import type { StoryDetail, StorySummary } from "@/types";

/**
 * Bumped only when the shape of a cached entry changes. Entries written under
 * an older schema are simply never read, because their keys no longer match.
 */
export const CACHE_SCHEMA_VERSION = "v1";

export type Entitlement = "free" | "full";

export function entitlementOf(ownsFullGame: boolean): Entitlement {
  return ownsFullGame ? "full" : "free";
}

/**
 * Every key carries the user id.
 *
 * Cached payloads are entitlement-shaped: a free player's copy of a story has
 * its paid missions stripped. Two accounts on one device must never read each
 * other's entries, and the catalogue has already leaked across accounts once
 * (see docs/story-sets-follow-ups.md). Putting the user in the key means
 * logout has nothing to clean up - correctness by construction rather than by
 * remembering to tidy.
 */
export function catalogueKey(userId: string): string {
  return `cache:${CACHE_SCHEMA_VERSION}:${userId}:catalogue`;
}

export function storyCacheKey(userId: string, storyKey: string): string {
  return `cache:${CACHE_SCHEMA_VERSION}:${userId}:story:${storyKey}`;
}

export function progressKey(userId: string, storyKey: string): string {
  return `progress:${CACHE_SCHEMA_VERSION}:${userId}:${storyKey}`;
}

export interface CachedStory {
  contentVersion: string;
  entitlement: Entitlement;
  fetchedAt: string;
  payload: StoryDetail;
}

export interface CachedProgress {
  currentMissionKey: string | null;
  playerItems: string[];
  playerChoices: string[];
  localUpdatedAt: string;
  dirty: boolean;
}

/**
 * A download is stale when the story's content changed, or when the player's
 * entitlement no longer matches what the copy was fetched under.
 *
 * The second half matters as much as the first: buying the full game moves no
 * timestamp, but it changes what the payload should contain. Without it, a
 * player pays and their downloaded stories keep showing locked missions.
 */
export function isStoryStale(
  entry: Pick<CachedStory, "contentVersion" | "entitlement">,
  serverContentVersion: string,
  entitlement: Entitlement
): boolean {
  return (
    entry.contentVersion !== serverContentVersion || entry.entitlement !== entitlement
  );
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

/**
 * Anything malformed reads as "not cached" rather than throwing. A corrupt
 * entry should cost the player a re-download, never a crash on launch.
 */
export function parseCachedStory(raw: string | null): CachedStory | null {
  const value = parseJson(raw);
  if (!isObject(value)) return null;

  const { contentVersion, entitlement, fetchedAt, payload } = value;
  if (typeof contentVersion !== "string") return null;
  if (entitlement !== "free" && entitlement !== "full") return null;
  if (typeof fetchedAt !== "string") return null;
  if (!isObject(payload) || typeof payload.key !== "string") return null;

  return {
    contentVersion,
    entitlement,
    fetchedAt,
    payload: payload as unknown as StoryDetail,
  };
}

export function parseCachedProgress(raw: string | null): CachedProgress | null {
  const value = parseJson(raw);
  if (!isObject(value)) return null;

  const { currentMissionKey, playerItems, playerChoices, localUpdatedAt, dirty } =
    value;
  if (currentMissionKey !== null && typeof currentMissionKey !== "string") return null;
  if (!isStringArray(playerItems)) return null;
  if (!isStringArray(playerChoices)) return null;
  if (typeof localUpdatedAt !== "string") return null;
  if (typeof dirty !== "boolean") return null;

  return { currentMissionKey, playerItems, playerChoices, localUpdatedAt, dirty };
}

export function parseCachedCatalogue(raw: string | null): StorySummary[] | null {
  const value = parseJson(raw);
  if (!Array.isArray(value)) return null;
  if (!value.every((s) => isObject(s) && typeof s.key === "string")) return null;
  return value as unknown as StorySummary[];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd mobile && npx vitest run utils/cache.test.ts`
Expected: PASS.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add mobile/utils/cache.ts mobile/utils/cache.test.ts
git commit -m "Add cache keys and staleness rules"
```

---

### Task 6: The content cache service

Joins the pure rules to the storage adapter. Thin, but it is where reads and writes actually happen, so it gets tests with the adapter mocked.

**Files:**
- Create: `mobile/services/contentCache.ts`
- Create: `mobile/services/contentCache.test.ts`

**Interfaces:**
- Consumes: everything from Task 5; `readString`/`writeString`/`removeKey` from Task 4.
- Produces:
  - `readStory(userId, storyKey): Promise<CachedStory | null>`
  - `writeStory(userId, storyKey, entry: CachedStory): Promise<void>`
  - `removeStory(userId, storyKey): Promise<void>`
  - `readCatalogue(userId): Promise<StorySummary[] | null>`
  - `writeCatalogue(userId, stories: StorySummary[]): Promise<void>`
  - `readProgress(userId, storyKey): Promise<CachedProgress | null>`
  - `writeProgress(userId, storyKey, progress: CachedProgress): Promise<void>`
- Tasks 7, 8, 9, 10 and 11 consume these.

- [ ] **Step 1: Write the failing test**

Create `mobile/services/contentCache.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as storage from "./storage";
import {
  readStory,
  writeStory,
  removeStory,
  readCatalogue,
  writeCatalogue,
  readProgress,
  writeProgress,
} from "./contentCache";
import { storyCacheKey, progressKey, catalogueKey, type CachedStory } from "@/utils/cache";

vi.mock("./storage", () => ({
  readString: vi.fn(),
  writeString: vi.fn(async () => undefined),
  removeKey: vi.fn(async () => undefined),
  allKeys: vi.fn(async () => []),
}));

const entry: CachedStory = {
  contentVersion: "2026-08-01T00:00:00.000Z",
  entitlement: "free",
  fetchedAt: "2026-08-01T00:00:00.000Z",
  payload: {
    key: "brno",
    title: "The Brno Files",
    city: "Brno",
    blurb: "A story.",
    centerLat: 49.2,
    centerLng: 16.6,
    initialZoom: 13,
    allowedDiffMeters: 150,
    items: [],
    missions: [],
  },
};

describe("contentCache stories", () => {
  beforeEach(() => vi.clearAllMocks());

  it("writes a story under the user's story key", async () => {
    await writeStory("user-1", "brno", entry);

    expect(storage.writeString).toHaveBeenCalledWith(
      storyCacheKey("user-1", "brno"),
      JSON.stringify(entry)
    );
  });

  it("reads a story back", async () => {
    vi.mocked(storage.readString).mockResolvedValue(JSON.stringify(entry));

    expect(await readStory("user-1", "brno")).toEqual(entry);
  });

  it("returns null when nothing is cached", async () => {
    vi.mocked(storage.readString).mockResolvedValue(null);

    expect(await readStory("user-1", "brno")).toBeNull();
  });

  // A corrupt entry must cost a re-download, never a crash on launch.
  it("returns null for a corrupt entry instead of throwing", async () => {
    vi.mocked(storage.readString).mockResolvedValue("{{{");

    expect(await readStory("user-1", "brno")).toBeNull();
  });

  it("removes a story", async () => {
    await removeStory("user-1", "brno");

    expect(storage.removeKey).toHaveBeenCalledWith(storyCacheKey("user-1", "brno"));
  });
});

describe("contentCache catalogue and progress", () => {
  beforeEach(() => vi.clearAllMocks());

  it("writes and reads the catalogue", async () => {
    const stories = [{ key: "brno" }] as never;
    await writeCatalogue("user-1", stories);
    expect(storage.writeString).toHaveBeenCalledWith(
      catalogueKey("user-1"),
      JSON.stringify(stories)
    );

    vi.mocked(storage.readString).mockResolvedValue(JSON.stringify(stories));
    expect(await readCatalogue("user-1")).toEqual(stories);
  });

  it("writes and reads progress", async () => {
    const progress = {
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
      localUpdatedAt: "2026-08-01T00:00:00.000Z",
      dirty: true,
    };
    await writeProgress("user-1", "brno", progress);
    expect(storage.writeString).toHaveBeenCalledWith(
      progressKey("user-1", "brno"),
      JSON.stringify(progress)
    );

    vi.mocked(storage.readString).mockResolvedValue(JSON.stringify(progress));
    expect(await readProgress("user-1", "brno")).toEqual(progress);
  });

  it("keeps one user's progress away from another's", async () => {
    await writeProgress("user-1", "brno", {
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
      localUpdatedAt: "2026-08-01T00:00:00.000Z",
      dirty: false,
    });

    const writtenKey = vi.mocked(storage.writeString).mock.calls[0][0];
    expect(writtenKey).not.toContain("user-2");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx vitest run services/contentCache.test.ts`
Expected: FAIL — cannot find module `./contentCache`.

- [ ] **Step 3: Write the service**

Create `mobile/services/contentCache.ts`:

```typescript
import { readString, writeString, removeKey } from "./storage";
import {
  catalogueKey,
  storyCacheKey,
  progressKey,
  parseCachedStory,
  parseCachedProgress,
  parseCachedCatalogue,
  type CachedStory,
  type CachedProgress,
} from "@/utils/cache";
import type { StorySummary } from "@/types";

/**
 * On-device content. Joins the pure key and parsing rules in utils/cache to
 * the storage adapter; holds no rules of its own.
 *
 * storiesApi deliberately knows nothing about this module. Keeping the cache
 * out of the network layer is what lets download state be an explicit, visible
 * thing rather than a side effect of fetching.
 */

export async function readStory(
  userId: string,
  storyKey: string
): Promise<CachedStory | null> {
  return parseCachedStory(await readString(storyCacheKey(userId, storyKey)));
}

export async function writeStory(
  userId: string,
  storyKey: string,
  entry: CachedStory
): Promise<void> {
  await writeString(storyCacheKey(userId, storyKey), JSON.stringify(entry));
}

export async function removeStory(userId: string, storyKey: string): Promise<void> {
  await removeKey(storyCacheKey(userId, storyKey));
}

export async function readCatalogue(userId: string): Promise<StorySummary[] | null> {
  return parseCachedCatalogue(await readString(catalogueKey(userId)));
}

export async function writeCatalogue(
  userId: string,
  stories: StorySummary[]
): Promise<void> {
  await writeString(catalogueKey(userId), JSON.stringify(stories));
}

export async function readProgress(
  userId: string,
  storyKey: string
): Promise<CachedProgress | null> {
  return parseCachedProgress(await readString(progressKey(userId, storyKey)));
}

export async function writeProgress(
  userId: string,
  storyKey: string,
  progress: CachedProgress
): Promise<void> {
  await writeString(progressKey(userId, storyKey), JSON.stringify(progress));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd mobile && npx vitest run services/contentCache.test.ts`
Expected: PASS.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add mobile/services/contentCache.ts mobile/services/contentCache.test.ts
git commit -m "Add the content cache service"
```

---

### Task 7: The download store

Owns each story's download state. The single source the UI reads, so the list and the detail screen can never disagree about what is on the phone.

**Files:**
- Create: `mobile/stores/downloadStore.ts`
- Create: `mobile/stores/downloadStore.test.ts`

**Interfaces:**
- Consumes: `readStory`/`writeStory`/`removeStory` (Task 6), `isStoryStale`/`entitlementOf` (Task 5), `storiesApi.get` (existing), `StorySummary.contentVersion` (Task 2).
- Produces:
  - `type DownloadState = "not-downloaded" | "downloading" | "ready" | "update-available" | "failed"`
  - `useDownloadStore` with state `entries: Record<string, { state: DownloadState; error?: string; contentVersion?: string }>`
  - actions `download(userId, storyKey, ownsFullGame)`, `remove(userId, storyKey)`, `reconcile(userId, catalogue, ownsFullGame)`, `reset()`
  - selector `downloadStateFor(storyKey): DownloadState`
- Tasks 8, 9 and 12 consume these.

- [ ] **Step 1: Write the failing test**

Create `mobile/stores/downloadStore.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useDownloadStore } from "./downloadStore";
import * as cache from "@/services/contentCache";
import { storiesApi } from "@/services/api";
import type { StoryDetail, StorySummary } from "@/types";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock("@/services/api", () => ({
  storiesApi: { list: vi.fn(), get: vi.fn(), getProgress: vi.fn(), saveProgress: vi.fn() },
  authApi: { login: vi.fn(), register: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}));

vi.mock("@/services/contentCache", () => ({
  readStory: vi.fn(async () => null),
  writeStory: vi.fn(async () => undefined),
  removeStory: vi.fn(async () => undefined),
  readCatalogue: vi.fn(async () => null),
  writeCatalogue: vi.fn(async () => undefined),
  readProgress: vi.fn(async () => null),
  writeProgress: vi.fn(async () => undefined),
}));

const detail: StoryDetail = {
  key: "brno",
  title: "The Brno Files",
  city: "Brno",
  blurb: "A story.",
  centerLat: 49.2,
  centerLng: 16.6,
  initialZoom: 13,
  allowedDiffMeters: 150,
  items: [],
  missions: [],
};

function summary(key: string, contentVersion: string): StorySummary {
  return {
    key,
    title: `Story ${key}`,
    city: "Brno",
    blurb: "A story.",
    centerLat: 49.2,
    centerLng: 16.6,
    missionCount: 3,
    freeMissionCount: 2,
    started: false,
    contentVersion,
  };
}

describe("downloadStore.download", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDownloadStore.getState().reset();
  });

  it("ends in ready and writes the story to the cache", async () => {
    vi.mocked(storiesApi.get).mockResolvedValue(detail);

    await useDownloadStore.getState().download("user-1", "brno", false);

    expect(useDownloadStore.getState().entries.brno.state).toBe("ready");
    expect(cache.writeStory).toHaveBeenCalledOnce();
  });

  it("records the entitlement it was fetched under", async () => {
    vi.mocked(storiesApi.get).mockResolvedValue(detail);

    await useDownloadStore.getState().download("user-1", "brno", true);

    const written = vi.mocked(cache.writeStory).mock.calls[0][2];
    expect(written.entitlement).toBe("full");
  });

  // A half-written story that plays for three missions and then dies in a
  // field is the worst available outcome.
  it("writes nothing when the fetch fails", async () => {
    vi.mocked(storiesApi.get).mockRejectedValue(new Error("offline"));

    await useDownloadStore.getState().download("user-1", "brno", false);

    expect(cache.writeStory).not.toHaveBeenCalled();
    expect(useDownloadStore.getState().entries.brno.state).toBe("failed");
  });

  it("keeps the failure reason for the UI to show", async () => {
    vi.mocked(storiesApi.get).mockRejectedValue(new Error("Network request failed"));

    await useDownloadStore.getState().download("user-1", "brno", false);

    expect(useDownloadStore.getState().entries.brno.error).toContain("Network");
  });
});

describe("downloadStore.reconcile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDownloadStore.getState().reset();
  });

  it("marks a downloaded story ready when the version still matches", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: detail,
    });

    await useDownloadStore
      .getState()
      .reconcile("user-1", [summary("brno", "v-1")], false);

    expect(useDownloadStore.getState().entries.brno.state).toBe("ready");
  });

  it("marks it update-available when the server version moved", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: detail,
    });

    await useDownloadStore
      .getState()
      .reconcile("user-1", [summary("brno", "v-2")], false);

    expect(useDownloadStore.getState().entries.brno.state).toBe("update-available");
  });

  it("marks it update-available after the player buys the full game", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: detail,
    });

    await useDownloadStore
      .getState()
      .reconcile("user-1", [summary("brno", "v-1")], true);

    expect(useDownloadStore.getState().entries.brno.state).toBe("update-available");
  });

  it("reports not-downloaded when nothing is cached", async () => {
    vi.mocked(cache.readStory).mockResolvedValue(null);

    await useDownloadStore
      .getState()
      .reconcile("user-1", [summary("brno", "v-1")], false);

    expect(useDownloadStore.getState().entries.brno.state).toBe("not-downloaded");
  });
});

describe("downloadStore.remove", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDownloadStore.getState().reset();
  });

  it("drops the cached story and reports not-downloaded", async () => {
    await useDownloadStore.getState().remove("user-1", "brno");

    expect(cache.removeStory).toHaveBeenCalledWith("user-1", "brno");
    expect(useDownloadStore.getState().entries.brno.state).toBe("not-downloaded");
  });

  // Content is large and re-fetchable; progress is small and precious.
  // Freeing disk space must never cost the player their place in the story.
  it("leaves progress untouched when the download is removed", async () => {
    await useDownloadStore.getState().remove("user-1", "brno");

    expect(cache.writeProgress).not.toHaveBeenCalled();
    expect(cache.readProgress).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx vitest run stores/downloadStore.test.ts`
Expected: FAIL — cannot find module `./downloadStore`.

- [ ] **Step 3: Write the store**

Create `mobile/stores/downloadStore.ts`:

```typescript
import { create } from "zustand";
import { storiesApi } from "@/services/api";
import { readStory, writeStory, removeStory } from "@/services/contentCache";
import { entitlementOf, isStoryStale } from "@/utils/cache";
import type { StorySummary } from "@/types";

/**
 * What is on the phone, per story.
 *
 * The single source for anything the UI says about downloads, so the story
 * list and the story detail screen cannot disagree.
 */
export type DownloadState =
  | "not-downloaded"
  | "downloading"
  | "ready"
  | "update-available"
  | "failed";

interface DownloadEntry {
  state: DownloadState;
  error?: string;
  contentVersion?: string;
}

interface DownloadStoreState {
  entries: Record<string, DownloadEntry>;
}

interface DownloadStoreActions {
  download: (userId: string, storyKey: string, ownsFullGame: boolean) => Promise<void>;
  remove: (userId: string, storyKey: string) => Promise<void>;
  reconcile: (
    userId: string,
    catalogue: StorySummary[],
    ownsFullGame: boolean
  ) => Promise<void>;
  reset: () => void;
}

function setEntry(
  entries: Record<string, DownloadEntry>,
  storyKey: string,
  entry: DownloadEntry
): Record<string, DownloadEntry> {
  return { ...entries, [storyKey]: entry };
}

export const useDownloadStore = create<DownloadStoreState & DownloadStoreActions>(
  (set, get) => ({
    entries: {},

    /**
     * One request, one write. The cache write happens only after the whole
     * payload has arrived, so a failure leaves nothing behind: a story is
     * either fully on the phone or not on it at all.
     */
    download: async (userId, storyKey, ownsFullGame) => {
      set({ entries: setEntry(get().entries, storyKey, { state: "downloading" }) });

      try {
        const payload = await storiesApi.get(storyKey);
        const contentVersion = new Date().toISOString();

        await writeStory(userId, storyKey, {
          contentVersion,
          entitlement: entitlementOf(ownsFullGame),
          fetchedAt: new Date().toISOString(),
          payload,
        });

        set({
          entries: setEntry(get().entries, storyKey, {
            state: "ready",
            contentVersion,
          }),
        });
      } catch (error) {
        set({
          entries: setEntry(get().entries, storyKey, {
            state: "failed",
            error: error instanceof Error ? error.message : "Download failed",
          }),
        });
      }
    },

    remove: async (userId, storyKey) => {
      await removeStory(userId, storyKey);
      set({ entries: setEntry(get().entries, storyKey, { state: "not-downloaded" }) });
    },

    /**
     * Compares what is cached against the catalogue the server just sent.
     * This is the only thing that produces `update-available`; a download is
     * otherwise pinned and never notices the world moving on.
     */
    reconcile: async (userId, catalogue, ownsFullGame) => {
      const entitlement = entitlementOf(ownsFullGame);
      let entries = get().entries;

      for (const summary of catalogue) {
        const cached = await readStory(userId, summary.key);

        if (!cached) {
          entries = setEntry(entries, summary.key, { state: "not-downloaded" });
          continue;
        }

        const stale = isStoryStale(cached, summary.contentVersion, entitlement);
        entries = setEntry(entries, summary.key, {
          state: stale ? "update-available" : "ready",
          contentVersion: cached.contentVersion,
        });
      }

      set({ entries });
    },

    reset: () => set({ entries: {} }),
  })
);

/** Reads a story's state without callers having to know the entries shape. */
export function downloadStateFor(
  entries: Record<string, DownloadEntry>,
  storyKey: string
): DownloadState {
  return entries[storyKey]?.state ?? "not-downloaded";
}
```

**Note on `contentVersion` at download time:** `storiesApi.get` returns the detail payload, which does not carry a version — the catalogue does. Stamping `new Date().toISOString()` here means the very next `reconcile` will see a mismatch and wrongly report `update-available`.

Fix it properly in Step 4 rather than shipping that bug.

- [ ] **Step 4: Pass the real content version into download**

Change the `download` signature to take the version the caller already has from the catalogue:

```typescript
  download: (
    userId: string,
    storyKey: string,
    contentVersion: string,
    ownsFullGame: boolean
  ) => Promise<void>;
```

and in the body use the argument instead of `new Date().toISOString()`:

```typescript
        const payload = await storiesApi.get(storyKey);

        await writeStory(userId, storyKey, {
          contentVersion,
          entitlement: entitlementOf(ownsFullGame),
          fetchedAt: new Date().toISOString(),
          payload,
        });
```

Update the test calls in `downloadStore.test.ts` to match — `download("user-1", "brno", "v-1", false)` — and add this test to the `download` describe block:

```typescript
  it("stores the catalogue's content version, so the next reconcile agrees", async () => {
    vi.mocked(storiesApi.get).mockResolvedValue(detail);

    await useDownloadStore.getState().download("user-1", "brno", "v-7", false);

    const written = vi.mocked(cache.writeStory).mock.calls[0][2];
    expect(written.contentVersion).toBe("v-7");
  });
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd mobile && npx vitest run stores/downloadStore.test.ts`
Expected: PASS.

- [ ] **Step 6: Typecheck and commit**

```bash
npm run typecheck
git add mobile/stores/downloadStore.ts mobile/stores/downloadStore.test.ts
git commit -m "Add the download store"
```

---

### Task 8: Play a downloaded story from the cache

Pinning: a downloaded story plays from the phone even with perfect signal, and never silently refetches.

**Files:**
- Modify: `mobile/stores/gameStore.ts` (`loadStory`)
- Modify: `mobile/stores/gameStore.test.ts`

**Interfaces:**
- Consumes: `readStory` (Task 6), `useAuthStore` for the user id.
- Produces: `loadStory(storyKey)` unchanged in signature; it now prefers cached content when present.

- [ ] **Step 1: Write the failing test**

Append to `mobile/stores/gameStore.test.ts`. Extend the existing `@/services/contentCache` mock if one is present, or add it alongside the existing mocks:

```typescript
vi.mock("@/services/contentCache", () => ({
  readStory: vi.fn(async () => null),
  writeStory: vi.fn(async () => undefined),
  removeStory: vi.fn(async () => undefined),
  readCatalogue: vi.fn(async () => null),
  writeCatalogue: vi.fn(async () => undefined),
  readProgress: vi.fn(async () => null),
  writeProgress: vi.fn(async () => undefined),
}));
```

Then:

```typescript
describe("gameStore.loadStory offline", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    useGameStore.getState().reset();
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
  });

  it("plays from the cache without touching the network", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: storyOf([unlocked("a", 0)]),
    });
    vi.mocked(storiesApi.getProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });

    await useGameStore.getState().loadStory("brno");

    expect(storiesApi.get).not.toHaveBeenCalled();
    expect(useGameStore.getState().story?.key).toBe("brno");
  });

  it("falls back to the network when nothing is cached", async () => {
    vi.mocked(cache.readStory).mockResolvedValue(null);
    vi.mocked(storiesApi.get).mockResolvedValue(storyOf([unlocked("a", 0)]));
    vi.mocked(storiesApi.getProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });

    await useGameStore.getState().loadStory("brno");

    expect(storiesApi.get).toHaveBeenCalledWith("brno");
  });

  // Pinning would mean nothing if noticing an update silently pulled the
  // player back onto the network mid-walk.
  it("plays from cache even when an update is available", async () => {
    useDownloadStore.setState({
      entries: { brno: { state: "update-available", contentVersion: "v-1" } },
    });
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: storyOf([unlocked("a", 0)]),
    });
    vi.mocked(storiesApi.getProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });

    await useGameStore.getState().loadStory("brno");

    expect(storiesApi.get).not.toHaveBeenCalled();
  });

  // A generic "Failed to load story" is useless here: the player needs to
  // know the fix is downloading it, not retrying.
  it("says the story is not downloaded when offline and uncached", async () => {
    vi.mocked(cache.readStory).mockResolvedValue(null);
    vi.mocked(storiesApi.get).mockRejectedValue(new Error("Network request failed"));

    await useGameStore.getState().loadStory("brno");

    expect(useGameStore.getState().storyError).toContain("not downloaded");
  });

  // The story is on the phone; a dead network must not stop play.
  it("still loads a cached story when the progress call fails", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: storyOf([unlocked("a", 0)]),
    });
    vi.mocked(storiesApi.getProgress).mockRejectedValue(new Error("offline"));

    await useGameStore.getState().loadStory("brno");

    expect(useGameStore.getState().story?.key).toBe("brno");
    expect(useGameStore.getState().storyError).toBeNull();
  });
});
```

Add the imports this needs at the top of the file: `import * as cache from "@/services/contentCache";`, `import { useAuthStore } from "./authStore";` and `import { useDownloadStore } from "./downloadStore";`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx vitest run stores/gameStore.test.ts`
Expected: FAIL — `storiesApi.get` is called even when a story is cached.

- [ ] **Step 3: Prefer the cache in loadStory**

In `mobile/stores/gameStore.ts`, add imports:

```typescript
import { readStory, readProgress } from "@/services/contentCache";
import { useAuthStore } from "@/stores/authStore";
```

Replace the body of `loadStory` with:

```typescript
  loadStory: async (storyKey: string) => {
    set({ isLoadingStory: true, storyError: null });

    const userId = useAuthStore.getState().user?.id;

    // A downloaded story is pinned: it plays from the phone even on a perfect
    // connection, and is never silently refetched. Only an explicit update
    // replaces it. Without this, "downloaded" would mean nothing.
    const cached = userId ? await readStory(userId, storyKey) : null;

    try {
      const story = cached ? cached.payload : await storiesApi.get(storyKey);

      // Progress is best-effort: a cached story must still open with no
      // signal. Local progress wins when the server cannot be reached.
      let progress = userId ? await readProgress(userId, storyKey) : null;
      if (!progress) {
        try {
          const remote = await storiesApi.getProgress(storyKey);
          progress = {
            currentMissionKey: remote.currentMissionKey,
            playerItems: remote.playerItems,
            playerChoices: remote.playerChoices,
            localUpdatedAt: remote.updatedAt ?? new Date().toISOString(),
            dirty: false,
          };
        } catch (error) {
          if (!cached) throw error;
          progress = null;
        }
      }

      set({
        story,
        currentMissionKey: progress?.currentMissionKey ?? null,
        playerItems: progress?.playerItems ?? [],
        playerChoices: progress?.playerChoices ?? [],
        tempSearchRadiusBonus: 0,
        isLoadingStory: false,
      });
    } catch (error) {
      // Distinguish "we could not reach the server" from "this story is not
      // on your phone" - the second has a fix the player can act on.
      set({
        storyError: cached
          ? error instanceof Error
            ? error.message
            : "Failed to load story"
          : "This story is not downloaded, and there is no connection. Download it while you have signal to play it offline.",
        isLoadingStory: false,
      });
    }
  },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd mobile && npx vitest run stores/gameStore.test.ts`
Expected: PASS, including the twelve existing `advanceToNextMission` tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add mobile/stores/gameStore.ts mobile/stores/gameStore.test.ts
git commit -m "Play a downloaded story from the cache"
```

---

### Task 9: Cache the catalogue so the story list opens offline

**Files:**
- Modify: `mobile/stores/storyStore.ts` (`fetchStories`)
- Modify: `mobile/stores/storyStore.test.ts`

**Interfaces:**
- Consumes: `readCatalogue`/`writeCatalogue` (Task 6), `useAuthStore` for the user id.
- Produces: `fetchStories()` unchanged in signature; it now writes through on success and falls back to cache on failure.

- [ ] **Step 1: Write the failing test**

Append to `mobile/stores/storyStore.test.ts`, adding the `@/services/contentCache` mock shown in Task 8 and `import { useAuthStore } from "./authStore";`:

```typescript
describe("storyStore.fetchStories offline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStoryStore.setState({ stories: [], error: null, isLoading: false });
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
  });

  it("caches the catalogue after a successful fetch", async () => {
    vi.mocked(storiesApi.list).mockResolvedValue([story("brno")]);

    await useStoryStore.getState().fetchStories();

    expect(cache.writeCatalogue).toHaveBeenCalledWith("user-1", [story("brno")]);
  });

  // Launching with no signal should show your stories, not an error screen.
  it("falls back to the cached catalogue when the network fails", async () => {
    vi.mocked(storiesApi.list).mockRejectedValue(new Error("offline"));
    vi.mocked(cache.readCatalogue).mockResolvedValue([story("brno")]);

    await useStoryStore.getState().fetchStories();

    expect(useStoryStore.getState().stories).toHaveLength(1);
    expect(useStoryStore.getState().error).toBeNull();
  });

  it("reports the error when the network fails and nothing is cached", async () => {
    vi.mocked(storiesApi.list).mockRejectedValue(new Error("offline"));
    vi.mocked(cache.readCatalogue).mockResolvedValue(null);

    await useStoryStore.getState().fetchStories();

    expect(useStoryStore.getState().stories).toEqual([]);
    expect(useStoryStore.getState().error).toBe("offline");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx vitest run stores/storyStore.test.ts`
Expected: FAIL — `writeCatalogue` never called.

- [ ] **Step 3: Write through and fall back**

In `mobile/stores/storyStore.ts`, add imports:

```typescript
import { readCatalogue, writeCatalogue } from "@/services/contentCache";
import { useAuthStore } from "@/stores/authStore";
```

Replace `fetchStories`:

```typescript
  fetchStories: async () => {
    set({ isLoading: true, error: null });
    const userId = useAuthStore.getState().user?.id;

    try {
      const stories = await storiesApi.list();
      set({ stories, isLoading: false });
      if (userId) await writeCatalogue(userId, stories);
    } catch (error) {
      // A cached catalogue is a better answer than an error screen: launching
      // with no signal should still show the stories on the phone.
      const cached = userId ? await readCatalogue(userId) : null;
      if (cached) {
        set({ stories: cached, isLoading: false });
        return;
      }

      set({
        error: error instanceof Error ? error.message : "Failed to load stories",
        isLoading: false,
      });
    }
  },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd mobile && npx vitest run stores/storyStore.test.ts`
Expected: PASS, including the seven existing `restoreSelection` tests.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck
git add mobile/stores/storyStore.ts mobile/stores/storyStore.test.ts
git commit -m "Fall back to the cached catalogue when offline"
```

---

### Task 10: Write progress to the phone first

Today every action fires a save and offline those fail silently, so the session looks fine until the app restarts and the work is gone.

**Files:**
- Modify: `mobile/stores/gameStore.ts` (`saveProgress`)
- Modify: `mobile/stores/gameStore.test.ts`

**Interfaces:**
- Consumes: `writeProgress` (Task 6).
- Produces: `saveProgress()` writes locally before attempting the network, marking the entry `dirty: true` until the server accepts it. Task 11 consumes the `dirty` flag.

- [ ] **Step 1: Write the failing test**

Append to `mobile/stores/gameStore.test.ts`:

```typescript
describe("gameStore.saveProgress writes locally first", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameStore.getState().reset();
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
    play([unlocked("a", 0), unlocked("b", 1)], "a");
  });

  it("persists to the phone even when the network succeeds", async () => {
    vi.mocked(storiesApi.saveProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });

    await useGameStore.getState().saveProgress();

    expect(cache.writeProgress).toHaveBeenCalled();
  });

  it("clears dirty once the server accepts the write", async () => {
    vi.mocked(storiesApi.saveProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });

    await useGameStore.getState().saveProgress();

    const calls = vi.mocked(cache.writeProgress).mock.calls;
    expect(calls[calls.length - 1][2].dirty).toBe(false);
  });

  // The whole point: an offline session must survive an app restart.
  it("keeps the write locally and stays dirty when the push fails", async () => {
    vi.mocked(storiesApi.saveProgress).mockRejectedValue(new Error("offline"));

    await useGameStore.getState().saveProgress();

    const calls = vi.mocked(cache.writeProgress).mock.calls;
    expect(calls[0][2].dirty).toBe(true);
    expect(calls.every((c) => c[2].dirty)).toBe(true);
  });

  it("writes locally before it tries the network", async () => {
    const order: string[] = [];
    vi.mocked(cache.writeProgress).mockImplementation(async () => {
      order.push("local");
    });
    vi.mocked(storiesApi.saveProgress).mockImplementation(async () => {
      order.push("network");
      return { currentMissionKey: "a", playerItems: [], playerChoices: [] };
    });

    await useGameStore.getState().saveProgress();

    expect(order[0]).toBe("local");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx vitest run stores/gameStore.test.ts`
Expected: FAIL — `writeProgress` never called.

- [ ] **Step 3: Write locally, then push**

In `mobile/stores/gameStore.ts`, add `writeProgress` to the `@/services/contentCache` import, then replace `saveProgress`:

```typescript
  saveProgress: async () => {
    const { story, currentMissionKey, playerItems, playerChoices } = get();
    if (!story || !currentMissionKey) return;

    const userId = useAuthStore.getState().user?.id;
    const localUpdatedAt = new Date().toISOString();

    // The local write is the one that must succeed. Before this, an offline
    // session looked fine until the app restarted and the work was gone.
    if (userId) {
      await writeProgress(userId, story.key, {
        currentMissionKey,
        playerItems,
        playerChoices,
        localUpdatedAt,
        dirty: true,
      });
    }

    try {
      await storiesApi.saveProgress(story.key, {
        currentMissionKey,
        playerItems,
        playerChoices,
        clientUpdatedAt: localUpdatedAt,
      });

      if (userId) {
        await writeProgress(userId, story.key, {
          currentMissionKey,
          playerItems,
          playerChoices,
          localUpdatedAt,
          dirty: false,
        });
      }
    } catch (error) {
      // Stays dirty; Task 11's sync retries it. Not an error the player sees.
      console.error("Failed to push progress:", error);
    }
  },
```

- [ ] **Step 4: Send the timestamp from the API client**

In `mobile/services/api.ts`, extend `saveProgress` to forward the field:

```typescript
  async saveProgress(
    key: string,
    progress: StoryProgress & { clientUpdatedAt?: string }
  ): Promise<StoryProgress> {
    return fetchWithAuth<StoryProgress>(
      `/stories/${encodeURIComponent(key)}/progress`,
      {
        method: "PUT",
        body: JSON.stringify({
          currentMissionKey: progress.currentMissionKey,
          playerItems: progress.playerItems,
          playerChoices: progress.playerChoices,
          ...(progress.clientUpdatedAt
            ? { clientUpdatedAt: progress.clientUpdatedAt }
            : {}),
        }),
      }
    );
  },
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd mobile && npx vitest run`
Expected: PASS, whole app suite.

- [ ] **Step 6: Write the failing test for debouncing**

Every action currently fires its own request. Walking through a mission is
several actions in quick succession, and offline each one is a doomed request
with a timeout attached. The local write must stay immediate; only the push
coalesces.

Append to `mobile/stores/gameStore.test.ts`:

```typescript
describe("gameStore progress pushes are debounced", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    useGameStore.getState().reset();
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
    play([unlocked("a", 0), unlocked("b", 1)], "a");
    vi.mocked(storiesApi.saveProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("writes locally on every call, without waiting", async () => {
    await useGameStore.getState().saveProgress();
    await useGameStore.getState().saveProgress();

    expect(cache.writeProgress).toHaveBeenCalledTimes(2);
  });

  it("does not push until the debounce elapses", async () => {
    await useGameStore.getState().saveProgress();

    expect(storiesApi.saveProgress).not.toHaveBeenCalled();
  });

  it("coalesces several rapid actions into one push", async () => {
    await useGameStore.getState().saveProgress();
    await useGameStore.getState().saveProgress();
    await useGameStore.getState().saveProgress();

    await vi.runAllTimersAsync();

    expect(storiesApi.saveProgress).toHaveBeenCalledTimes(1);
  });

  it("pushes the latest state, not the state at the first call", async () => {
    await useGameStore.getState().saveProgress();
    useGameStore.setState({ currentMissionKey: "b" });
    await useGameStore.getState().saveProgress();

    await vi.runAllTimersAsync();

    expect(storiesApi.saveProgress).toHaveBeenCalledWith(
      "brno",
      expect.objectContaining({ currentMissionKey: "b" })
    );
  });
});
```

Add `afterEach` to the vitest import at the top of the file.

- [ ] **Step 7: Run test to verify it fails**

Run: `cd mobile && npx vitest run stores/gameStore.test.ts`
Expected: FAIL — the push happens immediately, so "does not push until the
debounce elapses" fails and the coalescing test sees three calls.

- [ ] **Step 8: Split the local write from the debounced push**

In `mobile/stores/gameStore.ts`, add above the store:

```typescript
/**
 * Pending pushes, keyed by story. Module-level rather than store state
 * because a timer is not something a component should re-render on.
 */
const pushTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Long enough to swallow a burst of actions, short enough to feel immediate. */
const PUSH_DEBOUNCE_MS = 2000;
```

Replace the body of `saveProgress` so the local write stays immediate and the
push is scheduled:

```typescript
  saveProgress: async () => {
    const { story, currentMissionKey, playerItems, playerChoices } = get();
    if (!story || !currentMissionKey) return;

    const userId = useAuthStore.getState().user?.id;
    const localUpdatedAt = new Date().toISOString();

    // The local write is the one that must succeed, and it must not wait.
    // Before this, an offline session looked fine until the app restarted
    // and the work was gone.
    if (userId) {
      await writeProgress(userId, story.key, {
        currentMissionKey,
        playerItems,
        playerChoices,
        localUpdatedAt,
        dirty: true,
      });
    }

    // Coalesce the push. Walking through a mission is several actions in a
    // row; offline, each one would otherwise be its own doomed request.
    const existing = pushTimers.get(story.key);
    if (existing) clearTimeout(existing);

    pushTimers.set(
      story.key,
      setTimeout(() => {
        pushTimers.delete(story.key);
        void get().pushProgress();
      }, PUSH_DEBOUNCE_MS)
    );
  },

  /**
   * Sends the current state to the server. Reads state fresh rather than
   * closing over it, so a debounced push carries the latest values rather
   * than whatever was true when the timer was set.
   */
  pushProgress: async () => {
    const { story, currentMissionKey, playerItems, playerChoices } = get();
    if (!story || !currentMissionKey) return;

    const userId = useAuthStore.getState().user?.id;
    const local = userId ? await readProgress(userId, story.key) : null;
    const localUpdatedAt = local?.localUpdatedAt ?? new Date().toISOString();

    try {
      await storiesApi.saveProgress(story.key, {
        currentMissionKey,
        playerItems,
        playerChoices,
        clientUpdatedAt: localUpdatedAt,
      });

      if (userId) {
        await writeProgress(userId, story.key, {
          currentMissionKey,
          playerItems,
          playerChoices,
          localUpdatedAt,
          dirty: false,
        });
      }
    } catch (error) {
      // Stays dirty; syncProgress retries it on the next trigger.
      console.error("Failed to push progress:", error);
    }
  },
```

Add `pushProgress: () => Promise<void>;` to the `GameActions` interface.

- [ ] **Step 9: Update the earlier push tests to drive the timer**

The four tests from Step 1 assert push behaviour, which is now debounced. In
that describe block add `vi.useFakeTimers()` in `beforeEach` and
`vi.useRealTimers()` in `afterEach`, and insert `await vi.runAllTimersAsync();`
after each `await useGameStore.getState().saveProgress();` that asserts on
`storiesApi.saveProgress` or on a `dirty: false` write.

The "writes locally before it tries the network" test still holds: the local
write happens before the timer is even set.

- [ ] **Step 10: Run tests to verify they pass**

Run: `cd mobile && npx vitest run`
Expected: PASS, whole app suite.

- [ ] **Step 11: Typecheck and commit**

```bash
npm run typecheck
git add mobile/stores/gameStore.ts mobile/stores/gameStore.test.ts mobile/services/api.ts
git commit -m "Write progress to the phone first, and debounce the push"
```

---

### Task 11: Sync dirty progress when signal returns

**Files:**
- Create: `mobile/services/progressSync.ts`
- Create: `mobile/services/progressSync.test.ts`
- Modify: `mobile/app/(game)/index.tsx` (trigger on focus)

**Interfaces:**
- Consumes: `readProgress`/`writeProgress` (Task 6), `storiesApi.saveProgress` (Task 10), `ApiError` (existing, carries `status`).
- Produces: `syncProgress(userId, storyKey): Promise<"clean" | "pushed" | "adopted" | "failed">`.

- [ ] **Step 1: Write the failing test**

Create `mobile/services/progressSync.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { syncProgress } from "./progressSync";
import * as cache from "./contentCache";
import { storiesApi } from "./api";
import { ApiError } from "./api";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock("./contentCache", () => ({
  readProgress: vi.fn(async () => null),
  writeProgress: vi.fn(async () => undefined),
  readStory: vi.fn(async () => null),
  writeStory: vi.fn(async () => undefined),
  removeStory: vi.fn(async () => undefined),
  readCatalogue: vi.fn(async () => null),
  writeCatalogue: vi.fn(async () => undefined),
}));

const dirty = {
  currentMissionKey: "b",
  playerItems: ["lamp"],
  playerChoices: [],
  localUpdatedAt: "2026-08-18T12:00:00.000Z",
  dirty: true,
};

describe("syncProgress", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(storiesApi, "saveProgress");
  });

  it("does nothing when there is no local progress", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(null);

    expect(await syncProgress("user-1", "brno")).toBe("clean");
    expect(storiesApi.saveProgress).not.toHaveBeenCalled();
  });

  it("does nothing when local progress is already clean", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue({ ...dirty, dirty: false });

    expect(await syncProgress("user-1", "brno")).toBe("clean");
    expect(storiesApi.saveProgress).not.toHaveBeenCalled();
  });

  it("pushes dirty progress and marks it clean", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(dirty);
    vi.mocked(storiesApi.saveProgress).mockResolvedValue({
      currentMissionKey: "b",
      playerItems: ["lamp"],
      playerChoices: [],
    });

    expect(await syncProgress("user-1", "brno")).toBe("pushed");
    const written = vi.mocked(cache.writeProgress).mock.calls[0][2];
    expect(written.dirty).toBe(false);
  });

  // A rejected write must converge on the server's copy, not retry forever.
  it("adopts the server copy when the push is rejected as stale", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(dirty);
    vi.mocked(storiesApi.saveProgress).mockRejectedValue(
      new ApiError("Progress superseded by a newer save", 409, {
        currentMissionKey: "c",
        playerItems: ["torch"],
        playerChoices: ["x"],
        updatedAt: "2026-08-18T13:00:00.000Z",
      })
    );

    expect(await syncProgress("user-1", "brno")).toBe("adopted");
    const written = vi.mocked(cache.writeProgress).mock.calls[0][2];
    expect(written.currentMissionKey).toBe("c");
    expect(written.dirty).toBe(false);
  });

  it("stays dirty when the push fails for any other reason", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(dirty);
    vi.mocked(storiesApi.saveProgress).mockRejectedValue(new Error("offline"));

    expect(await syncProgress("user-1", "brno")).toBe("failed");
    expect(cache.writeProgress).not.toHaveBeenCalled();
  });
});
```

Check `ApiError`'s constructor signature in `mobile/services/api.ts` before writing this test and match it exactly — it is `(message, status, data)` at the time of writing, but confirm.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx vitest run services/progressSync.test.ts`
Expected: FAIL — cannot find module `./progressSync`.

- [ ] **Step 3: Write the sync**

Create `mobile/services/progressSync.ts`:

```typescript
import { readProgress, writeProgress } from "./contentCache";
import { storiesApi, ApiError } from "./api";
import type { CachedProgress } from "@/utils/cache";

export type SyncOutcome = "clean" | "pushed" | "adopted" | "failed";

function isSuperseded(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 409;
}

/**
 * Pushes local progress if it has not yet been accepted by the server.
 *
 * A 409 means the server holds something newer. Adopting its copy is what
 * makes the client converge; retrying a write that can never win would leave
 * the phone permanently dirty.
 */
export async function syncProgress(
  userId: string,
  storyKey: string
): Promise<SyncOutcome> {
  const local = await readProgress(userId, storyKey);
  if (!local || !local.dirty) return "clean";

  try {
    await storiesApi.saveProgress(storyKey, {
      currentMissionKey: local.currentMissionKey,
      playerItems: local.playerItems,
      playerChoices: local.playerChoices,
      clientUpdatedAt: local.localUpdatedAt,
    });

    await writeProgress(userId, storyKey, { ...local, dirty: false });
    return "pushed";
  } catch (error) {
    if (isSuperseded(error)) {
      const server = error.data as Partial<CachedProgress> & {
        updatedAt?: string;
      };

      await writeProgress(userId, storyKey, {
        currentMissionKey: server.currentMissionKey ?? null,
        playerItems: server.playerItems ?? [],
        playerChoices: server.playerChoices ?? [],
        localUpdatedAt: server.updatedAt ?? new Date().toISOString(),
        dirty: false,
      });
      return "adopted";
    }

    // Still dirty. Left exactly as it was, to be retried on the next trigger.
    return "failed";
  }
}
```

If `ApiError` does not expose `status` and `data` publicly, add them — check the class definition at `mobile/services/api.ts:21` first.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd mobile && npx vitest run services/progressSync.test.ts`
Expected: PASS.

- [ ] **Step 5: Trigger sync when the game screen gains focus**

In `mobile/app/(game)/index.tsx`, add imports:

```typescript
import { useFocusEffect } from "expo-router";
import { useCallback as useReactCallback } from "react";
import { syncProgress } from "@/services/progressSync";
import { useAuthStore } from "@/stores/authStore";
```

`useCallback` is already imported in that file — use the existing import rather than the aliased one, and drop the alias line.

Add near the other effects:

```typescript
  // Sync on focus: returning to the game is the most common moment a phone
  // has regained signal after a walk.
  useFocusEffect(
    useCallback(() => {
      const userId = useAuthStore.getState().user?.id;
      if (!userId || !selectedStoryKey) return;

      void syncProgress(userId, selectedStoryKey).then((outcome) => {
        // "adopted" means the server held something newer and this phone's
        // work was discarded. Silently rewriting what the player is looking
        // at would be worse than telling them.
        if (outcome === "adopted") {
          void loadStory(selectedStoryKey);
          setSearchPopup({
            show: true,
            type: "failure",
            message:
              "Your progress was updated from another session, so this story has been reloaded from where you left off there.",
          });
        }
      });
    }, [selectedStoryKey, loadStory])
  );
```

`loadStory` and `setSearchPopup` are both already in scope in this component —
`loadStory` from the `useGameStore()` destructure at the top, `setSearchPopup`
from its `useState`. Reloading is what makes the adopted state visible: the
store still holds the discarded values until something replaces them.

- [ ] **Step 6: Run the whole app suite and typecheck**

Run: `cd mobile && npx vitest run && npm run typecheck`
Expected: PASS, clean.

- [ ] **Step 7: Commit**

```bash
git add mobile/services/progressSync.ts mobile/services/progressSync.test.ts "mobile/app/(game)/index.tsx"
git commit -m "Sync dirty progress, adopting the server copy when superseded"
```

---

### Task 12: The download UI

**Files:**
- Create: `mobile/components/DownloadBadge.tsx`
- Modify: `mobile/components/StoryCard.tsx`
- Modify: `mobile/app/(stories)/[key].tsx`
- Modify: `mobile/app/(stories)/index.tsx`

**Interfaces:**
- Consumes: `useDownloadStore`, `downloadStateFor`, `DownloadState` (Task 7); `useAuthStore` for `user.id` and `user.ownsFullGame`; `StorySummary.contentVersion` (Task 2).
- Produces: no new exports consumed by later tasks.

- [ ] **Step 1: Write the badge**

Create `mobile/components/DownloadBadge.tsx`:

```typescript
import { View, Text } from "react-native";
import { Check, Download, RefreshCw, AlertCircle } from "lucide-react-native";
import type { DownloadState } from "@/stores/downloadStore";

const LABELS: Record<DownloadState, string | null> = {
  "not-downloaded": null,
  downloading: "Downloading",
  ready: "Downloaded",
  "update-available": "Update available",
  failed: "Download failed",
};

/**
 * The story list's answer to "what can I walk away with?". Renders nothing
 * for a story that was never downloaded - an absent badge is the quietest
 * way to say "not on this phone".
 */
export function DownloadBadge({ state }: { state: DownloadState }) {
  const label = LABELS[state];
  if (!label) return null;

  const icon =
    state === "ready" ? (
      <Check size={12} color="#4ade80" />
    ) : state === "update-available" ? (
      <RefreshCw size={12} color="#facc15" />
    ) : state === "failed" ? (
      <AlertCircle size={12} color="#f87171" />
    ) : (
      <Download size={12} color="#f2e5d5" />
    );

  return (
    <View className="flex-row items-center gap-1">
      {icon}
      <Text className="text-xs text-map-white/70">{label}</Text>
    </View>
  );
}
```

- [ ] **Step 2: Show the badge on the story list**

In `mobile/components/StoryCard.tsx`, accept an optional `downloadState?: DownloadState` prop and render `<DownloadBadge state={downloadState ?? "not-downloaded"} />` in the card's metadata row, beside the existing mission counts.

In `mobile/app/(stories)/index.tsx`, subscribe to the store and reconcile once the catalogue arrives:

```typescript
  const entries = useDownloadStore((s) => s.entries);
  const reconcile = useDownloadStore((s) => s.reconcile);

  useEffect(() => {
    const user = useAuthStore.getState().user;
    if (user && stories.length > 0) {
      void reconcile(user.id, stories, user.ownsFullGame);
    }
  }, [stories, reconcile]);
```

and pass `downloadState={downloadStateFor(entries, story.key)}` to each `StoryCard`.

- [ ] **Step 3: Add the actions to the story detail screen**

In `mobile/app/(stories)/[key].tsx`, add below the existing Continue button:

```typescript
  const entries = useDownloadStore((s) => s.entries);
  const download = useDownloadStore((s) => s.download);
  const removeDownload = useDownloadStore((s) => s.remove);
  const state = downloadStateFor(entries, key);
  const summary = useStoryStore((s) => s.stories.find((x) => x.key === key));

  const handleDownload = async () => {
    const user = useAuthStore.getState().user;
    if (!user || !summary) return;
    await download(user.id, key, summary.contentVersion, user.ownsFullGame);
  };

  const handleDelete = async () => {
    const user = useAuthStore.getState().user;
    if (!user) return;
    await removeDownload(user.id, key);
  };
```

Render, beneath Continue:

```tsx
      {state === "downloading" ? (
        <View className="flex-row items-center gap-2 py-3">
          <ActivityIndicator color="#f2e5d5" />
          <Text className="text-map-white">Downloading…</Text>
        </View>
      ) : state === "ready" ? (
        <Button onPress={handleDelete} variant="secondary">
          <Text className="text-map-white">Remove download</Text>
        </Button>
      ) : state === "update-available" ? (
        <Button onPress={handleDownload} variant="primary">
          <Text className="text-map-white">Update download</Text>
        </Button>
      ) : (
        <Button onPress={handleDownload} variant="secondary">
          <Text className="text-map-white">
            {state === "failed" ? "Retry download" : "Download for offline"}
          </Text>
        </Button>
      )}

      {state === "failed" && entries[key]?.error && (
        <Text className="text-sm text-red-300 mt-2">{entries[key].error}</Text>
      )}
```

Check `Button`'s actual `variant` values in `mobile/components/Button.tsx` and use ones that exist.

- [ ] **Step 4: Typecheck**

Run: `npm run typecheck`
Expected: clean.

- [ ] **Step 5: Verify on a device**

This is the part no test covers. Build and run:

```bash
cd mobile && npx expo run:ios
```

Then, logged in as `walk@test.dev` / `password123`:

1. Download a story. The badge reads Downloaded.
2. Turn on aeroplane mode. Kill and relaunch the app. The story list still shows your stories; the downloaded one opens and plays. Mission text, distances and the scan mechanic all work. **The map is blank** — expected, and the known limitation in the spec.
3. Play a mission offline, then kill the app and relaunch, still offline. Your progress is still there.
4. Turn signal back on, open the game screen, and confirm the progress reached the server (check via `GET /api/stories/brno-noir/progress`).
5. Edit a mission's name in the database, reopen the story list, and confirm the badge turns to Update available.

- [ ] **Step 6: Commit**

```bash
git add mobile/components/DownloadBadge.tsx mobile/components/StoryCard.tsx "mobile/app/(stories)"
git commit -m "Add the download UI"
```

---

## Deliberately not in this plan

- **NetInfo.** Sync fires on app-foreground, story-open and after a successful call. Add it if those prove too slow in practice.
- **Offline map tiles.** Job 3, blocked on the MapTiler licence question. A downloaded story played offline shows correct text and distances on a blank background.
- **Clock skew beyond the future-clamp.** Recorded as a TODO in the spec and in `progressConflict.ts`. The robust fix is a monotonic version counter per progress row.
- **Cache eviction.** Nothing prunes old entries. At ~6KB a story this is not a problem yet; it becomes one at a few hundred stories.
