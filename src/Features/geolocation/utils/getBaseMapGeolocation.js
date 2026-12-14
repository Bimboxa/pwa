import proj4 from "proj4";

import {
  getCcGridConvergenceDeg,
  unprojectFromCc,
} from "../../satelliteMap/utils/ccProjection.js";
import { eastNorthToLatLng } from "./localTangentPlane.js";

function isLatLng(latLng) {
  return (
    Boolean(latLng) &&
    Number.isFinite(latLng.lat) &&
    Number.isFinite(latLng.lng)
  );
}

function getBboxCenter(bbox) {
  if (!bbox) return null;
  const { minx, miny, maxx, maxy } = bbox;
  if (![minx, miny, maxx, maxy].every(Number.isFinite)) return null;
  return { x: (minx + maxx) / 2, y: (miny + maxy) / 2 };
}

function getImageSize(baseMap) {
  const size =
    (typeof baseMap.getImageSize === "function" && baseMap.getImageSize()) ||
    (baseMap.refWidth && baseMap.refHeight
      ? { width: baseMap.refWidth, height: baseMap.refHeight }
      : baseMap.image?.imageSize);
  return size?.width > 0 && size?.height > 0 ? size : null;
}

/**
 * Geolocation carried by a base map (record or BaseMap instance):
 *   { centerLatLng: { lat, lng }, northOffsetDeg } | null
 * - centerLatLng: WGS84 position of the image centre.
 * - northOffsetDeg: angle from the image "up" direction to the true north,
 *   positive counter-clockwise seen from above (= same sense as angleDeg
 *   for a base map laid flat).
 *
 * Sources, by priority:
 * - `geo` of a satellite capture: LAMBERT_CC (image oriented to the CC grid
 *   north → the offset is the grid convergence) or MERCATOR (north up).
 * - `latLng` anchor { lat, lng, x, y } with x / y normalized in [0..1]
 *   (north assumed up, as the KMZ export does). Anchors stored in screen
 *   pixels by the legacy editor are ignored.
 */
export default function getBaseMapGeolocation(baseMap) {
  if (!baseMap) return null;
  const { geo, latLng } = baseMap;

  const center = getBboxCenter(geo?.bbox);
  if (center && geo.mode === "LAMBERT_CC" && geo.crs) {
    const centerLatLng = unprojectFromCc(geo.crs, center);
    return {
      centerLatLng,
      northOffsetDeg: getCcGridConvergenceDeg(geo.crs, centerLatLng),
    };
  }
  if (center && geo.mode === "MERCATOR") {
    const [lng, lat] = proj4("EPSG:3857", "EPSG:4326", [center.x, center.y]);
    return { centerLatLng: { lat, lng }, northOffsetDeg: 0 };
  }

  if (!isLatLng(latLng)) return null;
  const { x, y } = latLng;
  const isNormalized = [x, y].every(
    (v) => Number.isFinite(v) && v >= 0 && v <= 1
  );
  const size = getImageSize(baseMap);
  if (!isNormalized || !size || !(baseMap.meterByPx > 0)) return null;
  return {
    centerLatLng: eastNorthToLatLng(latLng, {
      east: (0.5 - x) * size.width * baseMap.meterByPx,
      north: (y - 0.5) * size.height * baseMap.meterByPx,
    }),
    northOffsetDeg: 0,
  };
}
