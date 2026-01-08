import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ApiError } from '../middleware/errorHandler.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';

export const progressRouter = Router();

// Validation schema for progress update
const updateProgressSchema = z.object({
  currentMissionIndex: z.number().int().min(0).optional(),
  playerItems: z.array(z.string()).optional(),
  playerChoices: z.array(z.string()).optional(),
});

/**
 * GET /api/progress
 * Get current user's game progress
 * Requires authentication
 */
progressRouter.get('/', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw ApiError.unauthorized();
    }

    let progress = await prisma.gameProgress.findUnique({
      where: { userId: req.user.userId },
    });

    // Create progress if it doesn't exist
    if (!progress) {
      progress = await prisma.gameProgress.create({
        data: {
          userId: req.user.userId,
          currentMissionIndex: 0,
          playerItems: [],
          playerChoices: [],
        },
      });
    }

    res.json({
      currentMissionIndex: progress.currentMissionIndex,
      playerItems: progress.playerItems,
      playerChoices: progress.playerChoices,
      updatedAt: progress.updatedAt,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/progress
 * Update current user's game progress
 * Requires authentication
 */
progressRouter.put('/', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw ApiError.unauthorized();
    }

    // Validate input
    const result = updateProgressSchema.safeParse(req.body);
    if (!result.success) {
      throw ApiError.badRequest('Validation failed', result.error.flatten());
    }

    const { currentMissionIndex, playerItems, playerChoices } = result.data;

    // Build update data - only include fields that were provided
    const updateData: {
      currentMissionIndex?: number;
      playerItems?: string[];
      playerChoices?: string[];
    } = {};

    if (currentMissionIndex !== undefined) {
      updateData.currentMissionIndex = currentMissionIndex;
    }
    if (playerItems !== undefined) {
      updateData.playerItems = playerItems;
    }
    if (playerChoices !== undefined) {
      updateData.playerChoices = playerChoices;
    }

    // Upsert progress
    const progress = await prisma.gameProgress.upsert({
      where: { userId: req.user.userId },
      update: updateData,
      create: {
        userId: req.user.userId,
        currentMissionIndex: currentMissionIndex ?? 0,
        playerItems: playerItems ?? [],
        playerChoices: playerChoices ?? [],
      },
    });

    res.json({
      message: 'Progress updated',
      currentMissionIndex: progress.currentMissionIndex,
      playerItems: progress.playerItems,
      playerChoices: progress.playerChoices,
      updatedAt: progress.updatedAt,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/progress
 * Reset user's game progress
 * Requires authentication
 */
progressRouter.delete('/', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw ApiError.unauthorized();
    }

    await prisma.gameProgress.update({
      where: { userId: req.user.userId },
      data: {
        currentMissionIndex: 0,
        playerItems: [],
        playerChoices: [],
      },
    });

    res.json({ message: 'Progress reset successfully' });
  } catch (error) {
    next(error);
  }
});

