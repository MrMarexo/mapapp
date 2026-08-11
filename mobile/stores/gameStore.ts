import { create } from "zustand";
import { storiesApi } from "@/services/api";
import type { StoryDetail, UnlockedMission } from "@/types";

interface GameState {
  story: StoryDetail | null;
  isLoadingStory: boolean;
  storyError: string | null;

  currentMissionKey: string | null;
  playerItems: string[];
  playerChoices: string[];
  tempSearchRadiusBonus: number;

  isSearching: boolean;
  isUpdatingLocation: boolean;
}

interface GameActions {
  loadStory: (storyKey: string) => Promise<void>;
  setCurrentMissionKey: (key: string) => void;
  advanceToNextMission: () => void;
  addItem: (itemKey: string) => void;
  removeItem: (itemKey: string) => void;
  addChoice: (choiceId: string) => void;
  setTempSearchRadiusBonus: (bonus: number) => void;
  saveProgress: () => Promise<void>;
  reset: () => void;
  setIsSearching: (value: boolean) => void;
  setIsUpdatingLocation: (value: boolean) => void;
}

/**
 * Play state for the currently selected story. The catalogue and which story is
 * selected live in storyStore.
 */
export const useGameStore = create<GameState & GameActions>((set, get) => ({
  story: null,
  isLoadingStory: false,
  storyError: null,
  currentMissionKey: null,
  playerItems: [],
  playerChoices: [],
  tempSearchRadiusBonus: 0,
  isSearching: false,
  isUpdatingLocation: false,

  /** Loads a story and the player's progress in it, together. */
  loadStory: async (storyKey: string) => {
    set({ isLoadingStory: true, storyError: null });
    try {
      const [story, progress] = await Promise.all([
        storiesApi.get(storyKey),
        storiesApi.getProgress(storyKey),
      ]);
      set({
        story,
        currentMissionKey: progress.currentMissionKey,
        playerItems: progress.playerItems,
        playerChoices: progress.playerChoices,
        tempSearchRadiusBonus: 0,
        isLoadingStory: false,
      });
    } catch (error) {
      set({
        storyError:
          error instanceof Error ? error.message : "Failed to load story",
        isLoadingStory: false,
      });
    }
  },

  setCurrentMissionKey: (key: string) => {
    set({ currentMissionKey: key });
    get().saveProgress();
  },

  /**
   * Moves to the next unlocked mission in order. Does nothing at the end of the
   * unlocked run - the story detail screen surfaces the upgrade prompt instead.
   */
  advanceToNextMission: () => {
    const { story, currentMissionKey } = get();
    if (!story) return;

    const unlocked = story.missions.filter((m) => !m.locked);
    const index = unlocked.findIndex((m) => m.key === currentMissionKey);
    const next = index >= 0 ? unlocked[index + 1] : unlocked[0];
    if (!next) return;

    set({ currentMissionKey: next.key });
    get().saveProgress();
  },

  addItem: (itemKey: string) => {
    set((state) =>
      state.playerItems.includes(itemKey)
        ? state
        : { playerItems: [...state.playerItems, itemKey] }
    );
    get().saveProgress();
  },

  removeItem: (itemKey: string) => {
    set((state) => ({
      playerItems: state.playerItems.filter((key) => key !== itemKey),
    }));
    get().saveProgress();
  },

  addChoice: (choiceId: string) => {
    set((state) =>
      state.playerChoices.includes(choiceId)
        ? state
        : { playerChoices: [...state.playerChoices, choiceId] }
    );
    get().saveProgress();
  },

  setTempSearchRadiusBonus: (bonus: number) => {
    set({ tempSearchRadiusBonus: bonus });
  },

  saveProgress: async () => {
    const { story, currentMissionKey, playerItems, playerChoices } = get();
    if (!story || !currentMissionKey) return;

    try {
      await storiesApi.saveProgress(story.key, {
        currentMissionKey,
        playerItems,
        playerChoices,
      });
    } catch (error) {
      console.error("Failed to save progress:", error);
    }
  },

  reset: () => {
    set({
      story: null,
      currentMissionKey: null,
      playerItems: [],
      playerChoices: [],
      tempSearchRadiusBonus: 0,
      storyError: null,
    });
  },

  setIsSearching: (value: boolean) => set({ isSearching: value }),
  setIsUpdatingLocation: (value: boolean) => set({ isUpdatingLocation: value }),
}));

/** Narrows the current mission to an unlocked one, or null. */
export function selectCurrentMission(
  story: StoryDetail | null,
  currentMissionKey: string | null
): UnlockedMission | null {
  if (!story || !currentMissionKey) return null;
  const mission = story.missions.find((m) => m.key === currentMissionKey);
  return mission && !mission.locked ? mission : null;
}
