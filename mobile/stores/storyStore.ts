import { create } from "zustand";
import * as SecureStore from "expo-secure-store";
import { storiesApi } from "@/services/api";
import { readCatalogue, writeCatalogue } from "@/services/contentCache";
import { useAuthStore } from "@/stores/authStore";
import {
  pickNearestStoryKey,
  resolveSelectedStoryKey,
  type Coordinates,
} from "@/utils/geo";
import type { StorySummary } from "@/types";

const SELECTED_STORY_KEY = "mapventure_selected_story";

interface StoryState {
  stories: StorySummary[];
  isLoading: boolean;
  error: string | null;
  selectedStoryKey: string | null;
  nearestStoryKey: string | null;
}

interface StoryActions {
  fetchStories: () => Promise<void>;
  selectStory: (key: string) => Promise<void>;
  clearSelection: () => Promise<void>;
  reset: () => Promise<void>;
  restoreSelection: () => Promise<string | null>;
  computeNearest: (location: Coordinates | null) => void;
}

/**
 * Owns the story catalogue and which story the player is in. Play state for the
 * selected story lives in gameStore.
 */
export const useStoryStore = create<StoryState & StoryActions>((set, get) => ({
  stories: [],
  isLoading: false,
  error: null,
  selectedStoryKey: null,
  nearestStoryKey: null,

  fetchStories: async () => {
    set({ isLoading: true, error: null });
    const userId = useAuthStore.getState().user?.id;

    try {
      const stories = await storiesApi.list();
      set({ stories, isLoading: false });
      if (userId) await writeCatalogue(userId, stories);
    } catch (error) {
      // A cached catalogue is a better answer than an error screen: launching
      // with no signal should still show the stories on the phone.
      const cached = userId ? await readCatalogue(userId) : null;
      if (cached) {
        set({ stories: cached, isLoading: false });
        return;
      }

      set({
        error: error instanceof Error ? error.message : "Failed to load stories",
        isLoading: false,
      });
    }
  },

  selectStory: async (key: string) => {
    set({ selectedStoryKey: key });
    await SecureStore.setItemAsync(SELECTED_STORY_KEY, key);
  },

  clearSelection: async () => {
    set({ selectedStoryKey: null });
    await SecureStore.deleteItemAsync(SELECTED_STORY_KEY);
  },

  /**
   * Returns the store to its launch state. For logout specifically: the
   * catalogue is per-player data (`started`, `currentMissionKey`), so leaving
   * it behind would show the next account on this device the previous
   * player's progress badges until a fetch replaces them - and indefinitely
   * if that fetch is slow or fails, which an offline launch makes normal.
   *
   * Distinct from clearSelection, which deliberately keeps the catalogue so
   * "Change story" can show the list it just came from.
   */
  reset: async () => {
    set({
      stories: [],
      isLoading: false,
      error: null,
      selectedStoryKey: null,
      nearestStoryKey: null,
    });
    await SecureStore.deleteItemAsync(SELECTED_STORY_KEY);
  },

  /**
   * Restores the persisted story, discarding it when it is no longer in the
   * catalogue. Call after fetchStories.
   */
  restoreSelection: async () => {
    const stored = await SecureStore.getItemAsync(SELECTED_STORY_KEY);
    const { stories } = get();

    // An empty catalogue is not proof the story was removed — it's usually
    // fetchStories() having swallowed a network error (offline launch is the
    // normal case for this app). Bail out without touching the persisted key
    // so a later successful fetch can still restore it; only compare against
    // a populated catalogue, where "not found" genuinely means removed.
    if (stories.length === 0) {
      return null;
    }

    const resolved = resolveSelectedStoryKey(stored, stories);

    if (stored && !resolved) {
      await SecureStore.deleteItemAsync(SELECTED_STORY_KEY);
    }

    set({ selectedStoryKey: resolved });
    return resolved;
  },

  computeNearest: (location: Coordinates | null) => {
    set({ nearestStoryKey: pickNearestStoryKey(get().stories, location) });
  },
}));
