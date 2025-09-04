"use client";

import { useEffect, useState, useCallback, useMemo } from "react";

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
import { HINTS } from "../../data";

export const MapComponent = () => {
  const [map, setMap] = useState<Map | null>(null);
  const [currentLocation, setCurrentLocation] = useState<LngLat | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchPopup, setSearchPopup] = useState<{
    show: boolean;
    type: "success" | "failure" | null;
    message: string;
  }>({ show: false, type: null, message: "" });

  const allowedDiff = 150; // 50 meters tolerance

  const curTarget = useMemo(
    () => new LngLat(16.620570086508447, 49.20503503574543),
    []
  );

  const [isOpenModal, setIsOpenModal] = useState(false);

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
    if (!currentLocation) {
      setSearchPopup({
        show: true,
        type: "failure",
        message: "No location available. Please get your location first.",
      });
      return;
    }

    setIsSearching(true);

    // Simulate search delay for better UX
    await new Promise((resolve) => setTimeout(resolve, 1500));

    const distance = currentLocation.distanceTo(curTarget);
    console.log("Distance to target:", distance, "meters");
    console.log("Target location:", curTarget);
    console.log("Current location:", currentLocation);

    setIsSearching(false);

    if (distance <= allowedDiff) {
      setSearchPopup({
        show: true,
        type: "success",
        message: "SUCCESS! You found the target location!",
      });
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
  }, [currentLocation, curTarget, allowedDiff]);

  // Function to close popup
  const closePopup = useCallback(() => {
    setSearchPopup({ show: false, type: null, message: "" });
  }, []);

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
      console.log("RUNS");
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
      center: [16.62234832689191, 49.20801880401817], // starting position [lng, lat]
      zoom: 10, // starting zoom
      minZoom: 7,
    });

    // const element = document.createElement("img");
    // const callback = () => {
    //   console.log("MARKER CLICKED");
    // };

    // element.className = "marker";
    // element.src = "/gameAvatar.svg";
    // element.style.width = "30px";
    // element.style.height = "30px";
    // element.style.cursor = "pointer";

    // element.addEventListener("click", callback);

    // let phantomMarker: Marker | null;

    mapInst.on("load", () => {
      mapInst.addControl(new mapboxgl.NavigationControl({}));

      //   // Add target marker
      //   const targetElement = document.createElement("div");
      //   targetElement.className = "target-marker";
      //   targetElement.style.width = "20px";
      //   targetElement.style.height = "20px";
      //   targetElement.style.borderRadius = "50%";
      //   targetElement.style.backgroundColor = "#EF4444";
      //   targetElement.style.border = "3px solid white";
      //   targetElement.style.boxShadow = "0 0 0 2px #EF4444";
      //   targetElement.style.cursor = "pointer";

      //   new Marker({
      //     element: targetElement,
      //     anchor: "center",
      //   })
      //     .setLngLat([curTarget.lng, curTarget.lat])
      //     .addTo(mapInst);
    });

    // mapInst.on("zoom", () => {
    //   if (mapInst.getZoom() > MARKERS.brno.initialZoom) {
    //     phantomMarker = new Marker({ element })
    //       .setLngLat([MARKERS.brno.lng, MARKERS.brno.lat])
    //       .addTo(mapInst);
    //   } else if (phantomMarker) {
    //     phantomMarker.remove();
    //   }
    // });

    mapInst.on("click", (e) => {
      console.log("Map clicked at:", e.lngLat);
    });

    setMap(mapInst);
  }, [curTarget]);

  return (
    <div className="h-screen w-screen flex flex-col relative">
      <MissionModal isOpen={isOpenModal} close={() => setIsOpenModal(false)}>
        {HINTS.brno.node}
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
