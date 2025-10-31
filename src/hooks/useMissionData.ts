import { useState, useEffect } from "react";

export interface Mission {
  id: number;
  key: string;
  name: string;
  lng: number;
  lat: number;
  initialZoom: number;
  content: string;
  showTarget: boolean;
  puzzleNote?: string;
}

export interface MissionData {
  missions: Mission[];
  allowedDiffMeters: number;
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
