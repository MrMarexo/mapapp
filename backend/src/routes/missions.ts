import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import { authenticate } from '../middleware/auth.js';

export const missionsRouter = Router();

/**
 * GET /api/missions
 * Get all missions, items, and game config
 * Requires authentication
 */
missionsRouter.get('/', authenticate, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    // Fetch all data in parallel
    const [missions, items, config] = await Promise.all([
      prisma.mission.findMany({
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.item.findMany(),
      prisma.gameConfig.findFirst(),
    ]);

    // Transform missions to match the expected format
    const formattedMissions = missions.map((mission) => ({
      id: mission.id,
      key: mission.key,
      name: mission.name,
      lng: mission.lng,
      lat: mission.lat,
      initialZoom: mission.initialZoom,
      content: mission.content,
      puzzleNote: mission.puzzleNote,
      choices: mission.choices,
      requiresChoice: mission.requiresChoice,
      givesItem: mission.givesItem,
    }));

    // Transform items to match the expected format
    const formattedItems = items.map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      type: item.type,
      usage: item.usage,
      usageData: item.usageData,
    }));

    res.json({
      missions: formattedMissions,
      items: formattedItems,
      allowedDiffMeters: config?.allowedDiffMeters ?? 150,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/missions/:key
 * Get a single mission by key
 * Requires authentication
 */
missionsRouter.get('/:key', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const mission = await prisma.mission.findUnique({
      where: { key: req.params.key },
    });

    if (!mission) {
      return res.status(404).json({ error: 'Mission not found' });
    }

    res.json({
      id: mission.id,
      key: mission.key,
      name: mission.name,
      lng: mission.lng,
      lat: mission.lat,
      initialZoom: mission.initialZoom,
      content: mission.content,
      puzzleNote: mission.puzzleNote,
      choices: mission.choices,
      requiresChoice: mission.requiresChoice,
      givesItem: mission.givesItem,
    });
  } catch (error) {
    next(error);
  }
});

