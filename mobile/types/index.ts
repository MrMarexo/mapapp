/**
 * Type definitions for Mapventure
 */

export type ItemType = 'consumable' | 'permanent';
export type ItemUsage = 'broadenSearch' | 'showClue' | 'enableChoice';

export interface Item {
  key: string;
  name: string;
  description: string;
  type: ItemType;
  icon?: string;
  usage?: ItemUsage;
  usageData?: {
    clueText?: string;
    searchRadiusBonus?: number;
    enablesChoiceId?: string;
  };
}

export interface Choice {
  id: string;
  text: string;
  description?: string;
  nextMissionKey?: string;
  consequence?: string;
  requiresItem?: string;
  givesItem?: string;
}

export interface StorySummary {
  key: string;
  title: string;
  city: string;
  blurb: string;
  centerLat: number;
  centerLng: number;
  missionCount: number;
  freeMissionCount: number;
  /** Newest updatedAt across the story, its missions and its items. */
  contentVersion: string;
  started: boolean;
  currentMissionKey?: string | null;
}

/** A locked mission carries only these four fields. */
export interface LockedMission {
  key: string;
  name: string;
  sortOrder: number;
  locked: true;
}

export interface UnlockedMission {
  key: string;
  name: string;
  sortOrder: number;
  locked: false;
  lat: number;
  lng: number;
  initialZoom: number;
  content: string;
  puzzleNote?: string | null;
  choices?: Choice[] | null;
  requiresChoice: boolean;
  givesItem?: string | null;
}

export type StoryMission = LockedMission | UnlockedMission;

export interface StoryDetail {
  key: string;
  title: string;
  city: string;
  blurb: string;
  centerLat: number;
  centerLng: number;
  initialZoom: number;
  allowedDiffMeters: number;
  items: Item[];
  missions: StoryMission[];
}

export interface StoryProgress {
  currentMissionKey: string | null;
  playerItems: string[];
  playerChoices: string[];
  updatedAt?: string | null;
}

export interface User {
  id: string;
  email: string;
  /** Drives the paywall client-side, and marks a download stale on purchase. */
  ownsFullGame: boolean;
}

export interface AuthResponse {
  message: string;
  user: User;
  token: string;
}

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface SearchPopupState {
  show: boolean;
  type: 'success' | 'failure' | null;
  message: string;
}

