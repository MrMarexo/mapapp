/**
 * Keys and staleness rules for on-device content.
 *
 * Pure by design - no storage, no React - so every rule here is unit-tested
 * directly. The storage adapter below it is thin enough not to need tests;
 * this is where the thinking lives.
 */

import type { StoryDetail, StorySummary } from "@/types";

/**
 * Bumped only when the shape of a cached entry changes. Entries written under
 * an older schema are simply never read, because their keys no longer match.
 */
export const CACHE_SCHEMA_VERSION = "v1";

export type Entitlement = "free" | "full";

export function entitlementOf(ownsFullGame: boolean): Entitlement {
  return ownsFullGame ? "full" : "free";
}

/**
 * Every key carries the user id.
 *
 * Cached payloads are entitlement-shaped: a free player's copy of a story has
 * its paid missions stripped. Two accounts on one device must never read each
 * other's entries, and the catalogue has already leaked across accounts once
 * (see docs/story-sets-follow-ups.md). Putting the user in the key means
 * logout has nothing to clean up - correctness by construction rather than by
 * remembering to tidy.
 */
export function catalogueKey(userId: string): string {
  return `cache:${CACHE_SCHEMA_VERSION}:${userId}:catalogue`;
}

export function storyCacheKey(userId: string, storyKey: string): string {
  return `cache:${CACHE_SCHEMA_VERSION}:${userId}:story:${storyKey}`;
}

export function progressKey(userId: string, storyKey: string): string {
  return `progress:${CACHE_SCHEMA_VERSION}:${userId}:${storyKey}`;
}

export interface CachedStory {
  contentVersion: string;
  entitlement: Entitlement;
  fetchedAt: string;
  payload: StoryDetail;
}

export interface CachedProgress {
  currentMissionKey: string | null;
  playerItems: string[];
  playerChoices: string[];
  localUpdatedAt: string;
  dirty: boolean;
}

/**
 * A download is stale when the story's content changed, or when the player's
 * entitlement no longer matches what the copy was fetched under.
 *
 * The second half matters as much as the first: buying the full game moves no
 * timestamp, but it changes what the payload should contain. Without it, a
 * player pays and their downloaded stories keep showing locked missions.
 */
export function isStoryStale(
  entry: Pick<CachedStory, "contentVersion" | "entitlement">,
  serverContentVersion: string,
  entitlement: Entitlement
): boolean {
  return (
    entry.contentVersion !== serverContentVersion || entry.entitlement !== entitlement
  );
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

/**
 * Anything malformed reads as "not cached" rather than throwing. A corrupt
 * entry should cost the player a re-download, never a crash on launch.
 */
export function parseCachedStory(raw: string | null): CachedStory | null {
  const value = parseJson(raw);
  if (!isObject(value)) return null;

  const { contentVersion, entitlement, fetchedAt, payload } = value;
  if (typeof contentVersion !== "string") return null;
  if (entitlement !== "free" && entitlement !== "full") return null;
  if (typeof fetchedAt !== "string") return null;
  if (!isObject(payload) || typeof payload.key !== "string") return null;

  return {
    contentVersion,
    entitlement,
    fetchedAt,
    payload: payload as unknown as StoryDetail,
  };
}

export function parseCachedProgress(raw: string | null): CachedProgress | null {
  const value = parseJson(raw);
  if (!isObject(value)) return null;

  const { currentMissionKey, playerItems, playerChoices, localUpdatedAt, dirty } =
    value;
  if (currentMissionKey !== null && typeof currentMissionKey !== "string") return null;
  if (!isStringArray(playerItems)) return null;
  if (!isStringArray(playerChoices)) return null;
  if (typeof localUpdatedAt !== "string") return null;
  if (typeof dirty !== "boolean") return null;

  return { currentMissionKey, playerItems, playerChoices, localUpdatedAt, dirty };
}

export function parseCachedCatalogue(raw: string | null): StorySummary[] | null {
  const value = parseJson(raw);
  if (!Array.isArray(value)) return null;
  if (!value.every((s) => isObject(s) && typeof s.key === "string")) return null;
  return value as unknown as StorySummary[];
}
