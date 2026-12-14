import getBaseMapGeolocation from "./getBaseMapGeolocation.js";
import {
  isValidGeolocation,
  latLngToWorld,
  normalizeDeg,
} from "./worldGeolocation.js";

const ANGLE_DECIMALS = 4;

/**
 * 3D placement ({ position, angleDeg }, base map laid flat at altitude 0)
 * that puts a geolocated base map where it belongs in a geolocated world
 * frame. Null when either side is not geolocated.
 */
export default function getBaseMapPlacementFromGeolocation(
  geolocation,
  baseMap
) {
  if (!isValidGeolocation(geolocation)) return null;
  const baseMapGeolocation = getBaseMapGeolocation(baseMap);
  if (!baseMapGeolocation) return null;
  const { x, z } = latLngToWorld(geolocation, baseMapGeolocation.centerLatLng);
  const factor = 10 ** ANGLE_DECIMALS;
  const angleDeg = normalizeDeg(
    geolocation.northYawDeg - baseMapGeolocation.northOffsetDeg
  );
  return {
    position: { x, y: 0, z },
    angleDeg: Math.round(angleDeg * factor) / factor,
  };
}
