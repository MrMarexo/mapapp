"use client";

import Head from "next/head";
import { useEffect, useState } from "react";

import mapboxgl, { Marker, LngLat, type Map } from "mapbox-gl";
import { Modal } from "../components/Modal";
import { NoteIcon } from "../components/icons/NoteIcon";
import { LandscapeIcon } from "../components/icons/LandscapeIcon";
import { Button } from "../components/Button";
import { BackpackIcon } from "../components/icons/BackpackIcon";
import { HINTS, MARKERS } from "../../data";

export const MapComponent = () => {
  const [map, setMap] = useState<Map | null>(null);

  const allowedDiff = 150;

  const curTarget = new LngLat(14.062658, 48.74179);

  const [isOpenModal, setIsOpenModal] = useState(true);

  const [isSearchOn, setIsSearchOn] = useState(false);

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

  useEffect(() => {
    mapboxgl.accessToken =
      "***REMOVED-MAPBOX-TOKEN***";
    const mapInst = new mapboxgl.Map({
      container: "mapbox", // container ID
      style: "mapbox://styles/marexo/cllo728t3003o01qx2ej3cgd3", // style URL
      center: [16.62234832689191, 49.20801880401817], // starting position [lng, lat]
      zoom: 7.3, // starting zoom
      minZoom: 6,
    });

    const element = document.createElement("img");
    const callback = () => {
      console.log("MARKER CLICKED");
    };

    element.className = "marker";
    element.src = "/gameAvatar.svg";
    element.style.width = "30px";
    element.style.height = "30px";
    element.style.cursor = "pointer";

    element.addEventListener("click", callback);

    let phantomMarker: Marker | null;

    mapInst.on("load", () => {
      mapInst.addControl(new mapboxgl.NavigationControl({}));
    });

    mapInst.on("zoom", () => {
      if (mapInst.getZoom() > MARKERS.brno.initialZoom) {
        phantomMarker = new Marker({ element })
          .setLngLat([MARKERS.brno.lng, MARKERS.brno.lat])
          .addTo(mapInst);
      } else if (phantomMarker) {
        phantomMarker.remove();
      }
    });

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
  }, []);

  return (
    <>
      <Head>
        <title>MapFinder</title>
        <meta name="description" content="Find things on map based on hints" />
        <link rel="icon" href="/favicon.ico" />

        <link
          href="https://api.mapbox.com/mapbox-gl-js/v2.14.1/mapbox-gl.css"
          rel="stylesheet"
        />
      </Head>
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
                <NoteIcon />
                <span className="hidden sm:inline">Mission</span>
              </div>
            </Button>
            <Button>
              <div className="flex flex-row gap-1 fill-map-white">
                <BackpackIcon />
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
                <LandscapeIcon />
                <span className="hidden sm:inline">
                  Search {isSearchOn ? "on" : "off"}
                </span>
              </div>
            </Button>
            <Button
              onClick={() => {
                if (map) {
                  console.log("ZOOOM", map.getZoom());
                }
              }}
            >
              <span className="hidden sm:inline">Get zoom</span>
            </Button>
          </div>
        </div>
      </div>
    </>
  );
};
