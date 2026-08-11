import { describe, it, expect } from "vitest";
import {
  calculateDistance,
  pickNearestStoryKey,
  resolveSelectedStoryKey,
} from "./geo";

const BRNO = { latitude: 49.1951, longitude: 16.6068 };
const PRAGUE = { latitude: 50.0875, longitude: 14.4213 };

const stories = [
  { key: "brno", centerLat: 49.1951, centerLng: 16.6068 },
  { key: "prague", centerLat: 50.0875, centerLng: 14.4213 },
];

describe("calculateDistance", () => {
  it("returns zero for the same point", () => {
    expect(calculateDistance(BRNO, BRNO)).toBe(0);
  });

  it("agrees with the known Brno to Prague distance", () => {
    const km = calculateDistance(BRNO, PRAGUE) / 1000;
    expect(km).toBeGreaterThan(180);
    expect(km).toBeLessThan(190);
  });

  it("is symmetric", () => {
    expect(calculateDistance(BRNO, PRAGUE)).toBeCloseTo(
      calculateDistance(PRAGUE, BRNO),
      6
    );
  });
});

describe("pickNearestStoryKey", () => {
  it("picks the story whose centre is closest", () => {
    expect(pickNearestStoryKey(stories, BRNO)).toBe("brno");
    expect(pickNearestStoryKey(stories, PRAGUE)).toBe("prague");
  });

  it("suggests nothing when location is unavailable", () => {
    expect(pickNearestStoryKey(stories, null)).toBeNull();
  });

  it("suggests nothing when there are no stories", () => {
    expect(pickNearestStoryKey([], BRNO)).toBeNull();
  });
});

describe("resolveSelectedStoryKey", () => {
  it("keeps a stored key that still exists", () => {
    expect(resolveSelectedStoryKey("prague", stories)).toBe("prague");
  });

  it("discards a stored key that no longer exists", () => {
    expect(resolveSelectedStoryKey("atlantis", stories)).toBeNull();
  });

  it("returns null when nothing was stored", () => {
    expect(resolveSelectedStoryKey(null, stories)).toBeNull();
  });
});
