/**
 * The single source of truth for what a user is allowed to see.
 *
 * Pure by design: no database, no Express. If this module is wrong, paid
 * content leaks with no visible symptom, so it is unit-tested directly.
 */

export interface EntitlementContext {
  ownsFullGame: boolean;
}

export interface MissionRecord {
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
}

export interface LockedMission {
  key: string;
  name: string;
  sortOrder: number;
  locked: true;
}

export interface UnlockedMission {
  key: string;
  name: string;
  sortOrder: number;
  locked: false;
  lat: number;
  lng: number;
  initialZoom: number;
  content: string;
  puzzleNote: string | null;
  choices: unknown;
  requiresChoice: boolean;
  givesItem: string | null;
}

export type SerializedMission = LockedMission | UnlockedMission;

export function isMissionUnlocked(
  mission: { isFree: boolean },
  ctx: EntitlementContext
): boolean {
  return mission.isFree || ctx.ownsFullGame;
}

/**
 * Builds the wire representation of a mission. A locked mission carries only
 * its name and position - never coordinates, text, puzzle or item grant.
 */
export function serializeMission(
  mission: MissionRecord,
  ctx: EntitlementContext
): SerializedMission {
  if (!isMissionUnlocked(mission, ctx)) {
    return {
      key: mission.key,
      name: mission.name,
      sortOrder: mission.sortOrder,
      locked: true,
    };
  }

  return {
    key: mission.key,
    name: mission.name,
    sortOrder: mission.sortOrder,
    locked: false,
    lat: mission.lat,
    lng: mission.lng,
    initialZoom: mission.initialZoom,
    content: mission.content,
    puzzleNote: mission.puzzleNote,
    choices: mission.choices,
    requiresChoice: mission.requiresChoice,
    givesItem: mission.givesItem,
  };
}

export interface ItemRecord {
  key: string;
  name: string;
  description: string;
  type: string;
  usage: string | null;
  usageData: unknown;
}

/** Every way a mission hands out an item: its own grant, or one of its choices. */
function missionGrants(mission: MissionRecord, itemKey: string): boolean {
  if (mission.givesItem === itemKey) return true;

  const choices = Array.isArray(mission.choices)
    ? (mission.choices as Array<{ givesItem?: string | null }>)
    : [];
  return choices.some((choice) => choice?.givesItem === itemKey);
}

/**
 * Builds the wire representation of an item.
 *
 * Items themselves go to every player regardless of entitlement - a free
 * player holding a key for a door they cannot open yet is the intended teaser.
 * `usageData.clueText` is the exception: it is puzzle text, the same class of
 * content `puzzleNote` is withheld for, so it travels only when some mission
 * the player can actually reach grants the item.
 *
 * An item no unlocked mission grants is unobtainable for this player, so its
 * clue is withheld too - including the authoring mistake of an item nothing
 * grants at all.
 */
export function serializeItem(
  item: ItemRecord,
  missions: MissionRecord[],
  ctx: EntitlementContext
): ItemRecord {
  const isPlainObject =
    typeof item.usageData === 'object' &&
    item.usageData !== null &&
    !Array.isArray(item.usageData);

  if (!isPlainObject) return item;

  const usageData = item.usageData as Record<string, unknown>;
  if (!('clueText' in usageData)) return item;

  const reachable = missions.some(
    (mission) => missionGrants(mission, item.key) && isMissionUnlocked(mission, ctx)
  );
  if (reachable) return item;

  const { clueText: _withheld, ...rest } = usageData;
  return { ...item, usageData: rest };
}

/**
 * Decides which mission a player is on.
 *
 * - no stored key -> the first unlocked mission
 * - stored key still unlocked -> itself
 * - stored key now locked or unknown -> the last unlocked mission
 * - nothing unlocked -> null
 *
 * `missions` must be ordered by sortOrder ascending.
 */
export function resolveCurrentMissionKey(
  missions: MissionRecord[],
  storedKey: string | null,
  ctx: EntitlementContext
): string | null {
  const unlocked = missions.filter((m) => isMissionUnlocked(m, ctx));
  if (unlocked.length === 0) return null;

  if (!storedKey) return unlocked[0].key;

  const stillValid = unlocked.some((m) => m.key === storedKey);
  if (stillValid) return storedKey;

  return unlocked[unlocked.length - 1].key;
}
