"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";

import mapboxgl, { Marker, LngLat, type Map } from "mapbox-gl";
import {
  MissionModal,
  ModalWrapper,
  SearchResultModal,
} from "../components/Modal";
import {
  FileTextIcon,
  ScanSearchIcon,
  BriefcaseIcon,
  MapPinIcon,
  LoaderIcon,
} from "lucide-react";
import { Button } from "../components/Button";
import { useMissionData } from "../hooks/useMissionData";

export const MapComponent = () => {
  const [map, setMap] = useState<Map | null>(null);
  const [currentLocation, setCurrentLocation] = useState<LngLat | null>(null);
  const [isSearching, setIsSearching] = useState(false);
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

  const allowedDiff = missionData?.allowedDiffMeters ?? 150;

  const curTarget = useMemo(() => {
    const m = missionData?.missions?.[currentMissionIndex];
    if (m) return new LngLat(m.lng, m.lat);
    return new LngLat(16.620570086508447, 49.20503503574543);
  }, [missionData, currentMissionIndex]);

  const [isOpenModal, setIsOpenModal] = useState(false);
  const [pendingMissionAdvance, setPendingMissionAdvance] = useState(false);

  // Function to add current location marker
  const addCurrentLocationMarker = useCallback(
    (location: LngLat) => {
      if (!map) return;

      // Remove existing current location marker if it exists
      const existingMarker = document.getElementById("current-location-marker");
      if (existingMarker) {
        existingMarker.remove();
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
      new Marker({ element })
        .setLngLat([location.lng, location.lat])
        .addTo(map);
    },
    [map]
  );

  // Function to get current location
  const getCurrentLocation = useCallback(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { longitude, latitude } = position.coords;
          const location = new LngLat(longitude, latitude);
          setCurrentLocation(location);
          console.log("Current location:", { longitude, latitude });

          // Add marker to map if map is loaded
          if (map) {
            addCurrentLocationMarker(location);
          }
        },
        (error) => {
          console.error("Error getting location:", error);
        }
      );
    } else {
      console.error("Geolocation is not supported by this browser");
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

  // Function to close popup
  const closePopup = useCallback(() => {
    setSearchPopup({ show: false, type: null, message: "" });
    // If we completed a mission, advance and open the next mission modal
    if (pendingMissionAdvance) {
      setPendingMissionAdvance(false);
      const next = currentMissionIndex + 1;
      setCurrentMissionIndex(next);
      setIsOpenModal(true);
    }
  }, [pendingMissionAdvance, currentMissionIndex]);

  useEffect(() => {
    if (!map) {
      return;
    }
    const canvas = map.getCanvas();
    canvas.style.cursor = "grab";
  }, [map]);

  // Get current location when map loads
  useEffect(() => {
    if (map) {
      getCurrentLocation();
    }
  }, [map, getCurrentLocation]);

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
      style: "mapbox://styles/marexo/cllo728t3003o01qx2ej3cgd3", // style URL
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

  // place/update current mission target marker (no camera changes)
  const targetMarkerRef = useRef<Marker | null>(null);
  useEffect(() => {
    if (!map) return;
    if (targetMarkerRef.current) {
      targetMarkerRef.current.remove();
      targetMarkerRef.current = null;
    }
    const mission = missionData?.missions?.[currentMissionIndex];
    if (mission && mission.showTarget) {
      const el = document.createElement("div");
      el.style.width = "30px";
      el.style.height = "30px";
      el.style.position = "relative";
      el.style.display = "flex";
      el.style.alignItems = "center";
      el.style.justifyContent = "center";

      // Create crosshair using CSS
      const horizontal = document.createElement("div");
      horizontal.style.width = "24px";
      horizontal.style.height = "3px";
      horizontal.style.backgroundColor = "#EF4444";
      horizontal.style.position = "absolute";
      horizontal.style.boxShadow = "0 0 2px rgba(255,255,255,0.8)";

      const vertical = document.createElement("div");
      vertical.style.width = "3px";
      vertical.style.height = "24px";
      vertical.style.backgroundColor = "#EF4444";
      vertical.style.position = "absolute";
      vertical.style.boxShadow = "0 0 2px rgba(255,255,255,0.8)";

      // Center circle
      const circle = document.createElement("div");
      circle.style.width = "8px";
      circle.style.height = "8px";
      circle.style.borderRadius = "50%";
      circle.style.backgroundColor = "#EF4444";
      circle.style.border = "2px solid white";
      circle.style.position = "absolute";
      circle.style.boxShadow = "0 0 2px rgba(255,255,255,0.8)";

      el.appendChild(horizontal);
      el.appendChild(vertical);
      el.appendChild(circle);

      const m = new Marker({ element: el, anchor: "center" })
        .setLngLat([curTarget.lng, curTarget.lat])
        .addTo(map);
      targetMarkerRef.current = m;
    }
  }, [map, curTarget, currentMissionIndex, missionData?.missions]);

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

      {/* Loading Popup */}
      <ModalWrapper isOpen={isSearching}>
        <div className="fixed left-1/2 top-1/2 z-50 flex w-64 -translate-x-1/2 -translate-y-1/2 transform items-center space-x-3 rounded-lg border border-blue-500 bg-map-blue p-4">
          <LoaderIcon className="w-6 h-6 text-blue-400 animate-spin flex-shrink-0" />
          <p className="text-sm font-medium text-blue-200">
            Searching the area...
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
          <Button>
            <div className="flex flex-row gap-1 fill-map-white">
              <BriefcaseIcon />
              <span className="hidden sm:inline">Backpack</span>
            </div>
          </Button>
          <Button onClick={checkPosition} disabled={isSearching}>
            <div className="flex flex-row gap-1 fill-map-white">
              {isSearching ? (
                <LoaderIcon className="w-4 h-4 animate-spin" />
              ) : (
                <ScanSearchIcon />
              )}
              <span className="hidden sm:inline">
                {isSearching ? "Searching..." : "Search Area"}
              </span>
            </div>
          </Button>
          <Button onClick={getCurrentLocation}>
            <div className="flex flex-row gap-1 fill-map-white">
              <MapPinIcon />
              <span className="hidden sm:inline">Update Location</span>
            </div>
          </Button>
        </div>
      </div>
    </div>
  );
};
