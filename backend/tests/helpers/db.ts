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
  /** Defaults to the story centre; set to place a mission at a known distance. */
  lat?: number;
  lng?: number;
  choices?: unknown;
  requiresChoice?: boolean;
}

export interface SeedItem {
  key: string;
  name?: string;
  description?: string;
  type?: string;
  usage?: string | null;
  usageData?: unknown;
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
  items?: SeedItem[];
}) {
  const items: SeedItem[] = [
    ...(input.itemKeys ?? []).map((key) => ({ key })),
    ...(input.items ?? []),
  ];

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
          lat: m.lat ?? input.centerLat ?? 49.2,
          lng: m.lng ?? input.centerLng ?? 16.6,
          content: `Content for ${m.key}`,
          puzzleNote: `Hint for ${m.key}`,
          requiresChoice: m.requiresChoice ?? false,
          ...(m.choices !== undefined ? { choices: m.choices as never } : {}),
          givesItem: m.givesItem ?? null,
          isFree: m.isFree,
          sortOrder: m.sortOrder,
        })),
      },
      items: {
        create: items.map((item) => ({
          key: item.key,
          name: item.name ?? item.key,
          description: item.description ?? `The ${item.key}`,
          type: item.type ?? 'permanent',
          usage: item.usage ?? null,
          usageData: (item.usageData ?? null) as never,
        })),
      },
    },
    include: { missions: true, items: true },
  });
}
