import {
  getWorldGeolocationFromAnchor,
  normalizeDeg,
  worldToLatLng,
} from "./worldGeolocation.js";

// Geolocation of the user frame (threedEditor.axesSettings: origin
// [x, y, z] in world coords + yawDeg), derived from the geolocation of the
// world frame. It is never stored: moving / turning / resetting the frame
// changes what these helpers return.
//
// azimuthXDeg = compass bearing of the frame's X axis (0° = north, 90° =
// east, clockwise). The X axis is world +X turned by yawDeg, the east is
// world +X turned by northYawDeg, hence 90 − (yawDeg − northYawDeg).

/** → { lat, lng, azimuthXDeg } of the user frame. */
export function getFrameGeolocation(geolocation, { origin, yawDeg }) {
  const [x = 0, , z = 0] = origin ?? [];
  const latLng = worldToLatLng(geolocation, { x, z });
  return {
    lat: latLng.lat,
    lng: latLng.lng,
    azimuthXDeg: normalizeDeg(90 - (yawDeg || 0) + geolocation.northYawDeg),
  };
}

/**
 * World geolocation for which the user frame sits at { lat, lng } with its
 * X axis heading to `azimuthXDeg`.
 */
export function getWorldGeolocationFromFrame(
  { lat, lng, azimuthXDeg },
  { origin, yawDeg }
) {
  const [x = 0, , z = 0] = origin ?? [];
  return getWorldGeolocationFromAnchor({
    point: { x, z },
    latLng: { lat, lng },
    northYawDeg: azimuthXDeg - 90 + (yawDeg || 0),
  });
}
