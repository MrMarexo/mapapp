import { describe, it, expect } from "vitest";
import {
  CACHE_SCHEMA_VERSION,
  entitlementOf,
  catalogueKey,
  storyCacheKey,
  progressKey,
  isStoryStale,
  parseCachedStory,
  parseCachedProgress,
  type CachedStory,
} from "./cache";

const entry: Pick<CachedStory, "contentVersion" | "entitlement"> = {
  contentVersion: "2026-08-01T00:00:00.000Z",
  entitlement: "free",
};

describe("cache keys", () => {
  it("namespaces by schema version and user", () => {
    expect(storyCacheKey("user-1", "brno")).toBe(
      `cache:${CACHE_SCHEMA_VERSION}:user-1:story:brno`
    );
  });

  it("gives different users different keys for the same story", () => {
    expect(storyCacheKey("user-1", "brno")).not.toBe(storyCacheKey("user-2", "brno"));
  });

  it("keeps catalogue, story and progress in separate namespaces", () => {
    const keys = [
      catalogueKey("user-1"),
      storyCacheKey("user-1", "brno"),
      progressKey("user-1", "brno"),
    ];
    expect(new Set(keys).size).toBe(3);
  });
});

describe("entitlementOf", () => {
  it("maps ownership onto the cached entitlement", () => {
    expect(entitlementOf(true)).toBe("full");
    expect(entitlementOf(false)).toBe("free");
  });
});

describe("isStoryStale", () => {
  it("is fresh when version and entitlement both match", () => {
    expect(isStoryStale(entry, "2026-08-01T00:00:00.000Z", "free")).toBe(false);
  });

  it("is stale when the server content version differs", () => {
    expect(isStoryStale(entry, "2026-09-01T00:00:00.000Z", "free")).toBe(true);
  });

  // Buying the full game changes no timestamp but changes what the payload
  // should contain. Without this the player pays and keeps seeing locks.
  it("is stale when the player has bought the game since downloading", () => {
    expect(isStoryStale(entry, "2026-08-01T00:00:00.000Z", "full")).toBe(true);
  });

  it("is stale when both differ", () => {
    expect(isStoryStale(entry, "2026-09-01T00:00:00.000Z", "full")).toBe(true);
  });
});

describe("parseCachedStory", () => {
  const valid: CachedStory = {
    contentVersion: "2026-08-01T00:00:00.000Z",
    entitlement: "free",
    fetchedAt: "2026-08-01T00:00:00.000Z",
    payload: {
      key: "brno",
      title: "The Brno Files",
      city: "Brno",
      blurb: "A story.",
      centerLat: 49.2,
      centerLng: 16.6,
      initialZoom: 13,
      allowedDiffMeters: 150,
      items: [],
      missions: [],
    },
  };

  it("round-trips a valid entry", () => {
    expect(parseCachedStory(JSON.stringify(valid))).toEqual(valid);
  });

  it("returns null for a missing entry", () => {
    expect(parseCachedStory(null)).toBeNull();
  });

  it("returns null for malformed JSON rather than throwing", () => {
    expect(parseCachedStory("{not json")).toBeNull();
  });

  it("returns null when required fields are missing", () => {
    expect(parseCachedStory(JSON.stringify({ contentVersion: "x" }))).toBeNull();
  });

  it("returns null when the payload is not a story", () => {
    expect(parseCachedStory(JSON.stringify({ ...valid, payload: 42 }))).toBeNull();
  });
});

describe("parseCachedProgress", () => {
  it("round-trips a valid entry", () => {
    const p = {
      currentMissionKey: "a",
      playerItems: ["lamp"],
      playerChoices: [],
      localUpdatedAt: "2026-08-01T00:00:00.000Z",
      dirty: true,
    };
    expect(parseCachedProgress(JSON.stringify(p))).toEqual(p);
  });

  it("returns null for malformed data", () => {
    expect(parseCachedProgress("nonsense")).toBeNull();
    expect(parseCachedProgress(JSON.stringify({ playerItems: "not an array" }))).toBeNull();
  });

  it("accepts a null currentMissionKey, which is a real state", () => {
    const p = {
      currentMissionKey: null,
      playerItems: [],
      playerChoices: [],
      localUpdatedAt: "2026-08-01T00:00:00.000Z",
      dirty: false,
    };
    expect(parseCachedProgress(JSON.stringify(p))).toEqual(p);
  });
});
