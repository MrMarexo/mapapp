# Story Sets With Free/Paid Gating — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Mapventure's single fixed story into a catalogue of per-city stories where the first few missions of every story are free and one account switch unlocks all of them.

**Architecture:** Stories own missions and items; progress becomes one row per user per story, keyed by mission key rather than list position. A single pure module decides what a given user may see and is the only place gating logic lives, so it can be unit-tested without a database. The app gains a story list as its entry point and a story detail screen listing missions with locked ones greyed out.

**Tech Stack:** Express 4 + Prisma 6 + PostgreSQL on the backend; Expo SDK 52 / React Native 0.76 + Zustand + NativeWind on the app; Vitest + Supertest for tests.

## Global Constraints

- Backend imports use explicit `.js` extensions (`module: NodeNext`). Every new backend import must follow this, e.g. `import { prisma } from '../lib/prisma.js'`.
- Backend port is 3002. Do not reintroduce 3001 anywhere.
- App API host comes from `EXPO_PUBLIC_DEV_API_HOST` in `mobile/.env`, defaulting to `localhost`. Never hardcode an IP.
- Prettier is NOT configured in this repo. Do not run `prettier`; match surrounding style by hand. Backend uses single quotes, app *source* uses double quotes. App *config* files (babel, tailwind, metro, vitest) use single quotes — match the file you are in.
- Changing `mobile/.env` requires `npx expo start --clear`; Metro caches inlined env values.
- Database has no real users or data. Resetting it is expected; never write a data-preserving migration.
- A mission is unlocked when `mission.isFree === true` OR `user.ownsFullGame === true`. This exact rule appears in one place only (`backend/src/lib/entitlement.ts`).
- Locked missions expose `key`, `name`, `sortOrder`, `locked: true` and nothing else.
- Test database is `mapventure_test` on port 5433 in the existing `mapventure-db` container.

## File Structure

**Backend — created**
- `backend/src/app.ts` — builds and exports the Express app with no `listen` call, so Supertest can import it
- `backend/src/lib/entitlement.ts` — pure gating: unlock rule, mission serialisation, current-mission resolution
- `backend/src/routes/stories.ts` — all four story routes
- `backend/vitest.config.ts`, `backend/.env.test` — test runner and test database config
- `backend/tests/helpers/db.ts` — truncate, user/token/story fixtures
- `backend/tests/entitlement.test.ts`, `stories.test.ts`, `progress.test.ts`, `seed.test.ts`

**Backend — modified**
- `backend/prisma/schema.prisma` — add `Story`, scope `Mission`/`Item`, rekey `GameProgress`, add `User.ownsFullGame`, drop `GameConfig`
- `backend/src/index.ts` — reduced to importing `app.ts` and listening
- `backend/prisma/seed.ts` — seeds stories
- `backend/package.json` — add `test` script and dev dependencies
- `public/mission-data.json` — restructured into a `stories` array

**Backend — deleted**
- `backend/src/routes/missions.ts`, `backend/src/routes/progress.ts` — replaced by `stories.ts`

**App — created**
- `mobile/utils/geo.ts` — pure distance maths, nearest-story pick, stored-selection resolution
- `mobile/utils/geo.test.ts`, `mobile/vitest.config.ts`
- `mobile/stores/storyStore.ts` — catalogue and selected story
- `mobile/app/(stories)/_layout.tsx`, `mobile/app/(stories)/index.tsx`, `mobile/app/(stories)/[key].tsx`
- `mobile/components/StoryCard.tsx`, `mobile/components/MissionRow.tsx`
- `mobile/components/Modal/UpgradeModal.tsx`

**App — modified**
- `mobile/hooks/useLocation.ts` — `calculateDistance` moves out, re-exported for existing callers
- `mobile/types/index.ts`, `mobile/services/api.ts`, `mobile/stores/gameStore.ts`
- `mobile/app/index.tsx`, `mobile/app/(game)/index.tsx`, `mobile/components/Drawer.tsx`, `mobile/components/Modal/index.ts`

## Addition to the spec

The spec says locked missions are "visible in the list, greyed out with a lock" but the app has **no mission list** — it shows one mission at a time in a modal. This plan adds a **story detail screen** (`app/(stories)/[key].tsx`) listing that story's missions, which is also how a player enters a story.

The list is **read-only progress display** with a single Continue/Start button that enters the game at the server-resolved current mission. Tapping an unlocked row does not jump to it — the game stays linear, as it is today. Tapping a locked row opens the upgrade prompt.

---

### Task 1: Extract the Express app and add test infrastructure

Nothing can be tested while `index.ts` calls `app.listen` at import time. This task makes the app importable and stands up Vitest.

**Files:**
- Create: `backend/src/app.ts`
- Create: `backend/vitest.config.ts`
- Create: `backend/.env.test`
- Create: `backend/tests/health.test.ts`
- Modify: `backend/src/index.ts` (replace entire contents)
- Modify: `backend/package.json` (scripts + devDependencies)

**Interfaces:**
- Consumes: nothing
- Produces: `createApp(): express.Express` from `src/app.ts`, imported by every API test and by `index.ts`

- [ ] **Step 1: Install test dependencies**

```bash
cd backend
npm install -D vitest@^2.1.0 supertest@^7.0.0 @types/supertest@^6.0.0
```

- [ ] **Step 2: Create the test database**

```bash
docker exec mapventure-db psql -U mapventure -d mapventure \
  -c "CREATE DATABASE mapventure_test;"
```

Expected: `CREATE DATABASE`. If it already exists, `psql` errors with "already exists" — that is fine, continue.

- [ ] **Step 3: Create `backend/.env.test`**

```
DATABASE_URL="postgresql://mapventure:mapventure_secret@localhost:5433/mapventure_test?schema=public"
JWT_SECRET="test-secret-not-for-production"
JWT_EXPIRES_IN="7d"
NODE_ENV="test"
```

- [ ] **Step 4: Create `backend/vitest.config.ts`**

The `alias` entry is required: this codebase imports `./foo.js` from TypeScript, and Vite cannot resolve that to `foo.ts` without it. `fileParallelism: false` is required because all test files share one database.

```ts
import { defineConfig } from 'vitest/config';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.test' });

export default defineConfig({
  resolve: {
    alias: [{ find: /^(\.{1,2}\/.*)\.js$/, replacement: '$1' }],
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? '',
      JWT_SECRET: process.env.JWT_SECRET ?? '',
      NODE_ENV: 'test',
    },
  },
});
```

- [ ] **Step 5: Write the failing test**

Create `backend/tests/health.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('health', () => {
  it('responds ok without authentication', async () => {
    const res = await request(createApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
```

- [ ] **Step 6: Add the test script to `backend/package.json`**

Add to `"scripts"`:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 7: Run the test to verify it fails**

Run: `cd backend && npm test`
Expected: FAIL — cannot resolve `../src/app.js` (the file does not exist yet).

- [ ] **Step 8: Create `backend/src/app.ts`**

```ts
import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth.js';
import { missionsRouter } from './routes/missions.js';
import { progressRouter } from './routes/progress.js';
import { errorHandler } from './middleware/errorHandler.js';

/**
 * Builds the Express app. Kept free of `listen` so tests can import it.
 */
export function createApp() {
  const app = express();

  app.use(cors({ origin: '*', credentials: true }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/missions', missionsRouter);
  app.use('/api/progress', progressRouter);

  app.use(errorHandler);

  return app;
}
```

- [ ] **Step 9: Replace `backend/src/index.ts` entirely**

```ts
import dotenv from 'dotenv';
import { createApp } from './app.js';

dotenv.config();

const PORT = process.env.PORT || 3002;

createApp().listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📚 Health check: http://localhost:${PORT}/health`);
});
```

- [ ] **Step 10: Run the test to verify it passes**

Run: `cd backend && npm test`
Expected: PASS, 1 test.

- [ ] **Step 11: Verify the real server still starts**

Run: `cd backend && npx tsx src/index.ts`
Expected: `🚀 Server running on http://localhost:3002`. Stop it with Ctrl-C.

- [ ] **Step 12: Commit**

```bash
git add backend/src/app.ts backend/src/index.ts backend/vitest.config.ts \
  backend/tests/health.test.ts backend/package.json backend/package-lock.json
git commit -m "test: make Express app importable and add Vitest setup"
```

---

### Task 2: Rewrite the schema around stories

**Files:**
- Modify: `backend/prisma/schema.prisma` (replace all models)
- Create: `backend/tests/schema.test.ts`
- Create: `backend/tests/helpers/db.ts`

**Interfaces:**
- Consumes: nothing
- Produces: Prisma models `Story`, `Mission`, `Item`, `GameProgress`, `User`. Helpers from `tests/helpers/db.ts`: `resetDb()`, `createUser(email, ownsFullGame?)`, `tokenFor(user)`, `createStory(input)` — used by every later backend test.

- [ ] **Step 1: Replace the models in `backend/prisma/schema.prisma`**

Keep the `generator` and `datasource` blocks exactly as they are. Replace everything below them with:

```prisma
model User {
  id           String         @id @default(uuid())
  email        String         @unique
  passwordHash String
  ownsFullGame Boolean        @default(false)
  createdAt    DateTime       @default(now())
  updatedAt    DateTime       @updatedAt
  gameProgress GameProgress[]
}

model Story {
  id                String   @id @default(uuid())
  key               String   @unique
  title             String
  city              String
  blurb             String
  centerLat         Float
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
  key            String
  name           String
  lng            Float
  lat            Float
  initialZoom    Float   @default(17.5)
  content        String
  puzzleNote     String?
  choices        Json?
  requiresChoice Boolean @default(false)
  givesItem      String?
  isFree         Boolean @default(false)
  sortOrder      Int     @default(0)

  @@unique([storyId, key])
  @@index([storyId, sortOrder])
}

model Item {
  id          String  @id @default(uuid())
  storyId     String
  story       Story   @relation(fields: [storyId], references: [id], onDelete: Cascade)
  key         String
  name        String
  description String
  type        String
  usage       String?
  usageData   Json?

  @@unique([storyId, key])
}

model GameProgress {
  id                String   @id @default(uuid())
  userId            String
  user              User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  storyId           String
  story             Story    @relation(fields: [storyId], references: [id], onDelete: Cascade)
  currentMissionKey String
  playerItems       String[] @default([])
  playerChoices     String[] @default([])
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  @@unique([userId, storyId])
}
```

- [ ] **Step 2: Reset both databases and regenerate the client**

The old migration no longer matches. Discard migration history and start fresh.

Every command here must be non-interactive. `prisma migrate dev` against a
populated database with an empty migrations directory detects drift and **prompts
for confirmation**, which hangs a non-interactive shell — so reset first, then
create the migration against a clean database.

```bash
cd backend
rm -rf prisma/migrations

# 1. Wipe the dev database (no migrations exist yet, so this only drops).
npx prisma migrate reset --force --skip-seed --skip-generate

# 2. Create and apply the new migration against the now-clean dev database.
npx prisma migrate dev --name story_sets

# 3. Apply the same migration to the test database.
DATABASE_URL="postgresql://mapventure:mapventure_secret@localhost:5433/mapventure_test?schema=public" \
  npx prisma migrate deploy
```

Expected: step 2 prints `Your database is now in sync with your schema` and
creates `prisma/migrations/<timestamp>_story_sets/`; step 3 prints
`1 migration found` and applies it.

If step 1 fails because the database is unreachable, start it first with
`npm run db:up` from the repo root and wait for `mapventure-db` to report
healthy.

- [ ] **Step 3: Create `backend/tests/helpers/db.ts`**

