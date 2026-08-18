import { describe, it, expect, vi, beforeEach } from "vitest";
import { useDownloadStore } from "./downloadStore";
import * as cache from "@/services/contentCache";
import { storiesApi } from "@/services/api";
import type { StoryDetail, StorySummary } from "@/types";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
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

const detail: StoryDetail = {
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
};

function summary(key: string, contentVersion: string): StorySummary {
  return {
    key,
    title: `Story ${key}`,
    city: "Brno",
    blurb: "A story.",
    centerLat: 49.2,
    centerLng: 16.6,
    missionCount: 3,
    freeMissionCount: 2,
    contentVersion,
    started: false,
  };
}

describe("downloadStore.download", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDownloadStore.getState().reset();
  });

  it("ends in ready and writes the story to the cache", async () => {
    vi.mocked(storiesApi.get).mockResolvedValue(detail);

    await useDownloadStore.getState().download("user-1", "brno", "v-1", false);

    expect(useDownloadStore.getState().entries.brno.state).toBe("ready");
    expect(cache.writeStory).toHaveBeenCalledOnce();
  });

  it("records the entitlement it was fetched under", async () => {
    vi.mocked(storiesApi.get).mockResolvedValue(detail);

    await useDownloadStore.getState().download("user-1", "brno", "v-1", true);

    const written = vi.mocked(cache.writeStory).mock.calls[0][2];
    expect(written.entitlement).toBe("full");
  });

  it("stores the catalogue's content version, so the next reconcile agrees", async () => {
    vi.mocked(storiesApi.get).mockResolvedValue(detail);

    await useDownloadStore.getState().download("user-1", "brno", "v-7", false);

    const written = vi.mocked(cache.writeStory).mock.calls[0][2];
    expect(written.contentVersion).toBe("v-7");
  });

  // A half-written story that plays for three missions and then dies in a
  // field is the worst available outcome.
  it("writes nothing when the fetch fails", async () => {
    vi.mocked(storiesApi.get).mockRejectedValue(new Error("offline"));

    await useDownloadStore.getState().download("user-1", "brno", "v-1", false);

    expect(cache.writeStory).not.toHaveBeenCalled();
    expect(useDownloadStore.getState().entries.brno.state).toBe("failed");
  });

  it("keeps the failure reason for the UI to show", async () => {
    vi.mocked(storiesApi.get).mockRejectedValue(new Error("Network request failed"));

    await useDownloadStore.getState().download("user-1", "brno", "v-1", false);

    expect(useDownloadStore.getState().entries.brno.error).toContain("Network");
  });
});

describe("downloadStore.reconcile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDownloadStore.getState().reset();
  });

  it("marks a downloaded story ready when the version still matches", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: detail,
    });

    await useDownloadStore.getState().reconcile("user-1", [summary("brno", "v-1")], false);

    expect(useDownloadStore.getState().entries.brno.state).toBe("ready");
  });

  it("marks it update-available when the server version moved", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: detail,
    });

    await useDownloadStore.getState().reconcile("user-1", [summary("brno", "v-2")], false);

    expect(useDownloadStore.getState().entries.brno.state).toBe("update-available");
  });

  it("marks it update-available after the player buys the full game", async () => {
    vi.mocked(cache.readStory).mockResolvedValue({
      contentVersion: "v-1",
      entitlement: "free",
      fetchedAt: "2026-08-01T00:00:00.000Z",
      payload: detail,
    });

    await useDownloadStore.getState().reconcile("user-1", [summary("brno", "v-1")], true);

    expect(useDownloadStore.getState().entries.brno.state).toBe("update-available");
  });

  it("reports not-downloaded when nothing is cached", async () => {
    vi.mocked(cache.readStory).mockResolvedValue(null);

    await useDownloadStore.getState().reconcile("user-1", [summary("brno", "v-1")], false);

    expect(useDownloadStore.getState().entries.brno.state).toBe("not-downloaded");
  });
});

describe("downloadStore.remove", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDownloadStore.getState().reset();
  });

  it("drops the cached story and reports not-downloaded", async () => {
    await useDownloadStore.getState().remove("user-1", "brno");

    expect(cache.removeStory).toHaveBeenCalledWith("user-1", "brno");
    expect(useDownloadStore.getState().entries.brno.state).toBe("not-downloaded");
  });

  // Content is large and re-fetchable; progress is small and precious.
  // Freeing disk space must never cost the player their place in the story.
  it("leaves progress untouched when the download is removed", async () => {
    await useDownloadStore.getState().remove("user-1", "brno");

    expect(cache.writeProgress).not.toHaveBeenCalled();
    expect(cache.readProgress).not.toHaveBeenCalled();
  });
});
