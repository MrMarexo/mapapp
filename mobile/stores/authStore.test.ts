import { describe, it, expect, vi, beforeEach } from "vitest";
import { useAuthStore } from "./authStore";
import { useStoryStore } from "./storyStore";
import { useGameStore } from "./gameStore";
import type { StorySummary } from "@/types";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock("@/services/api", () => ({
  authApi: { login: vi.fn(), register: vi.fn() },
  storiesApi: { list: vi.fn(), detail: vi.fn(), getProgress: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}));

function story(key: string): StorySummary {
  return {
    key,
    title: `Story ${key}`,
    city: "Brno",
    blurb: "A story.",
    centerLat: 49.2,
    centerLng: 16.6,
    missionCount: 3,
    freeMissionCount: 2,
    contentVersion: "2026-01-01T00:00:00.000Z",
    started: true,
    currentMissionKey: "b",
  };
}

describe("authStore.logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: { id: "u1", email: "first@test.dev", ownsFullGame: false },
      token: "a-token",
      isAuthenticated: true,
    });
    useStoryStore.setState({
      stories: [story("brno"), story("prague")],
      selectedStoryKey: "brno",
      nearestStoryKey: "brno",
      error: null,
    });
  });

  it("signs the player out", async () => {
    await useAuthStore.getState().logout();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("clears the story selection", async () => {
    await useAuthStore.getState().logout();

    expect(useStoryStore.getState().selectedStoryKey).toBeNull();
  });

  // StorySummary carries per-player `started` / `currentMissionKey`, so a
  // catalogue surviving logout shows the next account the previous player's
  // "In progress" badges - indefinitely if the next fetch is slow or fails,
  // which an offline launch makes a normal case.
  it("clears the story catalogue, so the next account sees no stale progress", async () => {
    await useAuthStore.getState().logout();

    expect(useStoryStore.getState().stories).toEqual([]);
  });

  it("clears the derived nearest story", async () => {
    await useAuthStore.getState().logout();

    expect(useStoryStore.getState().nearestStoryKey).toBeNull();
  });

  it("resets game state", async () => {
    const reset = vi.spyOn(useGameStore.getState(), "reset");
    await useAuthStore.getState().logout();

    expect(reset).toHaveBeenCalled();
  });
});
