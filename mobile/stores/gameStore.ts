import { create } from 'zustand';
import { missionsApi, progressApi } from '@/services/api';
import type { Mission, Item, MissionData, GameProgress, Choice } from '@/types';

interface GameState {
  // Mission data from backend
  missionData: MissionData | null;
  isLoadingMissions: boolean;
  missionError: string | null;

  // Current game state
  currentMissionIndex: number;
  playerItems: string[];
  playerChoices: string[];
  tempSearchRadiusBonus: number;

  // UI state
  isSearching: boolean;
  isUpdatingLocation: boolean;
}

interface GameActions {
  // Data fetching
  fetchMissionData: () => Promise<void>;
  fetchProgress: () => Promise<void>;

  // Game progress
  setCurrentMissionIndex: (index: number) => void;
  advanceToMission: (missionKey: string) => void;
  addItem: (itemId: string) => void;
  removeItem: (itemId: string) => void;
  addChoice: (choiceId: string) => void;
  setTempSearchRadiusBonus: (bonus: number) => void;
  saveProgress: () => Promise<void>;
  resetProgress: () => Promise<void>;

  // UI actions
  setIsSearching: (value: boolean) => void;
  setIsUpdatingLocation: (value: boolean) => void;
}

/**
 * Game store using Zustand
 * Manages mission data, player progress, and game state
 */
export const useGameStore = create<GameState & GameActions>((set, get) => ({
  // Initial state
  missionData: null,
  isLoadingMissions: false,
  missionError: null,
  currentMissionIndex: 0,
  playerItems: [],
  playerChoices: [],
  tempSearchRadiusBonus: 0,
  isSearching: false,
  isUpdatingLocation: false,

  /**
   * Fetch mission data from backend
   */
  fetchMissionData: async () => {
    set({ isLoadingMissions: true, missionError: null });

    try {
      const data = await missionsApi.getAll();
      set({ missionData: data, isLoadingMissions: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load missions';
      set({ missionError: message, isLoadingMissions: false });
    }
  },

  /**
   * Fetch user's progress from backend
   */
  fetchProgress: async () => {
    try {
      const progress = await progressApi.get();
      set({
        currentMissionIndex: progress.currentMissionIndex,
        playerItems: progress.playerItems,
        playerChoices: progress.playerChoices,
      });
    } catch (error) {
      console.error('Failed to fetch progress:', error);
      // Don't throw - game can continue with default progress
    }
  },

  /**
   * Set current mission index
   */
  setCurrentMissionIndex: (index: number) => {
    set({ currentMissionIndex: index });
    // Auto-save progress
    get().saveProgress();
  },

  /**
   * Advance to mission by key
   */
  advanceToMission: (missionKey: string) => {
    const { missionData } = get();
    if (!missionData) return;

    const index = missionData.missions.findIndex((m) => m.key === missionKey);
    if (index !== -1) {
      set({ currentMissionIndex: index });
      get().saveProgress();
    }
  },

  /**
   * Add item to player inventory
   */
  addItem: (itemId: string) => {
    set((state) => {
      if (state.playerItems.includes(itemId)) return state;
      return { playerItems: [...state.playerItems, itemId] };
    });
    get().saveProgress();
  },

  /**
   * Remove item from player inventory
   */
  removeItem: (itemId: string) => {
    set((state) => ({
      playerItems: state.playerItems.filter((id) => id !== itemId),
    }));
    get().saveProgress();
  },

  /**
   * Record a player choice
   */
  addChoice: (choiceId: string) => {
    set((state) => {
      if (state.playerChoices.includes(choiceId)) return state;
      return { playerChoices: [...state.playerChoices, choiceId] };
    });
    get().saveProgress();
  },

  /**
   * Set temporary search radius bonus
   */
  setTempSearchRadiusBonus: (bonus: number) => {
    set({ tempSearchRadiusBonus: bonus });
  },

  /**
   * Save progress to backend
   */
  saveProgress: async () => {
    const { currentMissionIndex, playerItems, playerChoices } = get();

    try {
      await progressApi.update({
        currentMissionIndex,
        playerItems,
        playerChoices,
      });
    } catch (error) {
      console.error('Failed to save progress:', error);
    }
  },

  /**
   * Reset game progress
   */
  resetProgress: async () => {
    try {
      await progressApi.reset();
      set({
        currentMissionIndex: 0,
        playerItems: [],
        playerChoices: [],
        tempSearchRadiusBonus: 0,
      });
    } catch (error) {
      console.error('Failed to reset progress:', error);
      throw error;
    }
  },

  /**
   * Set searching state
   */
  setIsSearching: (value: boolean) => {
    set({ isSearching: value });
  },

  /**
   * Set location updating state
   */
  setIsUpdatingLocation: (value: boolean) => {
    set({ isUpdatingLocation: value });
  },
}));