```ts
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../src/lib/prisma.js';

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "GameProgress", "Mission", "Item", "Story", "User" CASCADE'
  );
}

export async function createUser(email: string, ownsFullGame = false) {
  return prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash('password123', 4),
      ownsFullGame,
    },
  });
}

export function tokenFor(user: { id: string; email: string }) {
  return jwt.sign(
    { userId: user.id, email: user.email },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );
}

export interface SeedMission {
  key: string;
  name: string;
  isFree: boolean;
  sortOrder: number;
  givesItem?: string | null;
}

/**
 * Creates a story with simple filled-in mission content.
 */
export async function createStory(input: {
  key: string;
  title?: string;
  city?: string;
  centerLat?: number;
  centerLng?: number;
  sortOrder?: number;
  allowedDiffMeters?: number;
  missions: SeedMission[];
  itemKeys?: string[];
}) {
  return prisma.story.create({
    data: {
      key: input.key,
      title: input.title ?? `Story ${input.key}`,
      city: input.city ?? 'Testville',
      blurb: 'A test story.',
      centerLat: input.centerLat ?? 49.2,
      centerLng: input.centerLng ?? 16.6,
      sortOrder: input.sortOrder ?? 0,
      allowedDiffMeters: input.allowedDiffMeters ?? 150,
      missions: {
        create: input.missions.map((m) => ({
          key: m.key,
          name: m.name,
          lat: 49.2,
          lng: 16.6,
          content: `Content for ${m.key}`,
          puzzleNote: `Hint for ${m.key}`,
          requiresChoice: false,
          givesItem: m.givesItem ?? null,
          isFree: m.isFree,
          sortOrder: m.sortOrder,
        })),
      },
      items: {
        create: (input.itemKeys ?? []).map((key) => ({
          key,
          name: key,
          description: `The ${key}`,
          type: 'permanent',
        })),
      },
    },
    include: { missions: true, items: true },
  });
}
```

- [ ] **Step 4: Write the failing test**

Create `backend/tests/schema.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { resetDb, createStory, createUser } from './helpers/db.js';

describe('schema', () => {
  beforeEach(resetDb);

  it('allows two stories to share a mission key', async () => {
    await createStory({
      key: 'brno',
      missions: [{ key: 'intro', name: 'Intro', isFree: true, sortOrder: 0 }],
    });
    await createStory({
      key: 'prague',
      missions: [{ key: 'intro', name: 'Intro', isFree: true, sortOrder: 0 }],
    });

    const missions = await prisma.mission.findMany({ where: { key: 'intro' } });
    expect(missions).toHaveLength(2);
  });

  it('rejects a duplicate mission key inside one story', async () => {
    const story = await createStory({
      key: 'brno',
      missions: [{ key: 'intro', name: 'Intro', isFree: true, sortOrder: 0 }],
    });

    await expect(
      prisma.mission.create({
        data: {
          storyId: story.id,
          key: 'intro',
          name: 'Duplicate',
          lat: 0,
          lng: 0,
          content: 'x',
          isFree: true,
          sortOrder: 1,
        },
      })
    ).rejects.toThrow();
  });

  it('defaults ownsFullGame to false and allows progress per story', async () => {
    const user = await createUser('a@test.dev');
    expect(user.ownsFullGame).toBe(false);

    const brno = await createStory({
      key: 'brno',
      missions: [{ key: 'intro', name: 'Intro', isFree: true, sortOrder: 0 }],
    });
    const prague = await createStory({
      key: 'prague',
      missions: [{ key: 'intro', name: 'Intro', isFree: true, sortOrder: 0 }],
    });

    await prisma.gameProgress.create({
      data: { userId: user.id, storyId: brno.id, currentMissionKey: 'intro' },
    });
    await prisma.gameProgress.create({
      data: { userId: user.id, storyId: prague.id, currentMissionKey: 'intro' },
    });

    const rows = await prisma.gameProgress.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(2);
  });

  it('deletes a story cascades to its missions and items', async () => {
    const story = await createStory({
      key: 'brno',
      missions: [{ key: 'intro', name: 'Intro', isFree: true, sortOrder: 0 }],
      itemKeys: ['lamp'],
    });

    await prisma.story.delete({ where: { id: story.id } });

    expect(await prisma.mission.count()).toBe(0);
    expect(await prisma.item.count()).toBe(0);
  });
});
```

- [ ] **Step 5: Run the tests**

Run: `cd backend && npm test -- schema`
Expected: PASS, 4 tests. Existing routes will not compile against the new schema yet — that is expected and does not affect these tests, which do not import the routers.

- [ ] **Step 6: Commit**

```bash
git add backend/prisma/schema.prisma backend/prisma/migrations \
  backend/tests/schema.test.ts backend/tests/helpers/db.ts
git commit -m "feat: rework schema around stories with per-story progress"
```

---

### Task 3: Restructure the seed data and seed script

**Files:**
- Modify: `public/mission-data.json` (restructure to a `stories` array; add a second story)
- Modify: `backend/prisma/seed.ts` (replace entire contents)
- Create: `backend/tests/seed.test.ts`

**Interfaces:**
- Consumes: Prisma models from Task 2
- Produces: seeded stories `brno-noir` (7 missions, 2 free) and `prague-signal` (3 missions, 1 free). Later tests do not depend on the seed; they build their own fixtures.

- [ ] **Step 1: Restructure `public/mission-data.json`**

Wrap the existing content in a story and append a second one. Keep all seven existing missions and five existing items exactly as they are, moving them under the first story, and rename each item's `id` field to `key`. Mark the first two missions free.

The resulting top-level shape:

```json
{
  "stories": [
    {
      "key": "brno-noir",
      "title": "The Brno Files",
      "city": "Brno",
      "blurb": "An envelope changed hands near the old fortress walls.",
      "centerLat": 49.1951,
      "centerLng": 16.6068,
      "initialZoom": 13,
      "allowedDiffMeters": 150,
      "sortOrder": 0,
      "items": [ /* the five existing items, with "id" renamed to "key" */ ],
      "missions": [ /* the seven existing missions, in order; add "isFree": true to spilberk and zelnak, "isFree": false to the other five; drop the numeric "id" field */ ]
    },
    {
      "key": "prague-signal",
      "title": "Signal Over Prague",
      "city": "Prague",
      "blurb": "A radio transmission repeats every night at three.",
      "centerLat": 50.0875,
      "centerLng": 14.4213,
      "initialZoom": 13,
      "allowedDiffMeters": 120,
      "sortOrder": 1,
      "items": [
        {
          "key": "shortwave_radio",
          "name": "Shortwave Radio",
          "description": "Picks up the transmission when you are close enough.",
          "type": "permanent",
          "usage": "showClue",
          "usageData": { "clueText": "The numbers repeat in threes." }
        }
      ],
      "missions": [
        {
          "key": "charles_bridge",
          "name": "The Bridge at Three",
          "lat": 50.0865,
          "lng": 14.4114,
          "initialZoom": 17.5,
          "content": "The transmission points somewhere along the old bridge. Start where the statues watch the water.",
          "puzzleNote": "Count the statues facing upstream.",
          "requiresChoice": false,
          "givesItem": "shortwave_radio",
          "isFree": true
        },
        {
          "key": "astronomical_clock",
          "name": "Hands That Lie",
          "lat": 50.0870,
          "lng": 14.4208,
          "initialZoom": 17.5,
          "content": "The clock shows more than the hour. One of its dials has been altered.",
          "puzzleNote": "Compare the inner dial against the outer.",
          "requiresChoice": false,
          "givesItem": null,
          "isFree": false
        },
        {
          "key": "vysehrad",
          "name": "The Last Broadcast",
          "lat": 50.0640,
          "lng": 14.4180,
          "initialZoom": 17.5,
          "content": "The signal ends here, beneath the walls where the city began.",
          "puzzleNote": "The oldest stone carries the newest mark.",
          "requiresChoice": false,
          "givesItem": null,
          "isFree": false
        }
      ]
    }
  ]
}
```

Keep the existing `branches` key if present; it is unused by the seed.

- [ ] **Step 2: Replace `backend/prisma/seed.ts` entirely**

```ts
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

interface SeedItem {
  key: string;
  name: string;
  description: string;
  type: string;
  usage?: string | null;
  usageData?: unknown;
}

interface SeedMission {
  key: string;
  name: string;
  lat: number;
  lng: number;
  initialZoom?: number;
  content: string;
  puzzleNote?: string | null;
  choices?: unknown;
  requiresChoice?: boolean;
  givesItem?: string | null;
  isFree?: boolean;
}

interface SeedStory {
  key: string;
  title: string;
  city: string;
  blurb: string;
  centerLat: number;
  centerLng: number;
  initialZoom?: number;
  allowedDiffMeters?: number;
  sortOrder?: number;
  items: SeedItem[];
  missions: SeedMission[];
}

/**
 * Collects every item key a story's missions and choices refer to.
 */
function referencedItemKeys(story: SeedStory): string[] {
  const keys: string[] = [];
  for (const mission of story.missions) {
    if (mission.givesItem) keys.push(mission.givesItem);
    const choices = (mission.choices ?? []) as Array<{
      requiresItem?: string;
      givesItem?: string;
    }>;
    for (const choice of choices) {
      if (choice.requiresItem) keys.push(choice.requiresItem);
      if (choice.givesItem) keys.push(choice.givesItem);
    }
  }
  return keys;
}

async function main() {
  console.log('🌱 Starting database seed...');

  const dataPath = path.join(__dirname, '../../public/mission-data.json');
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf-8')) as {
    stories: SeedStory[];
  };

  console.log('🧹 Clearing existing data...');
  await prisma.gameProgress.deleteMany();
  await prisma.mission.deleteMany();
  await prisma.item.deleteMany();
  await prisma.story.deleteMany();
  await prisma.user.deleteMany();

  for (const story of data.stories) {
    const freeCount = story.missions.filter((m) => m.isFree).length;
    if (freeCount === 0) {
      console.warn(
        `⚠️  Story "${story.key}" has no free missions - it will be fully locked to new players.`
      );
    }

    const itemKeys = new Set(story.items.map((i) => i.key));
    for (const referenced of referencedItemKeys(story)) {
      if (!itemKeys.has(referenced)) {
        throw new Error(
          `Story "${story.key}" refers to item "${referenced}" which it does not define.`
        );
      }
    }

    await prisma.story.create({
      data: {
        key: story.key,
        title: story.title,
        city: story.city,
        blurb: story.blurb,
        centerLat: story.centerLat,
        centerLng: story.centerLng,
        initialZoom: story.initialZoom ?? 13,
        allowedDiffMeters: story.allowedDiffMeters ?? 150,
        sortOrder: story.sortOrder ?? 0,
        items: {
          create: story.items.map((item) => ({
            key: item.key,
            name: item.name,
            description: item.description,
            type: item.type,
            usage: item.usage ?? null,
            usageData: (item.usageData ?? null) as never,
          })),
        },
        missions: {
          create: story.missions.map((mission, index) => ({
            key: mission.key,
            name: mission.name,
            lat: mission.lat,
            lng: mission.lng,
            initialZoom: mission.initialZoom ?? 17.5,
            content: mission.content,
            puzzleNote: mission.puzzleNote ?? null,
            choices: (mission.choices ?? null) as never,
            requiresChoice: mission.requiresChoice ?? false,
            givesItem: mission.givesItem ?? null,
            isFree: mission.isFree ?? false,
            sortOrder: index,
          })),
        },
      },
    });

    console.log(
      `   ${story.key}: ${story.missions.length} missions (${freeCount} free), ${story.items.length} items`
    );
  }

  console.log('✅ Database seeded successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

- [ ] **Step 3: Write the failing test**

Create `backend/tests/seed.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const dataPath = path.join(__dirname, '../../public/mission-data.json');

interface SeedStory {
  key: string;
  title: string;
  city: string;
  centerLat: number;
  centerLng: number;
  allowedDiffMeters?: number;
  items: Array<{ key: string }>;
  missions: Array<{
    key: string;
    isFree?: boolean;
    givesItem?: string | null;
    choices?: Array<{ requiresItem?: string; givesItem?: string }>;
  }>;
}

