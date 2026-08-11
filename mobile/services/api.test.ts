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
