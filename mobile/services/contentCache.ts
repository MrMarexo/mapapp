import { readString, writeString, removeKey } from "./storage";
import {
  catalogueKey,
  storyCacheKey,
  progressKey,
  parseCachedStory,
  parseCachedProgress,
  parseCachedCatalogue,
  type CachedStory,
  type CachedProgress,
} from "@/utils/cache";
import type { StorySummary } from "@/types";

/**
 * On-device content. Joins the pure key and parsing rules in utils/cache to
 * the storage adapter; holds no rules of its own.
 *
 * storiesApi deliberately knows nothing about this module. Keeping the cache
 * out of the network layer is what lets download state be an explicit, visible
 * thing rather than a side effect of fetching.
 */

export async function readStory(
  userId: string,
  storyKey: string
): Promise<CachedStory | null> {
  return parseCachedStory(await readString(storyCacheKey(userId, storyKey)));
}

export async function writeStory(
  userId: string,
  storyKey: string,
  entry: CachedStory
): Promise<void> {
  await writeString(storyCacheKey(userId, storyKey), JSON.stringify(entry));
}

export async function removeStory(userId: string, storyKey: string): Promise<void> {
  await removeKey(storyCacheKey(userId, storyKey));
}

export async function readCatalogue(userId: string): Promise<StorySummary[] | null> {
  return parseCachedCatalogue(await readString(catalogueKey(userId)));
}

export async function writeCatalogue(
  userId: string,
  stories: StorySummary[]
): Promise<void> {
  await writeString(catalogueKey(userId), JSON.stringify(stories));
}

export async function readProgress(
  userId: string,
  storyKey: string
): Promise<CachedProgress | null> {
  return parseCachedProgress(await readString(progressKey(userId, storyKey)));
}

export async function writeProgress(
  userId: string,
  storyKey: string,
  progress: CachedProgress
): Promise<void> {
  await writeString(progressKey(userId, storyKey), JSON.stringify(progress));
}
