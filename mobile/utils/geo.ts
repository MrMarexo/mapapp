/**
 * Pure geo helpers. Deliberately free of expo-location imports so they can be
 * unit-tested without a device or native modules.
 */

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface HasCenter {
  key: string;
  centerLat: number;
  centerLng: number;
}

/**
 * Distance between two coordinates in metres, via the Haversine formula.
 */
export function calculateDistance(
  coord1: Coordinates,
  coord2: Coordinates
): number {
  const R = 6371000; // Earth's radius in metres
  const lat1Rad = (coord1.latitude * Math.PI) / 180;
  const lat2Rad = (coord2.latitude * Math.PI) / 180;
  const deltaLat = ((coord2.latitude - coord1.latitude) * Math.PI) / 180;
  const deltaLon = ((coord2.longitude - coord1.longitude) * Math.PI) / 180;

  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1Rad) *
      Math.cos(lat2Rad) *
      Math.sin(deltaLon / 2) *
      Math.sin(deltaLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * The key of the story whose centre is nearest, or null when the player's
 * location is unknown. Nothing is suggested rather than guessing.
 */
export function pickNearestStoryKey<T extends HasCenter>(
  stories: T[],
  location: Coordinates | null
): string | null {
  if (!location || stories.length === 0) return null;

  let bestKey: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const story of stories) {
    const distance = calculateDistance(location, {
      latitude: story.centerLat,
      longitude: story.centerLng,
    });
    if (distance < bestDistance) {
      bestDistance = distance;
      bestKey = story.key;
    }
  }

  return bestKey;
}

/**
 * Validates a story key persisted on the device against the current catalogue,
 * so a removed story sends the player to the list instead of an error.
 */
export function resolveSelectedStoryKey(
  storedKey: string | null,
  stories: Array<{ key: string }>
): string | null {
  if (!storedKey) return null;
  return stories.some((s) => s.key === storedKey) ? storedKey : null;
}
