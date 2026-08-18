import { readProgress, writeProgress } from "./contentCache";
import { storiesApi, ApiError } from "./api";
import type { CachedProgress } from "@/utils/cache";

export type SyncOutcome = "clean" | "pushed" | "adopted" | "failed";

function isSuperseded(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 409;
}

/**
 * Pushes local progress if it has not yet been accepted by the server.
 *
 * A 409 means the server holds something newer. Adopting its copy is what
 * makes the client converge; retrying a write that can never win would leave
 * the phone permanently dirty.
 */
export async function syncProgress(
  userId: string,
  storyKey: string
): Promise<SyncOutcome> {
  const local = await readProgress(userId, storyKey);
  if (!local || !local.dirty) return "clean";

  try {
    await storiesApi.saveProgress(storyKey, {
      currentMissionKey: local.currentMissionKey,
      playerItems: local.playerItems,
      playerChoices: local.playerChoices,
      clientUpdatedAt: local.localUpdatedAt,
    });

    await writeProgress(userId, storyKey, { ...local, dirty: false });
    return "pushed";
  } catch (error) {
    if (isSuperseded(error)) {
      const server = error.data as Partial<CachedProgress> & {
        updatedAt?: string;
      };

      await writeProgress(userId, storyKey, {
        currentMissionKey: server.currentMissionKey ?? null,
        playerItems: server.playerItems ?? [],
        playerChoices: server.playerChoices ?? [],
        localUpdatedAt: server.updatedAt ?? new Date().toISOString(),
        dirty: false,
      });
      return "adopted";
    }

    // Still dirty. Left exactly as it was, to be retried on the next trigger.
    return "failed";
  }
}
