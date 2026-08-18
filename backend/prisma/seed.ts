import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { validateStory } from '../src/lib/seedValidation.js';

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

async function main() {
  console.log('🌱 Starting database seed...');

  const dataPath = path.join(__dirname, '../../public/mission-data.json');
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf-8')) as {
    stories: SeedStory[];
  };

  // Validate every story before writing anything, so a bad file cannot leave
  // the database half-seeded - and report all the problems at once, not just
  // the first one an author has to fix.
  const problems: string[] = [];
  for (const story of data.stories) {
    const { errors, warnings } = validateStory(story);
    problems.push(...errors);
    warnings.forEach((w) => console.warn(`⚠️  ${w}`));
  }
  if (problems.length > 0) {
    throw new Error(
      `Seed data is invalid:\n${problems.map((p) => `  - ${p}`).join('\n')}`
    );
  }

  // Story content only. Accounts are deliberately left alone: db:seed is a
  // documented command, and wiping every user is not what "reseed the
  // stories" should mean once real accounts exist. GameProgress goes because
  // it points at missions that are about to be recreated.
  console.log('🧹 Clearing existing story data...');
  await prisma.gameProgress.deleteMany();
  await prisma.mission.deleteMany();
  await prisma.item.deleteMany();
  await prisma.story.deleteMany();

  for (const story of data.stories) {
    const freeCount = story.missions.filter((m) => m.isFree).length;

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
