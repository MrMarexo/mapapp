import { describe, it, expect, vi, beforeEach } from "vitest";
import * as SecureStore from "expo-secure-store";
import { useStoryStore } from "./storyStore";
import { useAuthStore } from "./authStore";
import { storiesApi } from "@/services/api";
import * as cache from "@/services/contentCache";
import type { StorySummary } from "@/types";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock("@/services/api", () => ({
  storiesApi: { list: vi.fn(), get: vi.fn(), getProgress: vi.fn(), saveProgress: vi.fn() },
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

const STORAGE_KEY = "mapventure_selected_story";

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
    started: false,
  };
}

describe("storyStore.restoreSelection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStoryStore.setState({
      stories: [],
      selectedStoryKey: null,
      nearestStoryKey: null,
      error: null,
      isLoading: false,
    });
  });

  it("restores a persisted story that is still in the catalogue", async () => {
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue("brno");
    useStoryStore.setState({ stories: [story("brno"), story("prague")] });

    const resolved = await useStoryStore.getState().restoreSelection();

    expect(resolved).toBe("brno");
    expect(useStoryStore.getState().selectedStoryKey).toBe("brno");
  });

  it("returns null when nothing was ever persisted", async () => {
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue(null);
    useStoryStore.setState({ stories: [story("brno")] });

    expect(await useStoryStore.getState().restoreSelection()).toBeNull();
  });

  it("discards a persisted story that has left the catalogue", async () => {
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue("retired");
    useStoryStore.setState({ stories: [story("brno")] });

    const resolved = await useStoryStore.getState().restoreSelection();

    expect(resolved).toBeNull();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(STORAGE_KEY);
  });

  // The destructive bug this function has already had once: an empty
  // catalogue usually means fetchStories() swallowed a network error, which
  // an offline launch makes routine - not that the story was retired. Erasing
  // the key there loses a valid selection permanently.
  it("keeps the persisted key when the catalogue is empty", async () => {
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue("brno");
    useStoryStore.setState({ stories: [] });

    const resolved = await useStoryStore.getState().restoreSelection();

    expect(resolved).toBeNull();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it("leaves an existing selection untouched when the catalogue is empty", async () => {
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue("brno");
    useStoryStore.setState({ stories: [], selectedStoryKey: "brno" });

    await useStoryStore.getState().restoreSelection();

    expect(useStoryStore.getState().selectedStoryKey).toBe("brno");
  });
});

describe("storyStore.reset vs clearSelection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStoryStore.setState({
      stories: [story("brno"), story("prague")],
      selectedStoryKey: "brno",
      nearestStoryKey: "brno",
    });
  });

  // "Change story" needs the catalogue it is about to display.
  it("clearSelection drops the selection but keeps the catalogue", async () => {
    await useStoryStore.getState().clearSelection();

    expect(useStoryStore.getState().selectedStoryKey).toBeNull();
    expect(useStoryStore.getState().stories).toHaveLength(2);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it("reset drops the catalogue too, so it cannot outlive the session", async () => {
    await useStoryStore.getState().reset();

    expect(useStoryStore.getState().selectedStoryKey).toBeNull();
    expect(useStoryStore.getState().stories).toEqual([]);
    expect(useStoryStore.getState().nearestStoryKey).toBeNull();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(STORAGE_KEY);
  });
});

describe("storyStore.fetchStories offline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStoryStore.setState({ stories: [], error: null, isLoading: false });
    useAuthStore.setState({
      user: { id: "user-1", email: "a@test.dev", ownsFullGame: false },
      token: "t",
      isAuthenticated: true,
    });
  });

  it("caches the catalogue after a successful fetch", async () => {
    vi.mocked(storiesApi.list).mockResolvedValue([story("brno")]);

    await useStoryStore.getState().fetchStories();

    expect(cache.writeCatalogue).toHaveBeenCalledWith("user-1", [story("brno")]);
  });

  // Launching with no signal should show your stories, not an error screen.
  it("falls back to the cached catalogue when the network fails", async () => {
    vi.mocked(storiesApi.list).mockRejectedValue(new Error("offline"));
    vi.mocked(cache.readCatalogue).mockResolvedValue([story("brno")]);

    await useStoryStore.getState().fetchStories();

    expect(useStoryStore.getState().stories).toHaveLength(1);
    expect(useStoryStore.getState().error).toBeNull();
  });

  it("reports the error when the network fails and nothing is cached", async () => {
    vi.mocked(storiesApi.list).mockRejectedValue(new Error("offline"));
    vi.mocked(cache.readCatalogue).mockResolvedValue(null);

    await useStoryStore.getState().fetchStories();

    expect(useStoryStore.getState().stories).toEqual([]);
    expect(useStoryStore.getState().error).toBe("offline");
  });
});
