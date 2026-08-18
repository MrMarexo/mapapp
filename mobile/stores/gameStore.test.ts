import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useGameStore, selectCurrentMission } from "./gameStore";
import { useAuthStore } from "./authStore";
import { useDownloadStore } from "./downloadStore";
import { storiesApi } from "@/services/api";
import * as cache from "@/services/contentCache";
import type { StoryDetail, StoryMission } from "@/types";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

// hoisted so the same vi.fn is reachable both as `saveProgress` in the older
// assertions and as `storiesApi.saveProgress` via vi.mocked in the newer ones.
const { saveProgress } = vi.hoisted(() => ({
  saveProgress: vi.fn(async () => undefined),
}));

vi.mock("@/services/api", () => ({
  storiesApi: {
    list: vi.fn(),
    get: vi.fn(),
    getProgress: vi.fn(),
    saveProgress,
  },
  authApi: { login: vi.fn(), register: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}));

vi.mock("@/services/contentCache", () => ({
  readStory: vi.fn(async () => null),
  writeStory: vi.fn(async () => undefined),
  removeStory: vi.fn(async () => undefined),
  readCatalogue: vi.fn(async () => null),
  writeCatalogue: vi.fn(async () => undefined),
  readProgress: vi.fn(async () => null),
  writeProgress: vi.fn(async () => undefined),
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
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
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

  it("does not save progress when there is nowhere to advance", async () => {
    play([unlocked("a", 0), locked("b", 1)], "a");

    useGameStore.getState().advanceToNextMission();
    await vi.waitFor(() => expect(cache.writeProgress).not.toHaveBeenCalled());
    expect(saveProgress).not.toHaveBeenCalled();
  });

  // Persisting is now the local write; the network push it schedules is
  // debounced and covered in its own describe below.
  it("saves progress when it does advance", async () => {
    play([unlocked("a", 0), unlocked("b", 1)], "a");

    useGameStore.getState().advanceToNextMission();

    await vi.waitFor(() =>
      expect(cache.writeProgress).toHaveBeenCalledWith(
        "user-1",
        "brno",
        expect.objectContaining({ currentMissionKey: "b", dirty: true })
      )
    );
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

describe("gameStore.loadStory offline", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    useGameStore.getState().reset();
    useDownloadStore.getState().reset();
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
  });

  it("plays from the cache without touching the network", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: storyOf([unlocked("a", 0)]),
    });
    vi.mocked(storiesApi.getProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });

    await useGameStore.getState().loadStory("brno");

    expect(storiesApi.get).not.toHaveBeenCalled();
    expect(useGameStore.getState().story?.key).toBe("brno");
  });

  it("falls back to the network when nothing is cached", async () => {
    vi.mocked(cache.readStory).mockResolvedValue(null);
    vi.mocked(storiesApi.get).mockResolvedValue(storyOf([unlocked("a", 0)]));
    vi.mocked(storiesApi.getProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });

    await useGameStore.getState().loadStory("brno");

    expect(storiesApi.get).toHaveBeenCalledWith("brno");
  });

  // Pinning would mean nothing if noticing an update silently pulled the
  // player back onto the network mid-walk.
  it("plays from cache even when an update is available", async () => {
    useDownloadStore.setState({
      entries: { brno: { state: "update-available", contentVersion: "v-1" } },
    });
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: storyOf([unlocked("a", 0)]),
    });
    vi.mocked(storiesApi.getProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });

    await useGameStore.getState().loadStory("brno");

    expect(storiesApi.get).not.toHaveBeenCalled();
  });

  // A generic "Failed to load story" is useless here: the player needs to
  // know the fix is downloading it, not retrying.
  it("says the story is not downloaded when offline and uncached", async () => {
    vi.mocked(cache.readStory).mockResolvedValue(null);
    vi.mocked(storiesApi.get).mockRejectedValue(new Error("Network request failed"));

    await useGameStore.getState().loadStory("brno");

    expect(useGameStore.getState().storyError).toContain("not downloaded");
  });

  // The story is on the phone; a dead network must not stop play.
  it("still loads a cached story when the progress call fails", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: storyOf([unlocked("a", 0)]),
    });
    vi.mocked(storiesApi.getProgress).mockRejectedValue(new Error("offline"));

    await useGameStore.getState().loadStory("brno");

    expect(useGameStore.getState().story?.key).toBe("brno");
    expect(useGameStore.getState().storyError).toBeNull();
  });
});

describe("gameStore.saveProgress writes locally first", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    useGameStore.getState().reset();
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
    play([unlocked("a", 0), unlocked("b", 1)], "a");
    vi.mocked(storiesApi.saveProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("persists to the phone even when the network succeeds", async () => {
    await useGameStore.getState().saveProgress();
    await vi.runAllTimersAsync();

    expect(cache.writeProgress).toHaveBeenCalled();
  });

  it("clears dirty once the server accepts the write", async () => {
    await useGameStore.getState().saveProgress();
    await vi.runAllTimersAsync();

    const calls = vi.mocked(cache.writeProgress).mock.calls;
    expect(calls[calls.length - 1][2].dirty).toBe(false);
  });

  // The whole point: an offline session must survive an app restart.
  it("keeps the write locally and stays dirty when the push fails", async () => {
    vi.mocked(storiesApi.saveProgress).mockRejectedValue(new Error("offline"));

    await useGameStore.getState().saveProgress();
    await vi.runAllTimersAsync();

    const calls = vi.mocked(cache.writeProgress).mock.calls;
    expect(calls[0][2].dirty).toBe(true);
    expect(calls.every((c) => c[2].dirty)).toBe(true);
  });

  it("writes locally before it tries the network", async () => {
    const order: string[] = [];
    vi.mocked(cache.writeProgress).mockImplementation(async () => {
      order.push("local");
    });
    vi.mocked(storiesApi.saveProgress).mockImplementation(async () => {
      order.push("network");
      return { currentMissionKey: "a", playerItems: [], playerChoices: [] };
    });

    await useGameStore.getState().saveProgress();
    await vi.runAllTimersAsync();

    expect(order[0]).toBe("local");
  });
});

describe("gameStore progress pushes are debounced", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    useGameStore.getState().reset();
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
    play([unlocked("a", 0), unlocked("b", 1)], "a");
    vi.mocked(storiesApi.saveProgress).mockResolvedValue({
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("writes locally on every call, without waiting", async () => {
    await useGameStore.getState().saveProgress();
    await useGameStore.getState().saveProgress();

    expect(cache.writeProgress).toHaveBeenCalledTimes(2);
  });

  it("does not push until the debounce elapses", async () => {
    await useGameStore.getState().saveProgress();

    expect(storiesApi.saveProgress).not.toHaveBeenCalled();
  });

  it("coalesces several rapid actions into one push", async () => {
    await useGameStore.getState().saveProgress();
    await useGameStore.getState().saveProgress();
    await useGameStore.getState().saveProgress();

    await vi.runAllTimersAsync();

    expect(storiesApi.saveProgress).toHaveBeenCalledTimes(1);
  });

  it("pushes the latest state, not the state at the first call", async () => {
    await useGameStore.getState().saveProgress();
    useGameStore.setState({ currentMissionKey: "b" });
    await useGameStore.getState().saveProgress();

    await vi.runAllTimersAsync();

    expect(storiesApi.saveProgress).toHaveBeenCalledWith(
      "brno",
      expect.objectContaining({ currentMissionKey: "b" })
    );
  });
});
