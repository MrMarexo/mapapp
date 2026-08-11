import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config();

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
