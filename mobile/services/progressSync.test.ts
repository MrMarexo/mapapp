import { describe, it, expect, vi, beforeEach } from "vitest";
import { syncProgress } from "./progressSync";
import * as cache from "./contentCache";
import { storiesApi, ApiError } from "./api";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock("./contentCache", () => ({
  readProgress: vi.fn(async () => null),
  writeProgress: vi.fn(async () => undefined),
  readStory: vi.fn(async () => null),
  writeStory: vi.fn(async () => undefined),
  removeStory: vi.fn(async () => undefined),
  readCatalogue: vi.fn(async () => null),
  writeCatalogue: vi.fn(async () => undefined),
}));

vi.mock("./api", async () => {
  const actual = await vi.importActual<typeof import("./api")>("./api");
  return {
    ...actual,
    storiesApi: { list: vi.fn(), get: vi.fn(), getProgress: vi.fn(), saveProgress: vi.fn() },
  };
});

const dirty = {
  currentMissionKey: "b",
  playerItems: ["lamp"],
  playerChoices: [],
  localUpdatedAt: "2026-08-18T12:00:00.000Z",
  dirty: true,
};

function supersededError() {
  const error = new ApiError("Progress superseded by a newer save");
  error.status = 409;
  error.data = {
    currentMissionKey: "c",
    playerItems: ["torch"],
    playerChoices: ["x"],
    updatedAt: "2026-08-18T13:00:00.000Z",
  };
  return error;
}

describe("syncProgress", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does nothing when there is no local progress", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(null);

    expect(await syncProgress("user-1", "brno")).toBe("clean");
    expect(storiesApi.saveProgress).not.toHaveBeenCalled();
  });

  it("does nothing when local progress is already clean", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue({ ...dirty, dirty: false });

    expect(await syncProgress("user-1", "brno")).toBe("clean");
    expect(storiesApi.saveProgress).not.toHaveBeenCalled();
  });

  it("pushes dirty progress and marks it clean", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(dirty);
    vi.mocked(storiesApi.saveProgress).mockResolvedValue({
      currentMissionKey: "b",
      playerItems: ["lamp"],
      playerChoices: [],
    });

    expect(await syncProgress("user-1", "brno")).toBe("pushed");
    const written = vi.mocked(cache.writeProgress).mock.calls[0][2];
    expect(written.dirty).toBe(false);
  });

  it("sends the local timestamp so the server can order the write", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(dirty);
    vi.mocked(storiesApi.saveProgress).mockResolvedValue({
      currentMissionKey: "b",
      playerItems: ["lamp"],
      playerChoices: [],
    });

    await syncProgress("user-1", "brno");

    expect(storiesApi.saveProgress).toHaveBeenCalledWith(
      "brno",
      expect.objectContaining({ clientUpdatedAt: "2026-08-18T12:00:00.000Z" })
    );
  });

  // A rejected write must converge on the server's copy, not retry forever.
  it("adopts the server copy when the push is rejected as stale", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(dirty);
    vi.mocked(storiesApi.saveProgress).mockRejectedValue(supersededError());

    expect(await syncProgress("user-1", "brno")).toBe("adopted");
    const written = vi.mocked(cache.writeProgress).mock.calls[0][2];
    expect(written.currentMissionKey).toBe("c");
    expect(written.playerItems).toEqual(["torch"]);
    expect(written.dirty).toBe(false);
  });

  it("stays dirty when the push fails for any other reason", async () => {
    vi.mocked(cache.readProgress).mockResolvedValue(dirty);
    vi.mocked(storiesApi.saveProgress).mockRejectedValue(new Error("offline"));

    expect(await syncProgress("user-1", "brno")).toBe("failed");
    expect(cache.writeProgress).not.toHaveBeenCalled();
  });
});
