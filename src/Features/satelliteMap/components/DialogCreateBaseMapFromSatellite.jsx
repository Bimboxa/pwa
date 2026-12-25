import { useCallback, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";

import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { Box, Dialog } from "@mui/material";

import db from "App/db/db";

import useCreateBaseMapFromImage from "Features/baseMaps/hooks/useCreateBaseMapFromImage";
import setProjectGeolocationService from "Features/geolocation/services/setProjectGeolocationService";
import getBaseMapPlacementFromGeolocation from "Features/geolocation/utils/getBaseMapPlacementFromGeolocation";
import getWorldGeolocationFromBaseMap from "Features/geolocation/utils/getWorldGeolocationFromBaseMap";

import { OrthoIGN } from "Features/leafletEditor/data/tileLayers";
import latLongToLength from "Features/leafletEditor/utils/latLongToLength";

import fetchIgnStaticImage from "../services/fetchIgnStaticImage";
import { getCcCaptureGeometry } from "../utils/ccProjection";

import ToolbarSearchAddress from "./ToolbarSearchAddress";
import ToolbarNameAndCreate from "./ToolbarNameAndCreate";
import ButtonCloseSatelliteDialog from "./ButtonCloseSatelliteDialog";

const INITIAL_CENTER = [48.683619, 2.192905];
const INITIAL_ZOOM = 20;
const CAPTURE_WIDTH_PX = 2048;

export default function DialogCreateBaseMapFromSatellite({
  open,
  onClose,
  listing,
  onCreated,
}) {
  // refs

  const mapRef = useRef(null);
  const containerRef = useRef(null);

  // state

  const [isCreating, setIsCreating] = useState(false);

  // data

  const createBaseMapFromImage = useCreateBaseMapFromImage();
  const satelliteCaptureMode = useSelector(
    (s) => s.appConfig.satelliteCaptureMode
  );
  const selectedProjectId = useSelector((s) => s.projects.selectedProjectId);

  // callback ref — init Leaflet as soon as the div is attached,
  // tear down when it detaches (immune to HMR / Dialog transition timing)

  const mapDivCallbackRef = useCallback((el) => {
    if (!el) return undefined;

    // eslint-disable-next-line no-console
    console.log("[satellite] map div attached", {
      w: el.clientWidth,
      h: el.clientHeight,
    });

    const map = L.map(el, {
      zoom: INITIAL_ZOOM,
      center: INITIAL_CENTER,
      layers: [OrthoIGN],
      zoomControl: false,
      attributionControl: false,
    });
    mapRef.current = map;

    // eslint-disable-next-line no-console
    console.log("[satellite] L.map created, internal size:", map.getSize());

    const t1 = setTimeout(() => {
      map.invalidateSize();
      // eslint-disable-next-line no-console
      console.log(
        "[satellite] invalidateSize @50ms",
        el.clientWidth,
        el.clientHeight,
        "->",
        map.getSize()
      );
    }, 50);
    const t2 = setTimeout(() => {
      map.invalidateSize();
      // eslint-disable-next-line no-console
      console.log("[satellite] invalidateSize @350ms ->", map.getSize());
    }, 350);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      // eslint-disable-next-line no-console
      console.log("[satellite] map removed");
    };
  }, []);

  // effect — keep map sized to the dialog on any subsequent resize

  useEffect(() => {
    if (!open || !containerRef.current) return undefined;

    const ro = new ResizeObserver(() => {
      mapRef.current?.invalidateSize();
    });
    ro.observe(containerRef.current);

    return () => ro.disconnect();
  }, [open]);

  // handlers

  const handleLatLongChange = useCallback((lat, lng) => {
    if (lat == null || lng == null || !mapRef.current) return;
    mapRef.current.flyTo([lat, lng], mapRef.current.getZoom(), {
      animate: true,
      duration: 1.5,
    });
  }, []);

  async function handleCreate({ name }) {
    if (isCreating) return;
    const map = mapRef.current;
    if (!map) return;

    setIsCreating(true);
    try {
      const bounds = map.getBounds();
      const width = CAPTURE_WIDTH_PX;

      let capture; // { file, name, meterByPx, latLng, geo }
      if (satelliteCaptureMode === "LAMBERT_CC") {
        capture = await captureLambertCc({ bounds, width, name });
      } else {
        capture = await captureMercator({ map, bounds, width, name });
      }

      // Geolocation of the world frame of the project
      // (Features/geolocation): when it exists the capture is placed where
      // it belongs in it, else the capture stays at the origin and becomes
      // the geolocation reference of the project. Skipped for a folder of
      // upright base maps.
      const projectId = listing?.projectId ?? selectedProjectId;
      const isFlat = !listing?.verticalBaseMaps;
      const project = projectId ? await db.projects.get(projectId) : null;
      const placement = isFlat
        ? getBaseMapPlacementFromGeolocation(project?.geolocation, capture)
        : null;

      const entity = await createBaseMapFromImage({
        file: capture.file,
        name,
        listing,
        meterByPx: capture.meterByPx,
        latLng: capture.latLng,
        geo: capture.geo,
        ...(placement && {
          position: placement.position,
          angleDeg: placement.angleDeg,
        }),
        source: "satellite",
      });

      if (isFlat && !placement && entity) {
        const worldGeolocation = getWorldGeolocationFromBaseMap(capture);
        if (worldGeolocation) {
          await setProjectGeolocationService(projectId, worldGeolocation);
        }
      }

      onCreated?.(entity);
    } catch (error) {
      console.error(
        "[DialogCreateBaseMapFromSatellite] create base map failed",
        error
      );
    } finally {
      setIsCreating(false);
    }
  }

  // capture modes

  // LAMBERT_CC — conformal projection, exact isotropic scale.
  // See satelliteMap/utils/ccProjection.js for why EPSG:3857 cannot give
  // a single exact meterByPx.
  async function captureLambertCc({ bounds, width, name }) {
    const geometry = getCcCaptureGeometry({
      corners: [
        bounds.getNorthWest(),
        bounds.getNorthEast(),
        bounds.getSouthEast(),
        bounds.getSouthWest(),
      ].map((ll) => ({ lat: ll.lat, lng: ll.lng })),
      center: { lat: bounds.getCenter().lat, lng: bounds.getCenter().lng },
      width,
    });

    const result = await fetchIgnStaticImage({
      crs: geometry.epsg,
      bbox: geometry.bbox,
      width: geometry.width,
      height: geometry.height,
      name: `${name || "image-satellite"}.png`,
    });

    // result.width is the DECODED width (asserted equal to the request).
    const bboxW = geometry.bbox.maxx - geometry.bbox.minx;
    const meterByPx = bboxW / result.width / geometry.k;

    return {
      file: result.file,
      meterByPx,
      latLng: { ...geometry.topLeftLatLng, x: 0, y: 0 },
      geo: {
        mode: "LAMBERT_CC",
        crs: geometry.epsg,
        bbox: geometry.bbox,
        scaleFactor: geometry.k,
        layer: result.layer,
        imageSize: { width: result.width, height: result.height },
      },
    };
  }

  // MERCATOR — historical behaviour (EPSG:3857 bbox of the Leaflet
  // viewport, scale = haversine length of the top edge / width). Kept as
  // the default; known to be anisotropic by ~0.3 % at French latitudes.
  async function captureMercator({ map, bounds, width, name }) {
    const mapEl = map.getContainer();
    const aspectRatio = mapEl.clientWidth / Math.max(mapEl.clientHeight, 1);
    const height = Math.max(1, Math.round(width / aspectRatio));

    const result = await fetchIgnStaticImage({
      bounds,
      width,
      height,
      name: `${name || "image-satellite"}.png`,
    });

    const topLeft = bounds.getNorthWest();
    const topRight = bounds.getNorthEast();
    const viewportWidthMeters = latLongToLength(
      { lat: topLeft.lat, long: topLeft.lng },
      { lat: topRight.lat, long: topRight.lng }
    );
    const meterByPx =
      result.width > 0 && viewportWidthMeters
        ? viewportWidthMeters / result.width
        : undefined;

    return {
      file: result.file,
      meterByPx,
      latLng: { lat: topLeft.lat, lng: topLeft.lng, x: 0, y: 0 },
      geo: {
        mode: "MERCATOR",
        crs: result.crs,
        bbox: result.bbox,
        layer: result.layer,
        imageSize: { width: result.width, height: result.height },
      },
    };
  }

  // render

  return (
    <Dialog open={open} onClose={onClose} fullScreen>
      <Box
        ref={containerRef}
        sx={{
          position: "relative",
          width: 1,
          flexGrow: 1,
          minHeight: 0,
          bgcolor: "grey.200",
          overflow: "hidden",
        }}
      >
        <Box
          ref={mapDivCallbackRef}
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 1,
          }}
        />

        {/* Top bar: address search (shrinks on a narrow screen) + close,
            on ONE row so they never overlap. The bars let the pointer
            through to the map; only their content takes it. */}
        <Box
          sx={{
            position: "absolute",
            top: "calc(16px + env(safe-area-inset-top, 0px))",
            left: "calc(16px + env(safe-area-inset-left, 0px))",
            right: "calc(16px + env(safe-area-inset-right, 0px))",
            zIndex: 1000,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 1,
            pointerEvents: "none",
          }}
        >
          <Box
            sx={{
              flex: "1 1 auto",
              minWidth: 0,
              maxWidth: 350,
              pointerEvents: "auto",
            }}
          >
            <ToolbarSearchAddress onLatLongChange={handleLatLongChange} />
          </Box>
          <Box sx={{ flexShrink: 0, pointerEvents: "auto" }}>
            <ButtonCloseSatelliteDialog onClose={onClose} />
          </Box>
        </Box>

        {/* Bottom bar: name + create, centred, full width on a phone. */}
        <Box
          sx={{
            position: "absolute",
            bottom: "calc(24px + env(safe-area-inset-bottom, 0px))",
            left: "calc(16px + env(safe-area-inset-left, 0px))",
            right: "calc(16px + env(safe-area-inset-right, 0px))",
            zIndex: 1000,
            display: "flex",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <Box
            sx={{
              width: 1,
              maxWidth: 420,
              minWidth: 0,
              pointerEvents: "auto",
            }}
          >
            <ToolbarNameAndCreate
              listing={listing}
              onCreate={handleCreate}
              isCreating={isCreating}
            />
          </Box>
        </Box>
      </Box>
    </Dialog>
  );
}
