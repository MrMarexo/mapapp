"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";

import mapboxgl, { Marker, LngLat, type Map } from "mapbox-gl";
import {
  MissionModal,
  ModalWrapper,
  SearchResultModal,
  ChoiceModal,
  ChoiceActionModal,
  BackpackModal,
  type Choice,
} from "../components/Modal";
import type { Item } from "../hooks/useMissionData";
import {
  FileTextIcon,
  ScanSearchIcon,
  BriefcaseIcon,
  MapPinIcon,
  LoaderIcon,
  RadarIcon,
} from "lucide-react";
import { Button } from "../components/Button";
import { useMissionData } from "../hooks/useMissionData";

export const MapComponent = () => {
  const [map, setMap] = useState<Map | null>(null);
  const [currentLocation, setCurrentLocation] = useState<LngLat | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isUpdatingLocation, setIsUpdatingLocation] = useState(false);
  const [searchPopup, setSearchPopup] = useState<{
    show: boolean;
    type: "success" | "failure" | null;
    message: string;
  }>({ show: false, type: null, message: "" });

  // Fetch mission data from API
  const {
    data: missionData,
    loading: missionLoading,
    error: missionError,
  } = useMissionData();
  const [currentMissionIndex, setCurrentMissionIndex] = useState(0);
  const [tempSearchRadiusBonus, setTempSearchRadiusBonus] = useState(0);

  const baseAllowedDiff = missionData?.allowedDiffMeters ?? 150;
  const allowedDiff = baseAllowedDiff + tempSearchRadiusBonus;

  const curTarget = useMemo(() => {
    const m = missionData?.missions?.[currentMissionIndex];
    if (m) return new LngLat(m.lng, m.lat);
    return new LngLat(16.620570086508447, 49.20503503574543);
  }, [missionData, currentMissionIndex]);

  const [isOpenModal, setIsOpenModal] = useState(false);
  const [pendingMissionAdvance, setPendingMissionAdvance] = useState(false);
  const [showRadiusCircle, setShowRadiusCircle] = useState(true);
  const currentLocationMarkerRef = useRef<Marker | null>(null);
  const [showChoiceModal, setShowChoiceModal] = useState(false);
  const [pendingChoices, setPendingChoices] = useState<Choice[]>([]);
  const [showChoiceActionModal, setShowChoiceActionModal] = useState(false);
  const [choiceActionMessage, setChoiceActionMessage] = useState("");
  const [playerItems, setPlayerItems] = useState<string[]>([]); // Array of item IDs
  const [showBackpackModal, setShowBackpackModal] = useState(false);
  // Track player's choice history (for analytics/future features)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [playerChoices, setPlayerChoices] = useState<string[]>([]);

  // Function to add current location marker
  const addCurrentLocationMarker = useCallback(
    (location: LngLat) => {
      if (!map) return;

      // Remove existing current location marker if it exists
      if (currentLocationMarkerRef.current) {
        currentLocationMarkerRef.current.remove();
        currentLocationMarkerRef.current = null;
      }

      // Don't add marker if radius circle is shown
      if (showRadiusCircle) {
        return;
      }

      // Create new marker element
      const element = document.createElement("div");
      element.id = "current-location-marker";
      element.className = "current-location-marker";
      element.style.width = "20px";
      element.style.height = "20px";
      element.style.borderRadius = "50%";
      element.style.backgroundColor = "#3B82F6";
      element.style.border = "3px solid white";
      element.style.boxShadow = "0 0 0 2px #3B82F6";
      element.style.cursor = "pointer";

      // Add click event to center map on current location
      element.addEventListener("click", () => {
        map.flyTo({ center: [location.lng, location.lat], zoom: 12 });
      });

      // Create and add marker
      const marker = new Marker({ element })
        .setLngLat([location.lng, location.lat])
        .addTo(map);
      currentLocationMarkerRef.current = marker;
    },
    [map, showRadiusCircle]
  );

  // Function to get current location
  const getCurrentLocation = useCallback(() => {
    if (navigator.geolocation) {
      setIsUpdatingLocation(true);
      const startTime = Date.now();
      const minLoadingTime = 800; // Minimum time to show loading animation in ms

      // Set a timeout to prevent infinite loading
      const timeoutId = setTimeout(() => {
        setIsUpdatingLocation(false);
        console.error("Geolocation request timed out");
      }, 10000); // 10 second timeout

      navigator.geolocation.getCurrentPosition(
        (position) => {
          clearTimeout(timeoutId);
          const { longitude, latitude } = position.coords;
          const location = new LngLat(longitude, latitude);
          setCurrentLocation(location);
          console.log("Current location:", { longitude, latitude });

          // Add marker to map if map is loaded
          if (map) {
            addCurrentLocationMarker(location);
          }

          // Ensure minimum loading time
          const elapsedTime = Date.now() - startTime;
          const remainingTime = Math.max(0, minLoadingTime - elapsedTime);
          setTimeout(() => {
            setIsUpdatingLocation(false);
          }, remainingTime);
        },
        (error) => {
          clearTimeout(timeoutId);
          console.error("Error getting location:", error);
          // Ensure minimum loading time even on error
          const elapsedTime = Date.now() - startTime;
          const remainingTime = Math.max(0, minLoadingTime - elapsedTime);
          setTimeout(() => {
            setIsUpdatingLocation(false);
          }, remainingTime);
        },
        {
          enableHighAccuracy: true,
          timeout: 10000, // 10 second timeout
          maximumAge: 60000, // Accept cached position up to 1 minute old
        }
      );
    } else {
      console.error("Geolocation is not supported by this browser");
      setIsUpdatingLocation(false);
    }
  }, [map, addCurrentLocationMarker]);

  // Function to check position against target
  const checkPosition = useCallback(async () => {
    let loc = currentLocation;
    if (!loc && "geolocation" in navigator) {
      // try to get a fresh location quickly if we don't have one yet
      setIsSearching(true);
      const fresh = await new Promise<LngLat | null>((resolve) => {
        let settled = false;
        const to = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        }, 3000);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (settled) return;
            settled = true;
            clearTimeout(to);
            resolve(new LngLat(pos.coords.longitude, pos.coords.latitude));
          },
          () => {
            if (settled) return;
            settled = true;
            clearTimeout(to);
            resolve(null);
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 3000 }
        );
      });
      if (fresh) {
        setCurrentLocation(fresh);
        if (map) addCurrentLocationMarker(fresh);
        loc = fresh;
      }
      setIsSearching(false);
    }

    if (!loc) {
      setSearchPopup({
        show: true,
        type: "failure",
        message: "No location available. Please enable location and try again.",
      });
      return;
    }

    setIsSearching(true);

    // Simulate search delay for better UX
    await new Promise((resolve) => setTimeout(resolve, 800));

    const distance = loc.distanceTo(curTarget);
    console.log("Distance to target:", distance, "meters");
    console.log("Target location:", curTarget);
    console.log("Current location:", loc);

    setIsSearching(false);

    if (distance <= allowedDiff) {
      const isLast =
        (missionData?.missions?.length ?? 0) - 1 === currentMissionIndex;
      setSearchPopup({
        show: true,
        type: "success",
        message: isLast
          ? "SUCCESS! You completed all missions."
          : "SUCCESS! Mission complete. New objective received.",
      });
      if (!isLast) {
        setPendingMissionAdvance(true);
      }
      console.log("SUCCESS: Within", allowedDiff, "meters of target");
    } else {
      setSearchPopup({
        show: true,
        type: "failure",
        message: `FAIL! You are ${Math.round(
          distance
        )}m away from the target. Need to be within ${allowedDiff}m.`,
      });
      console.log("FAIL: Too far from target");
    }
  }, [
    currentLocation,
    curTarget,
    allowedDiff,
    currentMissionIndex,
    missionData?.missions?.length,
    map,
    addCurrentLocationMarker,
  ]);

  // Helper function to generate action message from choice text
  const generateChoiceActionMessage = useCallback((choice: Choice): string => {
    const choiceText = choice.text.toLowerCase();

    // Convert choice text to action message
    if (choiceText.includes("follow") || choiceText.includes("money")) {
      return "Following the money trail...";
    }
    if (
      choiceText.includes("witness") ||
      choiceText.includes("question") ||
      choiceText.includes("talk")
    ) {
      return "Talking with the witness...";
    }
    if (choiceText.includes("confront")) {
      return "Confronting the source...";
    }
    if (
      choiceText.includes("watch") ||
      choiceText.includes("wait") ||
      choiceText.includes("observe")
    ) {
      return "Observing from a distance...";
    }
    if (choiceText.includes("trust")) {
      return "Trusting the witness...";
    }
    if (choiceText.includes("investigate") || choiceText.includes("deeper")) {
      return "Investigating further...";
    }

    // Default: convert choice to action form
    // "Follow the Money Trail" -> "Following the money trail..."
    const actionForm = choice.text.toLowerCase().replace(/^(\w+)/, (match) => {
      // Convert common verbs to -ing form
      if (match === "follow") return "following";
      if (match === "question") return "questioning";
      if (match === "confront") return "confronting";
      if (match === "investigate") return "investigating";
      if (match === "trust") return "trusting";
      return match + "ing";
    });
    return actionForm.charAt(0).toUpperCase() + actionForm.slice(1) + "...";
  }, []);

  // Function to handle item usage
  const handleUseItem = useCallback(
    (item: Item) => {
      if (!item.usage || !missionData) return;

      // Remove consumable item after use
      if (item.type === "consumable") {
        setPlayerItems((prev) => prev.filter((id) => id !== item.id));
      }

      switch (item.usage) {
        case "broadenSearch":
          if (item.usageData?.searchRadiusBonus) {
            setTempSearchRadiusBonus(item.usageData.searchRadiusBonus);
            setSearchPopup({
              show: true,
              type: "success",
              message: `Search radius increased by ${item.usageData.searchRadiusBonus}m!`,
            });
            // Reset bonus after next search
            setTimeout(() => setTempSearchRadiusBonus(0), 60000); // Reset after 60 seconds
          }
          break;
        case "showClue":
          if (item.usageData?.clueText) {
            setSearchPopup({
              show: true,
              type: "success",
              message: `🔍 Clue: ${item.usageData.clueText}`,
            });
          }
          break;
        case "enableChoice":
          // This is handled by filtering choices based on items
          setSearchPopup({
            show: true,
            type: "success",
            message: "Item effect is already active!",
          });
          break;
      }

      setShowBackpackModal(false);
    },
    [missionData]
  );

  // Get available items from mission data
  const availableItems = useMemo(() => {
    if (!missionData) return [];
    return missionData.items.filter((item) => playerItems.includes(item.id));
  }, [missionData, playerItems]);

  // Function to handle choice selection
  const handleChoiceSelect = useCallback(
    (choice: Choice) => {
      // Record the choice
      setPlayerChoices((prev) => [...prev, choice.id]);

      // Give item if choice provides one
      if (choice.givesItem) {
        setPlayerItems((prev) => {
          if (!prev.includes(choice.givesItem!)) {
            return [...prev, choice.givesItem!];
          }
          return prev;
        });
      }

      // Close choice modal first
      setShowChoiceModal(false);
      setPendingChoices([]);

      // Store the next mission index to navigate to
      let nextIndex: number | null = null;

      // If choice has a nextMissionKey, find the mission
      if (choice.nextMissionKey && missionData) {
        const foundIndex = missionData.missions.findIndex(
          (m) => m.key === choice.nextMissionKey
        );
        if (foundIndex !== -1) {
          nextIndex = foundIndex;
          setCurrentMissionIndex(foundIndex);
        }
      } else {
        // Default: advance to next mission in sequence
        const next = currentMissionIndex + 1;
        if (next < (missionData?.missions.length ?? 0)) {
          nextIndex = next;
          setCurrentMissionIndex(next);
        }
      }

      // Show choice action modal with loading animation
      const actionMessage = generateChoiceActionMessage(choice);
      setChoiceActionMessage(actionMessage);
      setShowChoiceActionModal(true);

      // Auto-close after 1.5 seconds and open mission modal
      setTimeout(() => {
        setShowChoiceActionModal(false);
        if (nextIndex !== null) {
          setIsOpenModal(true);
        }
      }, 1500);
    },
    [currentMissionIndex, missionData, generateChoiceActionMessage]
  );

  // Function to close popup
  const closePopup = useCallback(() => {
    setSearchPopup({ show: false, type: null, message: "" });
    // If we completed a mission or made a choice, check next steps
    if (pendingMissionAdvance) {
      setPendingMissionAdvance(false);
      const currentMission = missionData?.missions?.[currentMissionIndex];

      // Give item if mission provides one
      if (currentMission?.givesItem) {
        setPlayerItems((prev) => {
          if (!prev.includes(currentMission.givesItem!)) {
            return [...prev, currentMission.givesItem!];
          }
          return prev;
        });
      }

      // If mission has choices, filter by required items and show choice modal
      if (currentMission?.choices && currentMission.choices.length > 0) {
        // Filter choices to only show those the player can access
        const availableChoices = currentMission.choices.filter((choice) => {
          // If choice requires an item, check if player has it
          if (choice.requiresItem) {
            return playerItems.includes(choice.requiresItem);
          }
          // If choice requires an item that enables it, check player has that item
          const itemThatEnables = missionData?.items.find(
            (item) =>
              item.usage === "enableChoice" &&
              item.usageData?.enablesChoiceId === choice.id
          );
          if (itemThatEnables) {
            return playerItems.includes(itemThatEnables.id);
          }
          return true; // No requirements, always available
        });
        setPendingChoices(availableChoices);
        if (availableChoices.length > 0) {
          setShowChoiceModal(true);
        }
      } else {
        // Otherwise, open mission modal for the current mission (already navigated to)
        setIsOpenModal(true);
      }
    }
  }, [pendingMissionAdvance, currentMissionIndex, missionData, playerItems]);

  useEffect(() => {
    if (!map) {
      return;
    }
    const canvas = map.getCanvas();
    canvas.style.cursor = "grab";
  }, [map]);

  // Get current location when map loads (only once)
  useEffect(() => {
    if (map) {
      getCurrentLocation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]); // Only run when map is initially set

  // Open mission modal after app finishes rendering
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsOpenModal(true);
    }, 2000); // 2 seconds delay

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    mapboxgl.accessToken =
      "***REMOVED-MAPBOX-TOKEN***";
    const mapInst = new mapboxgl.Map({
      container: "mapbox", // container ID
      style: "mapbox://styles/marexo/clsryxjfn007c01qt04b28jjv", // noire style URL
      // style: "mapbox://styles/marexo/cllo728t3003o01qx2ej3cgd3", // base style URL
      center: [16.62234832689191, 49.20801880401817], // default start center
      zoom: 10, // default start zoom
      minZoom: 7,
    });

    mapInst.on("load", () => {
      mapInst.addControl(new mapboxgl.NavigationControl({}));
    });

    mapInst.on("click", (e) => {
      console.log("Map clicked at:", e.lngLat);
    });

    setMap(mapInst);
  }, []);

  // Helper function to create a circle polygon from center and radius in meters
  const createCircle = useCallback((center: LngLat, radiusMeters: number) => {
    const points = 64; // Number of points to create smooth circle
    const coordinates: [number, number][] = [];

    // Convert radius from meters to degrees
    // Longitude: 1 degree ≈ 111,320 * cos(latitude) meters
    // Latitude: 1 degree ≈ 111,320 meters
    const metersPerDegree = 111320;
    const latRad = (center.lat * Math.PI) / 180;

    for (let i = 0; i < points; i++) {
      const angle = (i * 360) / points;
      const radians = (angle * Math.PI) / 180;
      // Calculate offset in meters for this angle
      const offsetX = radiusMeters * Math.cos(radians); // east-west in meters
      const offsetY = radiusMeters * Math.sin(radians); // north-south in meters
      // Convert to degrees
      const lng = center.lng + offsetX / (metersPerDegree * Math.cos(latRad));
      const lat = center.lat + offsetY / metersPerDegree;
      coordinates.push([lng, lat]);
    }

    // Close the polygon (GeoJSON requires first and last points to be the same)
    coordinates.push(coordinates[0]);

    return {
      type: "Feature" as const,
      geometry: {
        type: "Polygon" as const,
        coordinates: [coordinates],
      },
      properties: {},
    };
  }, []);

  // Manage current location marker visibility based on radius circle toggle
  useEffect(() => {
    if (!map || !currentLocation) return;

    if (showRadiusCircle) {
      // Hide marker when radius circle is shown
      if (currentLocationMarkerRef.current) {
        currentLocationMarkerRef.current.remove();
        currentLocationMarkerRef.current = null;
      }
    } else {
      // Show marker when radius circle is hidden
      if (!currentLocationMarkerRef.current) {
        addCurrentLocationMarker(currentLocation);
      }
    }
  }, [map, currentLocation, showRadiusCircle, addCurrentLocationMarker]);

  // Manage radius circle overlay
  useEffect(() => {
    if (!map || !currentLocation || !showRadiusCircle) {
      // Remove circle if map not ready, no location, or hidden
      if (map) {
        if (map.getLayer("radius-circle")) {
          map.removeLayer("radius-circle");
        }
        if (map.getLayer("radius-circle-outline")) {
          map.removeLayer("radius-circle-outline");
        }
        if (map.getSource("radius-circle")) {
          map.removeSource("radius-circle");
        }
      }
      return;
    }

    // Wait for map to be fully loaded
    if (!map.loaded()) {
      map.once("load", () => {
        updateRadiusCircle();
      });
      return;
    }

    updateRadiusCircle();

    function updateRadiusCircle() {
      if (!map || !currentLocation) return;

      const circleFeature = createCircle(currentLocation, allowedDiff);

      // Remove existing source and layers if they exist
      if (map.getLayer("radius-circle")) {
        map.removeLayer("radius-circle");
      }
      if (map.getLayer("radius-circle-outline")) {
        map.removeLayer("radius-circle-outline");
      }
      if (map.getSource("radius-circle")) {
        map.removeSource("radius-circle");
      }

      // Add source
      map.addSource("radius-circle", {
        type: "geojson",
        data: circleFeature,
      });

      // Add layer
      map.addLayer({
        id: "radius-circle",
        type: "fill",
        source: "radius-circle",
        paint: {
          "fill-color": "#3B82F6",
          "fill-opacity": 0.2,
        },
      });

      // Add outline
      map.addLayer({
        id: "radius-circle-outline",
        type: "line",
        source: "radius-circle",
        paint: {
          "line-color": "#3B82F6",
          "line-width": 2,
          "line-opacity": 0.5,
        },
      });
    }
  }, [map, currentLocation, allowedDiff, showRadiusCircle, createCircle]);

  return (
    <div className="h-screen w-screen flex flex-col relative">
      <MissionModal isOpen={isOpenModal} close={() => setIsOpenModal(false)}>
        {missionLoading ? (
          <div className="flex items-center justify-center p-4">
            <LoaderIcon className="w-6 h-6 animate-spin text-blue-400" />
            <span className="ml-2 text-blue-200">Loading mission...</span>
          </div>
        ) : missionError ? (
          <div className="text-red-200 p-4">
            <p>Error loading mission: {missionError}</p>
          </div>
        ) : missionData?.missions?.[currentMissionIndex] ? (
          <div className="text-white">
            <h2 className="text-xl font-semibold mb-3">
              {missionData.missions[currentMissionIndex].name}
            </h2>
            <div
              dangerouslySetInnerHTML={{
                __html: missionData.missions[currentMissionIndex].content,
              }}
            />
            {missionData.missions[currentMissionIndex].puzzleNote && (
              <div className="mt-4 p-3 rounded border border-yellow-500 bg-yellow-900/20">
                <div className="text-yellow-300 text-sm font-semibold mb-1">
                  🔍 Puzzle Hint:
                </div>
                <div className="text-yellow-200 text-sm italic">
                  {missionData.missions[currentMissionIndex].puzzleNote}
                </div>
              </div>
            )}
            <div className="mt-4 text-sm text-map-white/70">
              Mission {currentMissionIndex + 1} of {missionData.missions.length}
            </div>
          </div>
        ) : (
          <div className="text-gray-300 p-4">
            <p>No mission data available</p>
          </div>
        )}
      </MissionModal>

      {/* Search Result Popup */}
      <SearchResultModal
        isOpen={searchPopup.show}
        type={searchPopup.type}
        message={searchPopup.message}
        onClose={closePopup}
      />

      {/* Choice Modal */}
      <ChoiceModal
        isOpen={showChoiceModal}
        choices={pendingChoices}
        onChoiceSelect={handleChoiceSelect}
        title="Choose Your Path"
      />

      {/* Choice Action Modal */}
      <ChoiceActionModal
        isOpen={showChoiceActionModal}
        message={choiceActionMessage}
      />

      {/* Backpack Modal */}
      <BackpackModal
        isOpen={showBackpackModal}
        items={availableItems}
        onClose={() => setShowBackpackModal(false)}
        onUseItem={handleUseItem}
      />

      {/* Loading Popup - Searching */}
      <ModalWrapper isOpen={isSearching}>
        <div className="fixed left-1/2 top-1/2 z-50 flex w-64 -translate-x-1/2 -translate-y-1/2 transform items-center space-x-3 rounded-lg border border-blue-500 bg-map-blue p-4">
          <LoaderIcon className="w-6 h-6 text-blue-400 animate-spin flex-shrink-0" />
          <p className="text-sm font-medium text-blue-200">
            Searching the area...
          </p>
        </div>
      </ModalWrapper>

      {/* Loading Popup - Updating Location */}
      <ModalWrapper isOpen={isUpdatingLocation}>
        <div className="fixed left-1/2 top-1/2 z-50 flex w-64 -translate-x-1/2 -translate-y-1/2 transform items-center space-x-3 rounded-lg border border-blue-500 bg-map-blue p-4">
          <LoaderIcon className="w-6 h-6 text-blue-400 animate-spin flex-shrink-0" />
          <p className="text-sm font-medium text-blue-200">
            Updating your current location...
          </p>
        </div>
      </ModalWrapper>

      {/* Header */}
      <div className="flex-shrink-0 px-4 pt-6 pb-3">
        <h1 className="font-handwriting text-3xl font-bold text-center sm:text-4xl lg:text-5xl">
          Mapventure
        </h1>
      </div>

      {/* Map Container - Takes remaining space but leaves room for buttons */}
      <div className="flex-1 w-full px-4 pb-24">
        <div id="mapbox" className="h-full w-full rounded-md" />
      </div>

      {/* Action Buttons - Fixed at bottom */}
      <div className="fixed bottom-0 left-0 right-0 px-4 pb-6 pt-4 bg-background">
        <div className="flex flex-row justify-between gap-3 max-w-2xl mx-auto">
          <Button onClick={() => setIsOpenModal(true)}>
            <div className="flex flex-row gap-1 fill-map-white">
              <FileTextIcon />
              <span className="hidden sm:inline">Mission</span>
            </div>
          </Button>
          <Button onClick={() => setShowBackpackModal(true)}>
            <div className="flex flex-row gap-1 fill-map-white">
              <BriefcaseIcon />
              <span className="hidden sm:inline">Backpack</span>
            </div>
          </Button>
          <Button onClick={checkPosition} disabled={isSearching}>
            <div className="flex flex-row gap-1 fill-map-white">
              {isSearching ? (
                <div className="w-5 h-5 flex items-center justify-center">
                  <LoaderIcon className="w-5 h-5 animate-spin" />
                </div>
              ) : (
                <ScanSearchIcon className="w-5 h-5" />
              )}
              <span className="hidden sm:inline">
                {isSearching ? "Searching..." : "Search Area"}
              </span>
            </div>
          </Button>
          <Button onClick={getCurrentLocation} disabled={isUpdatingLocation}>
            <div className="flex flex-row gap-1 fill-map-white">
              {isUpdatingLocation ? (
                <div className="w-5 h-5 flex items-center justify-center">
                  <LoaderIcon className="w-5 h-5 animate-spin" />
                </div>
              ) : (
                <MapPinIcon className="w-5 h-5" />
              )}
              <span className="hidden sm:inline">
                {isUpdatingLocation ? "Updating..." : "Update Location"}
              </span>
            </div>
          </Button>
          <Button onClick={() => setShowRadiusCircle(!showRadiusCircle)}>
            <div className="flex flex-row gap-1 fill-map-white">
              <RadarIcon
                className={showRadiusCircle ? "text-blue-400" : ""}
                style={
                  showRadiusCircle
                    ? { stroke: "#60a5fa", color: "#60a5fa" }
                    : undefined
                }
              />
              <span className="hidden sm:inline">
                {showRadiusCircle ? "Hide Radius" : "Show Radius"}
              </span>
            </div>
          </Button>
        </div>
      </div>
    </div>
  );
};
