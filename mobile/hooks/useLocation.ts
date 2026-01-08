import { useState, useCallback, useEffect } from 'react';
import * as Location from 'expo-location';

interface Coordinates {
  latitude: number;
  longitude: number;
}

interface UseLocationResult {
  currentLocation: Coordinates | null;
  isUpdating: boolean;
  error: string | null;
  requestPermission: () => Promise<boolean>;
  updateLocation: () => Promise<Coordinates | null>;
}

/**
 * Hook for managing location permissions and updates
 */
export function useLocation(): UseLocationResult {
  const [currentLocation, setCurrentLocation] = useState<Coordinates | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasPermission, setHasPermission] = useState(false);

  /**
   * Request location permission
   */
  const requestPermission = useCallback(async (): Promise<boolean> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      const granted = status === 'granted';
      setHasPermission(granted);

      if (!granted) {
        setError('Location permission denied');
      }

      return granted;
    } catch (err) {
      console.error('Permission error:', err);
      setError('Failed to request location permission');
      return false;
    }
  }, []);

  /**
   * Update current location
   */
  const updateLocation = useCallback(async (): Promise<Coordinates | null> => {
    setIsUpdating(true);
    setError(null);

    const startTime = Date.now();
    const minLoadingTime = 800; // Minimum loading time for better UX

    try {
      // Check permission first
      if (!hasPermission) {
        const granted = await requestPermission();
        if (!granted) {
          throw new Error('Location permission not granted');
        }
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        timeInterval: 10000,
        distanceInterval: 0,
      });

      const coords: Coordinates = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      };

      setCurrentLocation(coords);

      // Ensure minimum loading time
      const elapsed = Date.now() - startTime;
      if (elapsed < minLoadingTime) {
        await new Promise((resolve) => setTimeout(resolve, minLoadingTime - elapsed));
      }

      setIsUpdating(false);
      return coords;
    } catch (err) {
      console.error('Location error:', err);
      setError(err instanceof Error ? err.message : 'Failed to get location');

      // Ensure minimum loading time even on error
      const elapsed = Date.now() - startTime;
      if (elapsed < minLoadingTime) {
        await new Promise((resolve) => setTimeout(resolve, minLoadingTime - elapsed));
      }

      setIsUpdating(false);
      return null;
    }
  }, [hasPermission, requestPermission]);

  /**
   * Request permission on mount
   */
  useEffect(() => {
    requestPermission();
  }, []);

  return {
    currentLocation,
    isUpdating,
    error,
    requestPermission,
    updateLocation,
  };
}

/**
 * Calculate distance between two coordinates in meters
 * Using Haversine formula
 */
export function calculateDistance(
  coord1: Coordinates,
  coord2: Coordinates
): number {
  const R = 6371000; // Earth's radius in meters
  const lat1Rad = (coord1.latitude * Math.PI) / 180;
  const lat2Rad = (coord2.latitude * Math.PI) / 180;
  const deltaLat = ((coord2.latitude - coord1.latitude) * Math.PI) / 180;
  const deltaLon = ((coord2.longitude - coord1.longitude) * Math.PI) / 180;

  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1Rad) *
      Math.cos(lat2Rad) *
      Math.sin(deltaLon / 2) *
      Math.sin(deltaLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

