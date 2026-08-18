import { describe, it, expect, vi, beforeEach } from "vitest";
import { useGameStore, selectCurrentMission } from "./gameStore";
import type { StoryDetail, StoryMission } from "@/types";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

const saveProgress = vi.fn(async () => undefined);

vi.mock("@/services/api", () => ({
  storiesApi: {
    list: vi.fn(),
    get: vi.fn(),
    getProgress: vi.fn(),
    saveProgress: (...args: unknown[]) => saveProgress(...(args as [])),
  },
  authApi: { login: vi.fn(), register: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}));

function unlocked(key: string, sortOrder: number): StoryMission {
  return {
    key,
    name: `Mission ${key}`,
    sortOrder,
    locked: false,
    lat: 49.2,
    lng: 16.6,
    initialZoom: 17.5,
    content: `Content ${key}`,
    puzzleNote: null,
    choices: [],
    requiresChoice: false,
    givesItem: null,
  };
}

function locked(key: string, sortOrder: number): StoryMission {
  return { key, name: `Mission ${key}`, sortOrder, locked: true };
}

function storyOf(missions: StoryMission[]): StoryDetail {
  return {
    key: "brno",
    title: "The Brno Files",
    city: "Brno",
    blurb: "A story.",
    centerLat: 49.2,
    centerLng: 16.6,
    initialZoom: 13,
    allowedDiffMeters: 150,
    items: [],
    missions,
  };
}

function play(missions: StoryMission[], currentMissionKey: string | null) {
  useGameStore.setState({
    story: storyOf(missions),
    currentMissionKey,
    playerItems: [],
    playerChoices: [],
  });
}

describe("gameStore.advanceToNextMission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameStore.getState().reset();
  });

  it("moves to the next unlocked mission", () => {
    play([unlocked("a", 0), unlocked("b", 1)], "a");

    useGameStore.getState().advanceToNextMission();

    expect(useGameStore.getState().currentMissionKey).toBe("b");
  });

  // The paywall boundary: a free player standing on their last free mission
  // must stay put rather than being walked into paid content.
  it("stays put at the end of the unlocked run when paid missions follow", () => {
    play([unlocked("a", 0), unlocked("b", 1), locked("c", 2)], "b");

    useGameStore.getState().advanceToNextMission();

    expect(useGameStore.getState().currentMissionKey).toBe("b");
  });

  it("never selects a locked mission even when it sorts next", () => {
    play([unlocked("a", 0), locked("b", 1), unlocked("c", 2)], "a");

    useGameStore.getState().advanceToNextMission();

    expect(useGameStore.getState().currentMissionKey).toBe("c");
  });

  it("stays put at the end of a fully owned story", () => {
    play([unlocked("a", 0), unlocked("b", 1)], "b");

    useGameStore.getState().advanceToNextMission();

    expect(useGameStore.getState().currentMissionKey).toBe("b");
  });

  it("does not save progress when there is nowhere to advance", () => {
    play([unlocked("a", 0), locked("b", 1)], "a");

    useGameStore.getState().advanceToNextMission();

    expect(saveProgress).not.toHaveBeenCalled();
  });

  it("saves progress when it does advance", () => {
    play([unlocked("a", 0), unlocked("b", 1)], "a");

    useGameStore.getState().advanceToNextMission();

    expect(saveProgress).toHaveBeenCalledWith("brno", {
      currentMissionKey: "b",
      playerItems: [],
      playerChoices: [],
    });
  });

  it("starts at the first unlocked mission from an unknown key", () => {
    play([unlocked("a", 0), unlocked("b", 1)], "nonexistent");

    useGameStore.getState().advanceToNextMission();

    expect(useGameStore.getState().currentMissionKey).toBe("a");
  });

  it("does nothing without a story", () => {
    useGameStore.setState({ story: null, currentMissionKey: "a" });

    useGameStore.getState().advanceToNextMission();

    expect(useGameStore.getState().currentMissionKey).toBe("a");
  });

  it("does nothing when every mission is locked", () => {
    play([locked("a", 0), locked("b", 1)], null);

    useGameStore.getState().advanceToNextMission();

    expect(useGameStore.getState().currentMissionKey).toBeNull();
  });
});

describe("selectCurrentMission", () => {
  it("returns the mission the player is on", () => {
    const story = storyOf([unlocked("a", 0), unlocked("b", 1)]);
    expect(selectCurrentMission(story, "b")?.key).toBe("b");
  });

  // A locked mission carries no content, so surfacing one would crash the
  // game screen on the first content read.
  it("refuses to surface a locked mission", () => {
    const story = storyOf([unlocked("a", 0), locked("b", 1)]);
    expect(selectCurrentMission(story, "b")).toBeNull();
  });

  it("returns null without a story or a current key", () => {
    expect(selectCurrentMission(null, "a")).toBeNull();
    expect(selectCurrentMission(storyOf([unlocked("a", 0)]), null)).toBeNull();
  });
});
