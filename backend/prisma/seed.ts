import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

/**
 * Seeds the database with mission data from mission-data.json
 */
async function main() {
  console.log('🌱 Starting database seed...');

  // Read the mission data from the public folder
  const missionDataPath = path.join(__dirname, '../../public/mission-data.json');
  const missionData = JSON.parse(fs.readFileSync(missionDataPath, 'utf-8'));

  // Clear existing data
  console.log('🧹 Clearing existing data...');
  await prisma.gameProgress.deleteMany();
  await prisma.user.deleteMany();
  await prisma.mission.deleteMany();
  await prisma.item.deleteMany();
  await prisma.gameConfig.deleteMany();

  // Seed game config
  console.log('⚙️  Seeding game config...');
  await prisma.gameConfig.create({
    data: {
      id: 1,
      allowedDiffMeters: missionData.allowedDiffMeters || 150,
    },
  });

  // Seed items
  console.log('🎒 Seeding items...');
  for (const item of missionData.items) {
    await prisma.item.create({
      data: {
        id: item.id,
        name: item.name,
        description: item.description,
        type: item.type,
        usage: item.usage || null,
        usageData: item.usageData || null,
      },
    });
  }
  console.log(`   Created ${missionData.items.length} items`);

  // Seed missions
  console.log('🎯 Seeding missions...');
  for (let i = 0; i < missionData.missions.length; i++) {
    const mission = missionData.missions[i];
    await prisma.mission.create({
      data: {
        id: mission.id,
        key: mission.key,
        name: mission.name,
        lng: mission.lng,
        lat: mission.lat,
        initialZoom: mission.initialZoom || 17.5,
        content: mission.content,
        puzzleNote: mission.puzzleNote || null,
        choices: mission.choices || null,
        requiresChoice: mission.requiresChoice || false,
        givesItem: mission.givesItem || null,
        sortOrder: i,
      },
    });
  }
  console.log(`   Created ${missionData.missions.length} missions`);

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

