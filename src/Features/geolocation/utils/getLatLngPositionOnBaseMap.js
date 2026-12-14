import getBaseMapTransform from "../../baseMaps/js/getBaseMapTransform.js";
import getBaseMapGeolocation from "./getBaseMapGeolocation.js";
import { latLngToEastNorth } from "./localTangentPlane.js";
import { isValidGeolocation, worldToLatLng } from "./worldGeolocation.js";

const DEG = Math.PI / 180;

function getImageSize(baseMap) {
  const size =
    (typeof baseMap.getImageSize === "function" && baseMap.getImageSize()) ||
    baseMap.image?.imageSize;
  return size?.width > 0 && size?.height > 0 ? size : null;
}

// Geolocation of a base map laid flat, deduced from its 3D placement in a
// geolocated world frame (same shape as getBaseMapGeolocation).
function getBaseMapGeolocationFromWorld(baseMap, worldGeolocation) {
  if (!isValidGeolocation(worldGeolocation)) return null;
  const { orientation, angleDeg, position } = getBaseMapTransform(baseMap);
  if (orientation !== "HORIZONTAL") return null;
  return {
    centerLatLng: worldToLatLng(worldGeolocation, position),
    northOffsetDeg: worldGeolocation.northYawDeg - angleDeg,
  };
}

/**
 * Position of a WGS84 point on a base map image:
 *   { xNorm, yNorm, isInside } | null
 * xNorm / yNorm are normalized to the image size (origin top-left, y down)
 * and may fall outside [0..1]; `isInside` tells whether the point lies on
 * the image.
 *
 * The base map geolocation comes from the base map itself (satellite capture
 * / latLng anchor), else from its 3D placement in the geolocated world frame
 * (`worldGeolocation` = project.geolocation). Null when neither is known or
 * the base map has no scale.
 */
export default function getLatLngPositionOnBaseMap(
  baseMap,
  latLng,
  worldGeolocation
) {
  if (!baseMap || !latLng) return null;
  const size = getImageSize(baseMap);
  const meterByPx =
    (typeof baseMap.getMeterByPx === "function" && baseMap.getMeterByPx()) ||
    baseMap.meterByPx;
  if (!size || !(meterByPx > 0)) return null;

  const geolocation =
    getBaseMapGeolocation(baseMap) ??
    getBaseMapGeolocationFromWorld(baseMap, worldGeolocation);
  if (!geolocation) return null;

  // Offset from the image centre, then from (east, north) to the image
  // axes: the north is the image "up" turned by northOffsetDeg
  // counter-clockwise.
  const { east, north } = latLngToEastNorth(geolocation.centerLatLng, latLng);
  const t = geolocation.northOffsetDeg * DEG;
  const right = east * Math.cos(t) - north * Math.sin(t);
  const up = east * Math.sin(t) + north * Math.cos(t);

  const xNorm = 0.5 + right / (size.width * meterByPx);
  const yNorm = 0.5 - up / (size.height * meterByPx);
  if (!Number.isFinite(xNorm) || !Number.isFinite(yNorm)) return null;
  return {
    xNorm,
    yNorm,
    isInside: xNorm >= 0 && xNorm <= 1 && yNorm >= 0 && yNorm <= 1,
  };
}
