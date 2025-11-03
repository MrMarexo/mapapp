import { useState, useEffect } from "react";

export type ItemType = "consumable" | "permanent";
export type ItemUsage = "broadenSearch" | "showClue" | "enableChoice";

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
  branches?: Record<string, Mission[]>;
}

export const useMissionData = () => {
  const [data, setData] = useState<MissionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchMissionData = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch("/api/mission");

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const missionData: MissionData = await response.json();
        setData(missionData);
      } catch (err) {
        console.error("Error fetching mission data:", err);
        setError(
          err instanceof Error ? err.message : "Failed to fetch mission data"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchMissionData();
  }, []);

  return { data, loading, error };
};