function load(): { stories: SeedStory[] } {
  return JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
}

describe('seed data', () => {
  it('defines two stories with the expected mission and free counts', () => {
    const { stories } = load();
    expect(stories.map((s) => s.key)).toEqual(['brno-noir', 'prague-signal']);

    const brno = stories[0];
    expect(brno.missions).toHaveLength(7);
    expect(brno.missions.filter((m) => m.isFree)).toHaveLength(2);
    expect(brno.allowedDiffMeters).toBe(150);

    const prague = stories[1];
    expect(prague.missions).toHaveLength(3);
    expect(prague.missions.filter((m) => m.isFree)).toHaveLength(1);
    expect(prague.allowedDiffMeters).toBe(120);
  });

  it('gives every story a distinct centre and city', () => {
    const { stories } = load();
    const cities = stories.map((s) => s.city);
    expect(new Set(cities).size).toBe(cities.length);
    for (const story of stories) {
      expect(Number.isFinite(story.centerLat)).toBe(true);
      expect(Number.isFinite(story.centerLng)).toBe(true);
    }
  });

  it('resolves every item reference within the same story', () => {
    const { stories } = load();
    for (const story of stories) {
      const defined = new Set(story.items.map((i) => i.key));
      for (const mission of story.missions) {
        if (mission.givesItem) {
          expect(defined, `${story.key}/${mission.key} givesItem`).toContain(
            mission.givesItem
          );
        }
        for (const choice of mission.choices ?? []) {
          if (choice.requiresItem) {
            expect(defined, `${story.key}/${mission.key} requiresItem`).toContain(
              choice.requiresItem
            );
          }
          if (choice.givesItem) {
            expect(defined, `${story.key}/${mission.key} choice givesItem`).toContain(
              choice.givesItem
            );
          }
        }
      }
    }
  });

  it('gives every story at least one free mission', () => {
    const { stories } = load();
    for (const story of stories) {
      expect(story.missions.filter((m) => m.isFree).length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 4: Run to verify it fails**

Run: `cd backend && npm test -- seed`
Expected: FAIL — the JSON still has top-level `missions`, so `stories` is undefined.

- [ ] **Step 5: Apply the JSON restructure from Step 1, then run again**

Run: `cd backend && npm test -- seed`
Expected: PASS, 4 tests.

- [ ] **Step 6: Run the real seed**

Run: `cd /Users/marexander/Coding/mapapp && npm run db:seed`
Expected: `brno-noir: 7 missions (2 free), 5 items`, `prague-signal: 3 missions (1 free), 1 items`, then `✅ Database seeded successfully!`

- [ ] **Step 7: Commit**

```bash
git add public/mission-data.json backend/prisma/seed.ts backend/tests/seed.test.ts
git commit -m "feat: restructure seed data into two stories with free-mission marks"
```

---

### Task 4: Entitlement module

The single place the unlock rule lives. Pure — no database, no Express.

**Files:**
- Create: `backend/src/lib/entitlement.ts`
- Create: `backend/tests/entitlement.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces, all from `src/lib/entitlement.ts`:
  - `isMissionUnlocked(mission: { isFree: boolean }, ctx: EntitlementContext): boolean`
  - `serializeMission(mission: MissionRecord, ctx: EntitlementContext): SerializedMission`
  - `resolveCurrentMissionKey(missions: MissionRecord[], storedKey: string | null, ctx: EntitlementContext): string | null`
  - types `EntitlementContext`, `MissionRecord`, `SerializedMission`

- [ ] **Step 1: Write the failing test**

Create `backend/tests/entitlement.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  isMissionUnlocked,
  serializeMission,
  resolveCurrentMissionKey,
  type MissionRecord,
} from '../src/lib/entitlement.js';

function mission(key: string, isFree: boolean, sortOrder: number): MissionRecord {
  return {
    key,
    name: `Name ${key}`,
    sortOrder,
    isFree,
    lat: 49.2,
    lng: 16.6,
    initialZoom: 17.5,
    content: `Secret content for ${key}`,
    puzzleNote: `Secret hint for ${key}`,
    choices: [{ id: 'c1', text: 'Secret choice' }],
    requiresChoice: false,
    givesItem: 'secret_item',
  };
}

const free = { ownsFullGame: false };
const owner = { ownsFullGame: true };

describe('isMissionUnlocked', () => {
  it('unlocks free missions for everyone', () => {
    expect(isMissionUnlocked({ isFree: true }, free)).toBe(true);
  });

  it('locks paid missions without the full game', () => {
    expect(isMissionUnlocked({ isFree: false }, free)).toBe(false);
  });

  it('unlocks paid missions with the full game', () => {
    expect(isMissionUnlocked({ isFree: false }, owner)).toBe(true);
  });
});

describe('serializeMission', () => {
  it('withholds everything but name and position when locked', () => {
    const result = serializeMission(mission('paid', false, 4), free);

    expect(result).toEqual({
      key: 'paid',
      name: 'Name paid',
      sortOrder: 4,
      locked: true,
    });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('Secret content');
    expect(serialized).not.toContain('Secret hint');
    expect(serialized).not.toContain('Secret choice');
    expect(serialized).not.toContain('secret_item');
    expect(serialized).not.toContain('49.2');
  });

  it('returns full content when unlocked by being free', () => {
    const result = serializeMission(mission('intro', true, 0), free);
    expect(result).toMatchObject({
      key: 'intro',
      locked: false,
      content: 'Secret content for intro',
      lat: 49.2,
      givesItem: 'secret_item',
    });
  });

  it('returns full content when unlocked by ownership', () => {
    const result = serializeMission(mission('paid', false, 4), owner);
    expect(result).toMatchObject({ key: 'paid', locked: false });
  });
});

describe('resolveCurrentMissionKey', () => {
  const missions = [
    mission('a', true, 0),
    mission('b', true, 1),
    mission('c', false, 2),
    mission('d', false, 3),
  ];

  it('starts a fresh player on the first unlocked mission', () => {
    expect(resolveCurrentMissionKey(missions, null, free)).toBe('a');
  });

  it('keeps a stored key that is still unlocked', () => {
    expect(resolveCurrentMissionKey(missions, 'b', free)).toBe('b');
  });

  it('clamps a stored key that is now locked to the last unlocked mission', () => {
    expect(resolveCurrentMissionKey(missions, 'd', free)).toBe('b');
  });

  it('clamps an unknown stored key to the last unlocked mission', () => {
    expect(resolveCurrentMissionKey(missions, 'nonexistent', free)).toBe('b');
  });

  it('keeps a paid stored key for an owner', () => {
    expect(resolveCurrentMissionKey(missions, 'd', owner)).toBe('d');
  });

  it('returns null when nothing is unlocked', () => {
    const allPaid = [mission('x', false, 0), mission('y', false, 1)];
    expect(resolveCurrentMissionKey(allPaid, null, free)).toBeNull();
    expect(resolveCurrentMissionKey(allPaid, 'x', free)).toBeNull();
  });

  it('returns null for an empty story', () => {
    expect(resolveCurrentMissionKey([], null, owner)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd backend && npm test -- entitlement`
Expected: FAIL — cannot resolve `../src/lib/entitlement.js`.

- [ ] **Step 3: Create `backend/src/lib/entitlement.ts`**

```ts
/**
 * The single source of truth for what a user is allowed to see.
 *
 * Pure by design: no database, no Express. If this module is wrong, paid
 * content leaks with no visible symptom, so it is unit-tested directly.
 */

export interface EntitlementContext {
  ownsFullGame: boolean;
}

export interface MissionRecord {
  key: string;
  name: string;
  sortOrder: number;
  isFree: boolean;
  lat: number;
  lng: number;
  initialZoom: number;
  content: string;
  puzzleNote: string | null;
  choices: unknown;
  requiresChoice: boolean;
  givesItem: string | null;
}

export interface LockedMission {
  key: string;
  name: string;
  sortOrder: number;
  locked: true;
}

export interface UnlockedMission {
  key: string;
  name: string;
  sortOrder: number;
  locked: false;
  lat: number;
  lng: number;
  initialZoom: number;
  content: string;
  puzzleNote: string | null;
  choices: unknown;
  requiresChoice: boolean;
  givesItem: string | null;
}

export type SerializedMission = LockedMission | UnlockedMission;

export function isMissionUnlocked(
  mission: { isFree: boolean },
  ctx: EntitlementContext
): boolean {
  return mission.isFree || ctx.ownsFullGame;
}

/**
 * Builds the wire representation of a mission. A locked mission carries only
 * its name and position - never coordinates, text, puzzle or item grant.
 */
export function serializeMission(
  mission: MissionRecord,
  ctx: EntitlementContext
): SerializedMission {
  if (!isMissionUnlocked(mission, ctx)) {
    return {
      key: mission.key,
      name: mission.name,
      sortOrder: mission.sortOrder,
      locked: true,
    };
  }

  return {
    key: mission.key,
    name: mission.name,
    sortOrder: mission.sortOrder,
    locked: false,
    lat: mission.lat,
    lng: mission.lng,
    initialZoom: mission.initialZoom,
    content: mission.content,
    puzzleNote: mission.puzzleNote,
    choices: mission.choices,
    requiresChoice: mission.requiresChoice,
    givesItem: mission.givesItem,
  };
}

/**
 * Decides which mission a player is on.
 *
 * - no stored key -> the first unlocked mission
 * - stored key still unlocked -> itself
 * - stored key now locked or unknown -> the last unlocked mission
 * - nothing unlocked -> null
 *
 * `missions` must be ordered by sortOrder ascending.
 */
export function resolveCurrentMissionKey(
  missions: MissionRecord[],
  storedKey: string | null,
  ctx: EntitlementContext
): string | null {
  const unlocked = missions.filter((m) => isMissionUnlocked(m, ctx));
  if (unlocked.length === 0) return null;

  if (!storedKey) return unlocked[0].key;

  const stillValid = unlocked.some((m) => m.key === storedKey);
  if (stillValid) return storedKey;

  return unlocked[unlocked.length - 1].key;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd backend && npm test -- entitlement`
Expected: PASS, 13 tests.

- [ ] **Step 5: Commit**

```bash
git add backend/src/lib/entitlement.ts backend/tests/entitlement.test.ts
git commit -m "feat: add pure entitlement module for mission gating"
```

---

### Task 5: Story routes

All four routes in one task — they share a router file and a fixture set, and splitting them would mean three reviewers looking at the same file.

**Files:**
- Create: `backend/src/routes/stories.ts`
- Create: `backend/tests/stories.test.ts`
- Create: `backend/tests/progress.test.ts`
- Modify: `backend/src/app.ts` (mount `storiesRouter`, unmount the old two)
- Delete: `backend/src/routes/missions.ts`, `backend/src/routes/progress.ts`

**Interfaces:**
- Consumes: `entitlement.ts` from Task 4; `tests/helpers/db.ts` from Task 2
- Produces: `storiesRouter` from `src/routes/stories.ts`, mounted at `/api/stories`

- [ ] **Step 1: Write the failing catalogue and detail tests**

Create `backend/tests/stories.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetDb, createUser, tokenFor, createStory } from './helpers/db.js';

const app = createApp();

async function seedTwoStories() {
  await createStory({
    key: 'brno',
    title: 'The Brno Files',
    city: 'Brno',
    centerLat: 49.1951,
    centerLng: 16.6068,
    sortOrder: 0,
    missions: [
      { key: 'a', name: 'First', isFree: true, sortOrder: 0, givesItem: 'lamp' },
      { key: 'b', name: 'Second', isFree: true, sortOrder: 1 },
      { key: 'c', name: 'Third', isFree: false, sortOrder: 2 },
    ],
    itemKeys: ['lamp'],
  });
  await createStory({
    key: 'prague',
    title: 'Signal Over Prague',
    city: 'Prague',
    centerLat: 50.0875,
    centerLng: 14.4213,
    sortOrder: 1,
    missions: [{ key: 'a', name: 'Only', isFree: true, sortOrder: 0 }],
  });
}

describe('GET /api/stories', () => {
  beforeEach(async () => {
    await resetDb();
    await seedTwoStories();
  });

  it('rejects an unauthenticated request', async () => {
    const res = await request(app).get('/api/stories');
    expect(res.status).toBe(401);
  });

  it('rejects an invalid token', async () => {
    const res = await request(app)
      .get('/api/stories')
      .set('Authorization', 'Bearer not-a-token');
    expect(res.status).toBe(401);
  });

  it('lists stories in sortOrder with counts and no mission content', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .get('/api/stories')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.status).toBe(200);
    expect(res.body.map((s: { key: string }) => s.key)).toEqual(['brno', 'prague']);

    const brno = res.body[0];
    expect(brno).toMatchObject({
      title: 'The Brno Files',
      city: 'Brno',
      missionCount: 3,
      freeMissionCount: 2,
      started: false,
    });
    expect(brno.currentMissionKey).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('Content for');
  });

  it('reports per-user progress and does not leak another user', async () => {
    const alice = await createUser('alice@test.dev');
    const bob = await createUser('bob@test.dev');

    await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${tokenFor(alice)}`)
      .send({ currentMissionKey: 'b', playerItems: [], playerChoices: [] })
      .expect(200);

    const aliceRes = await request(app)
      .get('/api/stories')
      .set('Authorization', `Bearer ${tokenFor(alice)}`);
    expect(aliceRes.body[0]).toMatchObject({ started: true, currentMissionKey: 'b' });

    const bobRes = await request(app)
      .get('/api/stories')
      .set('Authorization', `Bearer ${tokenFor(bob)}`);
    expect(bobRes.body[0].started).toBe(false);
  });
});

describe('GET /api/stories/:key', () => {
  beforeEach(async () => {
    await resetDb();
    await seedTwoStories();
  });

  it('returns 404 for an unknown key', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .get('/api/stories/nope')
      .set('Authorization', `Bearer ${tokenFor(user)}`);
    expect(res.status).toBe(404);
  });

  it('withholds locked mission content from a free player', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .get('/api/stories/brno')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.status).toBe(200);
    expect(res.body.allowedDiffMeters).toBe(150);

    const locked = res.body.missions.find((m: { key: string }) => m.key === 'c');
    expect(locked).toEqual({ key: 'c', name: 'Third', sortOrder: 2, locked: true });
    expect(JSON.stringify(res.body)).not.toContain('Content for c');
    expect(JSON.stringify(res.body)).not.toContain('Hint for c');
  });

  it('returns every mission in full for an owner', async () => {
    const owner = await createUser('owner@test.dev', true);
    const res = await request(app)
      .get('/api/stories/brno')
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.body.missions.every((m: { locked: boolean }) => !m.locked)).toBe(true);
    expect(JSON.stringify(res.body)).toContain('Content for c');
  });

  it('sends all of the story items', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .get('/api/stories/brno')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.body.items.map((i: { key: string }) => i.key)).toEqual(['lamp']);
  });

  it('never mixes in another story\'s missions', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .get('/api/stories/prague')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.body.missions).toHaveLength(1);
    expect(res.body.missions[0].name).toBe('Only');
  });
});
```

- [ ] **Step 2: Write the failing progress tests**

Create `backend/tests/progress.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { resetDb, createUser, tokenFor, createStory } from './helpers/db.js';

const app = createApp();

async function seedStories() {
  await createStory({
    key: 'brno',
    sortOrder: 0,
    missions: [
      { key: 'a', name: 'First', isFree: true, sortOrder: 0 },
      { key: 'b', name: 'Second', isFree: true, sortOrder: 1 },
      { key: 'c', name: 'Third', isFree: false, sortOrder: 2 },
    ],
    itemKeys: ['lamp'],
  });
  await createStory({
    key: 'prague',
    sortOrder: 1,
    missions: [{ key: 'p1', name: 'Only', isFree: true, sortOrder: 0 }],
    itemKeys: ['radio'],
  });
}

describe('GET /api/stories/:key/progress', () => {
  beforeEach(async () => {
    await resetDb();
    await seedStories();
  });

  it('requires authentication', async () => {
    const res = await request(app).get('/api/stories/brno/progress');
    expect(res.status).toBe(401);
  });

  it('defaults a fresh player to the first unlocked mission with an empty bag', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .get('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      currentMissionKey: 'a',
      playerItems: [],
      playerChoices: [],
    });
  });

  it('clamps stored progress that is now locked to the last unlocked mission', async () => {
    const owner = await createUser('owner@test.dev', true);
    const token = tokenFor(owner);

    await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentMissionKey: 'c', playerItems: [], playerChoices: [] })
      .expect(200);

    await prisma.user.update({
      where: { id: owner.id },
      data: { ownsFullGame: false },
    });

    const res = await request(app)
      .get('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`);

    expect(res.body.currentMissionKey).toBe('b');
  });

  it('returns null when the story has no unlocked missions', async () => {
    await createStory({
      key: 'paid-only',
      sortOrder: 2,
      missions: [{ key: 'x', name: 'Locked', isFree: false, sortOrder: 0 }],
    });
    const user = await createUser('a@test.dev');

    const res = await request(app)
      .get('/api/stories/paid-only/progress')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.body.currentMissionKey).toBeNull();
  });

  it('returns 404 for an unknown story', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .get('/api/stories/nope/progress')
      .set('Authorization', `Bearer ${tokenFor(user)}`);
    expect(res.status).toBe(404);
  });

  it('agrees with the story list about the current mission, before and after clamping', async () => {
    const owner = await createUser('owner@test.dev', true);
    const token = tokenFor(owner);

    await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentMissionKey: 'c', playerItems: [], playerChoices: [] })
      .expect(200);

    const before = await request(app)
      .get('/api/stories')
      .set('Authorization', `Bearer ${token}`);
    const beforeProgress = await request(app)
      .get('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(before.body[0].currentMissionKey).toBe(beforeProgress.body.currentMissionKey);

    await prisma.user.update({
      where: { id: owner.id },
      data: { ownsFullGame: false },
    });

    const after = await request(app)
      .get('/api/stories')
      .set('Authorization', `Bearer ${token}`);
    const afterProgress = await request(app)
      .get('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(after.body[0].currentMissionKey).toBe('b');
    expect(after.body[0].currentMissionKey).toBe(afterProgress.body.currentMissionKey);
  });
});

describe('PUT /api/stories/:key/progress', () => {
  beforeEach(async () => {
    await resetDb();
    await seedStories();
  });

  it('saves progress to an unlocked mission', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ currentMissionKey: 'b', playerItems: ['lamp'], playerChoices: ['c1'] });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      currentMissionKey: 'b',
      playerItems: ['lamp'],
      playerChoices: ['c1'],
    });
  });

  it('rejects a locked mission and leaves stored progress untouched', async () => {
    const user = await createUser('a@test.dev');
    const token = tokenFor(user);

    await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentMissionKey: 'b', playerItems: [], playerChoices: [] })
      .expect(200);

    const res = await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentMissionKey: 'c', playerItems: [], playerChoices: [] });

    expect(res.status).toBe(400);

    const after = await request(app)
      .get('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(after.body.currentMissionKey).toBe('b');
  });

  it('rejects a mission key from a different story', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ currentMissionKey: 'p1', playerItems: [], playerChoices: [] });
    expect(res.status).toBe(400);
  });

  it('rejects an item key from a different story', async () => {
    const user = await createUser('a@test.dev');
    const res = await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ currentMissionKey: 'a', playerItems: ['radio'], playerChoices: [] });
    expect(res.status).toBe(400);
  });

  it('keeps progress in one story independent of another', async () => {
    const user = await createUser('a@test.dev');
    const token = tokenFor(user);

    await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentMissionKey: 'b', playerItems: ['lamp'], playerChoices: [] })
      .expect(200);

    await request(app)
      .put('/api/stories/prague/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentMissionKey: 'p1', playerItems: ['radio'], playerChoices: [] })
      .expect(200);

    const brno = await request(app)
      .get('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(brno.body).toMatchObject({ currentMissionKey: 'b', playerItems: ['lamp'] });

    const prague = await request(app)
      .get('/api/stories/prague/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(prague.body).toMatchObject({ currentMissionKey: 'p1', playerItems: ['radio'] });
  });

  it('keeps two users\' progress in the same story independent', async () => {
    const alice = await createUser('alice@test.dev');
    const bob = await createUser('bob@test.dev');

    await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${tokenFor(alice)}`)
      .send({ currentMissionKey: 'b', playerItems: [], playerChoices: [] })
      .expect(200);

    const bobRes = await request(app)
      .get('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${tokenFor(bob)}`);
    expect(bobRes.body.currentMissionKey).toBe('a');
  });

  it('resolves progress to the same mission after missions are reordered', async () => {
    const user = await createUser('a@test.dev');
    const token = tokenFor(user);

    await request(app)
      .put('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentMissionKey: 'b', playerItems: [], playerChoices: [] })
      .expect(200);

    const story = await prisma.story.findUniqueOrThrow({ where: { key: 'brno' } });
    await prisma.mission.update({
      where: { storyId_key: { storyId: story.id, key: 'a' } },
      data: { sortOrder: 1 },
    });
    await prisma.mission.update({
      where: { storyId_key: { storyId: story.id, key: 'b' } },
      data: { sortOrder: 0 },
    });

    const res = await request(app)
      .get('/api/stories/brno/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(res.body.currentMissionKey).toBe('b');
  });
});
```

- [ ] **Step 3: Run to verify both fail**

Run: `cd backend && npm test -- stories progress`
Expected: FAIL — all requests 404 because `/api/stories` is not mounted.

- [ ] **Step 4: Create `backend/src/routes/stories.ts`**

```ts
import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ApiError } from '../middleware/errorHandler.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import {
  isMissionUnlocked,
  serializeMission,
  resolveCurrentMissionKey,
  type MissionRecord,
} from '../lib/entitlement.js';

