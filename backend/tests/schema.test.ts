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
