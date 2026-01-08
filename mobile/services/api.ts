import * as SecureStore from "expo-secure-store";
import type { AuthResponse, MissionData, GameProgress } from "@/types";
import { CONFIG } from "./config";

// API base URL from config
const API_BASE_URL = CONFIG.API_BASE_URL;

/**
 * Get stored authentication token
 */
async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync("mapventure_token");
}

/**
 * Make an authenticated API request
 */
async function fetchWithAuth<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getToken();
  const url = `${API_BASE_URL}${endpoint}`;

  console.log(`[API] ${options.method || "GET"} ${url}`);

  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...options.headers,
  };

  if (token) {
    (headers as Record<string, string>)["Authorization"] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    console.log(`[API] Response status: ${response.status}`);

    const data = await response.json();

    if (!response.ok) {
      console.error(`[API] Error:`, data);
      throw new Error(data.error || `HTTP error ${response.status}`);
    }

    console.log(`[API] Success`);
    return data as T;
  } catch (error) {
    // Handle network errors
    if (
      error instanceof TypeError &&
      error.message === "Network request failed"
    ) {
      console.error(`[API] Network error - cannot reach ${url}`);
      throw new Error(
        `Cannot connect to server. Make sure the backend is running at ${API_BASE_URL}`
      );
    }
    console.error(`[API] Request failed:`, error);
    throw error;
  }
}

/**
 * Authentication API
 */
export const authApi = {
  /**
   * Register a new user
   */
  async register(email: string, password: string): Promise<AuthResponse> {
    console.log("[Auth] Registering user:", email);
    return fetchWithAuth<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  /**
   * Login with email and password
   */
  async login(email: string, password: string): Promise<AuthResponse> {
    console.log("[Auth] Logging in user:", email);
    return fetchWithAuth<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  /**
   * Get current user info
   */
  async me(): Promise<{ user: { id: string; email: string } }> {
    return fetchWithAuth("/auth/me");
  },
};

/**
 * Missions API
 */
export const missionsApi = {
  /**
   * Get all missions, items, and config
   */
  async getAll(): Promise<MissionData> {
    return fetchWithAuth<MissionData>("/missions");
  },
};

/**
 * Progress API
 */
export const progressApi = {
  /**
   * Get user's game progress
   */
  async get(): Promise<GameProgress> {
    return fetchWithAuth<GameProgress>("/progress");
  },

  /**
   * Update game progress
   */
  async update(progress: Partial<GameProgress>): Promise<GameProgress> {
    return fetchWithAuth<GameProgress>("/progress", {
      method: "PUT",
      body: JSON.stringify(progress),
    });
  },

  /**
   * Reset game progress
   */
  async reset(): Promise<{ message: string }> {
    return fetchWithAuth("/progress", {
      method: "DELETE",
    });
  },
};
