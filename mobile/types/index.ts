/**
 * Type definitions for Mapventure
 */

export type ItemType = 'consumable' | 'permanent';
export type ItemUsage = 'broadenSearch' | 'showClue' | 'enableChoice';

export interface Item {
  id: string;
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

export interface Mission {
  id: number;
  key: string;
  name: string;
  lng: number;
  lat: number;
  initialZoom: number;
  content: string;
  puzzleNote?: string;
  choices?: Choice[];
  requiresChoice?: boolean;
  givesItem?: string;
}

export interface MissionData {
  missions: Mission[];
  allowedDiffMeters: number;
  items: Item[];
  branches?: Record<string, string[]>;
}

export interface GameProgress {
  currentMissionIndex: number;
  playerItems: string[];
  playerChoices: string[];
  updatedAt?: string;
}

export interface User {
  id: string;
  email: string;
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

