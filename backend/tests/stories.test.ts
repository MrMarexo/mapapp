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