export const storiesRouter = Router();

const updateProgressSchema = z.object({
  currentMissionKey: z.string().min(1),
  playerItems: z.array(z.string()).default([]),
  playerChoices: z.array(z.string()).default([]),
});

/** Maps a Prisma mission row onto the entitlement module's shape. */
function toMissionRecord(m: {
  key: string;
  name: string;
  sortOrder: number;
  isFree: boolean;
  lat: number;
  lng: number;
  initialZoom: number;
  content: string;
  puzzleNote: string | null;
  choices: unknown;
  requiresChoice: boolean;
  givesItem: string | null;
}): MissionRecord {
  return m;
}

async function requireUser(req: AuthRequest) {
  if (!req.user) throw ApiError.unauthorized();
  const user = await prisma.user.findUnique({ where: { id: req.user.userId } });
  if (!user) throw ApiError.unauthorized('User no longer exists');
  return user;
}

async function requireStory(key: string) {
  const story = await prisma.story.findUnique({
    where: { key },
    include: { missions: { orderBy: { sortOrder: 'asc' } }, items: true },
  });
  if (!story) throw ApiError.notFound('Story not found');
  return story;
}

/**
 * GET /api/stories
 * The catalogue. Carries no mission content.
 */
storiesRouter.get(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await requireUser(req);
      const ctx = { ownsFullGame: user.ownsFullGame };

      const stories = await prisma.story.findMany({
        orderBy: { sortOrder: 'asc' },
        include: {
          missions: { orderBy: { sortOrder: 'asc' } },
          progress: { where: { userId: user.id } },
        },
      });

      res.json(
        stories.map((story) => {
          const missions = story.missions.map(toMissionRecord);
          const stored = story.progress[0];
          const currentMissionKey = stored
            ? resolveCurrentMissionKey(missions, stored.currentMissionKey, ctx)
            : undefined;

          return {
            key: story.key,
            title: story.title,
            city: story.city,
            blurb: story.blurb,
            centerLat: story.centerLat,
            centerLng: story.centerLng,
            missionCount: missions.length,
            freeMissionCount: missions.filter((m) => m.isFree).length,
            started: Boolean(stored),
            ...(currentMissionKey !== undefined ? { currentMissionKey } : {}),
          };
        })
      );
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/stories/:key
 * One story's playable detail, with locked missions reduced to metadata.
 */
storiesRouter.get(
  '/:key',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await requireUser(req);
      const story = await requireStory(req.params.key);
      const ctx = { ownsFullGame: user.ownsFullGame };

      res.json({
        key: story.key,
        title: story.title,
        city: story.city,
        blurb: story.blurb,
        centerLat: story.centerLat,
        centerLng: story.centerLng,
        initialZoom: story.initialZoom,
        allowedDiffMeters: story.allowedDiffMeters,
        items: story.items.map((item) => ({
          key: item.key,
          name: item.name,
          description: item.description,
          type: item.type,
          usage: item.usage,
          usageData: item.usageData,
        })),
        missions: story.missions.map((m) => serializeMission(toMissionRecord(m), ctx)),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/stories/:key/progress
 */
storiesRouter.get(
  '/:key/progress',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await requireUser(req);
      const story = await requireStory(req.params.key);
      const ctx = { ownsFullGame: user.ownsFullGame };
      const missions = story.missions.map(toMissionRecord);

      const stored = await prisma.gameProgress.findUnique({
        where: { userId_storyId: { userId: user.id, storyId: story.id } },
      });

      res.json({
        currentMissionKey: resolveCurrentMissionKey(
          missions,
          stored?.currentMissionKey ?? null,
          ctx
        ),
        playerItems: stored?.playerItems ?? [],
        playerChoices: stored?.playerChoices ?? [],
        updatedAt: stored?.updatedAt ?? null,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PUT /api/stories/:key/progress
 *
 * The write-side guard: a client cannot reach a paid mission by claiming to
 * already be on one.
 */
storiesRouter.put(
  '/:key/progress',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await requireUser(req);
      const story = await requireStory(req.params.key);
      const ctx = { ownsFullGame: user.ownsFullGame };

      const parsed = updateProgressSchema.safeParse(req.body);
      if (!parsed.success) {
        throw ApiError.badRequest('Validation failed', parsed.error.flatten());
      }
      const { currentMissionKey, playerItems, playerChoices } = parsed.data;

      const mission = story.missions.find((m) => m.key === currentMissionKey);
      if (!mission) {
        throw ApiError.badRequest(
          `Mission "${currentMissionKey}" is not part of story "${story.key}"`
        );
      }
      if (!isMissionUnlocked(mission, ctx)) {
        throw ApiError.badRequest(`Mission "${currentMissionKey}" is locked`);
      }

      const validItemKeys = new Set(story.items.map((i) => i.key));
      const unknownItem = playerItems.find((key) => !validItemKeys.has(key));
      if (unknownItem) {
        throw ApiError.badRequest(
          `Item "${unknownItem}" is not part of story "${story.key}"`
        );
      }

      const saved = await prisma.gameProgress.upsert({
        where: { userId_storyId: { userId: user.id, storyId: story.id } },
        update: { currentMissionKey, playerItems, playerChoices },
        create: {
          userId: user.id,
          storyId: story.id,
          currentMissionKey,
          playerItems,
          playerChoices,
        },
      });

      res.json({
        message: 'Progress updated',
        currentMissionKey: saved.currentMissionKey,
        playerItems: saved.playerItems,
        playerChoices: saved.playerChoices,
        updatedAt: saved.updatedAt,
      });
    } catch (error) {
      next(error);
    }
  }
);
```

- [ ] **Step 5: Mount the router and drop the old ones in `backend/src/app.ts`**

Replace the three router imports with one, and the three `app.use` route lines with one:

```ts
import { storiesRouter } from './routes/stories.js';
```

```ts
  app.use('/api/auth', authRouter);
  app.use('/api/stories', storiesRouter);
```

- [ ] **Step 6: Delete the replaced routers**

```bash
git rm backend/src/routes/missions.ts backend/src/routes/progress.ts
```

- [ ] **Step 7: Run the whole backend suite**

Run: `cd backend && npm test`
Expected: PASS — health 1, schema 4, seed 4, entitlement 13, stories 9, progress 13.

- [ ] **Step 8: Verify the backend typechecks**

Run: `cd backend && npx tsc --noEmit`
Expected: no output. Note `src/routes/auth.ts:31` may still report the pre-existing `jwt.sign` / `expiresIn` overload error — that is unrelated to this work and out of scope. Any *other* error must be fixed.

- [ ] **Step 9: Commit**

```bash
git add backend/src/routes/stories.ts backend/src/app.ts \
  backend/tests/stories.test.ts backend/tests/progress.test.ts
git commit -m "feat: add story routes with server-side paid gating"
```

---

### Task 6: App geo utilities

**Files:**
- Create: `mobile/utils/geo.ts`
- Create: `mobile/utils/geo.test.ts`
- Create: `mobile/vitest.config.ts`
- Modify: `mobile/hooks/useLocation.ts` (remove `calculateDistance`, re-export it)
- Modify: `mobile/package.json` (add `test` script and Vitest)

**Interfaces:**
- Consumes: nothing
- Produces, all from `utils/geo.ts`:
  - `calculateDistance(a: Coordinates, b: Coordinates): number`
  - `pickNearestStoryKey<T extends HasCenter>(stories: T[], location: Coordinates | null): string | null`
  - `resolveSelectedStoryKey(storedKey: string | null, stories: Array<{ key: string }>): string | null`
  - types `Coordinates`, `HasCenter`

- [ ] **Step 1: Install Vitest in the app workspace**

```bash
cd mobile
npm install -D vitest@^2.1.0
```

- [ ] **Step 2: Create `mobile/vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
  test: {
    environment: 'node',
    include: ['utils/**/*.test.ts'],
  },
});
```

- [ ] **Step 3: Add the test script to `mobile/package.json`**

Add to `"scripts"`:

```json
"test": "vitest run"
```

- [ ] **Step 4: Write the failing test**

Create `mobile/utils/geo.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  calculateDistance,
  pickNearestStoryKey,
  resolveSelectedStoryKey,
} from "./geo";

const BRNO = { latitude: 49.1951, longitude: 16.6068 };
const PRAGUE = { latitude: 50.0875, longitude: 14.4213 };

const stories = [
  { key: "brno", centerLat: 49.1951, centerLng: 16.6068 },
  { key: "prague", centerLat: 50.0875, centerLng: 14.4213 },
];

describe("calculateDistance", () => {
  it("returns zero for the same point", () => {
    expect(calculateDistance(BRNO, BRNO)).toBe(0);
  });

  it("agrees with the known Brno to Prague distance", () => {
    const km = calculateDistance(BRNO, PRAGUE) / 1000;
    expect(km).toBeGreaterThan(180);
    expect(km).toBeLessThan(190);
  });

  it("is symmetric", () => {
    expect(calculateDistance(BRNO, PRAGUE)).toBeCloseTo(
      calculateDistance(PRAGUE, BRNO),
      6
    );
  });
});

describe("pickNearestStoryKey", () => {
  it("picks the story whose centre is closest", () => {
    expect(pickNearestStoryKey(stories, BRNO)).toBe("brno");
    expect(pickNearestStoryKey(stories, PRAGUE)).toBe("prague");
  });

  it("suggests nothing when location is unavailable", () => {
    expect(pickNearestStoryKey(stories, null)).toBeNull();
  });

  it("suggests nothing when there are no stories", () => {
    expect(pickNearestStoryKey([], BRNO)).toBeNull();
  });
});

describe("resolveSelectedStoryKey", () => {
  it("keeps a stored key that still exists", () => {
    expect(resolveSelectedStoryKey("prague", stories)).toBe("prague");
  });

  it("discards a stored key that no longer exists", () => {
    expect(resolveSelectedStoryKey("atlantis", stories)).toBeNull();
  });

  it("returns null when nothing was stored", () => {
    expect(resolveSelectedStoryKey(null, stories)).toBeNull();
  });
});
```

- [ ] **Step 5: Run to verify it fails**

Run: `cd mobile && npm test`
Expected: FAIL — cannot resolve `./geo`.

- [ ] **Step 6: Create `mobile/utils/geo.ts`**

```ts
/**
 * Pure geo helpers. Deliberately free of expo-location imports so they can be
 * unit-tested without a device or native modules.
 */

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface HasCenter {
  key: string;
  centerLat: number;
  centerLng: number;
}

/**
 * Distance between two coordinates in metres, via the Haversine formula.
 */
export function calculateDistance(
  coord1: Coordinates,
  coord2: Coordinates
): number {
  const R = 6371000; // Earth's radius in metres
  const lat1Rad = (coord1.latitude * Math.PI) / 180;
  const lat2Rad = (coord2.latitude * Math.PI) / 180;
  const deltaLat = ((coord2.latitude - coord1.latitude) * Math.PI) / 180;
  const deltaLon = ((coord2.longitude - coord1.longitude) * Math.PI) / 180;

  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1Rad) *
      Math.cos(lat2Rad) *
      Math.sin(deltaLon / 2) *
      Math.sin(deltaLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * The key of the story whose centre is nearest, or null when the player's
 * location is unknown. Nothing is suggested rather than guessing.
 */
export function pickNearestStoryKey<T extends HasCenter>(
  stories: T[],
  location: Coordinates | null
): string | null {
  if (!location || stories.length === 0) return null;

  let bestKey: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const story of stories) {
    const distance = calculateDistance(location, {
      latitude: story.centerLat,
      longitude: story.centerLng,
    });
    if (distance < bestDistance) {
      bestDistance = distance;
      bestKey = story.key;
    }
  }

  return bestKey;
}

/**
 * Validates a story key persisted on the device against the current catalogue,
 * so a removed story sends the player to the list instead of an error.
 */
export function resolveSelectedStoryKey(
  storedKey: string | null,
  stories: Array<{ key: string }>
): string | null {
  if (!storedKey) return null;
  return stories.some((s) => s.key === storedKey) ? storedKey : null;
}
```

- [ ] **Step 7: Run to verify it passes**

Run: `cd mobile && npm test`
Expected: PASS, 9 tests.

- [ ] **Step 8: Re-export from `mobile/hooks/useLocation.ts`**

Delete the entire `calculateDistance` function at the bottom of the file (and its doc comment), then add this at the top, below the existing imports:

```ts
export { calculateDistance } from "@/utils/geo";
```

Leave the local `Coordinates` interface in place; it is used by the hook.

- [ ] **Step 9: Verify the app still typechecks**

Run: `cd mobile && npx tsc --noEmit`
Expected: no errors. `app/(game)/index.tsx` imports `calculateDistance` from `@/hooks/useLocation` and must keep working through the re-export.

- [ ] **Step 10: Commit**

```bash
git add mobile/utils/geo.ts mobile/utils/geo.test.ts mobile/vitest.config.ts \
  mobile/hooks/useLocation.ts mobile/package.json mobile/package-lock.json
git commit -m "feat: extract pure geo utils with nearest-story selection"
```

---

### Task 7: App types and API client

**Files:**
- Modify: `mobile/types/index.ts`
- Modify: `mobile/services/api.ts` (replace `missionsApi` and `progressApi` with `storiesApi`)

**Interfaces:**
- Consumes: backend routes from Task 5
- Produces:
  - types `StorySummary`, `StoryMission`, `StoryDetail`, `StoryProgress`, `Item`, `Choice`
  - `storiesApi.list(): Promise<StorySummary[]>`
  - `storiesApi.get(key: string): Promise<StoryDetail>`
  - `storiesApi.getProgress(key: string): Promise<StoryProgress>`
  - `storiesApi.saveProgress(key: string, progress: StoryProgress): Promise<StoryProgress>`

- [ ] **Step 1: Replace the game types in `mobile/types/index.ts`**

Keep `ItemType`, `ItemUsage`, `Item`, `Choice` and everything auth-related exactly as they are. Replace `Mission`, `MissionData` and `GameProgress` with:

```ts
export interface StorySummary {
  key: string;
  title: string;
  city: string;
  blurb: string;
  centerLat: number;
  centerLng: number;
  missionCount: number;
  freeMissionCount: number;
  started: boolean;
  currentMissionKey?: string | null;
}

/** A locked mission carries only these four fields. */
export interface LockedMission {
  key: string;
  name: string;
  sortOrder: number;
  locked: true;
}

export interface UnlockedMission {
  key: string;
  name: string;
  sortOrder: number;
  locked: false;
  lat: number;
  lng: number;
  initialZoom: number;
  content: string;
  puzzleNote?: string | null;
  choices?: Choice[] | null;
  requiresChoice: boolean;
  givesItem?: string | null;
}

export type StoryMission = LockedMission | UnlockedMission;

export interface StoryDetail {
  key: string;
  title: string;
  city: string;
  blurb: string;
  centerLat: number;
  centerLng: number;
  initialZoom: number;
  allowedDiffMeters: number;
  items: Item[];
  missions: StoryMission[];
}

export interface StoryProgress {
  currentMissionKey: string | null;
  playerItems: string[];
  playerChoices: string[];
  updatedAt?: string | null;
}
```

`Item.id` becomes `Item.key`: change the `id: string;` line in the existing `Item` interface to `key: string;`.

- [ ] **Step 2: Replace the API objects in `mobile/services/api.ts`**

Change the type import line to:

```ts
import type {
  AuthResponse,
  StorySummary,
  StoryDetail,
  StoryProgress,
} from "@/types";
```

Delete the `missionsApi` and `progressApi` objects entirely and add:

```ts
/**
 * Stories API
 */
export const storiesApi = {
  /** The catalogue. Carries no mission content. */
  async list(): Promise<StorySummary[]> {
    return fetchWithAuth<StorySummary[]>("/stories");
  },

  /** One story's missions and items. Locked missions arrive as metadata only. */
  async get(key: string): Promise<StoryDetail> {
    return fetchWithAuth<StoryDetail>(`/stories/${encodeURIComponent(key)}`);
  },

  async getProgress(key: string): Promise<StoryProgress> {
    return fetchWithAuth<StoryProgress>(
      `/stories/${encodeURIComponent(key)}/progress`
    );
  },

  async saveProgress(
    key: string,
    progress: StoryProgress
  ): Promise<StoryProgress> {
    return fetchWithAuth<StoryProgress>(
      `/stories/${encodeURIComponent(key)}/progress`,
      {
        method: "PUT",
        body: JSON.stringify({
          currentMissionKey: progress.currentMissionKey,
          playerItems: progress.playerItems,
          playerChoices: progress.playerChoices,
        }),
      }
    );
  },
};
```

- [ ] **Step 3: Verify the expected type errors appear**

Run: `cd mobile && npx tsc --noEmit`
Expected: FAIL, with errors only in `mobile/stores/gameStore.ts` and `mobile/app/(game)/index.tsx` — they still reference `missionsApi`, `progressApi`, `MissionData` and `currentMissionIndex`. Tasks 8 and 10 fix those. Record the error list; it is the checklist for those tasks.

- [ ] **Step 4: Commit**

```bash
git add mobile/types/index.ts mobile/services/api.ts
git commit -m "feat: add story types and stories API client"
```

---

### Task 8: Story store

**Files:**
- Create: `mobile/stores/storyStore.ts`
- Modify: `mobile/stores/index.ts` (export the new store)

**Interfaces:**
- Consumes: `storiesApi` (Task 7), `pickNearestStoryKey` / `resolveSelectedStoryKey` (Task 6)
- Produces `useStoryStore` with state `{ stories, isLoading, error, selectedStoryKey, nearestStoryKey }` and actions `{ fetchStories, selectStory, clearSelection, restoreSelection, computeNearest }`

- [ ] **Step 1: Create `mobile/stores/storyStore.ts`**

```ts
import { create } from "zustand";
import * as SecureStore from "expo-secure-store";
import { storiesApi } from "@/services/api";
import {
  pickNearestStoryKey,
  resolveSelectedStoryKey,
  type Coordinates,
} from "@/utils/geo";
import type { StorySummary } from "@/types";

const SELECTED_STORY_KEY = "mapventure_selected_story";

interface StoryState {
  stories: StorySummary[];
  isLoading: boolean;
  error: string | null;
  selectedStoryKey: string | null;
  nearestStoryKey: string | null;
}

interface StoryActions {
  fetchStories: () => Promise<void>;
  selectStory: (key: string) => Promise<void>;
  clearSelection: () => Promise<void>;
  restoreSelection: () => Promise<string | null>;
  computeNearest: (location: Coordinates | null) => void;
}

/**
 * Owns the story catalogue and which story the player is in. Play state for the
 * selected story lives in gameStore.
 */
export const useStoryStore = create<StoryState & StoryActions>((set, get) => ({
  stories: [],
  isLoading: false,
  error: null,
  selectedStoryKey: null,
  nearestStoryKey: null,

  fetchStories: async () => {
    set({ isLoading: true, error: null });
    try {
      const stories = await storiesApi.list();
      set({ stories, isLoading: false });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : "Failed to load stories",
        isLoading: false,
      });
    }
  },

  selectStory: async (key: string) => {
    set({ selectedStoryKey: key });
    await SecureStore.setItemAsync(SELECTED_STORY_KEY, key);
  },

  clearSelection: async () => {
    set({ selectedStoryKey: null });
    await SecureStore.deleteItemAsync(SELECTED_STORY_KEY);
  },

  /**
   * Restores the persisted story, discarding it when it is no longer in the
   * catalogue. Call after fetchStories.
   */
  restoreSelection: async () => {
    const stored = await SecureStore.getItemAsync(SELECTED_STORY_KEY);
    const resolved = resolveSelectedStoryKey(stored, get().stories);

    if (stored && !resolved) {
      await SecureStore.deleteItemAsync(SELECTED_STORY_KEY);
    }

    set({ selectedStoryKey: resolved });
    return resolved;
  },

  computeNearest: (location: Coordinates | null) => {
    set({ nearestStoryKey: pickNearestStoryKey(get().stories, location) });
  },
}));
```

- [ ] **Step 2: Export it from `mobile/stores/index.ts`**

Add:

```ts
export { useStoryStore } from './storyStore';
```

- [ ] **Step 3: Verify it typechecks**

Run: `cd mobile && npx tsc --noEmit`
Expected: the same errors as Task 7 Step 3 and no new ones in `storyStore.ts`.

- [ ] **Step 4: Commit**

```bash
git add mobile/stores/storyStore.ts mobile/stores/index.ts
git commit -m "feat: add story store with persisted selection"
```

---

### Task 9: Story list screen

**Files:**
- Create: `mobile/components/StoryCard.tsx`
- Create: `mobile/app/(stories)/_layout.tsx`
- Create: `mobile/app/(stories)/index.tsx`
- Modify: `mobile/app/index.tsx` (route to the list)
- Modify: `mobile/app/_layout.tsx` (register the group; redirect there after auth)
- Modify: `mobile/components/Drawer.tsx` (add "Change story")

**Interfaces:**
- Consumes: `useStoryStore` (Task 8), `useLocation` (existing)
- Produces: route `/(stories)` showing the catalogue; `StoryCard` props `{ story: StorySummary; isNearest: boolean; distanceMeters: number | null; onPress: () => void }`

- [ ] **Step 1: Create `mobile/components/StoryCard.tsx`**

```tsx
import { View, Text, TouchableOpacity } from "react-native";
import { MapPin, Lock } from "lucide-react-native";
import type { StorySummary } from "@/types";

