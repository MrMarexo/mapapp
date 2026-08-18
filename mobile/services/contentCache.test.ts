import { describe, it, expect, vi, beforeEach } from "vitest";
import * as storage from "./storage";
import {
  readStory,
  writeStory,
  removeStory,
  readCatalogue,
  writeCatalogue,
  readProgress,
  writeProgress,
} from "./contentCache";
import {
  storyCacheKey,
  progressKey,
  catalogueKey,
  type CachedStory,
} from "@/utils/cache";

vi.mock("./storage", () => ({
  readString: vi.fn(),
  writeString: vi.fn(async () => undefined),
  removeKey: vi.fn(async () => undefined),
  allKeys: vi.fn(async () => []),
}));

const entry: CachedStory = {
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

describe("contentCache stories", () => {
  beforeEach(() => vi.clearAllMocks());

  it("writes a story under the user's story key", async () => {
    await writeStory("user-1", "brno", entry);

    expect(storage.writeString).toHaveBeenCalledWith(
      storyCacheKey("user-1", "brno"),
      JSON.stringify(entry)
    );
  });

  it("reads a story back", async () => {
    vi.mocked(storage.readString).mockResolvedValue(JSON.stringify(entry));

    expect(await readStory("user-1", "brno")).toEqual(entry);
  });

  it("returns null when nothing is cached", async () => {
    vi.mocked(storage.readString).mockResolvedValue(null);

    expect(await readStory("user-1", "brno")).toBeNull();
  });

  // A corrupt entry must cost a re-download, never a crash on launch.
  it("returns null for a corrupt entry instead of throwing", async () => {
    vi.mocked(storage.readString).mockResolvedValue("{{{");

    expect(await readStory("user-1", "brno")).toBeNull();
  });

  it("removes a story", async () => {
    await removeStory("user-1", "brno");

    expect(storage.removeKey).toHaveBeenCalledWith(storyCacheKey("user-1", "brno"));
  });
});

describe("contentCache catalogue and progress", () => {
  beforeEach(() => vi.clearAllMocks());

  it("writes and reads the catalogue", async () => {
    const stories = [{ key: "brno" }] as never;
    await writeCatalogue("user-1", stories);
    expect(storage.writeString).toHaveBeenCalledWith(
      catalogueKey("user-1"),
      JSON.stringify(stories)
    );

    vi.mocked(storage.readString).mockResolvedValue(JSON.stringify(stories));
    expect(await readCatalogue("user-1")).toEqual(stories);
  });

  it("writes and reads progress", async () => {
    const progress = {
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
      localUpdatedAt: "2026-08-01T00:00:00.000Z",
      dirty: true,
    };
    await writeProgress("user-1", "brno", progress);
    expect(storage.writeString).toHaveBeenCalledWith(
      progressKey("user-1", "brno"),
      JSON.stringify(progress)
    );

    vi.mocked(storage.readString).mockResolvedValue(JSON.stringify(progress));
    expect(await readProgress("user-1", "brno")).toEqual(progress);
  });

  it("keeps one user's progress away from another's", async () => {
    await writeProgress("user-1", "brno", {
      currentMissionKey: "a",
      playerItems: [],
      playerChoices: [],
      localUpdatedAt: "2026-08-01T00:00:00.000Z",
      dirty: false,
    });

    const writtenKey = vi.mocked(storage.writeString).mock.calls[0][0];
    expect(writtenKey).not.toContain("user-2");
  });
});
