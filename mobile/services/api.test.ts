import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as SecureStore from "expo-secure-store";
import { ApiError, fetchWithAuth, setUnauthorizedHandler } from "./api";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

function fakeResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe("fetchWithAuth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue("stale-token");
    globalThis.fetch = vi.fn() as unknown as typeof fetch;
  });

  afterEach(() => {
    setUnauthorizedHandler(null);
  });

  it("clears the stored token and fires the handler on a 401 response", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    vi.mocked(globalThis.fetch).mockResolvedValue(
      fakeResponse(401, { error: "User no longer exists" })
    );

    await expect(fetchWithAuth("/stories")).rejects.toThrow();

    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
      "mapventure_token"
    );
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("leaves storage alone and does not fire the handler on a 401 for a request that sent no token", async () => {
    // A wrong password on POST /auth/login: no session to expire, so the
    // login screen must keep its inline error rather than being remounted.
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue(null);
    vi.mocked(globalThis.fetch).mockResolvedValue(
      fakeResponse(401, { error: "Invalid credentials" })
    );

    await expect(
      fetchWithAuth("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "a@b.c", password: "wrong" }),
      })
    ).rejects.toBeInstanceOf(ApiError);

    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("still throws on a 401 response, so the caller does not see it as success", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      fakeResponse(401, { error: "User no longer exists" })
    );

    await expect(fetchWithAuth("/stories")).rejects.toBeInstanceOf(ApiError);
  });

  it("leaves the token in place and does not fire the handler on a 200 response", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    vi.mocked(globalThis.fetch).mockResolvedValue(
      fakeResponse(200, { stories: [] })
    );

    await expect(fetchWithAuth("/stories")).resolves.toEqual({ stories: [] });

    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("leaves the token in place and does not fire the handler on a 500 response", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    vi.mocked(globalThis.fetch).mockResolvedValue(
      fakeResponse(500, { error: "Internal server error" })
    );

    await expect(fetchWithAuth("/stories")).rejects.toThrow();

    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("leaves the token in place and does not fire the handler on a 400 response", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    vi.mocked(globalThis.fetch).mockResolvedValue(
      fakeResponse(400, {
        error: "Validation failed",
        details: { fieldErrors: {}, formErrors: ["email is required"] },
      })
    );

    await expect(fetchWithAuth("/stories")).rejects.toThrow();

    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("ApiError carries the response", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue("a-token");
  });

  // syncProgress needs both: the status to recognise a 409, and the body to
  // adopt the server's copy of the progress it just lost.
  it("exposes the status and the parsed body on a failed request", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      fakeResponse(409, {
        error: "Progress superseded by a newer save",
        currentMissionKey: "c",
      })
    ) as unknown as typeof fetch;

    const error: unknown = await fetchWithAuth("/stories/brno/progress").catch(
      (e: unknown) => e
    );

    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(409);
    expect((apiError.data as { currentMissionKey: string }).currentMissionKey).toBe(
      "c"
    );
  });
});
