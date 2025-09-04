"use client";

import { useEffect, useState, useCallback, useMemo } from "react";

import mapboxgl, { Marker, LngLat, type Map } from "mapbox-gl";
import { Modal } from "../components/Modal";
import {
  FileTextIcon,
  ScanSearchIcon,
  BriefcaseIcon,
  MapPinIcon,
} from "lucide-react";
import { Button } from "../components/Button";
import { HINTS } from "../../data";

export const MapComponent = () => {
  const [map, setMap] = useState<Map | null>(null);

  const allowedDiff = 150;

  const curTarget = useMemo(() => new LngLat(14.062658, 48.74179), []);

  const [isOpenModal, setIsOpenModal] = useState(true);
  const [isSearchOn, setIsSearchOn] = useState(false);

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

  useEffect(() => {
    if (!map) {
      return;
    }
    const canvas = map.getCanvas();
    if (isSearchOn) {
      canvas.style.cursor = "crosshair";
      return;
    }

    canvas.style.cursor = "grab";
  }, [isSearchOn, map]);

  // Get current location when map loads
  useEffect(() => {
    if (map) {
      console.log("RUNS");
      getCurrentLocation();
    }
  }, [map, getCurrentLocation]);

  useEffect(() => {
    mapboxgl.accessToken =
      "***REMOVED-MAPBOX-TOKEN***";
    const mapInst = new mapboxgl.Map({
      container: "mapbox", // container ID
      style: "mapbox://styles/marexo/cllo728t3003o01qx2ej3cgd3", // style URL
      center: [16.62234832689191, 49.20801880401817], // starting position [lng, lat]
      zoom: 10, // starting zoom
      minZoom: 9,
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
      const canvas = mapInst.getCanvas();
      if (canvas.style.cursor !== "crosshair") {
        return;
      }
      canvas.style.cursor = "grab";
      setIsSearchOn(false);
      const distance = e.lngLat.distanceTo(curTarget);
      console.log("Click lnglat: ", e.lngLat);
      console.log("Distance from target: " + distance);
      if (distance < allowedDiff) {
        alert("Success");
      }
    });

    setMap(mapInst);
  }, [curTarget]);

  return (
    <div className="h-screen w-screen flex flex-col relative">
      <Modal isOpen={isOpenModal} close={() => setIsOpenModal(false)}>
        {HINTS.brno.node}
      </Modal>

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
          <Button onClick={() => setIsSearchOn((current) => !current)}>
            <div
              className={`flex flex-row gap-1 ${
                isSearchOn
                  ? "fill-map-green-100 text-map-green-100"
                  : "fill-map-white"
              }`}
            >
              <ScanSearchIcon />
              <span className="hidden sm:inline">
                Search {isSearchOn ? "on" : "off"}
              </span>
            </div>
          </Button>
          <Button onClick={getCurrentLocation}>
            <div className="flex flex-row gap-1 fill-map-white">
              <MapPinIcon />
              <span className="hidden sm:inline">Location</span>
            </div>
          </Button>
        </div>
      </div>
    </div>
  );
};
