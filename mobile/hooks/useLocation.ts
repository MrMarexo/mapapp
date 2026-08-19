import { useState, useCallback, useEffect, useRef } from 'react';
import * as Location from 'expo-location';
export { calculateDistance } from "@/utils/geo";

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
  startWatching: () => Promise<void>;
  stopWatching: () => void;
}

/**
 * Hook for managing location permissions and updates
 */
export function useLocation(): UseLocationResult {
  const [currentLocation, setCurrentLocation] = useState<Coordinates | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasPermission, setHasPermission] = useState(false);
  const subscription = useRef<Location.LocationSubscription | null>(null);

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
   * Follow the player as they move.
   *
   * Deliberately does NOT touch `isUpdating`: that flag drives a full-screen
   * "Updating your current location..." modal, which would flash every few
   * metres if automatic fixes set it. The spinner belongs to the manual
   * refresh only.
   *
   * Accuracy is Balanced rather than High - a continuous watch is where
   * battery is spent, while a one-off scan is where precision matters, so
   * `updateLocation` keeps High.
   */
  const startWatching = useCallback(async () => {
    if (subscription.current) return;

    if (!hasPermission) {
      const granted = await requestPermission();
      if (!granted) return;
    }

    try {
      subscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          distanceInterval: 10,
        },
        (location) => {
          setCurrentLocation({
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
          });
        }
      );
    } catch (err) {
      console.error('Failed to watch location:', err);
      setError(err instanceof Error ? err.message : 'Failed to watch location');
    }
  }, [hasPermission, requestPermission]);

  const stopWatching = useCallback(() => {
    subscription.current?.remove();
    subscription.current = null;
  }, []);

  /**
   * Request permission on mount, and never leave a watcher behind: a leaked
   * subscription keeps the GPS awake after the screen is gone.
   */
  useEffect(() => {
    requestPermission();
    return () => {
      subscription.current?.remove();
      subscription.current = null;
    };
  }, []);

  return {
    currentLocation,
    isUpdating,
    error,
    requestPermission,
    updateLocation,
    startWatching,
    stopWatching,
  };
}
