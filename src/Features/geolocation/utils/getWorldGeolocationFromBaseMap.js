import getBaseMapTransform from "../../baseMaps/js/getBaseMapTransform.js";
import getBaseMapGeolocation from "./getBaseMapGeolocation.js";
import { getWorldGeolocationFromAnchor } from "./worldGeolocation.js";

/**
 * Geolocation of the world frame ({ lat, lng, northYawDeg }) deduced from a
 * geolocated base map laid flat and its 3D placement (position = world
 * position of the image centre, angleDeg). Null when the base map carries
 * no geolocation or stands upright.
 */
export default function getWorldGeolocationFromBaseMap(baseMap) {
  const baseMapGeolocation = getBaseMapGeolocation(baseMap);
  if (!baseMapGeolocation) return null;
  const { orientation, angleDeg, position } = getBaseMapTransform(baseMap);
  if (orientation !== "HORIZONTAL") return null;
  return getWorldGeolocationFromAnchor({
    point: { x: position.x, z: position.z },
    latLng: baseMapGeolocation.centerLatLng,
    northYawDeg: angleDeg + baseMapGeolocation.northOffsetDeg,
  });
}
