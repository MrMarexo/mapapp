import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetDb, createUser, tokenFor, createStory } from './helpers/db.js';
import { prisma } from '../src/lib/prisma.js';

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

describe('GET /api/stories/:key clue withholding', () => {
  beforeEach(async () => {
    await resetDb();
    await createStory({
      key: 'clues',
      missions: [
        { key: 'free_one', name: 'Free', isFree: true, sortOrder: 0, givesItem: 'free_note' },
        { key: 'paid_one', name: 'Paid', isFree: false, sortOrder: 1, givesItem: 'paid_note' },
      ],
      items: [
        {
          key: 'free_note',
          usage: 'showClue',
          usageData: { clueText: 'Free clue.' },
        },
        {
          key: 'paid_note',
          usage: 'showClue',
          usageData: { clueText: 'Paid clue.' },
        },
      ],
    });
  });

  async function itemsFor(email: string, ownsFullGame: boolean) {
    const user = await createUser(email, ownsFullGame);
    const res = await request(app)
      .get('/api/stories/clues')
      .set('Authorization', `Bearer ${tokenFor(user)}`);
    expect(res.status).toBe(200);
    return Object.fromEntries(
      res.body.items.map((i: { key: string; usageData: unknown }) => [i.key, i.usageData])
    );
  }

  it('withholds the clue of an item only a paid mission grants', async () => {
    const items = await itemsFor('free@test.dev', false);
    expect(items.paid_note).toEqual({});
  });

  it('still sends the paid item itself, so the teaser survives', async () => {
    const user = await createUser('free2@test.dev', false);
    const res = await request(app)
      .get('/api/stories/clues')
      .set('Authorization', `Bearer ${tokenFor(user)}`);
    expect(res.body.items.map((i: { key: string }) => i.key)).toContain('paid_note');
  });

  it('sends the clue of an item a free mission grants', async () => {
    const items = await itemsFor('free3@test.dev', false);
    expect(items.free_note).toEqual({ clueText: 'Free clue.' });
  });

  it('sends every clue to an owner', async () => {
    const items = await itemsFor('owner@test.dev', true);
    expect(items.paid_note).toEqual({ clueText: 'Paid clue.' });
    expect(items.free_note).toEqual({ clueText: 'Free clue.' });
  });

  it('never leaks a paid clue anywhere in the response body', async () => {
    const user = await createUser('free4@test.dev', false);
    const res = await request(app)
      .get('/api/stories/clues')
      .set('Authorization', `Bearer ${tokenFor(user)}`);
    expect(JSON.stringify(res.body)).not.toContain('Paid clue.');
  });
});

describe('the paywall boundary still plays as a mission', () => {
  beforeEach(async () => {
    await resetDb();
    await createStory({
      key: 'boundary',
      missions: [
        { key: 'a', name: 'First', isFree: true, sortOrder: 0 },
        {
          key: 'b',
          name: 'Last free',
          isFree: true,
          sortOrder: 1,
          givesItem: 'lamp',
          choices: [{ id: 'c_paid', text: 'Press on', nextMissionKey: 'c' }],
        },
        { key: 'c', name: 'Paid', isFree: false, sortOrder: 2, givesItem: 'torch' },
      ],
      itemKeys: ['lamp', 'torch'],
    });
  });

  // The last free mission is the paywall boundary, not the end of the game.
  // Withholding its givesItem would make the item unreachable for a free
  // player and silently break any free-side mechanic that needs it.
  it('sends the final free mission with its item grant intact', async () => {
    const user = await createUser('boundary@test.dev');
    const res = await request(app)
      .get('/api/stories/boundary')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    const last = res.body.missions.find((m: { key: string }) => m.key === 'b');
    expect(last.locked).toBe(false);
    expect(last.givesItem).toBe('lamp');
  });

  // The teaser: the choice into paid content is visible, and the client marks
  // it locked by looking the target up in this same list.
  it('sends the choice that leads into paid content, and the locked target', async () => {
    const user = await createUser('boundary2@test.dev');
    const res = await request(app)
      .get('/api/stories/boundary')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    const last = res.body.missions.find((m: { key: string }) => m.key === 'b');
    expect(last.choices).toEqual([
      { id: 'c_paid', text: 'Press on', nextMissionKey: 'c' },
    ]);

    const paid = res.body.missions.find((m: { key: string }) => m.key === 'c');
    expect(paid).toEqual({ key: 'c', name: 'Paid', sortOrder: 2, locked: true });
  });

  it('accepts a free player saving progress on the final free mission', async () => {
    const user = await createUser('boundary3@test.dev');
    const res = await request(app)
      .put('/api/stories/boundary/progress')
      .set('Authorization', `Bearer ${tokenFor(user)}`)
      .send({ currentMissionKey: 'b', playerItems: ['lamp'], playerChoices: [] });

    expect(res.status).toBe(200);
    expect(res.body.playerItems).toEqual(['lamp']);
  });
});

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
