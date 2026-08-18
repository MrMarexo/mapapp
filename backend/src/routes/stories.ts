import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ApiError } from '../middleware/errorHandler.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { contentVersionOf } from '../lib/contentVersion.js';
import { decideProgressWrite } from '../lib/progressConflict.js';
import {
  isMissionUnlocked,
  serializeMission,
  serializeItem,
  resolveCurrentMissionKey,
  type MissionRecord,
} from '../lib/entitlement.js';

export const storiesRouter = Router();

const updateProgressSchema = z.object({
  currentMissionKey: z.string().min(1),
  playerItems: z.array(z.string()).default([]),
  playerChoices: z.array(z.string()).default([]),
  // .datetime() is what makes a malformed stamp a 400 rather than a silent
  // Invalid Date that would compare false against everything.
  clientUpdatedAt: z.string().datetime().optional(),
});

/** Maps a Prisma mission row onto the entitlement module's shape. */
function toMissionRecord(m: {
  key: string;
  name: string;
  sortOrder: number;
  isFree: boolean;
  lat: number;
  lng: number;
  initialZoom: number;
  content: string;
  puzzleNote: string | null;
  choices: unknown;
  requiresChoice: boolean;
  givesItem: string | null;
}): MissionRecord {
  return m;
}

async function requireUser(req: AuthRequest) {
  if (!req.user) throw ApiError.unauthorized();
  const user = await prisma.user.findUnique({ where: { id: req.user.userId } });
  if (!user) throw ApiError.unauthorized('User no longer exists');
  return user;
}

async function requireStory(key: string) {
  const story = await prisma.story.findUnique({
    where: { key },
    include: { missions: { orderBy: { sortOrder: 'asc' } }, items: true },
  });
  if (!story) throw ApiError.notFound('Story not found');
  return story;
}

/**
 * GET /api/stories
 * The catalogue. Carries no mission content.
 */
storiesRouter.get(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await requireUser(req);
      const ctx = { ownsFullGame: user.ownsFullGame };

      const stories = await prisma.story.findMany({
        orderBy: { sortOrder: 'asc' },
        include: {
          missions: { orderBy: { sortOrder: 'asc' } },
          items: true,
          progress: { where: { userId: user.id } },
        },
      });

      res.json(
        stories.map((story) => {
          const missions = story.missions.map(toMissionRecord);
          const stored = story.progress[0];
          const currentMissionKey = stored
            ? resolveCurrentMissionKey(missions, stored.currentMissionKey, ctx)
            : undefined;

          return {
            key: story.key,
            title: story.title,
            city: story.city,
            blurb: story.blurb,
            centerLat: story.centerLat,
            centerLng: story.centerLng,
            missionCount: missions.length,
            freeMissionCount: missions.filter((m) => m.isFree).length,
            contentVersion: contentVersionOf(story, story.missions, story.items),
            started: Boolean(stored),
            ...(currentMissionKey !== undefined ? { currentMissionKey } : {}),
          };
        })
      );
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/stories/:key
 * One story's playable detail, with locked missions reduced to metadata.
 */
storiesRouter.get(
  '/:key',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await requireUser(req);
      const story = await requireStory(req.params.key);
      const ctx = { ownsFullGame: user.ownsFullGame };
      const missions = story.missions.map(toMissionRecord);

      res.json({
        key: story.key,
        title: story.title,
        city: story.city,
        blurb: story.blurb,
        centerLat: story.centerLat,
        centerLng: story.centerLng,
        initialZoom: story.initialZoom,
        allowedDiffMeters: story.allowedDiffMeters,
        items: story.items.map((item) =>
          serializeItem(
            {
              key: item.key,
              name: item.name,
              description: item.description,
              type: item.type,
              usage: item.usage,
              usageData: item.usageData,
            },
            missions,
            ctx
          )
        ),
        missions: missions.map((m) => serializeMission(m, ctx)),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/stories/:key/progress
 */
storiesRouter.get(
  '/:key/progress',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await requireUser(req);
      const story = await requireStory(req.params.key);
      const ctx = { ownsFullGame: user.ownsFullGame };
      const missions = story.missions.map(toMissionRecord);

      const stored = await prisma.gameProgress.findUnique({
        where: { userId_storyId: { userId: user.id, storyId: story.id } },
      });

      res.json({
        currentMissionKey: resolveCurrentMissionKey(
          missions,
          stored?.currentMissionKey ?? null,
          ctx
        ),
        playerItems: stored?.playerItems ?? [],
        playerChoices: stored?.playerChoices ?? [],
        updatedAt: stored?.updatedAt ?? null,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PUT /api/stories/:key/progress
 *
 * The write-side guard: a client cannot reach a paid mission by claiming to
 * already be on one.
 */
storiesRouter.put(
  '/:key/progress',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = await requireUser(req);
      const story = await requireStory(req.params.key);
      const ctx = { ownsFullGame: user.ownsFullGame };

      const parsed = updateProgressSchema.safeParse(req.body);
      if (!parsed.success) {
        throw ApiError.badRequest('Validation failed', parsed.error.flatten());
      }
      const { currentMissionKey, playerItems, playerChoices } = parsed.data;

      const mission = story.missions.find((m) => m.key === currentMissionKey);
      if (!mission) {
        throw ApiError.badRequest(
          `Mission "${currentMissionKey}" is not part of story "${story.key}"`
        );
      }
      if (!isMissionUnlocked(mission, ctx)) {
        throw ApiError.badRequest(`Mission "${currentMissionKey}" is locked`);
      }

      const validItemKeys = new Set(story.items.map((i) => i.key));
      const unknownItem = playerItems.find((key) => !validItemKeys.has(key));
      if (unknownItem) {
        throw ApiError.badRequest(
          `Item "${unknownItem}" is not part of story "${story.key}"`
        );
      }

      const stored = await prisma.gameProgress.findUnique({
        where: { userId_storyId: { userId: user.id, storyId: story.id } },
      });

      const decision = decideProgressWrite(
        parsed.data.clientUpdatedAt ? new Date(parsed.data.clientUpdatedAt) : null,
        stored?.updatedAt ?? null,
        new Date()
      );

      // A rejected write is answered with what the server holds, so the client
      // can adopt it and converge instead of retrying a write that can never
      // win.
      if (!decision.accept && stored) {
        res.status(409).json({
          message: 'Progress superseded by a newer save',
          currentMissionKey: stored.currentMissionKey,
          playerItems: stored.playerItems,
          playerChoices: stored.playerChoices,
          updatedAt: stored.updatedAt,
        });
        return;
      }

      const saved = await prisma.gameProgress.upsert({
        where: { userId_storyId: { userId: user.id, storyId: story.id } },
        update: {
          currentMissionKey,
          playerItems,
          playerChoices,
          updatedAt: decision.effectiveUpdatedAt,
        },
        create: {
          userId: user.id,
          storyId: story.id,
          currentMissionKey,
          playerItems,
          playerChoices,
          updatedAt: decision.effectiveUpdatedAt,
        },
      });

      res.json({
        message: 'Progress updated',
        currentMissionKey: saved.currentMissionKey,
        playerItems: saved.playerItems,
        playerChoices: saved.playerChoices,
        updatedAt: saved.updatedAt,
      });
    } catch (error) {
      next(error);
    }
  }
);
