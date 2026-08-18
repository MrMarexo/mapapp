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

describe('PUT /api/stories/:key/progress conflict handling', () => {
  beforeEach(async () => {
    await resetDb();
    await createStory({
      key: 'conflict',
      missions: [
        { key: 'a', name: 'First', isFree: true, sortOrder: 0 },
        { key: 'b', name: 'Second', isFree: true, sortOrder: 1 },
      ],
      itemKeys: ['lamp'],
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
