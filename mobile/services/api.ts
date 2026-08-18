import * as SecureStore from "expo-secure-store";
import type {
  AuthResponse,
  StorySummary,
  StoryDetail,
  StoryProgress,
} from "@/types";
import { CONFIG } from "./config";

// API base URL from config
const API_BASE_URL = CONFIG.API_BASE_URL;

// SecureStore key the auth token is stored under. Must match the key
// mobile/stores/authStore.ts writes on login/register (kept as a separate
// literal there - see the report for task 13).
const TOKEN_KEY = "mapventure_token";

/**
 * API Error with validation details
 */
export class ApiError extends Error {
  fieldErrors?: Record<string, string[]>;
  formErrors?: string[];
  /** HTTP status, when this came from a response rather than a network fault. */
  status?: number;
  /**
   * The parsed response body. Needed by callers that must act on more than
   * the message - a 409 from the progress endpoint carries the server's own
   * copy, which the client adopts.
   */
  data?: unknown;

  constructor(
    message: string,
    fieldErrors?: Record<string, string[]>,
    formErrors?: string[]
  ) {
    super(message);
    this.name = "ApiError";
    this.fieldErrors = fieldErrors;
    this.formErrors = formErrors;
  }

  /**
   * Get a user-friendly error message
   */
  getMessage(): string {
    // If there are form errors, use the first one
    if (this.formErrors && this.formErrors.length > 0) {
      return this.formErrors[0];
    }

    // If there are field errors, combine them
    if (this.fieldErrors && Object.keys(this.fieldErrors).length > 0) {
      const messages: string[] = [];
      for (const [field, errors] of Object.entries(this.fieldErrors)) {
        if (errors && errors.length > 0) {
          messages.push(`${field}: ${errors[0]}`);
        }
      }
      if (messages.length > 0) {
        return messages.join(". ");
      }
    }

    // Fallback to the main error message
    return this.message;
  }
}

/**
 * Get stored authentication token
 */
async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

/**
 * Callback invoked when the server reports the current token is no longer
 * valid (HTTP 401). Registered by the app root so that api.ts never needs to
 * import a store or the router directly - importing authStore here would
 * create a circular import, since authStore already imports authApi from
 * this file.
 */
let unauthorizedHandler: (() => void) | null = null;

/**
 * Register (or clear, by passing null) the handler invoked on a 401
 * response. Intended to be called once from the app root.
 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/**
 * Make an authenticated API request
 */
export async function fetchWithAuth<T>(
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
      // The token is stale or invalid - clear it and let the app react
      // (e.g. send the player back to login), then fall through to throw
      // below so the caller still sees this request as failed.
      //
      // Only a request that actually carried a token can have a dead session.
      // A 401 on a request with no token is a failed credential check (a wrong
      // password on POST /auth/login), and treating that as an expired session
      // would remount the login screen and throw away the inline error the
      // user is meant to read.
      if (response.status === 401 && token) {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        unauthorizedHandler?.();
      }

      // Parse validation errors if present
      if (data.details) {
        const fieldErrors = data.details.fieldErrors || {};
        const formErrors = data.details.formErrors || [];
        const errorMessage = data.error || "Validation failed";
        
        // Only log in dev mode, don't spam production logs
        if (__DEV__) {
          console.warn(`[API] Validation error:`, errorMessage);
        }
        
        const validationError = new ApiError(errorMessage, fieldErrors, formErrors);
        validationError.status = response.status;
        validationError.data = data;
        throw validationError;
      }
      
      // Handle other API errors
      const errorMessage = data.error || `HTTP error ${response.status}`;
      if (__DEV__) {
        console.warn(`[API] Error:`, errorMessage);
      }
      const apiError = new ApiError(errorMessage);
      apiError.status = response.status;
      apiError.data = data;
      throw apiError;
    }

    console.log(`[API] Success`);
    return data as T;
  } catch (error) {
    // If it's already an ApiError, re-throw it
    if (error instanceof ApiError) {
      throw error;
    }

    // Handle network errors
    if (
      error instanceof TypeError &&
      error.message === "Network request failed"
    ) {
      if (__DEV__) {
        console.error(`[API] Network error - cannot reach ${url}`);
      }
      throw new ApiError(
        `Cannot connect to server. Make sure the backend is running at ${API_BASE_URL}`
      );
    }

    // Handle JSON parsing errors
    if (error instanceof SyntaxError) {
      if (__DEV__) {
        console.error(`[API] JSON parse error:`, error);
      }
      throw new ApiError("Invalid response from server");
    }

    // For other errors, wrap them
    if (__DEV__) {
      console.error(`[API] Request failed:`, error);
    }
    throw new ApiError(
      error instanceof Error ? error.message : "An unexpected error occurred"
    );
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
 * Stories API
 */
export const storiesApi = {
  /** The catalogue. Carries no mission content. */
  async list(): Promise<StorySummary[]> {
    return fetchWithAuth<StorySummary[]>("/stories");
  },

  /** One story's missions and items. Locked missions arrive as metadata only. */
  async get(key: string): Promise<StoryDetail> {
    return fetchWithAuth<StoryDetail>(`/stories/${encodeURIComponent(key)}`);
  },

  async getProgress(key: string): Promise<StoryProgress> {
    return fetchWithAuth<StoryProgress>(
      `/stories/${encodeURIComponent(key)}/progress`
    );
  },

  async saveProgress(
    key: string,
    progress: StoryProgress & { clientUpdatedAt?: string }
  ): Promise<StoryProgress> {
    return fetchWithAuth<StoryProgress>(
      `/stories/${encodeURIComponent(key)}/progress`,
      {
        method: "PUT",
        body: JSON.stringify({
          currentMissionKey: progress.currentMissionKey,
          playerItems: progress.playerItems,
          playerChoices: progress.playerChoices,
          ...(progress.clientUpdatedAt
            ? { clientUpdatedAt: progress.clientUpdatedAt }
            : {}),
        }),
      }
    );
  },
};