interface StoryCardProps {
  story: StorySummary;
  isNearest: boolean;
  distanceMeters: number | null;
  onPress: () => void;
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m away`;
  return `${Math.round(meters / 1000)} km away`;
}

/**
 * One story in the catalogue.
 */
export function StoryCard({
  story,
  isNearest,
  distanceMeters,
  onPress,
}: StoryCardProps) {
  const paidCount = story.missionCount - story.freeMissionCount;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      className={`p-4 rounded-lg border bg-map-blue/50 ${
        isNearest ? "border-map-green-200" : "border-map-white/30"
      }`}
    >
      {isNearest && (
        <View className="flex-row items-center gap-1 mb-2">
          <MapPin size={14} color="#86efac" />
          <Text className="text-xs text-map-green-200">
            Closest to you
            {distanceMeters !== null ? ` · ${formatDistance(distanceMeters)}` : ""}
          </Text>
        </View>
      )}

      <Text className="text-xl font-semibold text-white">{story.title}</Text>
      <Text className="text-sm text-map-white/70 mt-0.5">{story.city}</Text>
      <Text className="text-sm text-map-white/70 mt-2">{story.blurb}</Text>

      <View className="flex-row items-center gap-3 mt-3">
        <Text className="text-xs text-map-white/60">
          {story.missionCount} missions
        </Text>
        {paidCount > 0 && (
          <View className="flex-row items-center gap-1">
            <Lock size={12} color="#9ca3af" />
            <Text className="text-xs text-map-white/60">{paidCount} locked</Text>
          </View>
        )}
        {story.started && (
          <Text className="text-xs text-blue-300">In progress</Text>
        )}
      </View>
    </TouchableOpacity>
  );
}
```

- [ ] **Step 2: Create `mobile/app/(stories)/_layout.tsx`**

```tsx
import { Stack } from "expo-router";

export default function StoriesLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: "#031626" },
      }}
    />
  );
}
```

- [ ] **Step 3: Create `mobile/app/(stories)/index.tsx`**

```tsx
import { useEffect } from "react";
import { View, Text, ScrollView, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useStoryStore } from "@/stores/storyStore";
import { useLocation } from "@/hooks/useLocation";
import { StoryCard } from "@/components/StoryCard";
import { calculateDistance } from "@/utils/geo";

/**
 * The catalogue, and where a player without a selected story lands.
 */
export default function StoryListScreen() {
  const {
    stories,
    isLoading,
    error,
    nearestStoryKey,
    fetchStories,
    computeNearest,
    selectStory,
  } = useStoryStore();
  const { currentLocation } = useLocation();

  useEffect(() => {
    fetchStories();
  }, []);

  useEffect(() => {
    computeNearest(currentLocation);
  }, [currentLocation, stories.length]);

  const handleSelect = async (key: string) => {
    await selectStory(key);
    router.push(`/(stories)/${key}`);
  };

  return (
    <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
      <View className="px-4 pt-2 pb-3">
        <Text className="font-handwriting text-4xl font-bold text-map-white">
          Stories
        </Text>
        <Text className="text-sm text-map-white/70 mt-1">
          Pick an adventure. Travel to its city to play it.
        </Text>
      </View>

      {isLoading && stories.length === 0 ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#60a5fa" />
        </View>
      ) : error ? (
        <View className="p-4">
          <Text className="text-red-200">{error}</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, gap: 12 }}
          showsVerticalScrollIndicator={false}
        >
          {stories.map((story) => (
            <StoryCard
              key={story.key}
              story={story}
              isNearest={story.key === nearestStoryKey}
              distanceMeters={
                currentLocation
                  ? calculateDistance(currentLocation, {
                      latitude: story.centerLat,
                      longitude: story.centerLng,
                    })
                  : null
              }
              onPress={() => handleSelect(story.key)}
            />
          ))}
          {stories.length === 0 && (
            <Text className="text-map-white/60 text-center py-8">
              No stories available yet.
            </Text>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
```

- [ ] **Step 4: Point the root route at the list in `mobile/app/index.tsx`**

Replace `<Redirect href="/(game)" />` with:

```tsx
    return <Redirect href="/(stories)" />;
```

- [ ] **Step 5: Register the group in `mobile/app/_layout.tsx`**

Change the post-auth redirect from `router.replace('/(game)')` to:

```ts
      router.replace('/(stories)');
```

And add a screen to the `Stack`, after the `(auth)` entry:

```tsx
          <Stack.Screen name="(stories)" />
```

- [ ] **Step 6: Add "Change story" to `mobile/components/Drawer.tsx`**

Add `BookOpen` to the `lucide-react-native` import list. Add this handler beside `handleProfile`:

```ts
  const handleChangeStory = () => {
    onClose();
    router.push("/(stories)");
  };
```

And this `DrawerItem` immediately above the Profile item inside the `isAuthenticated` branch:

```tsx
                  <DrawerItem
                    icon={<BookOpen size={20} color="#f2e5d5" />}
                    label="Change story"
                    onPress={handleChangeStory}
                  />
```

- [ ] **Step 7: Verify it typechecks**

Run: `cd mobile && npx tsc --noEmit`
Expected: only the pre-existing `gameStore.ts` / `app/(game)/index.tsx` errors from Task 7. The new files must be clean. `/(stories)/${key}` will error until Task 10 creates that route — if `typedRoutes` rejects it, leave the `router.push` as-is and re-run after Task 10.

- [ ] **Step 8: Commit**

```bash
git add mobile/components/StoryCard.tsx "mobile/app/(stories)" \
  mobile/app/index.tsx mobile/app/_layout.tsx mobile/components/Drawer.tsx
git commit -m "feat: add story list screen as the app entry point"
```

---

### Task 10: Story detail screen with mission list

**Files:**
- Create: `mobile/components/MissionRow.tsx`
- Create: `mobile/components/Modal/UpgradeModal.tsx`
- Create: `mobile/app/(stories)/[key].tsx`
- Modify: `mobile/components/Modal/index.ts` (export `UpgradeModal`)

**Interfaces:**
- Consumes: `storiesApi` (Task 7), `ModalWrapper` + `ModalHeader` (existing), `useStoryStore` (Task 8)
- Produces: route `/(stories)/[key]`; `MissionRow` props `{ mission: StoryMission; isCurrent: boolean; onPressLocked: () => void }`; `UpgradeModal` props `{ isOpen: boolean; onClose: () => void; missionName?: string }`

- [ ] **Step 1: Create `mobile/components/MissionRow.tsx`**

```tsx
import { View, Text, TouchableOpacity } from "react-native";
import { Lock, Circle, CircleDot } from "lucide-react-native";
import type { StoryMission } from "@/types";

interface MissionRowProps {
  mission: StoryMission;
  isCurrent: boolean;
  onPressLocked: () => void;
}

/**
 * One mission in a story's list. Locked rows are greyed and open the upgrade
 * prompt; unlocked rows are read-only - play is entered via the Continue button.
 */
export function MissionRow({
  mission,
  isCurrent,
  onPressLocked,
}: MissionRowProps) {
  const locked = mission.locked;

  const body = (
    <View
      className={`flex-row items-center gap-3 p-3 rounded-lg border ${
        locked
          ? "border-map-white/10 bg-map-white/5"
          : isCurrent
            ? "border-map-green-200 bg-map-blue/50"
            : "border-map-white/30 bg-map-blue/50"
      }`}
    >
      {locked ? (
        <Lock size={16} color="#6b7280" />
      ) : isCurrent ? (
        <CircleDot size={16} color="#86efac" />
      ) : (
        <Circle size={16} color="#f2e5d5" />
      )}

      <View className="flex-1">
        <Text
          className={
            locked ? "text-map-white/40" : "text-map-white font-semibold"
          }
          numberOfLines={1}
        >
          {mission.name}
        </Text>
        {isCurrent && !locked && (
          <Text className="text-xs text-map-green-200 mt-0.5">
            You are here
          </Text>
        )}
      </View>

      {locked && <Text className="text-xs text-map-white/40">Locked</Text>}
    </View>
  );

  if (!locked) return body;

  return (
    <TouchableOpacity onPress={onPressLocked} activeOpacity={0.7}>
      {body}
    </TouchableOpacity>
  );
}
```

- [ ] **Step 2: Create `mobile/components/Modal/UpgradeModal.tsx`**

```tsx
import { View, Text } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Lock } from "lucide-react-native";
import { ModalWrapper } from "./ModalWrapper";
import { ModalHeader } from "./ModalHeader";
import { Button } from "../Button";

interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  missionName?: string;
}

/**
 * Shown when a locked mission is tapped. Deliberately a dead end: the payment
 * work replaces this modal's body and nothing else.
 */
export function UpgradeModal({
  isOpen,
  onClose,
  missionName,
}: UpgradeModalProps) {
  const insets = useSafeAreaInsets();

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose} dismissible>
      <SafeAreaView className="flex-1 bg-map-blue" edges={["bottom"]}>
        <View className="flex-1" style={{ paddingTop: insets.top + 8 }}>
          <ModalHeader
            icon={<Lock size={24} color="#f2e5d5" />}
            title="Locked"
            onClose={onClose}
          />

          <View className="flex-1 p-6 gap-3">
            {missionName && (
              <Text className="text-xl font-semibold text-white">
                {missionName}
              </Text>
            )}
            <Text className="text-map-white leading-6">
              This mission is part of the full game. Unlocking it opens every
              paid mission in every story, including the ones you have not
              started yet.
            </Text>
            <Text className="text-sm text-map-white/60">
              Purchasing is not available yet.
            </Text>
          </View>

          <View className="px-4 pb-6 pt-4 border-t border-map-white/20">
            <Button onPress={onClose} variant="primary" className="w-full">
              <Text className="text-map-white font-semibold">Close</Text>
            </Button>
          </View>
        </View>
      </SafeAreaView>
    </ModalWrapper>
  );
}
```

- [ ] **Step 3: Export it from `mobile/components/Modal/index.ts`**

Add:

```ts
export { UpgradeModal } from './UpgradeModal';
```

- [ ] **Step 4: Create `mobile/app/(stories)/[key].tsx`**

```tsx
import { useEffect, useState } from "react";
import { View, Text, ScrollView, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { storiesApi } from "@/services/api";
import { MissionRow } from "@/components/MissionRow";
import { UpgradeModal } from "@/components/Modal";
import { Button } from "@/components/Button";
import type { StoryDetail, StoryProgress } from "@/types";

/**
 * A story's mission list. Read-only: play is entered via Continue, which starts
 * at the mission the server says the player is on.
 */
export default function StoryDetailScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const [story, setStory] = useState<StoryDetail | null>(null);
  const [progress, setProgress] = useState<StoryProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lockedName, setLockedName] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [detail, prog] = await Promise.all([
          storiesApi.get(key),
          storiesApi.getProgress(key),
        ]);
        if (!cancelled) {
          setStory(detail);
          setProgress(prog);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load story");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [key]);

  if (error) {
    return (
      <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
        <View className="p-4 gap-3">
          <Text className="text-red-200">{error}</Text>
          <Button onPress={() => router.replace("/(stories)")} variant="primary">
            <Text className="text-map-white font-semibold">Back to stories</Text>
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  if (!story || !progress) {
    return (
      <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#60a5fa" />
        </View>
      </SafeAreaView>
    );
  }

  const canPlay = progress.currentMissionKey !== null;

  return (
    <SafeAreaView className="flex-1 bg-map-blue" edges={["top", "bottom"]}>
      <UpgradeModal
        isOpen={lockedName !== null}
        onClose={() => setLockedName(null)}
        missionName={lockedName ?? undefined}
      />

      <View className="px-4 pt-2 pb-3">
        <Text className="font-handwriting text-3xl font-bold text-map-white">
          {story.title}
        </Text>
        <Text className="text-sm text-map-white/70 mt-0.5">{story.city}</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 8 }}
        showsVerticalScrollIndicator={false}
      >
        {story.missions.map((mission) => (
          <MissionRow
            key={mission.key}
            mission={mission}
            isCurrent={mission.key === progress.currentMissionKey}
            onPressLocked={() => setLockedName(mission.name)}
          />
        ))}
      </ScrollView>

      <View className="px-4 pb-6 pt-4 border-t border-map-white/20">
        {canPlay ? (
          <Button
            onPress={() => router.push("/(game)")}
            variant="primary"
            className="w-full"
          >
            <Text className="text-map-white font-semibold">
              {progress.updatedAt ? "Continue" : "Start"}
            </Text>
          </Button>
        ) : (
          <Text className="text-map-white/60 text-center">
            This story has no free missions. Unlock the full game to play it.
          </Text>
        )}
      </View>
    </SafeAreaView>
  );
}
```

- [ ] **Step 5: Verify it typechecks**

Run: `cd mobile && npx tsc --noEmit`
Expected: only the pre-existing `gameStore.ts` / `app/(game)/index.tsx` errors. The new files must be clean.

- [ ] **Step 6: Commit**

```bash
git add mobile/components/MissionRow.tsx \
  mobile/components/Modal/UpgradeModal.tsx mobile/components/Modal/index.ts \
  "mobile/app/(stories)/[key].tsx"
git commit -m "feat: add story detail screen with greyed locked missions"
```

---

### Task 11: Migrate the game store and game screen to story-scoped play

The last task with type errors outstanding. It converts play from index-based to key-based and scopes it to the selected story.

**Files:**
- Modify: `mobile/stores/gameStore.ts` (replace state and actions)
- Modify: `mobile/app/(game)/index.tsx`

**Interfaces:**
- Consumes: `storiesApi` (Task 7), `useStoryStore` (Task 8), types from Task 7
- Produces: `useGameStore` with `{ story, currentMissionKey, playerItems, playerChoices, tempSearchRadiusBonus, isLoadingStory, storyError }` and actions `{ loadStory(key), setCurrentMissionKey, advanceToNextMission, addItem, removeItem, addChoice, setTempSearchRadiusBonus, saveProgress, reset }`

- [ ] **Step 1: Replace the state and actions in `mobile/stores/gameStore.ts`**

Replace the file's contents below the imports. New imports:

```ts
import { create } from 'zustand';
import { storiesApi } from '@/services/api';
import type { StoryDetail, UnlockedMission } from '@/types';
```

```ts
interface GameState {
  story: StoryDetail | null;
  isLoadingStory: boolean;
  storyError: string | null;

  currentMissionKey: string | null;
  playerItems: string[];
  playerChoices: string[];
  tempSearchRadiusBonus: number;

  isSearching: boolean;
  isUpdatingLocation: boolean;
}

interface GameActions {
  loadStory: (storyKey: string) => Promise<void>;
  setCurrentMissionKey: (key: string) => void;
  advanceToNextMission: () => void;
  addItem: (itemKey: string) => void;
  removeItem: (itemKey: string) => void;
  addChoice: (choiceId: string) => void;
  setTempSearchRadiusBonus: (bonus: number) => void;
  saveProgress: () => Promise<void>;
  reset: () => void;
  setIsSearching: (value: boolean) => void;
  setIsUpdatingLocation: (value: boolean) => void;
}

/**
 * Play state for the currently selected story. The catalogue and which story is
 * selected live in storyStore.
 */
export const useGameStore = create<GameState & GameActions>((set, get) => ({
  story: null,
  isLoadingStory: false,
  storyError: null,
  currentMissionKey: null,
  playerItems: [],
  playerChoices: [],
  tempSearchRadiusBonus: 0,
  isSearching: false,
  isUpdatingLocation: false,

  /** Loads a story and the player's progress in it, together. */
  loadStory: async (storyKey: string) => {
    set({ isLoadingStory: true, storyError: null });
    try {
      const [story, progress] = await Promise.all([
        storiesApi.get(storyKey),
        storiesApi.getProgress(storyKey),
      ]);
      set({
        story,
        currentMissionKey: progress.currentMissionKey,
        playerItems: progress.playerItems,
        playerChoices: progress.playerChoices,
        tempSearchRadiusBonus: 0,
        isLoadingStory: false,
      });
    } catch (error) {
      set({
        storyError:
          error instanceof Error ? error.message : 'Failed to load story',
        isLoadingStory: false,
      });
    }
  },

  setCurrentMissionKey: (key: string) => {
    set({ currentMissionKey: key });
    get().saveProgress();
  },

  /**
   * Moves to the next unlocked mission in order. Does nothing at the end of the
   * unlocked run - the story detail screen surfaces the upgrade prompt instead.
   */
  advanceToNextMission: () => {
    const { story, currentMissionKey } = get();
    if (!story) return;

    const unlocked = story.missions.filter((m) => !m.locked);
    const index = unlocked.findIndex((m) => m.key === currentMissionKey);
    const next = index >= 0 ? unlocked[index + 1] : unlocked[0];
    if (!next) return;

    set({ currentMissionKey: next.key });
    get().saveProgress();
  },

  addItem: (itemKey: string) => {
    set((state) =>
      state.playerItems.includes(itemKey)
        ? state
        : { playerItems: [...state.playerItems, itemKey] }
    );
    get().saveProgress();
  },

  removeItem: (itemKey: string) => {
    set((state) => ({
      playerItems: state.playerItems.filter((key) => key !== itemKey),
    }));
    get().saveProgress();
  },

  addChoice: (choiceId: string) => {
    set((state) =>
      state.playerChoices.includes(choiceId)
        ? state
        : { playerChoices: [...state.playerChoices, choiceId] }
    );
    get().saveProgress();
  },

  setTempSearchRadiusBonus: (bonus: number) => {
    set({ tempSearchRadiusBonus: bonus });
  },

  saveProgress: async () => {
    const { story, currentMissionKey, playerItems, playerChoices } = get();
    if (!story || !currentMissionKey) return;

    try {
      await storiesApi.saveProgress(story.key, {
        currentMissionKey,
        playerItems,
        playerChoices,
      });
    } catch (error) {
      console.error('Failed to save progress:', error);
    }
  },

  reset: () => {
    set({
      story: null,
      currentMissionKey: null,
      playerItems: [],
      playerChoices: [],
      tempSearchRadiusBonus: 0,
      storyError: null,
    });
  },

  setIsSearching: (value: boolean) => set({ isSearching: value }),
  setIsUpdatingLocation: (value: boolean) => set({ isUpdatingLocation: value }),
}));

/** Narrows the current mission to an unlocked one, or null. */
export function selectCurrentMission(
  story: StoryDetail | null,
  currentMissionKey: string | null
): UnlockedMission | null {
  if (!story || !currentMissionKey) return null;
  const mission = story.missions.find((m) => m.key === currentMissionKey);
  return mission && !mission.locked ? mission : null;
}
```

- [ ] **Step 2: Rework `mobile/app/(game)/index.tsx`**

Apply these changes; everything else in the file stays as it is.

1. Replace the store destructure with:

```ts
  const {
    story,
    isLoadingStory,
    storyError,
    currentMissionKey,
    playerItems,
    tempSearchRadiusBonus,
    loadStory,
    advanceToNextMission,
    addItem,
    removeItem,
    addChoice,
    setTempSearchRadiusBonus,
  } = useGameStore();
  const { selectedStoryKey } = useStoryStore();
```

Add these imports:

```ts
import { useStoryStore } from "@/stores/storyStore";
import { selectCurrentMission } from "@/stores/gameStore";
```

2. Replace the two mount effects that called `fetchMissionData()` and `fetchProgress()` with one that loads the selected story, and send the player back to the list when nothing is selected:

```ts
  useEffect(() => {
    if (!selectedStoryKey) {
      router.replace("/(stories)");
      return;
    }
    loadStory(selectedStoryKey);
  }, [selectedStoryKey]);
```

3. Replace `currentMission` and `curTarget` with:

```ts
  const currentMission = selectCurrentMission(story, currentMissionKey);

  const allowedDiff = (story?.allowedDiffMeters ?? 150) + tempSearchRadiusBonus;

  const curTarget = useMemo(() => {
    if (currentMission) {
      return {
        latitude: currentMission.lat,
        longitude: currentMission.lng,
      };
    }
    return { latitude: 49.20503503574543, longitude: 16.620570086508447 };
  }, [currentMission]);
```

Delete the old `baseAllowedDiff` line.

4. Replace every remaining `missionData` reference:
   - `missionData.items` → `story?.items ?? []`
   - `missionData.missions.length` → `story?.missions.length ?? 0`
   - `isLoadingMissions` → `isLoadingStory`
   - `missionError` → `storyError`
   - Item lookups by `item.id` → `item.key`

5. Replace index arithmetic. The "is this the last mission" check becomes:

```ts
      const unlocked = story?.missions.filter((m) => !m.locked) ?? [];
      const isLast =
        unlocked.length > 0 &&
        unlocked[unlocked.length - 1].key === currentMissionKey;
```

Replace `setCurrentMissionIndex(currentMissionIndex + 1)` with `advanceToNextMission()`.

For choice-driven jumps, replace the `findIndex` / `setCurrentMissionIndex` block with:

```ts
      if (choice.nextMissionKey && story) {
        const target = story.missions.find(
          (m) => m.key === choice.nextMissionKey
        );
        if (target && !target.locked) {
          useGameStore.getState().setCurrentMissionKey(target.key);
          nextKey = target.key;
        }
      } else {
        advanceToNextMission();
        nextKey = useGameStore.getState().currentMissionKey;
      }
```

Declare `let nextKey: string | null = null;` in place of the old `nextIndex`, and use `nextKey !== null` where the old code tested `nextIndex !== null`.

6. Replace `renderMissionContent`'s first two lines with:

```ts
  const renderMissionContent = () => {
    const mission = currentMission;
    if (!mission) return null;
```

And its footer line with:

```tsx
        <Text className="mt-4 text-sm text-map-white/70">
          {mission.name}
        </Text>
```

7. Pass the story title into the mission modal:

```tsx
        missionName={currentMission?.name}
```

- [ ] **Step 3: Verify the app typechecks clean**

Run: `cd mobile && npx tsc --noEmit`
Expected: **no errors at all**. Every error recorded in Task 7 Step 3 must now be gone.

- [ ] **Step 4: Run the app test suite**

Run: `cd mobile && npm test`
Expected: PASS, 9 tests.

- [ ] **Step 5: Verify the app bundles**

Run: `cd mobile && npx expo export --clear --platform ios --output-dir /tmp/mapventure-export`
Expected: `ios bundles (1)` and `Exported:`. A bundling failure here means a runtime import problem that typechecking cannot catch.

- [ ] **Step 6: Commit**

```bash
git add mobile/stores/gameStore.ts "mobile/app/(game)/index.tsx"
git commit -m "feat: scope game play to the selected story, keyed by mission"
```

---

### Task 12: End-to-end verification on the simulator

No code. This is the gate that the whole feature works together, since nothing above proves the app and server agree.

**Files:** none

- [ ] **Step 1: Start the stack**

```bash
open -a Docker
cd /Users/marexander/Coding/mapapp
npm run db:up
npm run db:migrate
npm run db:seed
npm run dev:backend
```

Note: background processes have been observed being killed in agent sessions. If the backend dies, run it in a separate terminal.

- [ ] **Step 2: Confirm the API by hand as a free player**

```bash
TOKEN=$(curl -s -X POST http://localhost:3002/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"e2e@test.dev","password":"password123"}' \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')

curl -s http://localhost:3002/api/stories -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
curl -s http://localhost:3002/api/stories/brno-noir -H "Authorization: Bearer $TOKEN" \
  | python3 -c 'import sys,json; d=json.load(sys.stdin); print([(m["key"], m["locked"]) for m in d["missions"]])'
```

Expected: two stories listed; the Brno story reports `missionCount: 7, freeMissionCount: 2`; exactly the first two missions have `locked: false` and the other five `locked: true`.

- [ ] **Step 3: Confirm locked content is genuinely absent**

```bash
curl -s http://localhost:3002/api/stories/brno-noir -H "Authorization: Bearer $TOKEN" \
  | grep -c "Tugendhat" || echo "absent (expected)"
```

Expected: `absent (expected)` — content from a locked mission must not appear anywhere in the payload.

- [ ] **Step 4: Flip the fake purchase and confirm it unlocks**

```bash
docker exec mapventure-db psql -U mapventure -d mapventure \
  -c "UPDATE \"User\" SET \"ownsFullGame\" = true WHERE email = 'e2e@test.dev';"

curl -s http://localhost:3002/api/stories/brno-noir -H "Authorization: Bearer $TOKEN" \
  | python3 -c 'import sys,json; d=json.load(sys.stdin); print(sum(1 for m in d["missions"] if m["locked"]), "locked")'
```

Expected: `0 locked`.

- [ ] **Step 5: Run the app**

```bash
cd mobile && npx expo run:ios --device "iPhone 16 Pro"
```

- [ ] **Step 6: Walk the flow and confirm each item**

- [ ] Registering a new account lands on the **story list**, not a map
- [ ] Both stories appear, Brno first
- [ ] With the simulated location set to Brno (`xcrun simctl location booted set 49.1951,16.6068`), the Brno card shows "Closest to you" with a distance
- [ ] With the location cleared (`xcrun simctl location booted clear`), no card claims to be closest and the list still renders
- [ ] Opening the Brno story lists 7 missions: the first two normal, the last five greyed with a lock
- [ ] Tapping a greyed mission opens the upgrade prompt, and its close button is fully tappable below the status bar
- [ ] Continue enters the map, and the mission modal shows the first mission
- [ ] Switching to Prague from the drawer's "Change story", playing, then returning to Brno preserves Brno's position
- [ ] The Prague story's backpack is empty even when the Brno backpack has items

- [ ] **Step 7: Commit nothing, report findings**

If any check fails, fix it in a follow-up commit referencing the failing check. Do not mark the plan complete with a failing check.

---

## Self-Review

**Spec coverage.** Every spec section maps to a task: data model → 2; API → 5; app story list and nearest-story → 6, 9; locked rows and upgrade prompt → 10; seed restructure and second story → 3; entitlement tests → 4, 5; app tests → 6; manual checks → 12. `GameConfig` removal is in Task 2's schema replacement; `calculateDistance` extraction is Task 6 Step 8; the `/api/missions` and `/api/progress` removal is Task 5 Step 6.

**Spec gap found and closed.** The spec assumed a mission list that does not exist in the app. Task 10 adds the story detail screen and the "Addition to the spec" section above records the decision and its rationale.

**Type consistency.** `serializeMission` / `isMissionUnlocked` / `resolveCurrentMissionKey` keep the same names and signatures in Tasks 4, 5 and their tests. `StoryMission` is the discriminated union in both `types/index.ts` (Task 7) and the backend's `SerializedMission` (Task 4), with matching field sets. `Item.key` replaces `Item.id` consistently in Tasks 3, 5, 7 and 11. `storiesApi` method names match between Tasks 7, 8, 10 and 11. `currentMissionKey` is used throughout; no task references `currentMissionIndex` except to remove it.

**Known carry-over.** `backend/src/routes/auth.ts:31` has a pre-existing `jwt.sign` / `expiresIn` type error that breaks `npm run build:backend` but not `tsx`. It is out of scope; Task 5 Step 8 says to tolerate it and fix nothing else.
