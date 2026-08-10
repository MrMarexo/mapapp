import {
  Component,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { CONFIG } from "@/services/config";

// Try to import MapLibre - will fail in Expo Go
let MapLibreGL: typeof import("@maplibre/maplibre-react-native") | null = null;
let isMapLibreAvailable = false;

try {
  MapLibreGL = require("@maplibre/maplibre-react-native");
  isMapLibreAvailable = true;
} catch (e) {
  console.log("MapLibre not available - using placeholder map");
  isMapLibreAvailable = false;
}

interface Coordinates {
  latitude: number;
  longitude: number;
}

interface MapProps {
  currentLocation: Coordinates | null;
  showRadiusCircle: boolean;
  allowedDiff: number;
  onMapReady?: () => void;
}

/**
 * Placeholder map for Expo Go (when native MapLibre isn't available)
 */
function PlaceholderMap({
  currentLocation,
  showRadiusCircle,
  allowedDiff,
}: MapProps) {
  return (
    <View style={styles.placeholderContainer}>
      <View style={styles.placeholderContent}>
        <Text style={styles.placeholderTitle}>🗺️ Map View</Text>
        <Text style={styles.placeholderSubtitle}>
          MapLibre requires a development build
        </Text>

        <View style={styles.placeholderInfo}>
          {currentLocation ? (
            <>
              <Text style={styles.infoText}>📍 Your Location:</Text>
              <Text style={styles.coordText}>
                {currentLocation.latitude.toFixed(6)},{" "}
                {currentLocation.longitude.toFixed(6)}
              </Text>
            </>
          ) : (
            <Text style={styles.infoText}>📍 Location: Not available</Text>
          )}

          {showRadiusCircle && (
            <Text style={styles.radiusText}>
              🔵 Search radius: {allowedDiff}m
            </Text>
          )}
        </View>

        <View style={styles.buildInstructions}>
          <Text style={styles.instructionTitle}>To enable the map:</Text>
          <Text style={styles.instructionText}>
            Run: npx expo prebuild{"\n"}
            Then: npx expo run:ios
          </Text>
        </View>
      </View>
    </View>
  );
}

interface MapErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

/**
 * Catches render errors thrown by the MapLibre subtree.
 *
 * A try/catch around the JSX cannot do this: it only wraps element *creation*,
 * while children and the native view render after the return.
 */
class MapErrorBoundary extends Component<
  MapErrorBoundaryProps,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Map render error:", error, info.componentStack);
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

/**
 * MapLibre map component for React Native
 * Falls back to placeholder in Expo Go
 */
export function Map({
  currentLocation,
  showRadiusCircle,
  allowedDiff,
  onMapReady,
}: MapProps) {
  const [mapError, setMapError] = useState(false);
  const [currentZoom, setCurrentZoom] = useState(10);
  const cameraRef = useRef<any>(null);
  const mapRef = useRef<any>(null);

  const MIN_ZOOM = 7;
  const MAX_ZOOM = 18;

  // Default center (Brno, Czech Republic)
  const defaultCenter: [number, number] = [
    16.62234832689191, 49.20801880401817,
  ];

  // Generate circle GeoJSON for radius visualization
  const circleGeoJSON = useMemo(() => {
    if (!currentLocation || !showRadiusCircle) return null;

    const points = 64;
    const coordinates: [number, number][] = [];
    const metersPerDegree = 111320;
    const latRad = (currentLocation.latitude * Math.PI) / 180;

    for (let i = 0; i < points; i++) {
      const angle = (i * 360) / points;
      const radians = (angle * Math.PI) / 180;
      const offsetX = allowedDiff * Math.cos(radians);
      const offsetY = allowedDiff * Math.sin(radians);
      const lng =
        currentLocation.longitude +
        offsetX / (metersPerDegree * Math.cos(latRad));
      const lat = currentLocation.latitude + offsetY / metersPerDegree;
      coordinates.push([lng, lat]);
    }
    coordinates.push(coordinates[0]); // Close the polygon

    return {
      type: "FeatureCollection" as const,
      features: [
        {
          type: "Feature" as const,
          geometry: {
            type: "Polygon" as const,
            coordinates: [coordinates],
          },
          properties: {},
        },
      ],
    };
  }, [currentLocation, showRadiusCircle, allowedDiff]);

  // Zoom in
  const handleZoomIn = useCallback(() => {
    const newZoom = Math.min(currentZoom + 1, MAX_ZOOM);
    setCurrentZoom(newZoom);
    if (cameraRef.current) {
      cameraRef.current.zoomTo(newZoom, 300);
    }
  }, [currentZoom]);

  // Zoom out
  const handleZoomOut = useCallback(() => {
    const newZoom = Math.max(currentZoom - 1, MIN_ZOOM);
    setCurrentZoom(newZoom);
    if (cameraRef.current) {
      cameraRef.current.zoomTo(newZoom, 300);
    }
  }, [currentZoom]);

  // Center map on current location
  const centerOnLocation = useCallback(() => {
    if (currentLocation && cameraRef.current) {
      const targetZoom = Math.max(currentZoom, 14);
      setCurrentZoom(targetZoom);
      cameraRef.current.setCamera({
        centerCoordinate: [currentLocation.longitude, currentLocation.latitude],
        zoomLevel: targetZoom,
        animationDuration: 500,
      });
    }
  }, [currentLocation, currentZoom]);

  // Center on location when it first becomes available
  useEffect(() => {
    if (currentLocation) {
      centerOnLocation();
    }
  }, [currentLocation?.latitude, currentLocation?.longitude]);

  const placeholder = (
    <PlaceholderMap
      currentLocation={currentLocation}
      showRadiusCircle={showRadiusCircle}
      allowedDiff={allowedDiff}
    />
  );

  // Placeholder when MapLibre is missing (Expo Go) or the style failed to load.
  // Must come after every hook above, so the hook count stays stable when
  // `mapError` flips.
  if (!isMapLibreAvailable || !MapLibreGL || mapError) {
    return placeholder;
  }

  return (
    <MapErrorBoundary fallback={placeholder}>
      <View style={styles.container}>
        <MapLibreGL.MapView
          ref={mapRef}
          style={styles.map}
          mapStyle={CONFIG.MAP_STYLE_URL}
          logoEnabled
          attributionEnabled
          zoomEnabled
          compassEnabled
          onDidFinishLoadingMap={onMapReady}
          onDidFailLoadingMap={() => {
            console.error("Map style failed to load:", CONFIG.MAP_STYLE_URL);
            setMapError(true);
          }}
          onRegionDidChange={(feature) => {
            if (feature?.properties?.zoomLevel) {
              setCurrentZoom(feature.properties.zoomLevel);
            }
          }}
        >
          <MapLibreGL.Camera
            ref={cameraRef}
            defaultSettings={{
              centerCoordinate: currentLocation
                ? [currentLocation.longitude, currentLocation.latitude]
                : defaultCenter,
              zoomLevel: 10,
            }}
            minZoomLevel={MIN_ZOOM}
            maxZoomLevel={MAX_ZOOM}
          />

          {/* Current location marker (only when radius circle is hidden) */}
          {currentLocation && !showRadiusCircle && (
            <MapLibreGL.PointAnnotation
              id="current-location"
              coordinate={[currentLocation.longitude, currentLocation.latitude]}
              onSelected={centerOnLocation}
            >
              <View style={styles.locationMarker}>
                <View style={styles.locationMarkerInner} />
              </View>
            </MapLibreGL.PointAnnotation>
          )}

          {/* Radius circle */}
          {circleGeoJSON && (
            <MapLibreGL.ShapeSource id="radius-circle" shape={circleGeoJSON}>
              <MapLibreGL.FillLayer
                id="radius-circle-fill"
                style={{
                  fillColor: "#3B82F6",
                  fillOpacity: 0.2,
                }}
              />
              <MapLibreGL.LineLayer
                id="radius-circle-outline"
                style={{
                  lineColor: "#3B82F6",
                  lineWidth: 2,
                  lineOpacity: 0.5,
                }}
              />
            </MapLibreGL.ShapeSource>
          )}

          {/* User location indicator (when radius is shown) */}
          {currentLocation && showRadiusCircle && (
            <MapLibreGL.PointAnnotation
              id="user-location-center"
              coordinate={[currentLocation.longitude, currentLocation.latitude]}
            >
              <View style={styles.centerDot} />
            </MapLibreGL.PointAnnotation>
          )}
        </MapLibreGL.MapView>

        {/* Map Controls */}
        <View style={styles.controlsContainer}>
          {/* Zoom In */}
          <TouchableOpacity
            style={[
              styles.controlButton,
              currentZoom >= MAX_ZOOM && styles.controlButtonDisabled,
            ]}
            onPress={handleZoomIn}
            disabled={currentZoom >= MAX_ZOOM}
            activeOpacity={0.7}
          >
            <Text style={styles.controlButtonText}>+</Text>
          </TouchableOpacity>

          {/* Zoom Out */}
          <TouchableOpacity
            style={[
              styles.controlButton,
              currentZoom <= MIN_ZOOM && styles.controlButtonDisabled,
            ]}
            onPress={handleZoomOut}
            disabled={currentZoom <= MIN_ZOOM}
            activeOpacity={0.7}
          >
            <Text style={styles.controlButtonText}>−</Text>
          </TouchableOpacity>

          {/* Center on Location */}
          {currentLocation && (
            <TouchableOpacity
              style={[styles.controlButton, styles.locationButton]}
              onPress={centerOnLocation}
              activeOpacity={0.7}
            >
              <Text style={styles.locationButtonText}>◎</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </MapErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    borderRadius: 8,
    overflow: "hidden",
  },
  map: {
    flex: 1,
  },
  // Map control buttons
  controlsContainer: {
    position: "absolute",
    right: 12,
    top: 12,
    gap: 8,
  },
  controlButton: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: "rgba(3, 22, 38, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(242, 229, 213, 0.2)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  controlButtonDisabled: {
    opacity: 0.4,
  },
  controlButtonText: {
    fontSize: 24,
    fontWeight: "300",
    color: "#f2e5d5",
    lineHeight: 28,
  },
  locationButton: {
    marginTop: 8,
    backgroundColor: "rgba(59, 130, 246, 0.85)",
    borderColor: "rgba(59, 130, 246, 0.5)",
  },
  locationButtonText: {
    fontSize: 20,
    color: "#ffffff",
    lineHeight: 24,
  },
  locationMarker: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "white",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#3B82F6",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 4,
    elevation: 5,
  },
  locationMarkerInner: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#3B82F6",
  },
  centerDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#3B82F6",
    borderWidth: 2,
    borderColor: "white",
  },
  // Placeholder styles
  placeholderContainer: {
    flex: 1,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#0d2137",
    borderWidth: 1,
    borderColor: "rgba(242, 229, 213, 0.2)",
  },
  placeholderContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  placeholderTitle: {
    fontSize: 32,
    color: "#f2e5d5",
    marginBottom: 8,
  },
  placeholderSubtitle: {
    fontSize: 14,
    color: "rgba(242, 229, 213, 0.6)",
    marginBottom: 24,
  },
  placeholderInfo: {
    backgroundColor: "rgba(59, 130, 246, 0.1)",
    borderRadius: 8,
    padding: 16,
    width: "100%",
    marginBottom: 20,
  },
  infoText: {
    fontSize: 14,
    color: "#f2e5d5",
    marginBottom: 4,
  },
  coordText: {
    fontSize: 12,
    color: "#60a5fa",
    fontFamily: "monospace",
    marginBottom: 8,
  },
  radiusText: {
    fontSize: 14,
    color: "#60a5fa",
    marginTop: 8,
  },
  buildInstructions: {
    backgroundColor: "rgba(242, 229, 213, 0.05)",
    borderRadius: 8,
    padding: 16,
    width: "100%",
    borderWidth: 1,
    borderColor: "rgba(242, 229, 213, 0.1)",
  },
  instructionTitle: {
    fontSize: 12,
    color: "rgba(242, 229, 213, 0.8)",
    marginBottom: 8,
  },
  instructionText: {
    fontSize: 11,
    color: "rgba(242, 229, 213, 0.5)",
    fontFamily: "monospace",
  },
});
